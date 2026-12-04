import type { CafeBillsRepository } from '../store/repository';
import {
  PURPOSE_TAG_LABELS,
  type BaselineMetric,
  type DailyCumulativePoint,
  type DepartmentDashboardData,
  type PurposeBreakdown,
  type PurposeTag,
  type ThresholdPct,
  type ThresholdStage,
} from '../types';
import { getDayFromIsoKst, shiftMonth } from '../utils';

export const THRESHOLDS: ThresholdPct[] = [30, 60, 90];

export function resolveStage(pct: number | null): ThresholdStage {
  if (pct === null) return 'NORMAL';
  if (pct >= 90) return 'CRITICAL';
  if (pct >= 60) return 'WARNING';
  if (pct >= 30) return 'CAUTION';
  return 'NORMAL';
}

/**
 * 특정 월의 실사용 총액 조회 (receipts 실집계 우선, 없으면 수동 baseline 폴백)
 */
async function resolveMonthAmount(
  repo: CafeBillsRepository,
  departmentId: string,
  month: string,
  baselineMap: Map<string, number>
): Promise<{ amount: number | null; source: 'ACTUAL' | 'BASELINE' | 'NONE' }> {
  const actual = await repo.getMonthlyReceiptTotal(departmentId, month);
  if (actual > 0) {
    return { amount: actual, source: 'ACTUAL' };
  }
  const manual = baselineMap.get(month);
  if (manual !== undefined) {
    return { amount: manual, source: 'BASELINE' };
  }
  return { amount: null, source: 'NONE' };
}

export async function calculateBaselineMetrics(
  repo: CafeBillsRepository,
  departmentId: string,
  targetMonth: string,
  currentAmount: number
): Promise<{ avg_3m: BaselineMetric; prev_1m: BaselineMetric }> {
  const baselines = await repo.listBaselines(departmentId);
  const baselineMap = new Map(baselines.map((b) => [b.target_month, b.manual_total_amount]));

  const m1 = shiftMonth(targetMonth, -1);
  const m2 = shiftMonth(targetMonth, -2);
  const m3 = shiftMonth(targetMonth, -3);

  const [r1, r2, r3, alertEvents] = await Promise.all([
    resolveMonthAmount(repo, departmentId, m1, baselineMap),
    resolveMonthAmount(repo, departmentId, m2, baselineMap),
    resolveMonthAmount(repo, departmentId, m3, baselineMap),
    repo.listAlertEvents(departmentId, targetMonth),
  ]);

  const triggeredAvg3m = alertEvents
    .filter((e) => e.baseline_type === 'AVG_3M')
    .map((e) => e.threshold_pct);
  const triggeredPrev1m = alertEvents
    .filter((e) => e.baseline_type === 'PREV_1M')
    .map((e) => e.threshold_pct);

  // 1. PREV_1M 계산
  let prev1mMetric: BaselineMetric;
  if (r1.amount === null) {
    prev1mMetric = {
      baseline_type: 'PREV_1M',
      label: '전월 합계 대비',
      baseline_amount: null,
      current_amount: currentAmount,
      pct: null,
      remaining_amount: null,
      stage: 'NORMAL',
      available_months: 0,
      is_provisional: false,
      status_note: '전월 기준 데이터 미입력 (관리자 설정 필요)',
      triggered_thresholds: triggeredPrev1m,
    };
  } else if (r1.amount <= 0) {
    prev1mMetric = {
      baseline_type: 'PREV_1M',
      label: '전월 합계 대비',
      baseline_amount: 0,
      current_amount: currentAmount,
      pct: null,
      remaining_amount: null,
      stage: 'NORMAL',
      available_months: 1,
      is_provisional: false,
      status_note: '전월 이용 실적 없음(0원)',
      triggered_thresholds: triggeredPrev1m,
    };
  } else {
    const pct = Math.round((currentAmount / r1.amount) * 1000) / 10;
    prev1mMetric = {
      baseline_type: 'PREV_1M',
      label: '전월 합계 대비',
      baseline_amount: r1.amount,
      current_amount: currentAmount,
      pct,
      remaining_amount: Math.max(0, r1.amount - currentAmount),
      stage: resolveStage(pct),
      available_months: 1,
      is_provisional: false,
      status_note: null,
      triggered_thresholds: triggeredPrev1m,
    };
  }

  // 2. AVG_3M 계산 (콜드스타트 가용 월 처리)
  const availableValues = [r1, r2, r3]
    .map((r) => r.amount)
    .filter((v): v is number => v !== null);

  let avg3mMetric: BaselineMetric;
  if (availableValues.length === 0) {
    avg3mMetric = {
      baseline_type: 'AVG_3M',
      label: '직전 3개월 평균 대비',
      baseline_amount: null,
      current_amount: currentAmount,
      pct: null,
      remaining_amount: null,
      stage: 'NORMAL',
      available_months: 0,
      is_provisional: false,
      status_note: '기준 데이터 설정 필요 (과거 3개월 실적 미입력)',
      triggered_thresholds: triggeredAvg3m,
    };
  } else {
    const avgAmount = Math.round(
      availableValues.reduce((sum, v) => sum + v, 0) / availableValues.length
    );
    const isProvisional = availableValues.length < 3;
    if (avgAmount <= 0) {
      avg3mMetric = {
        baseline_type: 'AVG_3M',
        label: '직전 3개월 평균 대비',
        baseline_amount: 0,
        current_amount: currentAmount,
        pct: null,
        remaining_amount: null,
        stage: 'NORMAL',
        available_months: availableValues.length,
        is_provisional: isProvisional,
        status_note: '과거 이용 실적 없음(0원)',
        triggered_thresholds: triggeredAvg3m,
      };
    } else {
      const pct = Math.round((currentAmount / avgAmount) * 1000) / 10;
      avg3mMetric = {
        baseline_type: 'AVG_3M',
        label: '직전 3개월 평균 대비',
        baseline_amount: avgAmount,
        current_amount: currentAmount,
        pct,
        remaining_amount: Math.max(0, avgAmount - currentAmount),
        stage: resolveStage(pct),
        available_months: availableValues.length,
        is_provisional: isProvisional,
        status_note: isProvisional ? `가용 ${availableValues.length}개월 기준(잠정)` : null,
        triggered_thresholds: triggeredAvg3m,
      };
    }
  }

  return { avg_3m: avg3mMetric, prev_1m: prev1mMetric };
}

export async function getDepartmentMonthDashboard(
  repo: CafeBillsRepository,
  departmentId: string,
  targetMonth: string,
  userId: string
): Promise<DepartmentDashboardData | null> {
  const department = await repo.getDepartmentById(departmentId);
  if (!department) return null;

  const [receipts, settlement, unreadNotifications] = await Promise.all([
    repo.listReceipts({ department_id: departmentId, target_month: targetMonth }),
    repo.getSettlement(departmentId, targetMonth),
    repo.countUnreadNotifications(userId),
  ]);

  const totalAmount = receipts.reduce((sum, r) => sum + r.total_amount, 0);
  const { avg_3m, prev_1m } = await calculateBaselineMetrics(
    repo,
    departmentId,
    targetMonth,
    totalAmount
  );

  // Purpose breakdown
  const purposeMap = new Map<PurposeTag, { amount: number; count: number }>();
  for (const r of receipts) {
    const prev = purposeMap.get(r.purpose_tag) ?? { amount: 0, count: 0 };
    purposeMap.set(r.purpose_tag, {
      amount: prev.amount + r.total_amount,
      count: prev.count + 1,
    });
  }

  const purposeBreakdown: PurposeBreakdown[] = Array.from(purposeMap.entries())
    .map(([tag, stat]) => ({
      purpose_tag: tag,
      label: PURPOSE_TAG_LABELS[tag],
      amount: stat.amount,
      count: stat.count,
      pct: totalAmount > 0 ? Math.round((stat.amount / totalAmount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Daily series
  const [yStr, mStr] = targetMonth.split('-');
  const daysInMonth = new Date(Number(yStr), Number(mStr), 0).getDate();
  const dailyTotals = new Map<number, number>();
  for (const r of receipts) {
    const day = getDayFromIsoKst(r.transacted_at);
    dailyTotals.set(day, (dailyTotals.get(day) ?? 0) + r.total_amount);
  }

  let cumulative = 0;
  const dailySeries: DailyCumulativePoint[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dailyAmt = dailyTotals.get(d) ?? 0;
    cumulative += dailyAmt;
    dailySeries.push({
      day: d,
      date: `${targetMonth}-${String(d).padStart(2, '0')}`,
      daily_amount: dailyAmt,
      cumulative_amount: cumulative,
    });
  }

  return {
    department,
    target_month: targetMonth,
    total_amount: totalAmount,
    receipt_count: receipts.length,
    settlement,
    avg_3m,
    prev_1m,
    purpose_breakdown: purposeBreakdown,
    daily_series: dailySeries,
    recent_receipts: receipts.slice(0, 5),
    unread_notifications: unreadNotifications,
  };
}
