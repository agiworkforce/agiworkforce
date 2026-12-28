import 'server-only';

import { randomUUID } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { creditsFromMicrousd } from '@agiworkforce/types';

import { createError } from '@/lib/errors';
import { BILLING_UPGRADES_OPEN_FLAG_KEY } from '@/lib/feature-flags/billing-upgrades';
import { FLAG_ON_VARIANT } from '@/lib/feature-flags/flag-definition';
import { getNeonDb } from '@/lib/server/neon-db';
import { readAccountPlans, type AccountPlan } from './account-plans';
import {
  applyUsageLimitReset,
  listUsageLimitPromotions,
  readAccountLimitCaps,
  type ApplyResetOutcome,
} from '@/lib/services/usage-limit-promotion-service';

const DAY_MS = 86_400_000;
/** The most ledger rows one lookup returns; the ledger is read newest first and never paged past this. */
export const ACCOUNT_LEDGER_LIMIT = 50;
const LEDGER_SOURCE_MAX_CHARS = 80;
const ACCOUNT_RESET_LIMIT = 20;
export const MAX_OPERATOR_RESETS_PER_GRANT = 10;
const OPERATOR_RESET_PREFIX = 'operator-';

export interface FounderAccountReset {
  id: string;
  promotionId: string;
  grantedAt: string;
  expiresAt: string;
  appliedAt: string | null;
  source: string;
}

/**
 * One row of the account's credit ledger. `credits` is signed as the ledger
 * stores it (a deduction is negative). `source` is the machine reason a write
 * recorded, such as `operator_dashboard_reset`; no actor id and no free text a
 * user typed is carried.
 */
export interface FounderAccountLedgerEntry {
  id: string;
  type: string;
  credits: number;
  description: string | null;
  source: string | null;
  at: string;
}

export interface FounderAccount {
  id: string;
  email: string | null;
  displayName: string | null;
  accountStatus: string | null;
  createdAt: string;
  /** The plan the account is served as, or null when it could not be read. */
  plan: AccountPlan | null;
  /** The account's own subscription, which a member with a seat does not have. */
  planTier: string | null;
  subscriptionStatus: string | null;
  creditsAllocated: number | null;
  creditsUsed: number | null;
  periodEnd: string | null;
  bankedResets: number;
  resets: FounderAccountReset[];
  ledger: FounderAccountLedgerEntry[];
  feedbackCount: number;
  openTickets: number;
  workspaces: FounderAccountWorkspace[];
  upgradeAccessOverride: boolean;
}

export interface FounderAccountWorkspace {
  id: string;
  name: string | null;
  role: string;
}

export interface ResetPromotionOption {
  id: string;
  description: string;
  plans: string[];
  resetValidDays: number;
}

function iso(value: string | Date | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

/** One account by its exact id or email, case-insensitive on the email. */
export async function lookupFounderAccount(query: string): Promise<FounderAccount | null> {
  const needle = query.trim();
  if (!needle) return null;
  const db = getNeonDb();
  const [profile] = await db.query<{
    id: string;
    email: string | null;
    display_name: string | null;
    account_status: string | null;
    created_at: string | Date;
    plan_tier: string | null;
    subscription_status: string | null;
    credits_allocated_microusd: string | number | null;
    credits_used_microusd: string | number | null;
    period_end: string | Date | null;
  }>(
    `select p.id, p.email, p.display_name, p.account_status, p.created_at,
            s.plan_tier, s.status as subscription_status,
            tc.credits_allocated_microusd, tc.credits_used_microusd, tc.period_end
       from public.profiles p
       left join public.subscriptions s on s.user_id = p.id
       left join lateral (
         select credits_allocated_microusd, credits_used_microusd, period_end
           from public.token_credits
          where user_id = p.id and period_end > now()
          order by period_end desc
          limit 1
       ) tc on true
      where p.id = $1 or lower(p.email) = lower($1)
      order by (p.id = $1) desc
      limit 1`,
    [needle],
  );
  if (!profile) return null;

  const [resets, ledger, counts, workspaces, upgradeOverride, plans] = await Promise.all([
    db.query<{
      id: string;
      promotion_id: string;
      reference_id: string;
      granted_at: string | Date;
      expires_at: string | Date;
      applied_at: string | Date | null;
    }>(
      `select id, promotion_id, reference_id, granted_at, expires_at, applied_at
         from public.usage_limit_promotion_grants
        where user_id = $1
        order by granted_at desc
        limit $2`,
      [profile.id, ACCOUNT_RESET_LIMIT],
    ),
    db.query<{
      id: string;
      transaction_type: string;
      amount_microusd: string | number;
      description: string | null;
      source: string | null;
      created_at: string | Date;
    }>(
      `select id, transaction_type, amount_microusd, description,
              metadata ->> 'reason' as source, created_at
         from public.credit_transactions
        where user_id = $1
        order by created_at desc, id desc
        limit $2`,
      [profile.id, ACCOUNT_LEDGER_LIMIT],
    ),
    db.query<{ feedback: number | string; open_tickets: number | string }>(
      `select (select count(*) from public.feedback where user_id = $1) as feedback,
              (select count(*) from public.support_tickets
                where user_id = $1 and status not in ('resolved', 'closed')) as open_tickets`,
      [profile.id],
    ),
    db.query<{ organization_id: string; name: string | null; role: string }>(
      `select m.organization_id, o.name, m.role
         from public.organization_members m
         join public.organizations o on o.id = m.organization_id
        where m.user_id = $1 and m.status = 'active'
        order by o.name asc`,
      [profile.id],
    ),
    db.query<{ variant: string | null; enabled: boolean }>(
      `select variant, enabled
         from public.feature_flags
        where flag_name = $2 and user_id = $1
          and (expires_at is null or expires_at > now())`,
      [profile.id, BILLING_UPGRADES_OPEN_FLAG_KEY],
    ),
    readAccountPlans(db, [profile.id]),
  ]);

  const now = Date.now();
  return {
    id: profile.id,
    email: profile.email,
    displayName: profile.display_name,
    accountStatus: profile.account_status,
    createdAt: new Date(profile.created_at).toISOString(),
    plan: plans.get(profile.id) ?? null,
    planTier: profile.plan_tier,
    subscriptionStatus: profile.subscription_status,
    creditsAllocated:
      profile.credits_allocated_microusd === null
        ? null
        : creditsFromMicrousd(Number(profile.credits_allocated_microusd)),
    creditsUsed:
      profile.credits_used_microusd === null
        ? null
        : creditsFromMicrousd(Number(profile.credits_used_microusd)),
    periodEnd: iso(profile.period_end),
    bankedResets: resets.filter(
      (reset) => reset.applied_at === null && new Date(reset.expires_at).getTime() > now,
    ).length,
    resets: resets.map((reset) => ({
      id: reset.id,
      promotionId: reset.promotion_id,
      grantedAt: new Date(reset.granted_at).toISOString(),
      expiresAt: new Date(reset.expires_at).toISOString(),
      appliedAt: iso(reset.applied_at),
      source: reset.reference_id.startsWith(OPERATOR_RESET_PREFIX)
        ? 'operator'
        : (reset.reference_id.split(':')[0] ?? reset.reference_id),
    })),
    ledger: ledger.map((row) => ({
      id: row.id,
      type: row.transaction_type,
      credits: creditsFromMicrousd(Number(row.amount_microusd)),
      description: row.description,
      source: row.source ? row.source.slice(0, LEDGER_SOURCE_MAX_CHARS) : null,
      at: new Date(row.created_at).toISOString(),
    })),
    feedbackCount: Number(counts[0]?.feedback) || 0,
    openTickets: Number(counts[0]?.open_tickets) || 0,
    workspaces: workspaces.map((row) => ({
      id: row.organization_id,
      name: row.name,
      role: row.role,
    })),
    upgradeAccessOverride: upgradeOverride.some(
      (row) => row.enabled && row.variant === FLAG_ON_VARIANT,
    ),
  };
}

/** The enabled reset promotions an operator can draw a goodwill reset from. */
export async function listResetPromotionOptions(): Promise<ResetPromotionOption[]> {
  const promotions = await listUsageLimitPromotions(getNeonDb(), { enabledOnly: true });
  return promotions.flatMap((promotion) =>
    promotion.kind === 'limit_reset'
      ? [
          {
            id: promotion.id,
            description: promotion.description,
            plans: promotion.plans,
            resetValidDays: promotion.resetValidDays,
          },
        ]
      : [],
  );
}

export interface OperatorResetGrant {
  granted: number;
  expiresAt: string;
  referenceId: string;
}

/**
 * Banks goodwill resets on one account under an enabled reset promotion, so
 * they carry its validity, plan list and cost ceiling like any other reset.
 * Each call has its own reference, so two grants never collapse into one.
 */
export async function grantOperatorBankedResets(
  input: {
    userId: string;
    promotionId: string;
    count: number;
    nowMs?: number;
  },
  db: DatabaseAdapter = getNeonDb(),
): Promise<OperatorResetGrant> {
  if (!Number.isInteger(input.count) || input.count < 1) {
    throw createError.validation('Give at least one reset.');
  }
  if (input.count > MAX_OPERATOR_RESETS_PER_GRANT) {
    throw createError.validation(
      `One grant gives at most ${MAX_OPERATOR_RESETS_PER_GRANT} resets.`,
    );
  }
  const promotion = (await listResetPromotionOptions()).find(
    (option) => option.id === input.promotionId,
  );
  if (!promotion) {
    throw createError.validation('Choose an enabled reset promotion to draw the resets from.');
  }
  const [profile] = await db.query<{ id: string }>(`select id from public.profiles where id = $1`, [
    input.userId,
  ]);
  if (!profile) throw createError.notFound('No account by that id');

  const nowMs = input.nowMs ?? Date.now();
  const expiresAt = new Date(nowMs + promotion.resetValidDays * DAY_MS).toISOString();
  const referenceId = `${OPERATOR_RESET_PREFIX}${randomUUID()}`;
  const rows = await db.query<{ id: string }>(
    `insert into public.usage_limit_promotion_grants
       (promotion_id, user_id, reference_id, granted_at, expires_at)
     select $1, $2, $3 || ':' || slot, now(), $5::timestamptz
       from generate_series(1, $4::integer) as slot
     on conflict (promotion_id, user_id, reference_id) do nothing
     returning id`,
    [promotion.id, input.userId, referenceId, input.count, expiresAt],
  );
  return { granted: rows.length, expiresAt, referenceId };
}

/** Uses one of the account's banked resets for them, under the same rules as their own tap. */
export async function applyBankedResetForAccount(
  userId: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<ApplyResetOutcome> {
  const { planTier, caps } = await readAccountLimitCaps(db, userId);
  return applyUsageLimitReset(db, {
    userId,
    planTier,
    caps,
    grantId: null,
    applyKey: `operator:${randomUUID()}`,
  });
}
