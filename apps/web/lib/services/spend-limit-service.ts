import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { creditsFromMicrousd, microusdFromCredits } from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  announceSpendCeilingCrossings,
  dispatchSpendAlertIfDue,
} from '@/lib/services/spend-alert-service';

export type SpendEnforcement = 'off' | 'notify' | 'block';

export interface SpendLimit {
  organizationId: string;
  /** In the ledger's unit: a credit is half a cent, so whole cents could not hold an odd cap. */
  monthlyCapMicrousd: number;
  enforcement: SpendEnforcement;
  alertThresholdPct: number;
  updatedByUserId: string | null;
  updatedAt: string;
}

export type OrganizationBillingState =
  'not_invoiced' | 'activation_pending' | 'active' | 'invoice_overdue' | 'suspended';

export interface SpendCeiling {
  /** The least of every limit that binds the organization this month (0436), in credits. */
  ceilingCredits: number;
  /** Which limit that is: contract, default, activation, customer_limit, workspace_policy, or why spend is suspended. */
  source: string | null;
  billingState: OrganizationBillingState;
  usedPct: number | null;
}

export interface SpendState {
  configured: boolean;
  monthlyCapCredits: number | null;
  enforcement: SpendEnforcement;
  alertThresholdPct: number;
  /** Finished requests' charges plus what every member's in-flight requests hold, this calendar month. */
  spentCredits: number;
  /** null when uncapped, so a caller cannot divide by a cap that is not there. */
  usedPct: number | null;
  overCap: boolean;
  overThreshold: boolean;
  /** The ceiling reservations are admitted against, or null when nothing bounds the organization. */
  ceiling: SpendCeiling | null;
}

export type SpendDecisionCode =
  'allowed' | 'ungoverned' | 'over_cap' | 'billing_restricted' | 'unavailable';

export interface SpendDecision {
  allowed: boolean;
  code: SpendDecisionCode;
  reason: string;
  state: SpendState | null;
}

const UNGOVERNED: SpendDecision = {
  allowed: true,
  code: 'ungoverned',
  reason: 'No workspace spend limit applies to this request.',
  state: null,
};

/**
 * How long an admitting spend decision is reused before the sum is recomputed.
 *
 * Only this early answer is cached. The reservation (0436) checks the ceiling
 * exactly, under the organization lock, on every reservation and provider
 * step, so a cached admit can never let spend pass the ceiling; it can only
 * delay the friendlier refusal by one window. A refusal is never cached.
 */
export const SPEND_CACHE_TTL_MS = 60_000;

interface CacheEntry {
  expiresAt: number;
  decision: SpendDecision;
}

const cache = new Map<string, CacheEntry>();

/** Test seam. Production never calls this. */
export function __clearSpendCacheForTests(): void {
  cache.clear();
}

interface LimitAndSpendRow {
  monthly_cap_microusd: string | number | null;
  enforcement: SpendEnforcement | null;
  alert_threshold_pct: number | null;
  spent_microusd: string | number | null;
  governed: boolean | null;
  billing_state: OrganizationBillingState | null;
  ceiling_microusd: string | number | null;
  ceiling_source: string | null;
}

function toNumber(value: string | number | null | undefined): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number.parseFloat(value) || 0;
  return 0;
}

/**
 * Reads the customer's limit, the organization's ceiling and the month's spend
 * in ONE round trip.
 *
 * Spend is what the reservation hook (0436) admits against: finished requests'
 * charges plus every member's in-flight holds, counted by the organization that
 * funds each request rather than the workspace it selected. A separate limit
 * read followed by a sum would double the latency this adds to every governed
 * turn, and the two could disagree if a write landed between them.
 *
 * The sums cover every member, so they are read through the privileged adapter:
 * a caller-scoped adapter only sees that caller's own rows and would report, and
 * cache for everyone, an undercounted total. Callers authorize the organization
 * before asking.
 */
export async function readSpendState(
  organizationId: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<SpendState> {
  const [row] = await db.query<LimitAndSpendRow>(
    `select coalesce(l.monthly_cap_microusd, l.monthly_cap_cents::bigint * 10000) as monthly_cap_microusd,
            l.enforcement,
            l.alert_threshold_pct,
            spend.settled_microusd + spend.held_microusd as spent_microusd,
            ceiling.governed,
            ceiling.billing_state,
            ceiling.ceiling_microusd,
            ceiling.ceiling_source
       from public.organization_month_spend_microusd($1::uuid) spend
       cross join public.organization_spend_ceiling_microusd($1::uuid) ceiling
       left join public.organization_spend_limits l on l.organization_id = $1::uuid`,
    [organizationId],
  );
  if (!row || row.governed === null || row.spent_microusd === null) {
    throw new Error(`organization spend state returned no row for ${organizationId}`);
  }

  const spent = toNumber(row.spent_microusd);
  const ceiling = readCeiling(row, spent);

  if (row.monthly_cap_microusd === null) {
    return {
      configured: false,
      monthlyCapCredits: null,
      enforcement: 'off',
      alertThresholdPct: 80,
      spentCredits: creditsFromMicrousd(spent),
      usedPct: null,
      overCap: false,
      overThreshold: false,
      ceiling,
    };
  }

  const cap = toNumber(row.monthly_cap_microusd);
  const capCredits = creditsFromMicrousd(cap);
  const threshold = row.alert_threshold_pct ?? 80;

  return {
    configured: true,
    monthlyCapCredits: capCredits,
    enforcement: row.enforcement ?? 'off',
    alertThresholdPct: threshold,
    spentCredits: creditsFromMicrousd(spent),
    usedPct: Math.round((spent / cap) * 100),
    overCap: spent >= cap,
    overThreshold: spent >= (cap * threshold) / 100,
    ceiling,
  };
}

function readCeiling(row: LimitAndSpendRow, spent: number): SpendCeiling | null {
  if (!row.governed || row.ceiling_microusd === null || row.billing_state === null) return null;
  const ceiling = toNumber(row.ceiling_microusd);
  return {
    ceilingCredits: creditsFromMicrousd(ceiling),
    source: row.ceiling_source,
    billingState: row.billing_state,
    usedPct: ceiling > 0 ? Math.round((spent / ceiling) * 100) : null,
  };
}

const SPEND_UNAVAILABLE: SpendDecision = {
  allowed: false,
  code: 'unavailable',
  reason:
    'Workspace spending could not be checked, so no model request was sent. Try again shortly.',
  state: null,
};

function decide(state: SpendState): SpendDecision {
  if (state.ceiling?.billingState === 'suspended') {
    return {
      allowed: false,
      code: 'billing_restricted',
      reason:
        "This workspace's managed usage is paused because of its billing status. Chats, files and settings stay available; a workspace owner can contact support to restore it.",
      state,
    };
  }
  if (state.configured && state.enforcement === 'block' && state.overCap) {
    return {
      allowed: false,
      code: 'over_cap',
      reason:
        'This workspace has reached its monthly spend limit. An owner or admin can raise it, or wait until the limit resets at the start of next month.',
      state,
    };
  }
  if (state.ceiling && state.spentCredits >= state.ceiling.ceilingCredits) {
    return {
      allowed: false,
      code: 'over_cap',
      reason:
        'This workspace has reached its spending limit for this month. A workspace owner can contact support to raise it, or it resets at the start of next month.',
      state,
    };
  }
  return {
    allowed: true,
    code: state.configured || state.ceiling ? 'allowed' : 'ungoverned',
    reason: 'Within the workspace spend limit.',
    state,
  };
}

/**
 * Decides whether a managed turn may run against the workspace budget, before
 * any model is chosen.
 *
 * The binding check is the reservation itself: 0436 admits every reservation
 * and provider step under an organization lock against the ceiling, counting
 * holds and spend. This earlier answer turns away a turn that cannot be
 * admitted anyway, with a reason a person can act on. `notify` and `off`
 * customer limits never refuse; a suspended organization and one at its
 * ceiling are refused.
 *
 * When the state cannot be read the turn is refused. A turn that cannot be
 * shown to be within budget must not start spending; the reservation would
 * fail on the same database anyway.
 */
export async function evaluateSpendLimit(
  organizationId: string | null,
  options: { now?: number; db?: DatabaseAdapter } = {},
): Promise<SpendDecision> {
  if (!organizationId) return UNGOVERNED;

  const now = options.now ?? Date.now();
  const cached = cache.get(organizationId);
  if (cached && cached.expiresAt > now) return cached.decision;

  let state: SpendState;
  try {
    state = await readSpendState(organizationId, options.db);
  } catch (error) {
    logger.error(
      { error, organizationId },
      '[spend-limit] state unavailable; request refused until it can be read',
    );
    return SPEND_UNAVAILABLE;
  }

  const decision = decide(state);
  if (decision.allowed) {
    cache.set(organizationId, { expiresAt: now + SPEND_CACHE_TTL_MS, decision });
  }
  await announceSpendCrossing(organizationId, state, options.db);
  return decision;
}

async function announceSpendCrossing(
  organizationId: string,
  state: SpendState,
  db?: DatabaseAdapter,
): Promise<void> {
  try {
    await dispatchSpendAlertIfDue(organizationId, state, db);
  } catch (error) {
    logger.error({ error, organizationId }, '[spend-limit] crossing could not be announced');
  }
  try {
    await announceSpendCeilingCrossings(organizationId, db);
  } catch (error) {
    logger.error(
      { error, organizationId },
      '[spend-limit] ceiling crossing could not be announced',
    );
  }
}

/** Drops the cached decision so a raised cap takes effect at once rather than after the window. */
export function invalidateSpendDecision(organizationId: string): void {
  cache.delete(organizationId);
}

export interface SpendLimitInput {
  monthlyCapMicrousd: number;
  enforcement: SpendEnforcement;
  alertThresholdPct: number;
}

interface LimitRow {
  organization_id: string;
  monthly_cap_microusd: string | number;
  enforcement: SpendEnforcement;
  alert_threshold_pct: number;
  updated_by_user_id: string | null;
  updated_at: string | Date;
}

// A row an older release wrote holds only cents (0456 expand step).
const LIMIT_COLUMNS = `organization_id,
  coalesce(monthly_cap_microusd, monthly_cap_cents::bigint * 10000) as monthly_cap_microusd, enforcement,
  alert_threshold_pct, updated_by_user_id, updated_at`;

function formatLimit(row: LimitRow): SpendLimit {
  return {
    organizationId: row.organization_id,
    monthlyCapMicrousd: toNumber(row.monthly_cap_microusd),
    enforcement: row.enforcement,
    alertThresholdPct: row.alert_threshold_pct,
    updatedByUserId: row.updated_by_user_id,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
  };
}

export async function upsertSpendLimit(
  db: DatabaseAdapter,
  organizationId: string,
  input: SpendLimitInput,
  updatedByUserId: string,
): Promise<SpendLimit> {
  const [row] = await db.query<LimitRow>(
    `insert into public.organization_spend_limits
       (organization_id, monthly_cap_microusd, enforcement, alert_threshold_pct, updated_by_user_id)
     values ($1, $2, $3, $4, $5)
     on conflict (organization_id) do update set
       monthly_cap_microusd = excluded.monthly_cap_microusd,
       monthly_cap_cents   = null,
       enforcement         = excluded.enforcement,
       alert_threshold_pct = excluded.alert_threshold_pct,
       updated_by_user_id  = excluded.updated_by_user_id
     returning ${LIMIT_COLUMNS}`,
    [
      organizationId,
      input.monthlyCapMicrousd,
      input.enforcement,
      input.alertThresholdPct,
      updatedByUserId,
    ],
  );
  if (!row)
    throw new Error(`organization_spend_limits upsert returned no row for ${organizationId}`);

  // A raised cap must free the workspace immediately, not a cache window later.
  invalidateSpendDecision(organizationId);
  return formatLimit(row);
}

export async function deleteSpendLimit(
  db: DatabaseAdapter,
  organizationId: string,
): Promise<boolean> {
  const rows = await db.query<{ organization_id: string }>(
    `delete from public.organization_spend_limits
      where organization_id = $1 returning organization_id`,
    [organizationId],
  );
  invalidateSpendDecision(organizationId);
  return rows.length > 0;
}

export interface PersonalSpendState {
  configured: boolean;
  monthlyCapCredits: number | null;
  spentCredits: number;
  remainingCredits: number | null;
  overCap: boolean;
  resetsAt: string;
}

interface PersonalSpendRow {
  monthly_cap_microusd: string | number | null;
  spent_microusd: string | number | null;
  resets_at: string | Date;
}

export async function readPersonalSpendState(
  db: DatabaseAdapter,
  userId: string,
): Promise<PersonalSpendState> {
  const [row] = await db.query<PersonalSpendRow>(
    `select l.monthly_cap_microusd,
            public.personal_overage_spent_microusd($1) as spent_microusd,
            (date_trunc('month', now() at time zone 'UTC') + interval '1 month')
              at time zone 'UTC' as resets_at
       from (select 1) as anchor
       left join public.personal_spend_limits l on l.user_id = $1`,
    [userId],
  );
  if (!row) throw new Error('personal spend state returned no row');

  const spent = toNumber(row.spent_microusd);
  const resetsAt = row.resets_at instanceof Date ? row.resets_at.toISOString() : row.resets_at;
  if (row.monthly_cap_microusd === null) {
    return {
      configured: false,
      monthlyCapCredits: null,
      spentCredits: creditsFromMicrousd(spent),
      remainingCredits: null,
      overCap: false,
      resetsAt,
    };
  }

  const cap = toNumber(row.monthly_cap_microusd);
  return {
    configured: true,
    monthlyCapCredits: creditsFromMicrousd(cap),
    spentCredits: creditsFromMicrousd(spent),
    remainingCredits: creditsFromMicrousd(Math.max(cap - spent, 0)),
    overCap: spent >= cap,
    resetsAt,
  };
}

export async function upsertPersonalSpendLimit(
  db: DatabaseAdapter,
  userId: string,
  monthlyCapCredits: number,
): Promise<void> {
  const rows = await db.query<{ user_id: string }>(
    `insert into public.personal_spend_limits (user_id, monthly_cap_microusd)
     values ($1, $2)
     on conflict (user_id) do update set monthly_cap_microusd = excluded.monthly_cap_microusd
     returning user_id`,
    [userId, Math.round(microusdFromCredits(monthlyCapCredits))],
  );
  if (rows.length === 0) throw new Error('personal_spend_limits upsert returned no row');
}

export async function deletePersonalSpendLimit(
  db: DatabaseAdapter,
  userId: string,
): Promise<boolean> {
  const rows = await db.query<{ user_id: string }>(
    `delete from public.personal_spend_limits where user_id = $1 returning user_id`,
    [userId],
  );
  return rows.length > 0;
}
