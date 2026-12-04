import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { evaluateAndTriggerThresholds } from '../alerts';
import { findDuplicateCandidates } from '../duplicates';
import {
  generateMonthlyExcelBuffer,
  generateReceiptsZipBuffer,
} from '../exports';
import { calculateBaselineMetrics } from '../metrics';
import { LocalFileRepository } from '../../store/local-repo';
import { getKstMonth, kstInputToIso, shiftMonth } from '../../utils';

describe('사내 카페 장부 도메인 비즈니스 로직', () => {
  let tmpDir: string;
  let repo: LocalFileRepository;
  const deptId = '11111111-1111-4111-8111-111111111101';
  const adminUserId = '22222222-2222-4222-8222-222222222201';
  const currentMonth = getKstMonth();

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cafe-bills-test-'));
    repo = new LocalFileRepository(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('초기 시드 기준 직전 3개월 평균(500,000원)과 전월 합계(500,000원)를 정확히 산정한다', async () => {
    const total = await repo.getMonthlyReceiptTotal(deptId, currentMonth);
    const { avg_3m, prev_1m } = await calculateBaselineMetrics(
      repo,
      deptId,
      currentMonth,
      total
    );

    expect(avg_3m.baseline_amount).toBe(500000);
    expect(prev_1m.baseline_amount).toBe(500000);
    expect(avg_3m.available_months).toBe(3);
    expect(avg_3m.is_provisional).toBe(false);
    expect(avg_3m.pct).toBeLessThan(30);
  });

  it('콜드스타트: 과거 데이터가 2개월뿐일 때 잠정 평균으로 계산하고 0원 시 0 나눗셈을 방어한다', async () => {
    const futureMonth = shiftMonth(currentMonth, 4);
    await repo.upsertBaseline({
      department_id: deptId,
      target_month: shiftMonth(futureMonth, -1),
      manual_total_amount: 0,
      updated_by: adminUserId,
    });
    await repo.upsertBaseline({
      department_id: deptId,
      target_month: shiftMonth(futureMonth, -2),
      manual_total_amount: 200000,
      updated_by: adminUserId,
    });

    const { avg_3m, prev_1m } = await calculateBaselineMetrics(
      repo,
      deptId,
      futureMonth,
      50000
    );

    expect(prev_1m.baseline_amount).toBe(0);
    expect(prev_1m.pct).toBeNull();
    expect(prev_1m.status_note).toContain('0원');

    expect(avg_3m.baseline_amount).toBe(100000);
    expect(avg_3m.available_months).toBe(2);
    expect(avg_3m.is_provisional).toBe(true);
    expect(avg_3m.pct).toBe(50);
  });

  it('단일 등록으로 25%→65% 동시 돌파 시 30%/60% 모두 alert_events에 기록하고 통합 알림 1건을 생성하며 이후 중복 발송하지 않는다', async () => {
    // 초기 시드 합계 ~132,000원(26.4%) 상태에서 200,000원 추가 -> 332,000원(66.4%)
    await repo.createReceipt({
      department_id: deptId,
      user_id: adminUserId,
      target_month: currentMonth,
      transacted_at: kstInputToIso(`${currentMonth}-04T15:00`),
      total_amount: 200000,
      purpose_tag: 'EXTERNAL_GUEST',
      memo: '전사 워크숍 케이터링',
      receipt_no: 'POS-TEST-9001',
      merchant_name: '사내 라운지 카페',
      image_path: null,
      is_ocr_edited: false,
      items: [
        {
          menu_name: '아메리카노 40잔',
          quantity: 40,
          unit_price: 5000,
          subtotal_amount: 200000,
        },
      ],
    });

    const firstTrigger = await evaluateAndTriggerThresholds(
      repo,
      deptId,
      currentMonth
    );

    // AVG_3M (30, 60) + PREV_1M (30, 60) = 총 4건의 alert_events 생성
    expect(firstTrigger.newly_triggered).toHaveLength(4);
    expect(firstTrigger.notification_title).toContain('60% 도달');
    // 경영혁신실 활성 구성원 5명 모두에게 알림 생성
    expect(firstTrigger.recipients_count).toBe(5);

    const memberNotis = await repo.listNotifications(
      '22222222-2222-4222-8222-222222222202'
    );
    const thresholdNotis = memberNotis.filter((n) => n.alert_event_id !== null);
    expect(thresholdNotis).toHaveLength(1);

    // 동일 월에 추가 평가 실행 시 30/60%는 중복 발송되지 않아야 함
    const secondTrigger = await evaluateAndTriggerThresholds(
      repo,
      deptId,
      currentMonth
    );
    expect(secondTrigger.newly_triggered).toHaveLength(0);
  });

  it('중복 영수증 탐지: 동일 영수증 번호 또는 동일 금액+±5분 이내 거래를 감지한다', async () => {
    const byNo = await findDuplicateCandidates(repo, {
      departmentId: deptId,
      targetMonth: currentMonth,
      totalAmount: 10000,
      transactedAtIso: kstInputToIso(`${currentMonth}-04T12:00`),
      receiptNo: 'POS-2026-1001',
    });
    expect(byNo.length).toBeGreaterThan(0);

    // 시드 4번: 04일 09:15, 금액 27,500원
    const byTimeAndAmount = await findDuplicateCandidates(repo, {
      departmentId: deptId,
      targetMonth: currentMonth,
      totalAmount: 27500,
      transactedAtIso: kstInputToIso(`${currentMonth}-04T09:18`),
      receiptNo: null,
    });
    expect(byTimeAndAmount.length).toBeGreaterThan(0);
  });

  it('월별 XLSX 정산서 및 원본 영수증 ZIP 파일을 정상 생성한다', async () => {
    const excel = await generateMonthlyExcelBuffer(repo, deptId, currentMonth);
    expect(excel.buffer.byteLength).toBeGreaterThan(1000);
    expect(excel.fileName).toContain('경영혁신실');
    expect(excel.fileName.endsWith('.xlsx')).toBe(true);

    const zip = await generateReceiptsZipBuffer(repo, deptId, currentMonth);
    expect(zip.buffer.byteLength).toBeGreaterThan(500);
    expect(zip.count).toBe(4);
    expect(zip.fileName.endsWith('.zip')).toBe(true);
  });

  it('반품 영수증(음수 금액 및 음수 수량) 저장 시 부서 월 누적액에서 정상 차감된다', async () => {
    const beforeTotal = await repo.getMonthlyReceiptTotal(deptId, currentMonth);
    await repo.createReceipt({
      department_id: deptId,
      user_id: adminUserId,
      target_month: currentMonth,
      transacted_at: kstInputToIso(`${currentMonth}-04T14:37`),
      total_amount: -4100,
      purpose_tag: 'PERSONAL',
      memo: '반품영수증 차감 테스트',
      receipt_no: '20261204-01-0107',
      merchant_name: '루멘',
      image_path: null,
      is_ocr_edited: false,
      items: [
        {
          menu_name: '카라멜 마끼아또',
          quantity: -1,
          unit_price: 4100,
          subtotal_amount: -4100,
        },
      ],
    });
    const afterTotal = await repo.getMonthlyReceiptTotal(deptId, currentMonth);
    expect(afterTotal).toBe(beforeTotal - 4100);
  });
});
