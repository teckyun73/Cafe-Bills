'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Lock,
  TrendingUp,
} from 'lucide-react';
import { MobileShell } from '@/components/MobileShell';
import { ThresholdGauge } from '@/components/ThresholdGauge';
import {
  PURPOSE_TAG_LABELS,
  SETTLEMENT_STATUS_LABELS,
  type DepartmentDashboardData,
  type PublicUser,
} from '@/lib/types';
import {
  formatKrw,
  formatKstDateTime,
  formatMonthLabel,
  getKstMonth,
  shiftMonth,
} from '@/lib/utils';

export default function HomePage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [month, setMonth] = useState<string>(getKstMonth());
  const [dashboard, setDashboard] = useState<DepartmentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(
    async (targetMonth: string) => {
      setLoading(true);
      try {
        const meRes = await fetch('/api/auth/me');
        if (meRes.status === 401) {
          router.replace('/login');
          return;
        }
        const meData = await meRes.json();
        setUser(meData.user);

        const dashRes = await fetch(`/api/dashboard?month=${targetMonth}`);
        if (dashRes.ok) {
          const dashData = await dashRes.json();
          setDashboard(dashData.dashboard);
        }
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  useEffect(() => {
    loadData(month);
  }, [month, loadData]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-stone-500">
        불러오는 중...
      </div>
    );
  }

  const settlementStatus = dashboard?.settlement?.status ?? 'OPEN';
  const maxDailyCumulative = Math.max(
    1,
    ...(dashboard?.daily_series.map((d) => d.cumulative_amount) ?? [1])
  );

  return (
    <MobileShell
      user={user}
      unreadCount={dashboard?.unread_notifications ?? 0}
    >
      {/* 월 선택 바 */}
      <div className="mb-4 flex items-center justify-between rounded-2xl border border-stone-200 bg-white px-3 py-2 shadow-sm">
        <button
          type="button"
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
          aria-label="이전 월"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="text-center">
          <p className="text-sm font-extrabold text-stone-900">
            {formatMonthLabel(month)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
          aria-label="다음 월"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {loading && !dashboard ? (
        <div className="space-y-3">
          <div className="h-32 animate-pulse rounded-3xl bg-stone-200/70" />
          <div className="h-32 animate-pulse rounded-2xl bg-stone-200/70" />
          <div className="h-32 animate-pulse rounded-2xl bg-stone-200/70" />
        </div>
      ) : dashboard ? (
        <div className="space-y-4">
          {/* 당월 누적 요약 카드 */}
          <section className="rounded-3xl bg-gradient-to-br from-stone-900 to-stone-800 p-5 text-white shadow-md">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-stone-300">
                {dashboard.department.name} 누적 이용액
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                {settlementStatus === 'CLOSED' && <Lock className="h-3 w-3" />}
                {SETTLEMENT_STATUS_LABELS[settlementStatus]}
              </span>
            </div>

            <div className="mt-2 flex items-baseline justify-between">
              <p className="text-3xl font-extrabold tracking-tight tabular-nums">
                {formatKrw(dashboard.total_amount)}
              </p>
              <span className="text-xs text-stone-300">
                총 {dashboard.receipt_count}건
              </span>
            </div>

            <div className="mt-4 flex gap-2">
              <Link
                href="/scan"
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2.5 text-xs font-bold text-white transition hover:bg-amber-500"
              >
                <Camera className="h-4 w-4" />
                영수증 촬영 등록
              </Link>
              <Link
                href={`/receipts?month=${month}`}
                className="flex items-center justify-center rounded-xl bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                전체 내역
              </Link>
            </div>
          </section>

          {/* 3개월 평균 & 전월 합계 이중 게이지 */}
          <section className="space-y-3">
            <ThresholdGauge metric={dashboard.avg_3m} />
            <ThresholdGauge metric={dashboard.prev_1m} />
          </section>

          {/* 이용 목적별 요약 */}
          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">이용 목적별 비중</h3>
              <span className="text-[11px] text-stone-400">당월 기준</span>
            </div>

            {dashboard.purpose_breakdown.length === 0 ? (
              <p className="py-3 text-center text-xs text-stone-400">
                이번 달 등록된 내역이 없습니다.
              </p>
            ) : (
              <div className="space-y-2.5">
                {dashboard.purpose_breakdown.map((p) => (
                  <div key={p.purpose_tag}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-semibold text-stone-700">
                        {p.label} ({p.count}건)
                      </span>
                      <span className="font-bold text-stone-900 tabular-nums">
                        {formatKrw(p.amount)} · {p.pct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full bg-amber-600"
                        style={{ width: `${Math.min(100, p.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 일별 누적 추이 미니 차트 */}
          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-amber-700" />
                <h3 className="text-sm font-bold text-stone-900">일별 누적 추이</h3>
              </div>
              <span className="text-[11px] text-stone-400">1일 ~ 말일</span>
            </div>

            <div className="mt-2 flex h-24 items-end gap-0.5 border-b border-stone-200 pt-2">
              {dashboard.daily_series.map((pt) => {
                const hPct =
                  dashboard.total_amount > 0
                    ? Math.max(4, Math.round((pt.cumulative_amount / maxDailyCumulative) * 100))
                    : 4;
                return (
                  <div
                    key={pt.day}
                    title={`${pt.date}: 누적 ${formatKrw(pt.cumulative_amount)} (당일 ${formatKrw(pt.daily_amount)})`}
                    className="flex-1 rounded-t bg-amber-600/80 transition-all hover:bg-amber-700"
                    style={{ height: `${pt.cumulative_amount > 0 ? hPct : 2}%` }}
                  />
                );
              })}
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-stone-400">
              <span>1일</span>
              <span>15일</span>
              <span>{dashboard.daily_series.length}일</span>
            </div>
          </section>

          {/* 최근 등록 영수증 5건 */}
          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">최근 등록 내역</h3>
              <Link
                href={`/receipts?month=${month}`}
                className="text-xs font-semibold text-amber-700"
              >
                더보기
              </Link>
            </div>

            {dashboard.recent_receipts.length === 0 ? (
              <p className="py-4 text-center text-xs text-stone-400">
                등록된 영수증이 없습니다.
              </p>
            ) : (
              <div className="divide-y divide-stone-100">
                {dashboard.recent_receipts.map((rec) => (
                  <Link
                    key={rec.id}
                    href={`/receipts/${rec.id}`}
                    className="flex items-center justify-between py-2.5 transition hover:bg-stone-50"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-stone-900">
                          {rec.items[0]?.menu_name
                            ? rec.items.length > 1
                              ? `${rec.items[0].menu_name} 외 ${rec.items.length - 1}건`
                              : rec.items[0].menu_name
                            : rec.memo || '카페 이용'}
                        </span>
                        <span className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600">
                          {PURPOSE_TAG_LABELS[rec.purpose_tag]}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-stone-500">
                        {rec.user_name} · {formatKstDateTime(rec.transacted_at)}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-extrabold text-stone-900 tabular-nums">
                      {formatKrw(rec.total_amount)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </MobileShell>
  );
}
