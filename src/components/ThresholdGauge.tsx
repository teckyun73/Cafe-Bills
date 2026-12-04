'use client';

import type { BaselineMetric, ThresholdStage } from '@/lib/types';
import { cn, formatKrw } from '@/lib/utils';

const STAGE_STYLES: Record<
  ThresholdStage,
  { bar: string; badge: string; text: string; label: string }
> = {
  NORMAL: {
    bar: 'bg-emerald-500',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    text: 'text-emerald-700',
    label: '정상',
  },
  CAUTION: {
    bar: 'bg-amber-400',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    text: 'text-amber-800',
    label: '30% 도달',
  },
  WARNING: {
    bar: 'bg-orange-500',
    badge: 'bg-orange-50 text-orange-800 border-orange-200',
    text: 'text-orange-700',
    label: '60% 경고',
  },
  CRITICAL: {
    bar: 'bg-red-600',
    badge: 'bg-red-50 text-red-700 border-red-200',
    text: 'text-red-700',
    label: '90% 임계',
  },
};

export function ThresholdGauge({ metric }: { metric: BaselineMetric }) {
  const style = STAGE_STYLES[metric.stage];
  const pctNum = metric.pct ?? 0;
  const clampedWidth = Math.min(100, Math.max(0, pctNum));

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-bold text-stone-900">{metric.label}</h3>
            {metric.is_provisional && (
              <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600">
                잠정({metric.available_months}개월)
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-stone-500">
            기준 금액:{' '}
            <span className="font-semibold text-stone-700 tabular-nums">
              {metric.baseline_amount !== null
                ? formatKrw(metric.baseline_amount)
                : '미설정'}
            </span>
          </p>
        </div>

        <div className="text-right">
          <span
            className={cn(
              'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold',
              style.badge
            )}
          >
            {metric.pct !== null ? `${metric.pct}% · ${style.label}` : '기준 대기'}
          </span>
        </div>
      </div>

      {metric.pct !== null && metric.baseline_amount && metric.baseline_amount > 0 ? (
        <>
          <div className="relative mt-3 h-3.5 w-full overflow-hidden rounded-full bg-stone-100">
            <div
              className={cn('h-full rounded-full transition-all duration-500', style.bar)}
              style={{ width: `${clampedWidth}%` }}
            />
            {/* 30%, 60%, 90% 마커 */}
            {[30, 60, 90].map((mark) => (
              <div
                key={mark}
                className="absolute top-0 bottom-0 w-0.5 bg-white/90"
                style={{ left: `${mark}%` }}
              />
            ))}
          </div>
          <div className="relative mt-1 flex justify-between text-[10px] font-medium text-stone-400">
            <span>0%</span>
            <span className="text-stone-500">30%</span>
            <span className="text-stone-500">60%</span>
            <span className="text-stone-500">90%</span>
            <span>100%</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-stone-500">
              기준 대비 잔여 여유액
            </span>
            <span className={cn('font-bold tabular-nums', style.text)}>
              {formatKrw(metric.remaining_amount)}
            </span>
          </div>
        </>
      ) : (
        <div className="mt-3 rounded-xl bg-stone-50 px-3 py-2.5 text-xs text-stone-600">
          {metric.status_note || '과거 실적 입력 후 진행률이 표시됩니다.'}
        </div>
      )}
    </div>
  );
}
