import type { CafeBillsRepository } from '../store/repository';
import type { AlertEvent, BaselineMetric, ThresholdPct } from '../types';
import { formatKrw } from '../utils';
import { calculateBaselineMetrics, THRESHOLDS } from './metrics';
import { sendWebPushToUsers } from './push';

export interface ThresholdTriggerSummary {
  newly_triggered: AlertEvent[];
  notification_title: string | null;
  notification_body: string | null;
  recipients_count: number;
}

export async function evaluateAndTriggerThresholds(
  repo: CafeBillsRepository,
  departmentId: string,
  targetMonth: string
): Promise<ThresholdTriggerSummary> {
  const department = await repo.getDepartmentById(departmentId);
  if (!department) {
    return {
      newly_triggered: [],
      notification_title: null,
      notification_body: null,
      recipients_count: 0,
    };
  }

  const currentAmount = await repo.getMonthlyReceiptTotal(departmentId, targetMonth);
  const { avg_3m, prev_1m } = await calculateBaselineMetrics(
    repo,
    departmentId,
    targetMonth,
    currentAmount
  );

  const metrics: BaselineMetric[] = [avg_3m, prev_1m];
  const newlyTriggered: AlertEvent[] = [];
  const highestByBaseline = new Map<
    'AVG_3M' | 'PREV_1M',
    {
      metric: BaselineMetric;
      highestThreshold: ThresholdPct;
      allCrossed: ThresholdPct[];
      eventId: string;
    }
  >();

  for (const metric of metrics) {
    if (
      metric.baseline_amount === null ||
      metric.baseline_amount <= 0 ||
      metric.pct === null
    ) {
      continue;
    }

    const crossedThisCheck: Array<{ pct: ThresholdPct; event: AlertEvent }> = [];
    for (const threshold of THRESHOLDS) {
      if (metric.pct >= threshold) {
        const { created, event } = await repo.createAlertEventIfAbsent({
          department_id: departmentId,
          target_month: targetMonth,
          baseline_type: metric.baseline_type,
          threshold_pct: threshold,
          baseline_amount: metric.baseline_amount,
          current_amount: currentAmount,
        });
        if (created) {
          newlyTriggered.push(event);
          crossedThisCheck.push({ pct: threshold, event });
        }
      }
    }

    if (crossedThisCheck.length > 0) {
      const sorted = crossedThisCheck.sort((a, b) => b.pct - a.pct);
      highestByBaseline.set(metric.baseline_type, {
        metric,
        highestThreshold: sorted[0].pct,
        allCrossed: sorted.map((s) => s.pct).sort((a, b) => a - b),
        eventId: sorted[0].event.id,
      });
    }
  }

  if (newlyTriggered.length === 0) {
    return {
      newly_triggered: [],
      notification_title: null,
      notification_body: null,
      recipients_count: 0,
    };
  }

  // 한 번의 등록으로 여러 기준/단계가 동시 돌파된 경우 1건의 통합 알림으로 발송
  const entries = Array.from(highestByBaseline.values());
  let title = '';
  let body = '';
  let primaryEventId: string | null = entries[0]?.eventId ?? null;

  if (entries.length === 1) {
    const entry = entries[0];
    const baseName = entry.metric.baseline_type === 'AVG_3M' ? '3개월 평균' : '전월 합계';
    const passedNote =
      entry.allCrossed.length > 1
        ? ` (${entry.allCrossed.slice(0, -1).map((p) => `${p}%`).join(', ')} 구간 함께 통과)`
        : '';
    title = `[${department.name}] 사내 카페 ${baseName} 대비 ${entry.highestThreshold}% 도달`;
    body = `현재 누적 ${formatKrw(currentAmount)} (${baseName} ${formatKrw(
      entry.metric.baseline_amount
    )}의 ${entry.metric.pct}%). 잔여 ${formatKrw(entry.metric.remaining_amount)}입니다.${passedNote}`;
  } else {
    const avgEntry = highestByBaseline.get('AVG_3M')!;
    const prevEntry = highestByBaseline.get('PREV_1M')!;
    const maxLevel = Math.max(avgEntry.highestThreshold, prevEntry.highestThreshold);
    title = `[${department.name}] 사내 카페 이용액 주요 기준 ${maxLevel}% 도달`;
    body = `현재 누적 ${formatKrw(currentAmount)} — 3개월 평균 대비 ${avgEntry.metric.pct}%(${avgEntry.highestThreshold}% 돌파), 전월 대비 ${prevEntry.metric.pct}%(${prevEntry.highestThreshold}% 돌파).`;
    primaryEventId =
      avgEntry.highestThreshold >= prevEntry.highestThreshold
        ? avgEntry.eventId
        : prevEntry.eventId;
  }

  const deptUsers = await repo.listUsersByDepartment(departmentId);
  const recipientIds = deptUsers.map((u) => u.id);

  if (recipientIds.length > 0) {
    await repo.createNotifications(
      recipientIds.map((uid) => ({
        user_id: uid,
        alert_event_id: primaryEventId,
        title,
        body,
        link_url: `/?month=${targetMonth}`,
      }))
    );

    await sendWebPushToUsers(repo, recipientIds, {
      title,
      body,
      url: `/?month=${targetMonth}`,
    });
  }

  return {
    newly_triggered: newlyTriggered,
    notification_title: title,
    notification_body: body,
    recipients_count: recipientIds.length,
  };
}
