'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
} from 'lucide-react';
import { MobileShell } from '@/components/MobileShell';
import {
  PURPOSE_TAG_LABELS,
  RECONCILE_STATUS_LABELS,
  type PublicUser,
  type PurposeTag,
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

const STATUS_BADGE: Record<ReconcileStatus, string> = {
  PENDING: 'bg-stone-100 text-stone-600',
  MATCHED: 'bg-emerald-50 text-emerald-700',
  DISCREPANCY: 'bg-red-50 text-red-700',
};

export default function ReceiptsPage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [month, setMonth] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('month');
      if (m) return m;
    }
    return getKstMonth();
  });
  const [purpose, setPurpose] = useState<string>('');
  const [reconcileStatus, setReconcileStatus] = useState<string>('');
  const [search, setSearch] = useState('');
  const [receipts, setReceipts] = useState<ReceiptWithDetails[]>([]);
  const [loading, setLoading] = useState(true);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await fetch('/api/auth/me');
      if (meRes.status === 401) {
        router.replace('/login');
        return;
      }
      const meData = await meRes.json();
      setUser(meData.user);

      const qs = new URLSearchParams({ month });
      if (purpose) qs.set('purpose', purpose);
      if (reconcileStatus) qs.set('reconcile_status', reconcileStatus);
      if (search.trim()) qs.set('search', search.trim());

      const res = await fetch(`/api/receipts?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setReceipts(data.receipts || []);
      }
    } finally {
      setLoading(false);
    }
  }, [month, purpose, reconcileStatus, search, router]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-stone-500">
        불러오는 중...
      </div>
    );
  }

  const filteredTotal = receipts.reduce((s, r) => s + r.total_amount, 0);

  return (
    <MobileShell user={user} title="이용 내역">
      <div className="space-y-3">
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
              {formatMonthLabel(month)}
            </p>
            <p className="text-[11px] text-stone-500 tabular-nums">
              {receipts.length}건 · 합계 {formatKrw(filteredTotal)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        {/* 검색 및 필터 */}
        <div className="space-y-2 rounded-2xl border border-stone-200 bg-white p-3 shadow-sm">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="메뉴명, 등록자, 메모, 영수증 번호 검색"
              className="w-full rounded-xl border border-stone-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-amber-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2 text-xs text-stone-700"
            >
              <option value="">전체 이용 목적</option>
              {(Object.keys(PURPOSE_TAG_LABELS) as PurposeTag[]).map((k) => (
                <option key={k} value={k}>
                  {PURPOSE_TAG_LABELS[k]}
                </option>
              ))}
            </select>

            <select
              value={reconcileStatus}
              onChange={(e) => setReconcileStatus(e.target.value)}
              className="rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2 text-xs text-stone-700"
            >
              <option value="">전체 대조 상태</option>
              {(Object.keys(RECONCILE_STATUS_LABELS) as ReconcileStatus[]).map((k) => (
                <option key={k} value={k}>
                  {RECONCILE_STATUS_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 내역 리스트 */}
        {loading ? (
          <div className="space-y-2">
            <div className="h-20 animate-pulse rounded-2xl bg-stone-200/70" />
            <div className="h-20 animate-pulse rounded-2xl bg-stone-200/70" />
          </div>
        ) : receipts.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white px-4 py-12 text-center text-xs text-stone-400">
            조건에 맞는 이용 내역이 없습니다.
          </div>
        ) : (
          <div className="space-y-2">
            {receipts.map((r) => (
              <Link
                key={r.id}
                href={`/receipts/${r.id}`}
                className="block rounded-2xl border border-stone-200 bg-white p-3.5 shadow-sm transition hover:border-amber-300"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-stone-900">
                        {r.items[0]?.menu_name
                          ? r.items.length > 1
                            ? `${r.items[0].menu_name} 외 ${r.items.length - 1}건`
                            : r.items[0].menu_name
                          : r.memo || '카페 이용'}
                      </span>
                      <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        {PURPOSE_TAG_LABELS[r.purpose_tag]}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-stone-500">
                      {r.user_name} · {formatKstDateTime(r.transacted_at)}
                    </p>
                    {r.memo && (
                      <p className="mt-1 truncate text-[11px] text-stone-600">
                        메모: {r.memo}
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    <p className="text-sm font-extrabold text-stone-900 tabular-nums">
                      {formatKrw(r.total_amount)}
                    </p>
                    <span
                      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        STATUS_BADGE[r.reconcile_status]
                      }`}
                    >
                      {RECONCILE_STATUS_LABELS[r.reconcile_status]}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </MobileShell>
  );
}
