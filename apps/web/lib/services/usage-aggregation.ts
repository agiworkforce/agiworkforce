import 'server-only';

import { creditsFromMicrousd, microusdFromCredits } from '@agiworkforce/types';

/**
 * The one definition of what "usage" means when it is read back.
 *
 * A workspace administrator and the person who spent the money must be shown
 * the same number for the same turn, so both readers group the same rows of
 * `managed_usage_requests` by the same predicates and sum the same columns.
 * Two copies of these fragments would let one surface count a released turn
 * the other excluded.
 *
 * Cost is summed from `actual_cost_microusd`, the exact charge recorded when
 * the turn settled, and reported in credits. Nothing here multiplies a stored
 * quantity by a live rate, so a later price change cannot move a figure
 * already reported.
 */

/**
 * Only settled turns count.
 *
 * A reservation that was declined, released, or is still in flight has not cost
 * anything, and including it would inflate the number budgeted against.
 * `outcome_unknown` is excluded for the same reason: it is unresolved, not
 * spent.
 */
export const SETTLED = `status = 'completed'`;

/**
 * In flight or unresolved, so the settled totals can still grow. Not
 * `released` or `declined`: those turns are over and will never cost anything.
 */
export const UNSETTLED = `status = any (array['reserving', 'reserved', 'provider_started', 'outcome_unknown'])`;

export const SEARCH_QUOTA_FEATURE = 'search';
export const SANDBOX_COMPUTE_QUOTA_FEATURE = 'sandbox_compute';

/**
 * Token counts live in the `usage` jsonb rather than in columns. Coalesced to
 * zero so a provider that reported no usage lowers nothing but the token count,
 * its cost still counts.
 *
 * Settlement writes them camelCase (`inputTokens`, `outputTokens`; the free
 * trial path writes `promptTokens`, `completionTokens`), so those are read
 * first. The snake_case spellings are older rows and provider-shaped payloads.
 * Reading only the snake_case keys reported zero tokens for every settled turn.
 */
export const TOKENS = `
  coalesce((usage->>'inputTokens')::numeric, (usage->>'input_tokens')::numeric, (usage->>'promptTokens')::numeric, (usage->>'prompt_tokens')::numeric, 0)`;
export const OUT_TOKENS = `
  coalesce((usage->>'outputTokens')::numeric, (usage->>'output_tokens')::numeric, (usage->>'completionTokens')::numeric, (usage->>'completion_tokens')::numeric, 0)`;

export const COST_MICROUSD = `sum(coalesce(actual_cost_microusd, 0))::bigint`;

/**
 * The `usage.type` of calls a chat makes on its own beside a message the person
 * sent. Their cost and tokens are in every sum; they are no request the person made.
 */
export const OWN_WORK_TYPES = [
  'conversation_title',
  'follow_up_suggestions',
  'memory_extraction',
  'context_compaction',
] as const;

export const OWN_WORK_LIST = `array[${OWN_WORK_TYPES.map((type) => `'${type}'`).join(', ')}]`;

/**
 * A request the caller sent. The product's own calls beside it, and a search or a
 * sandbox it starts, are booked as rows of their own: their cost counts, but they are
 * not another request.
 */
export const IS_REQUEST = `coalesce(usage->>'type', '') <> all (${OWN_WORK_LIST}) and coalesce(usage->>'quotaFeature', '') <> all (array['${SEARCH_QUOTA_FEATURE}', '${SANDBOX_COMPUTE_QUOTA_FEATURE}'])`;
export const REQUESTS = `count(*) filter (where ${IS_REQUEST})::int as requests`;

/** A row left with neither came from the product's own calls, at no cost to anyone. */
export function holdsUsage(row: { requests: number; credits: number }): boolean {
  return row.requests > 0 || row.credits > 0;
}

/** A group-by that returns more rows than this is a report nobody reads. */
export const BREAKDOWN_LIMIT = 50;

export interface AggregateRow {
  key: string | null;
  requests: string | number | null;
  input_tokens: string | number | null;
  output_tokens: string | number | null;
  cost_microusd: string | number | null;
}

export interface DayRow {
  day: string;
  requests: string | number | null;
  cost_microusd: string | number | null;
}

export interface FreshnessRow {
  latest_activity_at: string | Date | null;
  unsettled_requests: string | number | null;
}

export interface UsageTotals {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  credits: number;
}

export interface UsageBreakdownRow {
  key: string;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  credits: number;
}

export interface UsageBreakdownOmitted {
  requests: number;
  credits: number;
}

export interface UsageDayRow {
  /** UTC calendar date of the bucket, `YYYY-MM-DD`. */
  day: string;
  requests: number;
  credits: number;
}

/**
 * Why a total can still move. `asOf` is when this answer was computed,
 * `latestActivityAt` is the newest turn it could see, and `unsettledRequests`
 * is the count of turns inside the window that have not settled yet, which is
 * the only reason a figure read today can be larger tomorrow.
 */
export interface UsageFreshness {
  asOf: string;
  latestActivityAt: string | null;
  unsettledRequests: number;
}

/** The driver returns bigint and numeric columns as strings. */
export function num(value: string | number | null | undefined): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number.parseFloat(value) || 0;
  return 0;
}

export function toIsoOrNull(value: string | Date | null): string | null {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function toRow(row: AggregateRow): UsageBreakdownRow {
  return {
    key: row.key ?? 'unknown',
    requests: num(row.requests),
    inputTokens: num(row.input_tokens),
    outputTokens: num(row.output_tokens),
    credits: creditsFromMicrousd(num(row.cost_microusd)),
  };
}

export function toOmitted(
  totals: UsageTotals,
  rows: readonly UsageBreakdownRow[],
): UsageBreakdownOmitted {
  if (rows.length < BREAKDOWN_LIMIT) return { requests: 0, credits: 0 };
  const shownRequests = rows.reduce((sum, row) => sum + row.requests, 0);
  const shownMicrousd = rows.reduce(
    (sum, row) => sum + Math.round(microusdFromCredits(row.credits)),
    0,
  );
  const omittedMicrousd = Math.round(microusdFromCredits(totals.credits)) - shownMicrousd;
  return {
    requests: Math.max(0, totals.requests - shownRequests),
    credits: creditsFromMicrousd(Math.max(0, omittedMicrousd)),
  };
}

export function toTotals(row: AggregateRow | undefined): UsageTotals {
  const totals = row ? toRow(row) : null;
  return {
    requests: totals?.requests ?? 0,
    inputTokens: totals?.inputTokens ?? 0,
    outputTokens: totals?.outputTokens ?? 0,
    credits: totals?.credits ?? 0,
  };
}

export function toDays(rows: readonly DayRow[]): UsageDayRow[] {
  return rows.map((row) => ({
    day: row.day,
    requests: num(row.requests),
    credits: creditsFromMicrousd(num(row.cost_microusd)),
  }));
}

export function toFreshness(row: FreshnessRow | undefined): UsageFreshness {
  return {
    asOf: new Date().toISOString(),
    latestActivityAt: toIsoOrNull(row?.latest_activity_at ?? null),
    unsettledRequests: num(row?.unsettled_requests),
  };
}

/** A window longer than this makes the group-by scan unbounded in practice. */
export const USAGE_MAX_WINDOW_DAYS = 366;
export const USAGE_DEFAULT_WINDOW_DAYS = 30;

/**
 * Clamps a requested window.
 *
 * An open-ended range would let one caller request a group-by over every row
 * they have ever produced, on the same connection that serves live turns.
 */
export function resolveUsageWindow(
  fromParam: string | null,
  toParam: string | null,
  now: Date = new Date(),
): { from: string; to: string } {
  const to = toParam ? new Date(toParam) : now;
  const safeTo = Number.isNaN(to.getTime()) ? now : to;

  const requestedFrom = fromParam ? new Date(fromParam) : null;
  const defaultFrom = new Date(safeTo.getTime() - USAGE_DEFAULT_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const from =
    requestedFrom && !Number.isNaN(requestedFrom.getTime()) ? requestedFrom : defaultFrom;

  const earliest = new Date(safeTo.getTime() - USAGE_MAX_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const clampedFrom = from < earliest ? earliest : from;

  return {
    from: (clampedFrom > safeTo ? safeTo : clampedFrom).toISOString(),
    to: safeTo.toISOString(),
  };
}
