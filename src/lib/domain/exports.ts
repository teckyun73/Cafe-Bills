import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import type { CafeBillsRepository } from '../store/repository';
import {
  PURPOSE_TAG_LABELS,
  RECONCILE_STATUS_LABELS,
  SETTLEMENT_STATUS_LABELS,
  type PurposeTag,
} from '../types';
import {
  formatKstCompactStamp,
  formatKstDateTime,
  sanitizeFileNamePart,
} from '../utils';
import { calculateBaselineMetrics } from './metrics';

export async function generateMonthlyExcelBuffer(
  repo: CafeBillsRepository,
  departmentId: string,
  targetMonth: string
): Promise<{ buffer: Buffer; fileName: string }> {
  const [department, receipts, settlement] = await Promise.all([
    repo.getDepartmentById(departmentId),
    repo.listReceipts({ department_id: departmentId, target_month: targetMonth }),
    repo.getSettlement(departmentId, targetMonth),
  ]);

  const deptName = department?.name ?? '부서';
  const totalAmount = receipts.reduce((s, r) => s + r.total_amount, 0);
  const { avg_3m, prev_1m } = await calculateBaselineMetrics(
    repo,
    departmentId,
    targetMonth,
    totalAmount
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = '사내 카페 이용 관리 앱';
  workbook.created = new Date();

  // 1. 요약 시트
  const summarySheet = workbook.addWorksheet('요약');
  summarySheet.columns = [
    { header: '항목', key: 'label', width: 28 },
    { header: '값', key: 'value', width: 32 },
  ];
  summarySheet.getRow(1).font = { bold: true };

  const billed = settlement?.cafe_billed_amount ?? null;
  const diff = billed !== null ? totalAmount - billed : null;

  summarySheet.addRows([
    { label: '부서명', value: deptName },
    { label: '정산 월', value: targetMonth },
    {
      label: '정산 상태',
      value: SETTLEMENT_STATUS_LABELS[settlement?.status ?? 'OPEN'],
    },
    { label: '앱 등록 건수', value: `${receipts.length}건` },
    { label: '앱 등록 총액 (원)', value: totalAmount },
    { label: '카페 청구 총액 (원)', value: billed ?? '미입력' },
    { label: '차액 (앱 - 청구서)', value: diff ?? '미산정' },
    {
      label: '직전 3개월 평균 대비',
      value:
        avg_3m.baseline_amount !== null && avg_3m.pct !== null
          ? `${avg_3m.pct}% (기준 ${avg_3m.baseline_amount.toLocaleString('ko-KR')}원)`
          : avg_3m.status_note ?? '-',
    },
    {
      label: '전월 합계 대비',
      value:
        prev_1m.baseline_amount !== null && prev_1m.pct !== null
          ? `${prev_1m.pct}% (기준 ${prev_1m.baseline_amount.toLocaleString('ko-KR')}원)`
          : prev_1m.status_note ?? '-',
    },
  ]);

  summarySheet.addRow({ label: '', value: '' });
  summarySheet.addRow({ label: '[이용 목적별 소계]', value: '' }).font = { bold: true };
  const byPurpose = new Map<PurposeTag, { count: number; amount: number }>();
  for (const r of receipts) {
    const cur = byPurpose.get(r.purpose_tag) ?? { count: 0, amount: 0 };
    byPurpose.set(r.purpose_tag, {
      count: cur.count + 1,
      amount: cur.amount + r.total_amount,
    });
  }
  for (const [tag, stat] of byPurpose.entries()) {
    summarySheet.addRow({
      label: `${PURPOSE_TAG_LABELS[tag]} (${stat.count}건)`,
      value: stat.amount,
    });
  }

  // 2. 상세내역 시트
  const detailSheet = workbook.addWorksheet('상세내역');
  detailSheet.columns = [
    { header: '연번', key: 'no', width: 8 },
    { header: '거래일시', key: 'transacted_at', width: 20 },
    { header: '등록자명', key: 'user_name', width: 14 },
    { header: '사내이메일', key: 'user_email', width: 24 },
    { header: '이용목적', key: 'purpose', width: 18 },
    { header: '메뉴요약', key: 'menus', width: 38 },
    { header: '총금액', key: 'total_amount', width: 14 },
    { header: '비고/메모', key: 'memo', width: 28 },
    { header: '대조상태', key: 'reconcile_status', width: 12 },
    { header: '영수증번호', key: 'receipt_no', width: 18 },
    { header: '등록일시', key: 'created_at', width: 20 },
  ];
  detailSheet.getRow(1).font = { bold: true };

  receipts.forEach((r, idx) => {
    const menus =
      r.items.length > 0
        ? r.items.map((i) => `${i.menu_name} x${i.quantity}`).join(', ')
        : '(품목 없음)';
    detailSheet.addRow({
      no: idx + 1,
      transacted_at: formatKstDateTime(r.transacted_at),
      user_name: r.user_name,
      user_email: r.user_email,
      purpose: PURPOSE_TAG_LABELS[r.purpose_tag],
      menus,
      total_amount: r.total_amount,
      memo: r.memo,
      reconcile_status: RECONCILE_STATUS_LABELS[r.reconcile_status],
      receipt_no: r.receipt_no ?? '',
      created_at: formatKstDateTime(r.created_at),
    });
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  const compactMonth = targetMonth.replace('-', '');
  const fileName = `사내카페_이용내역_${sanitizeFileNamePart(deptName)}_${compactMonth}.xlsx`;

  return {
    buffer: Buffer.from(arrayBuffer),
    fileName,
  };
}

export async function generateMonthlyCsvBuffer(
  repo: CafeBillsRepository,
  departmentId: string,
  targetMonth: string
): Promise<{ buffer: Buffer; fileName: string }> {
  const [department, receipts] = await Promise.all([
    repo.getDepartmentById(departmentId),
    repo.listReceipts({ department_id: departmentId, target_month: targetMonth }),
  ]);

  const deptName = department?.name ?? '부서';
  const headers = [
    '연번',
    '거래일시',
    '등록자명',
    '사내이메일',
    '이용목적',
    '메뉴요약',
    '총금액',
    '비고/메모',
    '대조상태',
    '영수증번호',
    '등록일시',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = receipts.map((r, idx) => {
    const menus =
      r.items.length > 0
        ? r.items.map((i) => `${i.menu_name} x${i.quantity}`).join('; ')
        : '(품목 없음)';
    return [
      idx + 1,
      formatKstDateTime(r.transacted_at),
      r.user_name,
      r.user_email,
      PURPOSE_TAG_LABELS[r.purpose_tag],
      menus,
      r.total_amount,
      r.memo,
      RECONCILE_STATUS_LABELS[r.reconcile_status],
      r.receipt_no ?? '',
      formatKstDateTime(r.created_at),
    ]
      .map(escapeCsv)
      .join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const compactMonth = targetMonth.replace('-', '');
  const fileName = `사내카페_이용내역_${sanitizeFileNamePart(deptName)}_${compactMonth}.csv`;

  return {
    buffer: Buffer.from(csvContent, 'utf-8'),
    fileName,
  };
}

export async function generateReceiptsZipBuffer(
  repo: CafeBillsRepository,
  departmentId: string,
  targetMonth: string
): Promise<{ buffer: Buffer; fileName: string; count: number }> {
  const [department, receipts] = await Promise.all([
    repo.getDepartmentById(departmentId),
    repo.listReceipts({ department_id: departmentId, target_month: targetMonth }),
  ]);

  const deptName = department?.name ?? '부서';
  const zip = new JSZip();
  let includedCount = 0;

  for (const r of receipts) {
    if (!r.image_path) continue;
    const imgBuf = await repo.readImageBuffer(r.image_path);
    if (!imgBuf) continue;

    const ext = r.image_path.toLowerCase().endsWith('.svg')
      ? 'svg'
      : r.image_path.toLowerCase().endsWith('.png')
      ? 'png'
      : 'jpg';
    const stamp = formatKstCompactStamp(r.transacted_at);
    const userPart = sanitizeFileNamePart(r.user_name);
    const shortId = r.id.replace(/-/g, '').slice(0, 6);
    const entryName = `${stamp}_${userPart}_${r.total_amount}원_${shortId}.${ext}`;
    zip.file(entryName, imgBuf);
    includedCount += 1;
  }

  if (includedCount === 0) {
    zip.file(
      '안내.txt',
      `${deptName} ${targetMonth}월에는 다운로드 가능한 영수증 이미지가 없습니다.`
    );
  }

  const zipBuf = await zip.generateAsync({ type: 'nodebuffer' });
  const compactMonth = targetMonth.replace('-', '');
  const fileName = `사내카페_영수증원본_${sanitizeFileNamePart(deptName)}_${compactMonth}.zip`;

  return {
    buffer: zipBuf,
    fileName,
    count: includedCount,
  };
}
