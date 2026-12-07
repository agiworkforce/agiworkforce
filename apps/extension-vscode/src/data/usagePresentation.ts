import {
  MANAGED_USAGE_BUCKET_ORDER,
  formatUsageResetIn,
  managedUsageBucketLabel,
  usageWorkloadLabel,
  type ManagedUsageBucket,
  type ManagedUsageBucketReading,
} from '@agiworkforce/types';
import type { UsageHistory } from '../protocol/apiResponses';
import { modelDisplayLabel } from '../features/model-picker/modelConstants';
import { tPlural } from '../l10n';

export interface UsageWindowRow {
  bucket: ManagedUsageBucket;
  label: string;
  usage: string;
  reset: string | null;
  usedPercent: number;
}

export interface UsageHistoryRow {
  label: string;
  /** Only credits that bought or given credits paid for; null when the plan covered the usage. */
  credits: string | null;
  requests: string;
}

export interface UsageHistorySummary {
  rangeLabel: string;
  /** Credits that bought or given credits paid for; null when the plan covered all of it. */
  total: string | null;
  totalRequests: string;
  byWorkload: UsageHistoryRow[];
  byModel: UsageHistoryRow[];
  periodCaption: string;
  byPeriod: UsageHistoryRow[];
  unsettled: string | null;
}

const HISTORY_MODEL_LIMIT = 8;
const HISTORY_PERIOD_LIMIT = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A usage window read as the share used, the way every plan meter here states it. */
export function formatUsageUsed(percentRemaining: number): string {
  const usedPercent = Math.min(100, Math.max(0, Math.round(100 - percentRemaining)));
  return `${usedPercent}% used`;
}

/**
 * One row per plan usage window, stated as a percentage used and its reset.
 * A plan's allowance is never shown in credits (owner decision 2026-12-02);
 * only bought and given credits are.
 */
export function usageWindowRows(
  buckets: readonly ManagedUsageBucketReading[],
  nowMs: number = Date.now(),
): UsageWindowRow[] {
  return MANAGED_USAGE_BUCKET_ORDER.flatMap((bucket) => {
    const reading = buckets.find((candidate) => candidate.bucket === bucket);
    if (!reading || !Number.isFinite(reading.percentRemaining)) return [];
    const usedPercent = Math.min(100, Math.max(0, Math.round(100 - reading.percentRemaining)));
    return [
      {
        bucket,
        label: managedUsageBucketLabel(bucket),
        usage: formatUsageUsed(reading.percentRemaining),
        reset: formatUsageResetIn(reading.resetAt ?? null, nowMs),
        usedPercent,
      },
    ];
  });
}

export function formatCreditAmount(credits: number, fractionDigits = 2): string {
  const scale = 10 ** fractionDigits;
  return tPlural('billing.credits', Math.round(credits * scale) / scale);
}

export function formatUnsettledRequests(count: number): string {
  return tPlural('billing.unsettledRequests', count);
}

function historyRow(label: string, requests: number, credits: number): UsageHistoryRow {
  return {
    label,
    credits: credits > 0 ? formatCreditAmount(credits, 1) : null,
    requests: tPlural('usage.requests', requests),
  };
}

const PERIOD_CAPTIONS: Readonly<Record<UsageHistory['granularity'], string>> = {
  day: 'By day',
  week: 'By week',
  month: 'By month',
};

function periodLabel(start: string, granularity: UsageHistory['granularity']): string {
  const date = new Date(start);
  if (granularity === 'month') {
    return date.toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  const day = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return granularity === 'week' ? `Week of ${day}` : day;
}

export function summarizeUsageHistory(history: UsageHistory): UsageHistorySummary {
  const days = Math.max(
    1,
    Math.round((Date.parse(history.to) - Date.parse(history.from)) / DAY_MS),
  );
  const unsettled = history.freshness.unsettledRequests;
  return {
    rangeLabel: tPlural('usage.lastDays', days),
    total: history.totals.credits > 0 ? formatCreditAmount(history.totals.credits, 1) : null,
    totalRequests: tPlural('usage.requests', history.totals.requests),
    byWorkload: history.byWorkload.map((row) =>
      historyRow(row.label ?? usageWorkloadLabel(row.key), row.requests, row.credits),
    ),
    byModel: history.byModel
      .slice(0, HISTORY_MODEL_LIMIT)
      .map((row) => historyRow(row.label ?? modelDisplayLabel(row.key), row.requests, row.credits)),
    periodCaption: PERIOD_CAPTIONS[history.granularity],
    byPeriod: history.periods
      .slice(-HISTORY_PERIOD_LIMIT)
      .reverse()
      .map((row) =>
        historyRow(periodLabel(row.start, history.granularity), row.requests, row.credits),
      ),
    unsettled: unsettled > 0 ? tPlural('usage.unsettledTurns', unsettled) : null,
  };
}
