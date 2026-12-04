'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FolderArchive,
  Lock,
  PlusCircle,
  Unlock,
} from 'lucide-react';
import { MobileShell } from '@/components/MobileShell';
import {
  RECONCILE_STATUS_LABELS,
  SETTLEMENT_STATUS_LABELS,
  type Department,
  type MonthlySettlement,
  type PublicUser,
  type ReceiptWithDetails,
  type ReconcileStatus,
} from '@/lib/types';
import {
  formatKrw,
  formatKstDateTime,
  formatMonthLabel,
  getKstMonth,
  shiftMonth,
} from '@/lib/utils';

interface SettlementResponse {
  department: Department;
  target_month: string;
  app_total_amount: number;
  cafe_billed_amount: number | null;
  diff_amount: number | null;
  settlement: MonthlySettlement;
  receipts: ReceiptWithDetails[];
}

interface CompanyOverviewDept {
  department: Department;
  receipt_count: number;
  total_amount: number;
  share_pct: number;
  avg_3m_pct: number | null;
  prev_1m_pct: number | null;
  cafe_billed_amount: number | null;
  settlement_status: MonthlySettlement['status'];
}

const NEXT_STATUS: Record<ReconcileStatus, ReconcileStatus> = {
  PENDING: 'MATCHED',
  MATCHED: 'DISCREPANCY',
  DISCREPANCY: 'PENDING',
};

export default function SettlementPage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [month, setMonth] = useState(getKstMonth());
  const [viewTab, setViewTab] = useState<'dept' | 'company'>('dept');
  const [data, setData] = useState<SettlementResponse | null>(null);
  const [billedInput, setBilledInput] = useState('');
  const [companyOverview, setCompanyOverview] = useState<{
    total_company_amount: number;
    total_receipt_count: number;
    departments: CompanyOverviewDept[];
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadSettlement = useCallback(
    async (targetMonth: string) => {
      const meRes = await fetch('/api/auth/me');
      if (meRes.status === 401) {
        router.replace('/login');
        return;
      }
      const meData = await meRes.json();
      const me = meData.user as PublicUser;
      setUser(me);

      const res = await fetch(`/api/settlements?month=${targetMonth}`);
      if (res.ok) {
        const json = (await res.json()) as SettlementResponse;
        setData(json);
        setBilledInput(
          json.cafe_billed_amount !== null ? String(json.cafe_billed_amount) : ''
        );
      }

      if (me.role === 'SUPER_ADMIN') {
        const ovRes = await fetch(`/api/admin/overview?month=${targetMonth}`);
        if (ovRes.ok) {
          setCompanyOverview(await ovRes.json());
        }
      }
    },
    [router]
  );

  useEffect(() => {
    loadSettlement(month);
  }, [month, loadSettlement]);

  if (!user || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-stone-500">
        불러오는 중...
      </div>
    );
  }

  const isAdmin = user.role === 'DEPT_ADMIN' || user.role === 'SUPER_ADMIN';
  const isClosed = data.settlement.status === 'CLOSED';

  async function saveBilledAmount() {
    setSaving(true);
    setMessage(null);
    try {
      const val = billedInput.trim() === '' ? null : Math.max(0, Number(billedInput));
      const res = await fetch(`/api/settlements/${month}/reconcile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cafe_billed_amount: val }),
      });
      if (res.ok) {
        setMessage('카페 청구 총액이 반영되었습니다.');
        await loadSettlement(month);
      } else {
        const err = await res.json();
        setMessage(err.error || '저장 실패');
      }
    } finally {
      setSaving(false);
    }
  }

  async function toggleReceiptStatus(rec: ReceiptWithDetails) {
    if (!isAdmin || isClosed) return;
    const nextStatus = NEXT_STATUS[rec.reconcile_status];
    const res = await fetch(`/api/settlements/${month}/reconcile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        receipt_updates: [{ id: rec.id, reconcile_status: nextStatus }],
      }),
    });
    if (res.ok) {
      await loadSettlement(month);
    }
  }

  async function handleCloseMonth() {
    if (!window.confirm(`${formatMonthLabel(month)} 정산을 마감하시겠습니까? 마감 후에는 영수증 추가·수정이 잠깁니다.`)) {
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/settlements/${month}/close`, {
        method: 'POST',
      });
      if (res.ok) {
        setMessage('월 정산이 마감되었습니다.');
        await loadSettlement(month);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleReopenMonth() {
    const reason = window.prompt('마감 해제 사유를 입력해 주세요 (예: 누락 영수증 1건 추가)');
    if (!reason || reason.trim().length < 2) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/settlements/${month}/reopen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      if (res.ok) {
        setMessage('마감이 해제되었습니다.');
        await loadSettlement(month);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <MobileShell user={user} title="월말 정산">
      <div className="space-y-4">
        {/* 월 선택 */}
        <div className="flex items-center justify-between rounded-2xl border border-stone-200 bg-white px-3 py-2 shadow-sm">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="text-center">
            <p className="text-sm font-extrabold text-stone-900">
              {formatMonthLabel(month)} 정산
            </p>
            <span className="text-[11px] font-semibold text-amber-800">
              {SETTLEMENT_STATUS_LABELS[data.settlement.status]}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        {/* Phase 3: SUPER_ADMIN 전용 전사 통합 탭 */}
        {user.role === 'SUPER_ADMIN' && (
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-stone-200/70 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewTab('dept')}
              className={`rounded-xl py-2 ${
                viewTab === 'dept' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
              }`}
            >
              소속 부서 정산
            </button>
            <button
              type="button"
              onClick={() => setViewTab('company')}
              className={`rounded-xl py-2 ${
                viewTab === 'company' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
              }`}
            >
              전사 비용 배분 (Phase 3)
            </button>
          </div>
        )}

        {viewTab === 'company' && companyOverview ? (
          <div className="space-y-3">
            <div className="rounded-3xl bg-stone-900 p-5 text-white shadow-md">
              <div className="flex items-center gap-1.5 text-xs text-stone-300">
                <Building2 className="h-4 w-4" />
                <span>전사 카페 이용 합계 ({formatMonthLabel(month)})</span>
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums">
                {formatKrw(companyOverview.total_company_amount)}
              </p>
              <p className="mt-0.5 text-xs text-stone-400">
                전체 {companyOverview.total_receipt_count}건 · 부서별 비용 안분 비율 기준
              </p>
            </div>

            <div className="space-y-2">
              {companyOverview.departments.map((d) => (
                <div
                  key={d.department.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-stone-900">
                        {d.department.name}
                      </h3>
                      <p className="text-[11px] text-stone-500">
                        {d.receipt_count}건 · 전사 비중 {d.share_pct}%
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-extrabold text-stone-900 tabular-nums">
                        {formatKrw(d.total_amount)}
                      </p>
                      <span className="text-[10px] font-semibold text-amber-800">
                        {SETTLEMENT_STATUS_LABELS[d.settlement_status]}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {message && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                {message}
              </div>
            )}

            {/* 대조 요약 박스 */}
            <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-stone-50 p-3">
                  <p className="text-[11px] text-stone-500">앱 등록 합계</p>
                  <p className="mt-1 text-base font-extrabold text-stone-900 tabular-nums">
                    {formatKrw(data.app_total_amount)}
                  </p>
                </div>
                <div className="rounded-2xl bg-amber-50/70 p-3">
                  <p className="text-[11px] text-amber-900">차액 (앱 - 청구서)</p>
                  <p
                    className={`mt-1 text-base font-extrabold tabular-nums ${
                      data.diff_amount === null
                        ? 'text-stone-400'
                        : data.diff_amount === 0
                        ? 'text-emerald-700'
                        : 'text-red-600'
                    }`}
                  >
                    {data.diff_amount === null
                      ? '미입력'
                      : data.diff_amount === 0
                      ? '0원 (일치)'
                      : formatKrw(data.diff_amount)}
                  </p>
                </div>
              </div>

              {isAdmin && (
                <div className="mt-3 flex gap-2">
                  <input
                    type="number"
                    disabled={isClosed}
                    value={billedInput}
                    onChange={(e) => setBilledInput(e.target.value)}
                    placeholder="카페 월말 청구서 총액 (원)"
                    className="min-w-0 flex-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-bold tabular-nums disabled:bg-stone-100"
                  />
                  <button
                    type="button"
                    disabled={isClosed || saving}
                    onClick={saveBilledAmount}
                    className="rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40"
                  >
                    청구액 저장
                  </button>
                </div>
              )}
            </div>

            {/* 내보내기 및 마감 액션 (관리자) */}
            {isAdmin ? (
              <div className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                <h3 className="text-xs font-bold text-stone-900">정산 증빙 다운로드 및 마감</h3>
                <div className="grid grid-cols-3 gap-2">
                  <a
                    href={`/api/exports/excel?month=${month}&format=xlsx`}
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-stone-200 bg-stone-50 py-2.5 text-[11px] font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                    엑셀(XLSX)
                  </a>
                  <a
                    href={`/api/exports/excel?month=${month}&format=csv`}
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-stone-200 bg-stone-50 py-2.5 text-[11px] font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <Download className="h-4 w-4 text-stone-700" />
                    CSV
                  </a>
                  <a
                    href={`/api/exports/receipts-zip?month=${month}`}
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-stone-200 bg-stone-50 py-2.5 text-[11px] font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <FolderArchive className="h-4 w-4 text-amber-700" />
                    영수증 ZIP
                  </a>
                </div>

                {!isClosed ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleCloseMonth}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-700 py-3 text-xs font-bold text-white hover:bg-amber-800"
                  >
                    <Lock className="h-4 w-4" />
                    월 정산 마감 (추가/수정 잠금)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleReopenMonth}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-stone-100 py-3 text-xs font-bold text-stone-700"
                  >
                    <Unlock className="h-4 w-4" />
                    정산 마감 해제 (사유 입력)
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-xs text-stone-600">
                건별 대조·마감·엑셀/ZIP 다운로드는 부서 관리자만 수행할 수 있습니다.
              </div>
            )}

            {/* 건별 대조 체크리스트 */}
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-bold text-stone-900">
                  청구서 건별 대조 ({data.receipts.length}건)
                </h3>
                {isAdmin && !isClosed && (
                  <Link
                    href="/scan"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    누락 건 보충 등록
                  </Link>
                )}
              </div>

              {data.receipts.length === 0 ? (
                <p className="py-6 text-center text-xs text-stone-400">
                  해당 월 영수증이 없습니다.
                </p>
              ) : (
                <div className="divide-y divide-stone-100">
                  {data.receipts.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <Link href={`/receipts/${rec.id}`} className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-stone-900">
                          {rec.items[0]?.menu_name || rec.memo || '카페 이용'} ·{' '}
                          {formatKrw(rec.total_amount)}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {rec.user_name} · {formatKstDateTime(rec.transacted_at)}
                        </p>
                      </Link>

                      <button
                        type="button"
                        disabled={!isAdmin || isClosed}
                        onClick={() => toggleReceiptStatus(rec)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                          rec.reconcile_status === 'MATCHED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : rec.reconcile_status === 'DISCREPANCY'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {rec.reconcile_status === 'MATCHED' && (
                          <Check className="h-3 w-3" />
                        )}
                        {RECONCILE_STATUS_LABELS[rec.reconcile_status]}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </MobileShell>
  );
}
