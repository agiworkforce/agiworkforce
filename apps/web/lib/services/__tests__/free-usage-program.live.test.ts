// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { PRODUCT_ANALYTICS_NOTICE_VERSION } from '@agiworkforce/types';
import { createMemoryKeyValueStore } from '@agiworkforce/key-value';
import { getProviderPurchaseRates } from '@agiworkforce/model-registry';
import { allowOnlyTestDatabase } from './fixtures/local-only-network';
type FreeTrialReservation = import('@/lib/services/free-trial-service').FreeTrialReservation;
type CogsLedgerServiceModule = typeof import('@/lib/services/cogs-ledger-service');

/**
 * The Free funding path against PostgreSQL, through the real service code.
 * The database must hold the migration chain through 0517 and be a local
 * disposable one whose name ends in _test; rows are committed (concurrency
 * needs separate connections), each case clears the rows of its own accounts,
 * and the run gives back the settings and totals it found.
 */
const connectionString = allowOnlyTestDatabase(process.env['AGI_EARLY_ACCESS_TEST_DATABASE_URL']);

let serviceDb: DatabaseAdapter;

vi.mock('server-only', () => ({}));
const keyValue = vi.hoisted(() => ({ store: null as unknown }));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getKeyValueStore: () => keyValue.store,
}));
const notifyIncident = vi.fn();
vi.mock('@/lib/server/incident/dispatch', () => ({ notifyIncident }));
const DELIVERED = {
  delivery: 'delivered',
  paged: 'paged',
  channel: 'unconfigured',
  outOfBand: 'unconfigured',
};
const UNDELIVERED = {
  delivery: 'undeliverable',
  paged: 'unconfigured',
  channel: 'unconfigured',
  outOfBand: 'unconfigured',
};
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => serviceDb,
  getNeonChatDb: () => serviceDb,
}));
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => {
  const actual = await importOriginal<CogsLedgerServiceModule>();
  return {
    ...actual,
    recordSettledProviderCost: (input: Parameters<typeof actual.recordSettledProviderCost>[0]) =>
      actual.recordSettledProviderCost({ ...input, db: serviceDb }),
  };
});

const {
  FREE_TRIAL_INTERNAL_USAGE_POLICY,
  beginFreeTrialRequest,
  settleFreeTrialRequest,
  transferFreeTrialHold,
  releaseExpiredFreeTrialReservations,
  estimateFreeTurnHoldMicrousd,
  getFreeTrialPublicUsage,
} = await import('@/lib/services/free-trial-service');
const { unchargedDayMicrousd } = await import('@/lib/services/uncharged-day');
const { reserveBackgroundUsage } = await import('@/lib/services/background-usage-lease');
const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');
const { summarizeCogsByFundingClass } = await import('@/lib/services/cogs-ledger-service');
const { recordFreeVoiceSpend } = await import('@/lib/voice/free-voice-program');
const { withPlanBreakerAllowance } = await import('@/lib/server/plan-spend-breaker');
const { USER_SCOPED_TABLES } = await import('@/lib/server/account-erasure');
const {
  raiseFreeUsageAlerts,
  flagFreeUsageCostOutliers,
  readFreeAccountShares,
  previewFreeUsageStop,
} = await import('@/lib/early-access/free-usage-program');
const { getManagedUsageSummary } = await import('@/lib/services/managed-usage-summary-service');
const { buildHandoffAccountContext } = await import('@/lib/support/handoff/account-context');
const { logger } = await import('@/lib/logger');

const { FREE_TRIAL_MODEL } = await import('@/lib/free-trial-config');
const { getModelMetadataById } = await import('@agiworkforce/types');

const OLD_ACCOUNT = 'ea-existing-0001';
const MODEL = FREE_TRIAL_MODEL;
const PROVIDER = getModelMetadataById(MODEL)?.provider ?? 'openai';

/** The shared Free day as migration 0462 seeds it: its ceiling, its floor and what one active account adds. */
const SEEDED_STOP = { ceiling: 25_000_000, perAccount: 250_000, floor: 10_000_000 };

/**
 * What a new Free account may use at once under the allowance in force, and no
 * more than a 25th of the seeded ceiling. A case about the shared stop is sized
 * from it, so that the stop and never the account's own allowance decides,
 * whatever the allowance becomes.
 */
const ACCOUNT_ROOM = Math.min(
  FREE_TRIAL_INTERNAL_USAGE_POLICY.fiveHourBudgetMicrousd,
  FREE_TRIAL_INTERNAL_USAGE_POLICY.weeklyBudgetMicrousd,
  FREE_TRIAL_INTERNAL_USAGE_POLICY.monthlyBudgetMicrousd,
  SEEDED_STOP.ceiling / 25,
);
/** A `part` of that room in micro-USD, in whole steps of what a charge is rounded to. */
function ofRoom(part: number): number {
  return Math.floor((ACCOUNT_ROOM * part) / 1_000) * 1_000;
}

/** What the cost ledger records for provider usage: the usage and the sales tax AGI pays on it. */
const ourCost = (microusd: number, provider = 'openai') =>
  microusd + Math.round(microusd * getProviderPurchaseRates(provider).salesTax);
const TURN_REQUEST = {
  model: MODEL,
  messages: [{ role: 'user', content: 'hello' }],
  max_tokens: 8192,
};

function titleLease(key: string) {
  return reserveBackgroundUsage({
    db: serviceDb,
    userId: OLD_ACCOUNT,
    organizationId: null,
    planTier: 'free',
    idempotencyKey: key,
    requestHash: 'c'.repeat(64),
    provider: PROVIDER,
    model: MODEL,
    estimatedPromptTokens: 2_000,
    maxOutputTokens: 64,
    leaseSeconds: 120,
  });
}

function scoped(userId: string): DatabaseAdapter {
  return createClaimedUserScopedDb(serviceDb, { userId, organizationId: null });
}

async function makeAccounts(prefix: string, count: number, existing: boolean): Promise<string[]> {
  const ids = Array.from(
    { length: count },
    (_, index) => `${prefix}-${String(index).padStart(4, '0')}`,
  );
  await serviceDb.execute(
    `insert into public.profiles (id, created_at)
     select id, now() + case when $2 then interval '-30 days' else interval '0 days' end
       from unnest($1::text[]) as id
     on conflict (id) do update set created_at = excluded.created_at`,
    [ids, existing],
  );
  return ids;
}

async function payingAccounts(prefix: string, count: number): Promise<string[]> {
  const ids = await makeAccounts(prefix, count, true);
  await serviceDb.execute(
    `insert into public.subscriptions (user_id, plan_tier, status)
     select id, 'premium', 'active' from unnest($1::text[]) id
     on conflict (user_id) do update set plan_tier = 'premium', status = 'active'`,
    [ids],
  );
  return ids;
}

/** One paid admission through the hook, bound exactly as the service binds it. */
function admitPaid(userId: string, key: string, estimate: number, dailyMax: number) {
  const bound = withPlanBreakerAllowance(
    `select * from public.managed_usage_platform_admission_microusd(
       $1::text, $2::text, null, 'reserve', $3::bigint, false, false)`,
    [userId, key, estimate],
    dailyMax,
  );
  return scoped(userId).query<{ decision: string | null; error_code: string | null }>(
    bound.sql,
    bound.params,
  );
}

/** The breaker's view of the plan's day: its counter plus the settlement changes admission has not folded yet (0459). */
async function planCommitted(): Promise<string | undefined> {
  const [row] = await serviceDb.query<{ committed: string }>(
    `select (spend.committed_microusd + coalesce((
              select sum(change.delta_microusd)
                from public.managed_usage_plan_daily_spend_changes change
               where change.plan_tier = spend.plan_tier and change.day = spend.day
            ), 0))::text as committed
       from public.managed_usage_plan_daily_spend spend where spend.plan_tier = 'premium'`,
  );
  return row?.committed;
}

async function counters(): Promise<Record<string, { held: number; spent: number }>> {
  const rows = await serviceDb.query<{ line_id: string; held: string; spent: string }>(
    `select line_id, sum(held_microusd)::text as held, sum(spent_microusd)::text as spent
       from public.free_usage_budget_counters
      where period_start >= (now() at time zone 'UTC')::date - 31
      group by line_id`,
  );
  return Object.fromEntries(
    rows.map((row) => [row.line_id, { held: Number(row.held), spent: Number(row.spent) }]),
  );
}

function begin(userId: string, requestId: string, estimatedMicrousd?: number) {
  return beginFreeTrialRequest({
    userId,
    requestId,
    ...(estimatedMicrousd === undefined ? {} : { estimatedMicrousd }),
    leaseSeconds: 900,
    provider: PROVIDER,
    model: MODEL,
  });
}

/** A turn that settles at all it held. */
async function spend(userId: string, requestId: string, microusd: number) {
  const turn = await begin(userId, requestId, microusd);
  if (!turn.ok) return turn;
  await settleFreeTrialRequest({
    reservation: turn.reservation,
    outcome: 'completed',
    cost: { tokenMicrousd: turn.reservation.reservedMicrousd, toolMicrousd: 0 },
  });
  return turn;
}

/** The Free plan outside the cohort as migration 0462 sets it: the plan's windows and a funded public line. */
async function openFreePlan(): Promise<void> {
  await serviceDb.execute(
    `update public.free_usage_controls
        set provisional_five_hour_microusd = 7500000, provisional_weekly_microusd = 9000000,
            provisional_monthly_microusd = 10000000`,
  );
  await serviceDb.execute(
    `update public.free_usage_budget_lines set limit_microusd = 25000000 where id = 'public_free_all_day'`,
  );
}

/** Every account the suite makes, and nobody else's. */
const OWN_ACCOUNTS = 'ea-%';
const OWN_ROWS = [
  'managed_usage_plan_breaker_holds',
  'subscriptions',
  'managed_usage_requests',
  'free_daily_usage_reservations',
  'free_usage_external_spend',
  'early_access_cohort_members',
  'website_auto_economy_trial_usage',
  'provider_cost_events',
  'usage_events',
  'consent_records',
  'product_analytics_events',
];
/** The invitation code the cohort case redeems, under a label only this suite uses. */
const OWN_CODE_LABEL = 'free-usage-program.live.test';
/** Settings and totals that belong to no account. The cases set them, so the run gives them back. */
const SHARED_SETTINGS = [
  'free_usage_controls',
  'free_usage_budget_lines',
  'managed_usage_plan_breakers',
];
const SHARED_TOTALS = [
  // Every account that spent today widens its plan's day, also those of the suites that ran before.
  'managed_usage_plan_daily_accounts',
  'managed_usage_plan_daily_spend',
  'managed_usage_plan_daily_spend_changes',
  'managed_usage_plan_breaker_alerts',
  'free_usage_budget_counters',
  'free_usage_budget_alerts',
];
let sharedBefore: Array<{ table: string; rows: string }> = [];

async function readShared(): Promise<typeof sharedBefore> {
  const read = [];
  for (const table of [...SHARED_SETTINGS, ...SHARED_TOTALS]) {
    const [row] = await serviceDb.query<{ rows: string }>(
      `select coalesce(jsonb_agg(to_jsonb(shared) order by to_jsonb(shared)::text), '[]')::text as rows
         from public.${table} as shared`,
    );
    read.push({ table, rows: row!.rows });
  }
  return read;
}

/** Counters for the cases that need some; the next case starts without, as the service does then. */
function withStore(): void {
  keyValue.store = createMemoryKeyValueStore();
  onTestFinished(() => {
    keyValue.store = null;
  });
}

async function clearOwnRows(): Promise<void> {
  for (const table of OWN_ROWS) {
    await serviceDb.execute(`delete from public.${table} where user_id like $1`, [OWN_ACCOUNTS]);
  }
  await serviceDb.execute(`delete from public.early_access_codes where label = $1`, [
    OWN_CODE_LABEL,
  ]);
  for (const table of SHARED_TOTALS) await serviceDb.execute(`delete from public.${table}`);
}

/** Leaves the database as the run found it: its own accounts gone, everyone's settings and totals back. */
async function giveBack(): Promise<void> {
  await clearOwnRows();
  await serviceDb.execute(`delete from public.profiles where id like $1`, [OWN_ACCOUNTS]);
  await serviceDb.transaction(async (tx) => {
    for (const { table } of [...sharedBefore].reverse()) {
      await tx.execute(`delete from public.${table}`);
    }
    for (const { table, rows } of sharedBefore) {
      await tx.execute(
        `insert into public.${table} overriding system value
         select * from jsonb_populate_recordset(null::public.${table}, $1::jsonb)`,
        [rows],
      );
    }
  });
}

async function resetFixture(): Promise<void> {
  await clearOwnRows();
  await serviceDb.execute(
    `update public.free_usage_controls
        set cohort_enabled = true, cohort_max_accounts = 20,
            cohort_ends_at = now() + interval '1 year', member_term_days = 60,
            existing_accounts_before = now() - interval '1 day',
            outside_cohort_mode = null, disabled_providers = '{}', disabled_features = '{}',
            provisional_five_hour_microusd = null, provisional_weekly_microusd = null,
            provisional_monthly_microusd = null`,
  );
  await serviceDb.execute(
    `update public.free_usage_budget_lines set limit_microusd = case id
        when 'early_access_credit_month' then 180000000
        when 'early_access_cash_month' then 25000000
        when 'early_access_all_day' then 6000000
        else 0 end, active = true, max_hold_pct = null, account_alert_pct = 25`,
  );
  await serviceDb.execute(
    `update public.free_usage_budget_lines
        set per_active_account_microusd = 250000, floor_microusd = 10000000,
            shared_reserve_pct = null
      where id = 'public_free_all_day'`,
  );
  await serviceDb.execute(
    `insert into public.managed_usage_plan_breakers
       (plan_tier, trip_margin, expected_share, alert_multiple)
     values ('*', 1.5, 0.25, 2)
     on conflict (plan_tier) do update set trip_margin = 1.5, expected_share = 0.25,
       alert_multiple = 2`,
  );
  await serviceDb.execute(`delete from public.managed_usage_plan_breakers where plan_tier <> '*'`);
  await serviceDb.execute(
    `insert into public.profiles (id, created_at) values ($1, now() - interval '30 days')
     on conflict (id) do update set created_at = excluded.created_at`,
    [OLD_ACCOUNT],
  );
}

// llm-guardrail-allow: requires a local disposable _test database at 0517; each case clears its own rows.
describe.skipIf(!connectionString)('Free funding path against Postgres', () => {
  beforeAll(async () => {
    serviceDb = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 40,
      statementTimeoutMs: 30_000,
    });
    sharedBefore = await readShared();
  });
  afterAll(async () => {
    if (sharedBefore.length > 0) await giveBack();
    await serviceDb?.dispose();
  });
  beforeEach(resetFixture);

  // INFRA-FREE-USAGE-LIVE-TEST-TRUNCATES-01
  it("keeps other suites' rows between cases and gives the settings back at the end", async () => {
    const OTHER = 'other-suite-0001';
    const kept = async () => {
      const [row] = await serviceDb.query<{ subscriptions: number; requests: number }>(
        `select (select count(*)::int from public.subscriptions where user_id = $1) as subscriptions,
                (select count(*)::int from public.managed_usage_requests where user_id = $1) as requests`,
        [OTHER],
      );
      return row;
    };
    await serviceDb.execute(`insert into public.profiles (id) values ($1)`, [OTHER]);
    try {
      await serviceDb.execute(
        `insert into public.subscriptions (user_id, plan_tier, status) values ($1, 'max', 'active')`,
        [OTHER],
      );
      await serviceDb.execute(
        `insert into public.managed_usage_requests
           (user_id, idempotency_key, request_hash, provider, model, estimated_cost_cents,
            lease_token, lease_expires_at, status, estimated_cost_microusd)
         values ($1, 'other-suite-request', $2, 'openai', 'fixture', 1, 'lease',
                 now() + interval '1 hour', 'reserved', 3000)`,
        [OTHER, 'a'.repeat(64)],
      );
      expect((await begin(OLD_ACCOUNT, 'own-row-0001', 5_000)).ok).toBe(true);

      await resetFixture();
      expect(await kept()).toEqual({ subscriptions: 1, requests: 1 });

      await giveBack();
      expect(await kept()).toEqual({ subscriptions: 1, requests: 1 });
      expect(await readShared()).toEqual(sharedBefore);
      const [left] = await serviceDb.query<{ n: number }>(
        `select count(*)::int as n from public.profiles where id like $1`,
        [OWN_ACCOUNTS],
      );
      expect(left?.n).toBe(0);
    } finally {
      for (const table of ['managed_usage_requests', 'subscriptions']) {
        await serviceDb.execute(`delete from public.${table} where user_id = $1`, [OTHER]);
      }
      await serviceDb.execute(`delete from public.profiles where id = $1`, [OTHER]);
    }
  });

  it('a turn that holds the whole window starves a concurrent title call', async () => {
    // The call shape request-processor used before the hold was sized.
    const turn = await beginFreeTrialRequest({
      userId: OLD_ACCOUNT,
      requestId: 'turn-whole-0001',
      leaseSeconds: 900,
      provider: PROVIDER,
      model: MODEL,
    });
    expect(turn.ok).toBe(true);
    await expect(titleLease('title-whole-0001-aaaa')).rejects.toMatchObject({
      status: 429,
      code: 'free_trial_token_budget_reached',
    });
  });

  it('lets a title call run while a chat turn is open', async () => {
    const turn = await beginFreeTrialRequest({
      userId: OLD_ACCOUNT,
      requestId: 'turn-open-0001',
      ...estimateFreeTurnHoldMicrousd({
        provider: PROVIDER,
        model: MODEL,
        request: TURN_REQUEST,
        priorCostMicrousd: 0,
      }),
      leaseSeconds: 900,
      provider: PROVIDER,
      model: MODEL,
    });
    expect(turn.ok).toBe(true);

    await expect(titleLease('title-open-0001-aaaa')).resolves.toBeTruthy();
  });

  it('keeps a turn hold an upper bound on what it records', async () => {
    const turn = await beginFreeTrialRequest({
      userId: OLD_ACCOUNT,
      requestId: 'turn-bound-0001',
      ...estimateFreeTurnHoldMicrousd({
        provider: PROVIDER,
        model: MODEL,
        request: TURN_REQUEST,
        priorCostMicrousd: 0,
      }),
      leaseSeconds: 900,
      provider: PROVIDER,
      model: MODEL,
    });
    if (!turn.ok) throw new Error('turn refused');
    const settled = await settleFreeTrialRequest({
      reservation: turn.reservation,
      outcome: 'completed',
      provider: PROVIDER,
      model: MODEL,
      usage: { promptTokens: 10_000_000, completionTokens: 1_000_000, totalTokens: 11_000_000 },
      cost: { tokenMicrousd: 10_000_000, toolMicrousd: 0 },
    });
    expect(settled).toBe(turn.reservation.reservedMicrousd);
  });
  it('never lets concurrent accounts hold past the global daily line', async () => {
    const LIMIT = 60_000;
    const HOLD = 7_000;
    await serviceDb.execute(
      `update public.free_usage_budget_lines set limit_microusd = $1 where id = 'early_access_all_day'`,
      [LIMIT],
    );
    const accounts = await makeAccounts('ea-crowd', 40, true);
    const attempts = accounts.flatMap((userId) =>
      [0, 1, 2].map((turn) => begin(userId, `crowd-${userId}-${turn}`, HOLD)),
    );
    const results = await Promise.all(attempts);
    const admitted = results.filter((result) => result.ok);
    const refused = results.filter((result) => !result.ok);
    const held = admitted.reduce(
      (sum, result) => sum + (result.ok ? result.reservation.reservedMicrousd : 0),
      0,
    );
    expect(held).toBeLessThanOrEqual(LIMIT);
    expect(admitted.length).toBe(Math.floor(LIMIT / HOLD));
    expect(refused.length).toBe(results.length - admitted.length);
    expect(
      refused.every(
        (result) =>
          !result.ok && result.code === 'program_refused' && result.reason === 'capacity_busy',
      ),
    ).toBe(true);

    const [rows] = await serviceDb.query<{ total: string }>(
      `select coalesce(sum(reserved_microusd), 0)::text as total
         from public.free_daily_usage_reservations where settled_at is null`,
    );
    expect((await counters())['early_access_all_day']).toEqual({
      held: Number(rows?.total),
      spent: 0,
    });

    await Promise.all(
      admitted.map((result) =>
        result.ok
          ? settleFreeTrialRequest({
              reservation: result.reservation,
              outcome: 'completed',
              provider: PROVIDER,
              model: MODEL,
              usage: { promptTokens: 1_000, completionTokens: 100, totalTokens: 1_100 },
              cost: { tokenMicrousd: 150, toolMicrousd: 100 },
            })
          : null,
      ),
    );
    const settled = await counters();
    expect(settled['early_access_all_day']).toEqual({ held: 0, spent: admitted.length * 250 });
    expect(settled['early_access_cash_month']?.spent).toBe(admitted.length * 100);
    expect(settled['early_access_credit_month']?.spent).toBe(admitted.length * 150);
  });

  it('fills the cohort cap exactly under concurrent code redemptions', async () => {
    const accounts = await makeAccounts('ea-invitee', 30, false);
    await serviceDb.execute(
      `insert into public.early_access_codes (code_sha256, max_redemptions, label)
       values (encode(sha256(convert_to('fixture-code', 'UTF8')), 'hex'), 100, $1)`,
      [OWN_CODE_LABEL],
    );
    const results = await Promise.all(
      accounts.map((userId) =>
        scoped(userId).query<{ enrolled: boolean; error: string | null }>(
          `select * from public.early_access_redeem_code($1, 'Fixture-Code')`,
          [userId],
        ),
      ),
    );
    const enrolled = results.filter(([row]) => row?.enrolled && row.error === null).length;
    expect(enrolled).toBe(20);
    expect(results.filter(([row]) => row?.error === 'cohort_full').length).toBe(10);
    const [code] = await serviceDb.query<{ redemptions: number }>(
      `select redemptions from public.early_access_codes where label = $1`,
      [OWN_CODE_LABEL],
    );
    expect(code?.redemptions).toBe(20);
    await expect(
      scoped(accounts[0]!).query(
        `select * from public.early_access_redeem_code($1, 'fixture-code')`,
        [accounts[1]],
      ),
    ).rejects.toThrow(/another account/);
  });

  it('gives accounts outside the cohort the Free plan under the default mode, and refuses them only under waitlist_only', async () => {
    const [stranger] = await makeAccounts('ea-stranger', 1, false);
    // The default mode is the Free plan (D-2026-12-01-01); until its windows are set the request fails closed.
    const unconfigured = await begin(stranger!, 'stranger-0001', 5_000);
    expect(unconfigured).toMatchObject({
      ok: false,
      code: 'program_refused',
      reason: 'provisional_unconfigured',
    });

    await serviceDb.execute(
      `update public.free_usage_controls set provisional_five_hour_microusd = 25000,
         provisional_weekly_microusd = 125000, provisional_monthly_microusd = 250000`,
    );
    const unfunded = await begin(stranger!, 'stranger-0002', 5_000);
    expect(unfunded).toMatchObject({ ok: false, reason: 'public_budget_exhausted' });

    await serviceDb.execute(
      `update public.free_usage_budget_lines set limit_microusd = 25000000 where id = 'public_free_all_day'`,
    );
    const admitted = await begin(stranger!, 'stranger-0003', 20_000);
    expect(admitted.ok).toBe(true);
    if (!admitted.ok) return;
    expect(admitted.reservation.fundingClass).toBe('public_free');
    // The provisional 5-hour window, not the cohort's, now bounds the account.
    expect(await begin(stranger!, 'stranger-0004', 10_000)).toMatchObject({
      ok: false,
      code: 'budget_reached',
    });

    await serviceDb.execute(
      `update public.free_usage_controls set outside_cohort_mode = 'waitlist_only'`,
    );
    expect(await begin(stranger!, 'stranger-0005', 5_000)).toMatchObject({
      ok: false,
      code: 'program_refused',
      reason: 'waitlist',
    });
  });

  it('holds the stored Free windows to the plan table, and lets them tighten the meter and admission alike', async () => {
    const planDay = FREE_TRIAL_INTERNAL_USAGE_POLICY.fiveHourBudgetMicrousd;
    const storeWindows = (microusd: number) =>
      serviceDb.execute(
        `update public.free_usage_controls set cohort_enabled = false,
           provisional_five_hour_microusd = $1, provisional_weekly_microusd = $1,
           provisional_monthly_microusd = $1`,
        [microusd],
      );
    await openFreePlan();
    await serviceDb.execute(
      `update public.free_usage_budget_lines set floor_microusd = 25000000 where id = 'public_free_all_day'`,
    );
    const [wide, tight] = await makeAccounts('ea-windows', 2, false);

    // Twice the plan's day is stored: the plan's day still ends the account's turns.
    await storeWindows(planDay * 2);
    expect(await begin(wide!, 'windows-0001', planDay)).toMatchObject({ ok: true });
    expect(await begin(wide!, 'windows-0002', 5_000)).toMatchObject({
      ok: false,
      code: 'budget_reached',
    });

    await storeWindows(10_000);
    const held = await begin(tight!, 'windows-0003', 10_000);
    expect(held.ok).toBe(true);
    if (!held.ok) return;
    await settleFreeTrialRequest({
      reservation: held.reservation,
      outcome: 'completed',
      cost: { tokenMicrousd: 10_000, toolMicrousd: 0 },
    });
    expect(await getFreeTrialPublicUsage(scoped(tight!), tight!)).toMatchObject({
      sessionUsagePercentage: 100,
      hasUsageRemaining: false,
    });
    expect(await begin(tight!, 'windows-0004', 5_000)).toMatchObject({
      ok: false,
      code: 'budget_reached',
    });
  });

  describe('the turn of the month at the change of the Free allowance', () => {
    const CLOCK_SCHEMA = 'free_allowance_clock';
    let spentRows = 0;

    /**
     * Runs the service with the statements' own `now()` and the app clock at `at`: a schema ahead
     * of pg_catalog answers `now()`, so the snapshot SQL that ships is the one that runs. The
     * sessions keep `zone` as their time zone, not the one of the machine the database runs on.
     */
    async function at<T>(moment: string, run: () => Promise<T>, zone = 'UTC'): Promise<T> {
      await serviceDb.execute(`create schema if not exists ${CLOCK_SCHEMA}`);
      await serviceDb.execute(`grant usage on schema ${CLOCK_SCHEMA} to app_rls`);
      await serviceDb.execute(
        `create or replace function ${CLOCK_SCHEMA}.now() returns timestamptz
           language sql stable as $clock$ select '${moment}'::timestamptz $clock$`,
      );
      const url = new URL(connectionString!);
      url.searchParams.set(
        'options',
        `-c search_path=${CLOCK_SCHEMA},public,pg_catalog -c timezone=${zone}`,
      );
      const real = serviceDb;
      const clocked = createDatabaseClient({
        provider: 'postgres',
        connectionString: url.toString(),
        poolSize: 4,
        statementTimeoutMs: 30_000,
      });
      serviceDb = clocked;
      vi.setSystemTime(new Date(moment));
      try {
        return await run();
      } finally {
        vi.useRealTimers();
        serviceDb = real;
        await clocked.dispose();
        await real.execute(`drop schema ${CLOCK_SCHEMA} cascade`);
      }
    }

    async function accountFrom(id: string, createdAt: string): Promise<string> {
      await serviceDb.execute(
        `insert into public.profiles (id, created_at) values ($1, $2::timestamptz)
         on conflict (id) do update set created_at = excluded.created_at`,
        [id, createdAt],
      );
      return id;
    }

    async function spent(userId: string, createdAt: string, credits: number): Promise<void> {
      spentRows += 1;
      await serviceDb.execute(
        `insert into public.free_daily_usage_reservations
           (user_id, request_id, window_started_at, reserved_microusd, actual_cost_microusd,
            settled_at, lease_expires_at, provider, model, created_at)
         values ($1, $2, $3::timestamptz, $4, $4, $3::timestamptz, $3::timestamptz, $5, $6, $3::timestamptz)`,
        [userId, `spent-${spentRows}`, createdAt, credits * 5_000, PROVIDER, MODEL],
      );
    }

    /** What the meter shows and what admission answers a one-credit turn, at one moment. */
    function seen(userId: string, moment: string, zone?: string) {
      return at(
        moment,
        async () => {
          const meter = await getFreeTrialPublicUsage(scoped(userId), userId);
          const turn = await begin(userId, `turn-${moment}`, 5_000);
          return {
            open: meter.hasUsageRemaining,
            day: meter.fiveHourUsedMicrousd / 5_000,
            week: meter.weeklyUsedMicrousd / 5_000,
            month: meter.monthlyUsedMicrousd / 5_000,
            admitted: turn.ok,
            resetAt: turn.ok ? null : turn.resetAt,
          };
        },
        zone,
      );
    }

    const OPEN = { open: true, day: 0, week: 0, month: 0, admitted: true, resetAt: null };

    beforeEach(async () => {
      await openFreePlan();
      await serviceDb.execute(`update public.free_usage_controls set cohort_enabled = false`);
    });

    it.each([
      ['ea-turn-mid', '2026-12-15T00:00:00Z', '2027-01-14T10:00:00Z', 300, '2027-01-15T00:01:00Z'],
      ['ea-turn-day', '2026-12-01T00:00:00Z', '2026-12-31T20:00:00Z', 120, '2027-01-01T00:01:00Z'],
    ])(
      'opens the first month under the new allowance to %s, whatever the old one let it use',
      async (id, createdAt, usedAt, credits, moment) => {
        const user = await accountFrom(id, createdAt);
        await spent(user, usedAt, credits);
        expect(await seen(user, moment)).toEqual(OPEN);
      },
    );

    it('counts months in UTC whatever the time zone of the database session', async () => {
      const WEST = 'America/Los_Angeles';
      const user = await accountFrom('ea-turn-zone', '2026-12-01T00:00:00Z');
      await spent(user, '2026-12-31T20:00:00Z', 1_500);
      expect(await seen(user, '2026-12-31T23:59:00Z', WEST)).toMatchObject({
        open: false,
        day: 1_500,
        month: 1_500,
        admitted: false,
      });
      expect(await seen(user, '2027-01-01T00:01:00Z', WEST)).toEqual(OPEN);
    });

    it('still counts the whole of a month that spans the change', async () => {
      const user = await accountFrom('ea-turn-span', '2026-12-15T00:00:00Z');
      await spent(user, '2027-01-14T10:00:00Z', 300);
      expect(await seen(user, '2027-01-14T23:59:00Z')).toMatchObject({
        open: true,
        day: 300,
        week: 300,
        month: 300,
        admitted: true,
      });
    });

    it('counts a turn of the month before the change as it always did', async () => {
      const user = await accountFrom('ea-turn-early', '2026-11-15T00:00:00Z');
      await spent(user, '2026-12-14T10:00:00Z', 1_500);
      expect(await seen(user, '2026-12-15T00:01:00Z')).toMatchObject({
        open: false,
        day: 1_500,
        week: 1_500,
        month: 0,
        admitted: false,
      });
    });

    it('holds the day, the week and the month of that first month to the new allowance', async () => {
      const user = await accountFrom('ea-turn-held', '2026-12-15T00:00:00Z');
      await spent(user, '2027-01-14T10:00:00Z', 300);
      await spent(user, '2027-01-15T06:00:00Z', 50);
      expect(await seen(user, '2027-01-15T12:00:00Z')).toMatchObject({
        open: false,
        day: 50,
        admitted: false,
        resetAt: '2027-01-16T06:00:00.000Z',
      });
      await spent(user, '2027-01-16T07:00:00Z', 50);
      expect(await seen(user, '2027-01-17T12:00:00Z')).toMatchObject({
        open: false,
        week: 100,
        admitted: false,
        resetAt: '2027-01-22T06:00:00.000Z',
      });
      for (const day of ['23', '24', '30', '31']) {
        await spent(user, `2027-01-${day}T08:00:00Z`, 50);
      }
      await spent(user, '2027-02-07T08:00:00Z', 100);
      expect(await seen(user, '2027-02-14T09:00:00Z')).toMatchObject({
        open: false,
        month: 400,
        admitted: false,
        resetAt: '2027-02-15T00:00:00.000Z',
      });
    });

    it.each([
      ['the second month under it', 'ea-turn-second', '2026-12-15T00:00:00Z', '2027-02'],
      ['an account created in January', 'ea-turn-new', '2027-01-15T00:00:00Z', '2027-02'],
      ['its second month', 'ea-turn-new-later', '2027-01-15T00:00:00Z', '2027-03'],
    ])('makes no exception for %s', async (_name, id, createdAt, month) => {
      const user = await accountFrom(id, createdAt);
      await spent(user, `${month}-14T10:00:00Z`, 100);
      expect(await seen(user, `${month}-15T00:01:00Z`)).toEqual({
        open: false,
        day: 100,
        week: 100,
        month: 0,
        admitted: false,
        resetAt: `${month}-21T10:00:00.000Z`,
      });
    });
  });

  it('applies every kill switch on the next request', async () => {
    const first = await begin(OLD_ACCOUNT, 'switch-0001', 5_000);
    expect(first.ok).toBe(true);

    await serviceDb.execute(
      `update public.free_usage_controls set disabled_providers = array[$1]`,
      [PROVIDER],
    );
    expect(await begin(OLD_ACCOUNT, 'switch-0002', 5_000)).toMatchObject({
      ok: false,
      reason: 'provider_paused',
    });

    await serviceDb.execute(
      `update public.free_usage_controls set disabled_providers = '{}', disabled_features = '{background}'`,
    );
    await expect(titleLease('title-switch-0001-aaa')).rejects.toThrow();
    const chat = await begin(OLD_ACCOUNT, 'switch-0003', 5_000);
    expect(chat.ok).toBe(true);
    if (chat.ok) expect(chat.reservation.disabledFeatures).toEqual(['background']);

    await serviceDb.execute(
      `update public.free_usage_controls set disabled_features = '{}', cohort_enabled = false,
         outside_cohort_mode = 'waitlist_only'`,
    );
    expect(await begin(OLD_ACCOUNT, 'switch-0004', 5_000)).toMatchObject({
      ok: false,
      reason: 'cohort_paused',
    });

    // Under the default mode a paused cohort leaves the account on the Free plan.
    await openFreePlan();
    await serviceDb.execute(`update public.free_usage_controls set outside_cohort_mode = null`);
    const paused = await begin(OLD_ACCOUNT, 'switch-0005', 5_000);
    expect(paused.ok).toBe(true);
    if (paused.ok) expect(paused.reservation.fundingClass).toBe('public_free');
  });

  it('moves an account out of the cohort when its term or the cohort ends', async () => {
    expect((await begin(OLD_ACCOUNT, 'term-0001', 5_000)).ok).toBe(true);
    await serviceDb.execute(
      `update public.early_access_cohort_members
          set enrolled_at = now() - interval '61 days', expires_at = now() - interval '1 day'`,
    );
    // The reason an account left the cohort shows only when nothing replaces the cohort.
    await serviceDb.execute(
      `update public.free_usage_controls set outside_cohort_mode = 'waitlist_only'`,
    );
    const expired = await begin(OLD_ACCOUNT, 'term-0002', 5_000);
    expect(expired).toMatchObject({ ok: false, reason: 'member_expired' });
    if (!expired.ok) expect(expired.resetAt).not.toBeNull();

    await serviceDb.execute(
      `update public.early_access_cohort_members set expires_at = now() + interval '30 days'`,
    );
    await serviceDb.execute(
      `update public.free_usage_controls set cohort_ends_at = now() - interval '1 minute'`,
    );
    expect(await begin(OLD_ACCOUNT, 'term-0003', 5_000)).toMatchObject({
      ok: false,
      reason: 'cohort_ended',
    });

    // Under the default mode the same account is served by the Free plan, not the cohort's budget.
    await openFreePlan();
    await serviceDb.execute(`update public.free_usage_controls set outside_cohort_mode = null`);
    const open = await begin(OLD_ACCOUNT, 'term-0004', 5_000);
    expect(open.ok).toBe(true);
    if (open.ok) expect(open.reservation.fundingClass).toBe('public_free');
  });

  it('records a Free model call in the cost ledger under its funding class', async () => {
    const turn = await begin(OLD_ACCOUNT, 'cogs-0001', 5_000);
    if (!turn.ok) throw new Error('turn refused');
    await settleFreeTrialRequest({
      reservation: turn.reservation,
      outcome: 'completed',
      provider: PROVIDER,
      model: MODEL,
      usage: { promptTokens: 1_000, completionTokens: 100, totalTokens: 1_100 },
      cost: { tokenMicrousd: 150, toolMicrousd: 0 },
    });
    const [row] = await serviceDb.query<{
      funding_class: string;
      billed_cents: number;
      provider_estimated_cost_microusd: string;
    }>(
      `select funding_class, billed_cents, provider_estimated_cost_microusd::text
         from public.provider_cost_events where source_ref = $1`,
      [`free_trial:${OLD_ACCOUNT}:cogs-0001`],
    );
    expect(row).toEqual({
      funding_class: 'early_access',
      billed_cents: 0,
      provider_estimated_cost_microusd: String(ourCost(150, PROVIDER)),
    });
    const lines = await summarizeCogsByFundingClass(
      new Date(Date.now() - 60_000),
      new Date(Date.now() + 60_000),
      serviceDb,
    );
    expect(lines.find((line) => line.fundingClass === 'early_access')).toMatchObject({
      providerEstimatedCostMicrousd: ourCost(150, PROVIDER),
      events: 1,
    });
  });

  it('admits a plan whose every account spends its full weekly allowance in one day', async () => {
    const WEEKLY = 2_500_000;
    const payers = await payingAccounts('ea-full', 12);
    const results = await Promise.all(
      payers.map((userId) => admitPaid(userId, `full-${userId}`, WEEKLY, WEEKLY)),
    );
    expect(results.every((rows) => rows.length === 0)).toBe(true);
    expect(await planCommitted()).toBe(String(12 * WEEKLY));
  });

  it('trips when a plan spends twice what its accounts can legitimately spend, and alerts first', async () => {
    const WEEKLY = 2_500_000;
    const payers = await payingAccounts('ea-leak', 12);
    const first = await Promise.all(
      payers.map((userId) => admitPaid(userId, `leak-a-${userId}`, WEEKLY, WEEKLY)),
    );
    expect(first.every((rows) => rows.length === 0)).toBe(true);
    const second = await Promise.all(
      payers.map((userId) => admitPaid(userId, `leak-b-${userId}`, WEEKLY, WEEKLY)),
    );
    const refused = second.filter(
      (rows) => rows[0]?.error_code === 'PLATFORM_DAILY_LIMIT_REACHED',
    ).length;
    // 1.5 x 12 accounts x the weekly cap admits six more holds and no more.
    expect(second.length - refused).toBe(6);
    expect(Number(await planCommitted())).toBeLessThanOrEqual(1.5 * 12 * WEEKLY);
    const alerts = await serviceDb.query<{ kind: string }>(
      `select kind from public.managed_usage_plan_breaker_alerts order by kind`,
    );
    expect(alerts.map((row) => row.kind)).toEqual(['alert', 'trip']);
  });

  it('does not count customer-paid extra usage, and refuses a reservation without its bound', async () => {
    const [payer] = await payingAccounts('ea-overage', 1);
    const overage = await scoped(payer!).query(
      `select * from public.managed_usage_platform_admission_microusd(
         $1, 'overage-1', null, 'extra_usage', 900000000, true, false)`,
      [payer],
    );
    expect(overage).toEqual([]);
    expect(await planCommitted()).toBeUndefined();
    const unbound = await scoped(payer!).query<{ error_code: string }>(
      `select * from public.managed_usage_platform_admission_microusd(
         $1, 'unbound-1', null, 'reserve', 1000, false, false)`,
      [payer],
    );
    expect(unbound[0]?.error_code).toBe('PLATFORM_BREAKER_UNCONFIGURED');
  });

  it('decides on settlement changes it folds in, not on a counter settlement never locks (0459)', async () => {
    const WEEKLY = 2_500_000;
    const [first, second] = await payingAccounts('ea-fold', 2);
    // Two accounts trip at 1.5 x 2 x WEEKLY: three holds fill it exactly.
    for (const key of ['fold-a', 'fold-b']) {
      expect(await admitPaid(first!, `${key}-${first}`, WEEKLY, WEEKLY)).toEqual([]);
    }
    expect(await admitPaid(second!, `fold-c-${second}`, WEEKLY, WEEKLY)).toEqual([]);
    const counter = async () => {
      const [row] = await serviceDb.query<{ committed: string }>(
        `select committed_microusd::text as committed
           from public.managed_usage_plan_daily_spend where plan_tier = 'premium'`,
      );
      return row?.committed;
    };
    const pendingChanges = async () => {
      const [row] = await serviceDb.query<{ n: number }>(
        `select count(*)::int as n from public.managed_usage_plan_daily_spend_changes
          where plan_tier = 'premium'`,
      );
      return row?.n;
    };
    expect(await counter()).toBe(String(3 * WEEKLY));

    // One request finishes: its hold leaves as an appended change; the
    // plan-day row is not written, so settlement never waits on it.
    await serviceDb.execute(
      `insert into public.managed_usage_requests
         (user_id, idempotency_key, request_hash, provider, model, estimated_cost_cents,
          lease_token, lease_expires_at, status, estimated_cost_microusd)
       values ($1, $2, $3, 'openai', 'fixture', 250, 'lease', now() + interval '1 hour',
               'reserved', $4)`,
      [first, `fold-a-${first}`, 'f'.repeat(64), WEEKLY],
    );
    await serviceDb.execute(
      `update public.managed_usage_requests set status = 'released'
        where user_id = $1 and idempotency_key = $2`,
      [first, `fold-a-${first}`],
    );
    expect(await counter()).toBe(String(3 * WEEKLY));
    expect(await pendingChanges()).toBe(1);
    expect(await planCommitted()).toBe(String(2 * WEEKLY));

    // Only with the release folded in does the next hold fit under the trip.
    expect(await admitPaid(second!, `fold-d-${second}`, WEEKLY, WEEKLY)).toEqual([]);
    expect(await counter()).toBe(String(3 * WEEKLY));
    expect(await pendingChanges()).toBe(0);

    // A cost row adds what AGI paid the same way, and the next admission trips on it.
    const { recordSettledProviderCost } = await import('@/lib/services/cogs-ledger-service');
    await recordSettledProviderCost({
      userId: first!,
      organizationId: null,
      provider: 'openai',
      model: MODEL,
      actualCostCents: 0,
      providerEstimatedCostMicrousd: 1_000,
      sourceRef: `managed_usage:${first}:fold-a-${first}:${'f'.repeat(64)}`,
      taskOutcome: 'delivered',
      usage: { operation: 'chat' },
      db: serviceDb,
    });
    expect(await pendingChanges()).toBe(1);
    const refused = await admitPaid(second!, `fold-e-${second}`, 1, WEEKLY);
    expect(refused[0]?.error_code).toBe('PLATFORM_DAILY_LIMIT_REACHED');
    expect(await counter()).toBe(String(3 * WEEKLY + ourCost(1_000)));
  });

  it('sums what AGI pays: estimates leave on completion, cost and absorbed rows add', async () => {
    const [payer] = await payingAccounts('ea-cost', 1);
    expect(await admitPaid(payer!, `cost-${payer}`, 3_000, 2_500_000)).toEqual([]);
    await serviceDb.execute(
      `insert into public.managed_usage_requests
         (user_id, idempotency_key, request_hash, provider, model, estimated_cost_cents,
          lease_token, lease_expires_at, status, estimated_cost_microusd)
       values ($1, $2, $3, 'openai', 'fixture', 1, 'lease', now() + interval '1 hour', 'reserved', 3000)`,
      [payer, `cost-${payer}`, 'd'.repeat(64)],
    );
    await serviceDb.execute(
      `update public.managed_usage_requests set status = 'completed', actual_cost_microusd = 500
        where user_id = $1`,
      [payer],
    );
    expect(await planCommitted()).toBe('0');
    const { recordSettledProviderCost } = await import('@/lib/services/cogs-ledger-service');
    const costRow = (sourceRef: string, providerMicrousd: number, delivered: boolean) =>
      recordSettledProviderCost({
        userId: payer!,
        organizationId: null,
        provider: 'openai',
        model: MODEL,
        actualCostCents: 0,
        providerEstimatedCostMicrousd: providerMicrousd,
        ...(delivered ? {} : { customerCanonicalMicrousd: 0, billedCents: 0 }),
        sourceRef,
        taskOutcome: delivered ? 'delivered' : 'undelivered',
        usage: { operation: 'chat' },
        db: serviceDb,
      });
    await costRow(`managed_usage:${payer}:cost-${payer}:${'d'.repeat(64)}`, 700, true);
    expect(await planCommitted()).toBe(String(ourCost(700)));
    await costRow(`absorbed_managed_usage:${payer}:turn-failed:${'e'.repeat(64)}`, 300, false);
    expect(await planCommitted()).toBe(String(ourCost(700) + ourCost(300)));
  });

  // ANALYTICS-FREE-TURN-NO-SURFACE-01
  it('counts a Free turn as the first chat of a person who allowed analytics, and of nobody else', async () => {
    const [agreed, silent] = await makeAccounts('ea-analytics', 2, true);
    await serviceDb.execute(
      `insert into public.consent_records (user_id, purpose, granted, notice_version, surface)
       values ($1, 'product_analytics', true, $2, 'web')`,
      [agreed, PRODUCT_ANALYTICS_NOTICE_VERSION],
    );
    for (const userId of [silent!, agreed!]) {
      const turn = await beginFreeTrialRequest({
        userId,
        requestId: `analytics-${userId}`,
        estimatedMicrousd: 5_000,
        leaseSeconds: 60,
        provider: PROVIDER,
        model: MODEL,
        surface: 'mobile',
      });
      if (!turn.ok) throw new Error('turn refused');
      await settleFreeTrialRequest({
        reservation: turn.reservation,
        outcome: 'completed',
        provider: PROVIDER,
        model: MODEL,
        usage: { promptTokens: 100, completionTokens: 10, totalTokens: 110 },
        cost: { tokenMicrousd: 150, toolMicrousd: 0 },
      });
    }
    const events = () =>
      serviceDb.query<{ user_id: string; event_name: string; surface: string }>(
        `select user_id, event_name, surface from public.product_analytics_events
          where user_id = any($1::text[]) order by event_name`,
        [[agreed, silent]],
      );
    await vi.waitFor(async () => {
      expect(await events()).toEqual(
        ['assistant_response', 'first_chat', 'first_useful_response'].map((event_name) => ({
          user_id: agreed,
          event_name,
          surface: 'mobile',
        })),
      );
    });
    const [row] = await serviceDb.query<{ surfaces: string[] }>(
      `select array_agg(surface) as surfaces from public.provider_cost_events
        where user_id = any($1::text[])`,
      [[agreed, silent]],
    );
    expect(row?.surfaces).toEqual(['mobile', 'mobile']);
  });

  it('counts what AGI absorbs for a failed Free turn against the budget and the cost ledger', async () => {
    withStore();
    const turn = await begin(OLD_ACCOUNT, 'absorbed-0001', 5_000);
    if (!turn.ok) throw new Error('turn refused');
    await settleFreeTrialRequest({
      reservation: turn.reservation,
      outcome: 'failed',
      attempt: { outcome: 'failed', errorClass: 'upstream_error' },
      provider: PROVIDER,
      model: MODEL,
      usage: { promptTokens: 1_000, completionTokens: 100, totalTokens: 1_100 },
      cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: 400 },
    });
    const [row] = await serviceDb.query<{ actual: string; absorbed: string }>(
      `select actual_cost_microusd::text as actual, absorbed_cost_microusd::text as absorbed
         from public.free_daily_usage_reservations where request_id = 'absorbed-0001'`,
    );
    expect(row).toEqual({ actual: '0', absorbed: '400' });
    expect((await counters())['early_access_all_day']).toEqual({ held: 0, spent: 400 });
    const lines = await summarizeCogsByFundingClass(
      new Date(Date.now() - 60_000),
      new Date(Date.now() + 60_000),
      serviceDb,
    );
    expect(lines.find((line) => line.fundingClass === 'early_access')).toMatchObject({
      absorbedProviderEstimatedCostMicrousd: ourCost(400, PROVIDER),
      billedCents: 0,
    });
  });
  it('leaves no more uncharged than the day allows a Free account when many turns end at once', async () => {
    withStore();
    const ALLOWANCE = unchargedDayMicrousd('free');
    const COST = Math.ceil(ALLOWANCE / 3.5);
    const HOLD = COST + 100;
    const TURNS = 8;
    const open: FreeTrialReservation[] = [];
    for (let index = 0; index < TURNS; index += 1) {
      const turn = await begin(OLD_ACCOUNT, `uncharged-${index}`, HOLD);
      if (!turn.ok) throw new Error('turn refused');
      open.push(turn.reservation);
    }
    const settle = (reservation: FreeTrialReservation, absorbedMicrousd = COST) =>
      settleFreeTrialRequest({
        reservation,
        outcome: 'failed',
        attempt: { outcome: 'failed', errorClass: 'empty_response' },
        provider: PROVIDER,
        model: MODEL,
        usage: { promptTokens: 1_000, completionTokens: 100, totalTokens: 1_100 },
        cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd },
      });
    await Promise.all(open.map((reservation) => settle(reservation)));
    await Promise.all(open.map((reservation) => settle(reservation)));

    const read = async () => {
      const rows = await serviceDb.query<{ actual: string; absorbed: string }>(
        `select actual_cost_microusd::text as actual, absorbed_cost_microusd::text as absorbed
           from public.free_daily_usage_reservations where user_id = $1`,
        [OLD_ACCOUNT],
      );
      return rows.map((row) => [Number(row.actual), Number(row.absorbed)]);
    };
    const rows = await read();
    const uncharged = rows.filter(([, absorbed]) => absorbed === COST).length;
    expect(uncharged * COST).toBeGreaterThanOrEqual(ALLOWANCE);
    expect(uncharged * COST).toBeLessThan(ALLOWANCE + COST);
    expect(rows.filter(([actual, absorbed]) => actual === COST && absorbed === 0)).toHaveLength(
      TURNS - uncharged,
    );
    // What was charged is in the account's own windows, and the shared day saw every turn once.
    const usage = await getFreeTrialPublicUsage(scoped(OLD_ACCOUNT), OLD_ACCOUNT);
    expect(usage.usagePercentage).toBeGreaterThan(0);
    expect((await counters())['early_access_all_day']).toEqual({ held: 0, spent: TURNS * COST });

    // A turn that cost more than its hold is charged the hold, and the rest stays ours.
    const dear = await begin(OLD_ACCOUNT, 'uncharged-dear', HOLD);
    if (!dear.ok) throw new Error('turn refused');
    const held = dear.reservation.reservedMicrousd;
    await settle(dear.reservation, held + 70);
    expect(await read()).toContainEqual([held, 70]);
  });
  it('charges a Free turn past the day for one call, however many models were asked', async () => {
    withStore();
    const end = (reservation: FreeTrialReservation, cost: Record<string, number>) =>
      settleFreeTrialRequest({
        reservation,
        outcome: 'failed',
        provider: PROVIDER,
        model: MODEL,
        cost: { tokenMicrousd: 0, toolMicrousd: 0, ...cost },
      });
    const spender = await begin(OLD_ACCOUNT, 'one-call-spender', 5_000);
    const asked = await begin(OLD_ACCOUNT, 'one-call-asked', 5_000);
    if (!spender.ok || !asked.ok) throw new Error('turn refused');
    await end(spender.reservation, { absorbedMicrousd: unchargedDayMicrousd('free') });
    await end(asked.reservation, { absorbedMicrousd: 640, oneCallMicrousd: 160 });
    const [row] = await serviceDb.query<{ actual: string }>(
      `select actual_cost_microusd::text as actual
         from public.free_daily_usage_reservations where user_id = $1 and request_id = $2`,
      [OLD_ACCOUNT, 'one-call-asked'],
    );
    expect(Number(row?.actual)).toBe(160);
  });
  it('never charges a Free second try that an app made by itself and that gave nothing', async () => {
    withStore();
    const ALLOWANCE = unchargedDayMicrousd('free');
    const end = (reservation: FreeTrialReservation, absorbedMicrousd: number) =>
      settleFreeTrialRequest({
        reservation,
        outcome: 'failed',
        provider: PROVIDER,
        model: MODEL,
        cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd },
      });
    const again = await begin(OLD_ACCOUNT, 'second-try-0001', 5_000);
    const other = await begin(OLD_ACCOUNT, 'second-try-other', 5_000);
    if (!again.ok || !other.ok) throw new Error('turn refused');
    await end(other.reservation, ALLOWANCE);
    await end({ ...again.reservation, secondTry: true }, 900);
    const rows = await serviceDb.query<{ actual: string }>(
      `select actual_cost_microusd::text as actual
         from public.free_daily_usage_reservations where user_id = $1`,
      [OLD_ACCOUNT],
    );
    expect(rows.map((row) => Number(row.actual))).toEqual([0, 0]);
  });
  it('counts settled Free voice once against the budget, from a sweep with no claim', async () => {
    expect((await begin(OLD_ACCOUNT, 'voice-enrol-0001', 5_000)).ok).toBe(true);
    const spend = {
      userId: OLD_ACCOUNT,
      provider: PROVIDER,
      providerCostMicrousd: 900,
      sourceRef: `free_voice_allowance:${OLD_ACCOUNT}:session-1`,
    };
    await expect(recordFreeVoiceSpend(spend)).resolves.toBe('early_access');
    await expect(recordFreeVoiceSpend(spend)).resolves.toBeNull();
    const day = (await counters())['early_access_all_day'];
    expect(day?.spent).toBe(900);
  });

  it('erases an account’s cohort seat, Free voice spend and breaker rows, and the Free budget keeps the spend', async () => {
    const WEEKLY = 2_500_000;
    expect((await begin(OLD_ACCOUNT, 'erase-enrol-0001', 5_000)).ok).toBe(true);
    await expect(
      recordFreeVoiceSpend({
        userId: OLD_ACCOUNT,
        provider: PROVIDER,
        providerCostMicrousd: 700,
        sourceRef: `free_voice_allowance:${OLD_ACCOUNT}:erase-1`,
      }),
    ).resolves.toBe('early_access');
    const [payer] = await payingAccounts('ea-erase', 1);
    expect(await admitPaid(payer!, `erase-${payer}`, WEEKLY, WEEKLY)).toEqual([]);

    const tables = [
      'early_access_cohort_members',
      'free_usage_external_spend',
      'managed_usage_plan_breaker_holds',
      'managed_usage_plan_daily_accounts',
    ];
    const rowsFor = async (userId: string) =>
      Object.fromEntries(
        await Promise.all(
          tables.map(async (table) => {
            const [row] = await serviceDb.query<{ n: number }>(
              `select count(*)::int as n from public.${table} where user_id = $1`,
              [userId],
            );
            return [table, row?.n ?? 0] as const;
          }),
        ),
      );
    expect(await rowsFor(OLD_ACCOUNT)).toMatchObject({
      early_access_cohort_members: 1,
      free_usage_external_spend: 1,
    });
    expect(await rowsFor(payer!)).toMatchObject({
      managed_usage_plan_breaker_holds: 1,
      managed_usage_plan_daily_accounts: 1,
    });
    const spentBefore = (await counters())['early_access_all_day']?.spent ?? 0;

    // The statement account erasure issues for each inventory entry.
    for (const userId of [OLD_ACCOUNT, payer!]) {
      for (const { table, column } of USER_SCOPED_TABLES.filter((entry) =>
        tables.includes(entry.table),
      )) {
        await serviceDb.execute(`delete from public.${table} where ${column} = $1`, [userId]);
      }
    }

    for (const userId of [OLD_ACCOUNT, payer!]) {
      expect(Object.values(await rowsFor(userId)).every((n) => n === 0)).toBe(true);
    }
    expect((await counters())['early_access_all_day']?.spent).toBe(spentBefore);
  });

  /** Opens Free to every account (0462) with a public stop shaped as given. */
  async function openPublicFree(stop: {
    ceiling: number;
    perAccount: number;
    floor: number;
    maxHoldPct?: number;
    reservePct?: number;
  }) {
    await serviceDb.execute(
      `update public.free_usage_controls set outside_cohort_mode = 'provisional_free',
         cohort_enabled = false, provisional_five_hour_microusd = 7500000,
         provisional_weekly_microusd = 9000000, provisional_monthly_microusd = 10000000`,
    );
    await serviceDb.execute(
      `update public.free_usage_budget_lines
          set limit_microusd = $1, per_active_account_microusd = $2, floor_microusd = $3,
              max_hold_pct = $4, shared_reserve_pct = $5
        where id = 'public_free_all_day'`,
      [stop.ceiling, stop.perAccount, stop.floor, stop.maxHoldPct ?? null, stop.reservePct ?? null],
    );
  }

  async function publicStop(asking: string | null = null): Promise<number> {
    const [row] = await serviceDb.query<{ stop: string }>(
      `select public.free_usage_line_limit(line, (now() at time zone 'UTC')::date, $1)::text as stop
         from public.free_usage_budget_lines line where line.id = 'public_free_all_day'`,
      [asking],
    );
    return Number(row?.stop);
  }

  async function activeAccounts(): Promise<number> {
    const [row] = await serviceDb.query<{ active: number }>(
      `select active_accounts as active from public.free_usage_budget_counters
        where line_id = 'public_free_all_day' and period_start = (now() at time zone 'UTC')::date`,
    );
    return Number(row?.active ?? 0);
  }

  it('scales the shared Free stop with active accounts, between its floor and its ceiling', async () => {
    await openPublicFree(SEEDED_STOP);
    expect(await publicStop()).toBe(SEEDED_STOP.floor);

    const first = await makeAccounts('ea-public-a', 60, false);
    const opened = await Promise.all(
      first.flatMap((userId) => [0, 1].map((turn) => begin(userId, `pa-${userId}-${turn}`, 5_000))),
    );
    expect(opened.every((result) => result.ok)).toBe(true);
    // Each account counts once however many requests it made, also concurrently.
    expect(await activeAccounts()).toBe(60);
    expect(await publicStop()).toBe(60 * SEEDED_STOP.perAccount);
    // An account asking for the first time today brings its share with it.
    const [newcomer] = await makeAccounts('ea-public-new', 1, false);
    expect(await publicStop(newcomer!)).toBe(61 * SEEDED_STOP.perAccount);
    expect(await publicStop(first[0]!)).toBe(60 * SEEDED_STOP.perAccount);

    const more = await makeAccounts('ea-public-b', 50, false);
    const later = await Promise.all(more.map((userId) => begin(userId, `pb-${userId}`, 5_000)));
    expect(later.every((result) => result.ok)).toBe(true);
    expect(await activeAccounts()).toBe(110);
    expect(await publicStop()).toBe(SEEDED_STOP.ceiling);
  });

  it('refuses a public Free stop above the owner ceiling, whatever an operator writes', async () => {
    await expect(
      serviceDb.execute(
        `update public.free_usage_budget_lines set limit_microusd = 25000001
          where id = 'public_free_all_day'`,
      ),
    ).rejects.toThrow(/public_free_day_ceiling/);
    await expect(
      serviceDb.execute(
        `insert into public.free_usage_budget_lines (id, funding_class, period, limit_microusd)
         values ('public_free_extra_day', 'public_free', 'day', 30000000)`,
      ),
    ).rejects.toThrow(/public_free_day_ceiling/);
    const [seeded] = await serviceDb.query<{ ceiling: string }>(
      `select limit_microusd::text as ceiling from public.free_usage_budget_lines
        where id = 'public_free_all_day'`,
    );
    expect(Number(seeded?.ceiling)).toBeLessThanOrEqual(25_000_000);
  });

  it('trips at the scaled stop, admits a newcomer up to its share, and pages until delivered', async () => {
    const SHARE = ofRoom(0.5);
    await openPublicFree({ ceiling: 25 * SHARE, perAccount: SHARE, floor: SHARE });
    const [early, newcomer] = await makeAccounts('ea-public-trip', 2, false);

    expect((await spend(early!, 'trip-0001', SHARE)).ok).toBe(true);
    const [trip] = await serviceDb.query<{ limit_microusd: string }>(
      `select limit_microusd::text from public.free_usage_budget_alerts
        where line_id = 'public_free_all_day' and threshold_pct = 100`,
    );
    // The alert names the scaled stop it crossed, not the ceiling.
    expect(Number(trip?.limit_microusd)).toBe(SHARE);
    expect(await begin(early!, 'trip-0002', SHARE)).toMatchObject({
      ok: false,
      reason: 'public_budget_exhausted',
    });
    expect((await spend(newcomer!, 'trip-0003', SHARE)).ok).toBe(true);
    expect(await begin(newcomer!, 'trip-0004', SHARE)).toMatchObject({
      ok: false,
      reason: 'public_budget_exhausted',
    });

    notifyIncident.mockReset();
    notifyIncident.mockResolvedValue(UNDELIVERED);
    await raiseFreeUsageAlerts(serviceDb);
    expect(notifyIncident).toHaveBeenCalledTimes(1);
    const unreported = await serviceDb.query<{ threshold_pct: number }>(
      `select threshold_pct from public.free_usage_budget_alerts
        where reported_at is null order by threshold_pct`,
    );
    expect(unreported.map((row) => row.threshold_pct)).toEqual([100]);

    notifyIncident.mockResolvedValue(DELIVERED);
    await raiseFreeUsageAlerts(serviceDb);
    expect(notifyIncident).toHaveBeenCalledTimes(2);
    const [left] = await serviceDb.query<{ open: string }>(
      `select count(*)::text as open from public.free_usage_budget_alerts where reported_at is null`,
    );
    expect(left?.open).toBe('0');
    await raiseFreeUsageAlerts(serviceDb);
    expect(notifyIncident).toHaveBeenCalledTimes(2);
  });

  it('raises a trip nobody received for 30 days, hourly after the first (0516)', async () => {
    const STOP = ofRoom(0.5);
    await openPublicFree({ ceiling: 25 * STOP, perAccount: STOP, floor: STOP });
    const [account] = await makeAccounts('ea-public-unseen', 1, false);
    expect((await spend(account!, 'unseen-0001', STOP)).ok).toBe(true);
    const crossedAgo = (age: string) =>
      serviceDb.execute(
        `update public.free_usage_budget_alerts
            set crossed_at = now() - $1::interval, claimed_until = null`,
        [age],
      );

    notifyIncident.mockReset();
    notifyIncident.mockResolvedValue(UNDELIVERED);
    await crossedAgo('3 days');
    await raiseFreeUsageAlerts(serviceDb);
    await raiseFreeUsageAlerts(serviceDb);
    expect(notifyIncident).toHaveBeenCalledTimes(1);

    await serviceDb.execute(
      `update public.free_usage_budget_alerts set claimed_until = now() - interval '1 second'
        where claimed_until <= now() + interval '1 hour'`,
    );
    notifyIncident.mockResolvedValue(DELIVERED);
    await raiseFreeUsageAlerts(serviceDb);
    await raiseFreeUsageAlerts(serviceDb);
    expect(notifyIncident).toHaveBeenCalledTimes(2);

    await serviceDb.execute(`update public.free_usage_budget_alerts set reported_at = null`);
    await crossedAgo('31 days');
    await raiseFreeUsageAlerts(serviceDb);
    expect(notifyIncident).toHaveBeenCalledTimes(2);
  });

  it('pages a stop that refuses below 100%, when what is left is too little for a turn', async () => {
    const TURN = ofRoom(0.2);
    const STOP = TURN * 2.5;
    await openPublicFree({ ceiling: 25 * STOP, perAccount: STOP, floor: STOP });
    const [account] = await makeAccounts('ea-public-uneven', 1, false);
    expect((await spend(account!, 'uneven-0001', TURN)).ok).toBe(true);
    expect((await spend(account!, 'uneven-0002', TURN)).ok).toBe(true);
    expect(await begin(account!, 'uneven-0003', TURN)).toMatchObject({
      ok: false,
      reason: 'public_budget_exhausted',
    });
    const [trip] = await serviceDb.query<{ committed: string; stop: string }>(
      `select committed_microusd::text as committed, limit_microusd::text as stop
         from public.free_usage_budget_alerts
        where line_id = 'public_free_all_day' and threshold_pct = 100`,
    );
    expect(trip).toEqual({ committed: String(2 * TURN), stop: String(STOP) });

    notifyIncident.mockReset();
    notifyIncident.mockResolvedValue(DELIVERED);
    await raiseFreeUsageAlerts(serviceDb);
    expect(notifyIncident).toHaveBeenCalledTimes(1);
    expect(notifyIncident.mock.calls[0]?.[0]?.subject).toContain('public_free_all_day');
  });

  it('holds an alert claimed by a sweep away from an overlapping one', async () => {
    const STOP = ofRoom(0.5);
    await openPublicFree({ ceiling: 25 * STOP, perAccount: STOP, floor: STOP });
    const [account] = await makeAccounts('ea-public-claim', 1, false);
    expect((await spend(account!, 'claim-0001', STOP)).ok).toBe(true);

    const taken = await serviceDb.query(`select * from public.free_usage_take_alerts(50)`);
    expect(taken.length).toBe(3);
    expect(await serviceDb.query(`select * from public.free_usage_take_alerts(50)`)).toEqual([]);
    await serviceDb.execute(
      `select public.free_usage_settle_alert('public_free_all_day',
         (now() at time zone 'UTC')::date, 100, false, false)`,
    );
    const retaken = await serviceDb.query<{ threshold_pct: number }>(
      `select threshold_pct from public.free_usage_take_alerts(50)`,
    );
    expect(retaken.map((row) => row.threshold_pct)).toEqual([100]);
  });

  it('admits pre-cohort accounts with the cohort off without the controls row lock, and the stop stays exact', async () => {
    const STOP = 60_000;
    const HOLD = 7_000;
    await openPublicFree({ ceiling: STOP, perAccount: 1, floor: STOP });
    // existing = true: created before existing_accounts_before, so 0440 would
    // try to grandfather each of them into the closed cohort on every request.
    const accounts = await makeAccounts('ea-prelaunch', 30, true);
    const stalled = Symbol('stalled');
    const results = await serviceDb.transaction(async (tx) => {
      await tx.query(`select id from public.free_usage_controls where id for update`);
      return Promise.race([
        Promise.all(
          accounts.flatMap((userId) =>
            [0, 1, 2].map((turn) => begin(userId, `pre-${userId}-${turn}`, HOLD)),
          ),
        ),
        new Promise<typeof stalled>((resolve) => setTimeout(() => resolve(stalled), 4_000)),
      ]);
    });
    expect(results).not.toBe(stalled);
    if (results === stalled) return;
    const admitted = results.filter((result) => result.ok);
    expect(admitted.length).toBe(Math.floor(STOP / HOLD));
    expect(
      results.every(
        (result) =>
          result.ok || (result.code === 'program_refused' && result.reason === 'capacity_busy'),
      ),
    ).toBe(true);
    expect((await counters())['public_free_all_day']).toEqual({
      held: admitted.length * HOLD,
      spent: 0,
    });
    const [members] = await serviceDb.query<{ count: string }>(
      `select count(*)::text from public.early_access_cohort_members`,
    );
    expect(members?.count).toBe('0');
  });

  it('pages a scaled stop once below its ceiling and once at it, never twice for one state', async () => {
    const SHARE = ofRoom(0.5);
    await openPublicFree({ ceiling: 2 * SHARE, perAccount: SHARE, floor: SHARE });
    const [first, second, third] = await makeAccounts('ea-public-levels', 3, false);

    expect((await spend(first!, 'levels-0001', SHARE)).ok).toBe(true);
    expect(await begin(first!, 'levels-0002', SHARE)).toMatchObject({
      ok: false,
      reason: 'public_budget_exhausted',
    });
    expect((await spend(second!, 'levels-0003', SHARE)).ok).toBe(true);
    expect(await begin(second!, 'levels-0004', SHARE)).toMatchObject({ ok: false });
    expect(await begin(third!, 'levels-0005', SHARE)).toMatchObject({
      ok: false,
      reason: 'public_budget_exhausted',
    });

    const trips = await serviceDb.query<{ at_ceiling: boolean; stop: string }>(
      `select at_ceiling, limit_microusd::text as stop from public.free_usage_budget_alerts
        where line_id = 'public_free_all_day' and threshold_pct = 100 order by at_ceiling`,
    );
    expect(trips).toEqual([
      { at_ceiling: false, stop: String(SHARE) },
      { at_ceiling: true, stop: String(2 * SHARE) },
    ]);

    notifyIncident.mockReset();
    notifyIncident.mockResolvedValue(DELIVERED);
    await raiseFreeUsageAlerts(serviceDb);
    expect(notifyIncident).toHaveBeenCalledTimes(2);
    await raiseFreeUsageAlerts(serviceDb);
    expect(notifyIncident).toHaveBeenCalledTimes(2);
  });

  it('gives every line an account share and keeps the hold cap within its range (0463)', async () => {
    const lines = await serviceDb.query<{
      id: string;
      max_hold_pct: number | null;
      account_alert_pct: number;
    }>(
      `select id, max_hold_pct, account_alert_pct from public.free_usage_budget_lines order by id`,
    );
    expect(lines.every((line) => line.account_alert_pct === 25)).toBe(true);
    await expect(
      serviceDb.execute(
        `update public.free_usage_budget_lines set max_hold_pct = 0 where id = 'public_free_all_day'`,
      ),
    ).rejects.toThrow(/max_hold_pct_range/);
  });

  it('caps one hold at its share of the stop and refuses a turn too large for it without a trip', async () => {
    const STOP = 1_000_000;
    await openPublicFree({ ceiling: STOP, perAccount: 1, floor: STOP, maxHoldPct: 10 });
    const [account] = await makeAccounts('ea-public-cap', 1, false);

    const tooLarge = await beginFreeTrialRequest({
      userId: account!,
      requestId: 'cap-0001',
      estimatedMicrousd: 500_000,
      minimumMicrousd: 150_000,
      leaseSeconds: 900,
      provider: PROVIDER,
      model: MODEL,
    });
    expect(tooLarge).toEqual({ ok: false, code: 'budget_reached', resetAt: null });

    const capped = await beginFreeTrialRequest({
      userId: account!,
      requestId: 'cap-0002',
      estimatedMicrousd: 500_000,
      minimumMicrousd: 20_000,
      leaseSeconds: 900,
      provider: PROVIDER,
      model: MODEL,
    });
    expect(capped).toMatchObject({
      ok: true,
      reservation: { reservedMicrousd: STOP / 10, heldAtCap: true },
    });
    // Without an estimate the hold is the cap, not the whole room.
    expect(await begin(account!, 'cap-0003')).toMatchObject({
      ok: true,
      reservation: { reservedMicrousd: STOP / 10 },
    });
    const [alerts] = await serviceDb.query<{ trips: string }>(
      `select count(*)::text as trips from public.free_usage_budget_alerts where threshold_pct = 100`,
    );
    expect(alerts?.trips).toBe('0');
  });

  it('takes ten accounts with turns in flight to hold a capped stop shut when nothing else is committed', async () => {
    const STOP = 1_000_000;
    await openPublicFree({ ceiling: STOP, perAccount: 1, floor: STOP, maxHoldPct: 10 });
    const accounts = await makeAccounts('ea-public-crowd', 12, false);
    const results = [];
    for (const [index, userId] of accounts.entries()) {
      results.push(
        await beginFreeTrialRequest({
          userId,
          requestId: `crowd-cap-${index}`,
          estimatedMicrousd: 2 * STOP,
          minimumMicrousd: 10_000,
          leaseSeconds: 900,
          provider: PROVIDER,
          model: MODEL,
        }),
      );
    }
    expect(results.filter((result) => result.ok)).toHaveLength(10);
    expect(results.slice(10)).toEqual([
      expect.objectContaining({ ok: false, reason: 'capacity_busy' }),
      expect.objectContaining({ ok: false, reason: 'capacity_busy' }),
    ]);
    expect((await counters())['public_free_all_day']).toEqual({ held: STOP, spent: 0 });
  });

  it('grows the cap with the line as accounts become active, counting the account asking', async () => {
    // Between floor and ceiling the line is per-account times active accounts.
    const PER_ACCOUNT = ofRoom(1);
    const LITTLE = PER_ACCOUNT / 25;
    await openPublicFree({
      ceiling: 10 * PER_ACCOUNT,
      perAccount: PER_ACCOUNT,
      floor: PER_ACCOUNT / 2,
      maxHoldPct: 10,
    });
    const [first, second, third, fourth] = await makeAccounts('ea-public-scale', 4, false);
    const ask = (userId: string, requestId: string) =>
      beginFreeTrialRequest({
        userId,
        requestId,
        estimatedMicrousd: 5 * PER_ACCOUNT,
        minimumMicrousd: LITTLE,
        leaseSeconds: 900,
        provider: PROVIDER,
        model: MODEL,
      });

    // No account is active yet; the first counts itself, so the line is one
    // account's amount, above the floor, and the cap is a tenth of that.
    expect(await ask(first!, 'scale-0001')).toMatchObject({
      ok: true,
      reservation: { reservedMicrousd: PER_ACCOUNT / 10, heldAtCap: true },
    });
    expect((await begin(second!, 'scale-0002', LITTLE)).ok).toBe(true);
    expect((await begin(third!, 'scale-0003', LITTLE)).ok).toBe(true);
    // Three active and the fourth asking: four accounts' amount.
    expect(await ask(fourth!, 'scale-0004')).toMatchObject({
      ok: true,
      reservation: { reservedMicrousd: (4 * PER_ACCOUNT) / 10, heldAtCap: true },
    });
    // An account already active is not counted twice.
    expect(await ask(first!, 'scale-0005')).toMatchObject({
      ok: true,
      reservation: { reservedMicrousd: (4 * PER_ACCOUNT) / 10 },
    });
  });

  describe('the part of the stop kept for accounts below their share (0515)', () => {
    const SHARE = SEEDED_STOP.perAccount;
    const STOP = SEEDED_STOP.floor;
    const chat = (userId: string, requestId: string, estimate = STOP / 10, least = STOP / 100) =>
      beginFreeTrialRequest({
        userId,
        requestId,
        estimatedMicrousd: estimate,
        minimumMicrousd: least,
        leaseSeconds: 900,
        provider: PROVIDER,
        model: MODEL,
      });

    /** Turns that settle at all they held, until the account is refused. */
    async function spendAllItCan(userId: string, turns = 20) {
      let last: Awaited<ReturnType<typeof chat>> | undefined;
      for (let turn = 0; turn < turns; turn += 1) {
        last = await chat(userId, `heavy-${userId}-${turn}`, small.stop / 10, small.stop / 100);
        if (!last.ok) return last;
        await settleFreeTrialRequest({
          reservation: last.reservation,
          outcome: 'completed',
          cost: { tokenMicrousd: last.reservation.reservedMicrousd, toolMicrousd: 0 },
        });
      }
      return last;
    }

    const trips = async () => {
      const [row] = await serviceDb.query<{ n: number }>(
        `select count(*)::int as n from public.free_usage_budget_alerts where threshold_pct = 100`,
      );
      return row?.n;
    };

    /**
     * The seeded day in small: 40 shares at its floor and 100 at its ceiling,
     * with shares one account may use at least 25 of, so that one account can
     * spend the open half, as every account with the allowance of 2026 can.
     */
    const small = { share: ofRoom(1 / 25), stop: 40 * ofRoom(1 / 25) };
    const openSmallDay = () =>
      openPublicFree({
        ceiling: 100 * small.share,
        perAccount: small.share,
        floor: small.stop,
        maxHoldPct: 10,
        reservePct: 50,
      });
    const smallChat = (userId: string, requestId: string) =>
      chat(userId, requestId, small.stop / 10, small.stop / 100);

    beforeEach(() => openPublicFree({ ...SEEDED_STOP, maxHoldPct: 10, reservePct: 50 }));

    it('is what migration 0515 sets on the public Free day', async () => {
      const sql = readFileSync(
        join(process.cwd(), 'db/neon/0515_free_stop_keeps_room_for_every_account.sql'),
        'utf8',
      );
      expect(sql).toMatch(/set shared_reserve_pct = 50,[\s\S]*?where id = 'public_free_all_day';/);
    });

    it('leaves Free open to everyone else after a few accounts spend all they can', async () => {
      await openSmallDay();
      const heavies = await makeAccounts('ea-reserve-heavy', 4, false);
      for (const heavy of heavies) {
        expect(await spendAllItCan(heavy)).toMatchObject({
          ok: false,
          code: 'program_refused',
          reason: 'public_budget_exhausted',
          resetAt: expect.any(String),
        });
      }
      const committed = (await counters())['public_free_all_day']!;
      // Half the day, plus at most the share each later account still had.
      expect(committed.spent).toBeLessThanOrEqual(small.stop / 2 + heavies.length * small.share);
      expect(committed.spent).toBeGreaterThanOrEqual(small.stop / 2);
      // Refused at their own share: the stop itself has not tripped.
      expect(await trips()).toBe(0);

      const [newcomer] = await makeAccounts('ea-reserve-new', 1, false);
      expect(await smallChat(newcomer!, 'reserve-new-1')).toMatchObject({
        ok: true,
        reservation: { reservedMicrousd: small.share },
      });
      // What the client shows agrees with what the turn is told.
      const preview = (userId: string) =>
        previewFreeUsageStop(scoped(userId), { userId, providers: [PROVIDER], feature: 'chat' });
      const [another] = await makeAccounts('ea-reserve-other', 1, false);
      expect(await preview(another!)).toBeNull();
      expect(await preview(heavies[0]!)).toMatchObject({ reason: 'public_budget_exhausted' });
    });

    it('counts what AGI paid for failed turns and voice toward an account’s share', async () => {
      await openSmallDay();
      const [failing, talker, filler] = await makeAccounts('ea-reserve-own', 3, false);
      const lost = await smallChat(failing!, 'reserve-lost');
      expect(lost.ok).toBe(true);
      if (!lost.ok) return;
      await settleFreeTrialRequest({
        reservation: lost.reservation,
        outcome: 'failed',
        cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: small.share },
      });
      await recordFreeVoiceSpend({
        userId: talker!,
        provider: 'openai',
        providerCostMicrousd: small.share,
        sourceRef: 'reserve-voice',
      });
      await spendAllItCan(filler!);
      const AT_ITS_SHARE = { ok: false, reason: 'public_budget_exhausted' };
      expect(await smallChat(failing!, 'reserve-lost-2')).toMatchObject(AT_ITS_SHARE);
      expect(await smallChat(talker!, 'reserve-voice-2')).toMatchObject(AT_ITS_SHARE);
      expect(await trips()).toBe(0);
    });

    it('never holds past the stop when everyone asks at once', async () => {
      await openSmallDay();
      const crowd = await makeAccounts('ea-reserve-crowd', 90, false);
      const results = await Promise.all(
        crowd.map((userId) => smallChat(userId, `crowd-${userId}`)),
      );
      const held = results.reduce(
        (sum, result) => sum + (result.ok ? result.reservation.reservedMicrousd : 0),
        0,
      );
      const stop = await publicStop();
      expect(held).toBeLessThanOrEqual(stop);
      expect((await counters())['public_free_all_day']).toEqual({ held, spent: 0 });
      // The stop grows with the accounts it admits, so a crowd of new ones fills it to the brim.
      expect(held).toBeGreaterThan(stop - small.share);
      expect(results.filter((result) => result.ok).length).toBeGreaterThan(20);
    });

    it('answers busy, not spent, while turns in flight fill the day, and lets the next turn in when they end', async () => {
      const HOLD = 105_000;
      const inFlight = await makeAccounts('ea-busy-flight', 260, false);
      const held: Array<Extract<Awaited<ReturnType<typeof chat>>, { ok: true }>> = [];
      let firstRefusal: Awaited<ReturnType<typeof chat>> | undefined;
      for (const userId of inFlight) {
        const turn = await chat(userId, `busy-${userId}`, HOLD, HOLD);
        if (!turn.ok) {
          firstRefusal = turn;
          break;
        }
        held.push(turn);
      }
      const BUSY = { ok: false, code: 'program_refused', reason: 'capacity_busy', resetAt: null };
      expect(firstRefusal).toMatchObject(BUSY);
      const [waiting] = await makeAccounts('ea-busy-next', 1, false);
      expect(await chat(waiting!, 'busy-next-1', HOLD, HOLD)).toMatchObject(BUSY);
      // The holds count in full: the published ceiling is never passed.
      const [last] = await makeAccounts('ea-busy-last', 1, false);
      const rest = 25_000_000 - held.length * HOLD;
      expect(rest).toBeGreaterThan(0);
      expect(await chat(last!, 'busy-last', rest, rest)).toMatchObject({ ok: true });
      expect((await counters())['public_free_all_day']).toEqual({ held: 25_000_000, spent: 0 });
      expect(await trips()).toBe(0);
      // Code from before this migration records the refusal itself: still no trip.
      await scoped(waiting!).execute(
        `select public.free_usage_record_stop('public_free', '${PROVIDER}')`,
      );
      expect(await trips()).toBe(0);
      expect(
        await previewFreeUsageStop(scoped(waiting!), {
          userId: waiting!,
          providers: [PROVIDER],
          feature: 'chat',
        }),
      ).toBeNull();

      await settleFreeTrialRequest({
        reservation: held[0]!.reservation,
        outcome: 'completed',
        cost: { tokenMicrousd: 1_000, toolMicrousd: 0 },
      });
      expect(await chat(waiting!, 'busy-next-2', 100_000, 100_000)).toMatchObject({ ok: true });
    });

    it('records no trip when an account with a sliver of its share left is refused', async () => {
      await openSmallDay();
      const [filler, nearly] = await makeAccounts('ea-reserve-sliver', 2, false);
      const SLIVER = small.share / 10;
      expect((await spend(nearly!, 'sliver-own', small.share - SLIVER)).ok).toBe(true);
      await spendAllItCan(filler!);

      expect(await chat(nearly!, 'sliver-refused', 4 * SLIVER, 2 * SLIVER)).toMatchObject({
        ok: false,
        reason: 'public_budget_exhausted',
        resetAt: expect.any(String),
      });
      expect(await trips()).toBe(0);
      expect(await chat(nearly!, 'sliver-fits', 4 * SLIVER, SLIVER / 2)).toMatchObject({
        ok: true,
        reservation: { reservedMicrousd: SLIVER },
      });
    });

    describe('one network (open question 20)', () => {
      const HOLD = 105_000;
      const onNetwork = (
        userId: string,
        requestId: string,
        networkId: string,
        hold = HOLD,
        more: Partial<Parameters<typeof beginFreeTrialRequest>[0]> = {},
      ) =>
        beginFreeTrialRequest({
          userId,
          requestId,
          estimatedMicrousd: hold,
          leaseSeconds: 60,
          provider: PROVIDER,
          model: MODEL,
          networkId,
          ...more,
        });
      /** What the store counts for the one network of a case: holds and spending together, and spending. */
      const counted = async () => {
        const store = keyValue.store as ReturnType<typeof createMemoryKeyValueStore>;
        const read = async (kind: 'total' | 'spent') => {
          const { keys } = await store.scan('0', {
            match: `free-usage:network:${kind}:*`,
            count: 10,
          });
          return keys[0] ? Number(await store.get(keys[0])) : 0;
        };
        return { total: await read('total'), spent: await read('spent') };
      };
      const waitUntil = async (holds: () => Promise<boolean>) => {
        for (let attempt = 0; attempt < 200; attempt += 1) {
          if (await holds()) return;
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        throw new Error('the awaited state never came');
      };
      const finish = async (
        turn: Awaited<ReturnType<typeof onNetwork>>,
        tokenMicrousd: number,
      ): Promise<void> => {
        if (!turn.ok) throw new Error('turn refused');
        await settleFreeTrialRequest({
          reservation: turn.reservation,
          outcome: 'completed',
          cost: { tokenMicrousd, toolMicrousd: 0 },
        });
      };
      beforeEach(() => {
        keyValue.store = createMemoryKeyValueStore();
      });
      afterAll(() => {
        keyValue.store = null;
      });

      it('stops one person with a hundred accounts at a quarter of the day, and nobody else', async () => {
        const mine = await makeAccounts('ea-net-farm', 100, false);
        let refused: Awaited<ReturnType<typeof onNetwork>> | undefined;
        for (const userId of mine) {
          const turn = await onNetwork(userId, `farm-${userId}`, '203.0.113.7', SHARE);
          if (!turn.ok) {
            refused = turn;
            break;
          }
          await finish(turn, SHARE);
        }
        expect(refused).toMatchObject({
          code: 'program_refused',
          reason: 'network_limit',
          resetAt: expect.any(String),
        });
        expect((await counters())['public_free_all_day']).toEqual({ held: 0, spent: 6_250_000 });
        expect(await trips()).toBe(0);

        const [neighbour] = await makeAccounts('ea-net-other', 1, false);
        expect(await onNetwork(neighbour!, 'net-other', '198.51.100.4')).toMatchObject({
          ok: true,
        });
      });

      it('lets a school behind one address work: what turns cost counts, not what they hold', async () => {
        const pupils = await makeAccounts('ea-net-school', 100, false);
        for (const userId of pupils) {
          await finish(await onNetwork(userId, `school-${userId}`, '203.0.113.7'), 1_000);
        }
        expect((await counters())['public_free_all_day']).toEqual({ held: 0, spent: 100_000 });
      });

      it("asks a turn to try again while the network's turns in flight fill its cap, and takes the same request after", async () => {
        const pupils = await makeAccounts('ea-net-flight', 61, false);
        const turns = [];
        for (const userId of pupils.slice(0, 59)) {
          turns.push(await onNetwork(userId, `flight-${userId}`, '203.0.113.7'));
        }
        expect(turns.every((turn) => turn.ok)).toBe(true);
        const waiting = pupils[60]!;
        expect(await onNetwork(waiting, 'flight-wait', '203.0.113.7')).toMatchObject({
          reason: 'capacity_busy',
          resetAt: null,
        });
        await finish(turns[0]!, 1_000);
        expect(await onNetwork(waiting, 'flight-wait', '203.0.113.7')).toMatchObject({ ok: true });
      });

      it('gives the network its hold back when the reservation cannot be written', async () => {
        const [userId] = await makeAccounts('ea-net-throws', 1, false);
        await expect(
          onNetwork(userId!, 'net-throws', '203.0.113.7', HOLD, { conversationId: 'no uuid' }),
        ).rejects.toThrow();
        expect(await counted()).toEqual({ total: 0, spent: 0 });
      });

      it('gives the network its hold back when the day fills before the reservation is written', async () => {
        const [userId] = await makeAccounts('ea-net-late', 1, false);
        let late: ReturnType<typeof onNetwork> | undefined;
        await serviceDb.transaction(async (tx) => {
          await tx.query(`select public.free_usage_lock_counters('public_free', now())`);
          late = onNetwork(userId!, 'net-late', '203.0.113.7');
          await waitUntil(async () => (await counted()).total === HOLD);
          await tx.execute(
            `insert into public.free_usage_budget_counters (line_id, period_start, held_microusd, spent_microusd)
             values ('public_free_all_day', (now() at time zone 'UTC')::date, 0, 25000000)
             on conflict (line_id, period_start) do update set spent_microusd = 25000000`,
          );
        });
        expect(await late).toMatchObject({ ok: false, reason: 'public_budget_exhausted' });
        expect(await counted()).toEqual({ total: 0, spent: 0 });
      });

      it('counts a sandbox that outlives its turn against the network of the turn', async () => {
        const SANDBOX = 40_000;
        const [userId] = await makeAccounts('ea-net-box', 1, false);
        const turn = await onNetwork(userId!, 'net-box', '203.0.113.7');
        if (!turn.ok) throw new Error('turn refused');
        const sandbox = await transferFreeTrialHold({
          parent: turn.reservation,
          requestId: 'net-box-sandbox',
          reservedMicrousd: SANDBOX,
          leaseSeconds: 60,
          provider: 'e2b',
          model: 'e2b',
        });
        await finish(turn, 1_000);
        expect(await counted()).toEqual({ total: SANDBOX + 1_000, spent: 1_000 });
        await finish({ ok: true, reservation: sandbox! }, 2_000);
        expect(await counted()).toEqual({ total: 3_000, spent: 3_000 });
      });

      it('charges the network for turns nobody finished what the shared day is charged: nothing', async () => {
        const [last, ...left] = await makeAccounts('ea-net-left', 60, false);
        const turns = await Promise.all(
          left.map((userId) =>
            onNetwork(userId, `left-${userId}`, '203.0.113.7', HOLD, { leaseSeconds: 1 }),
          ),
        );
        expect(turns.every((turn) => turn.ok)).toBe(true);
        expect(await onNetwork(last!, 'after-left', '203.0.113.7')).toMatchObject({
          reason: 'capacity_busy',
        });
        await new Promise((resolve) => setTimeout(resolve, 1_100));
        await releaseExpiredFreeTrialReservations(serviceDb, 500);
        expect((await counters())['public_free_all_day']).toEqual({ held: 0, spent: 0 });
        expect(await counted()).toEqual({ total: 0, spent: 0 });
        expect(await onNetwork(last!, 'after-left', '203.0.113.7')).toMatchObject({ ok: true });
      });

      it('books a turn on its network by the sweep when the store failed at its settlement', async () => {
        const [userId] = await makeAccounts('ea-net-store', 1, false);
        const turn = await onNetwork(userId!, 'net-store', '203.0.113.7', HOLD, {
          leaseSeconds: 1,
        });
        const store = keyValue.store;
        keyValue.store = null;
        await finish(turn, 1_000);
        keyValue.store = store;
        expect(await counted()).toEqual({ total: HOLD, spent: 0 });
        await new Promise((resolve) => setTimeout(resolve, 1_100));
        await releaseExpiredFreeTrialReservations(serviceDb, 500);
        expect(await counted()).toEqual({ total: 1_000, spent: 1_000 });
      });

      it('books a turn whose request is sent again while it settles', async () => {
        const [userId] = await makeAccounts('ea-net-again', 1, false);
        const turn = await onNetwork(userId!, 'net-again', '203.0.113.7');
        if (!turn.ok) throw new Error('turn refused');
        const waiting = (n: number) => async () => {
          const [row] = await serviceDb.query<{ n: number }>(
            `select count(*)::int as n from pg_stat_activity
              where datname = current_database() and wait_event_type = 'Lock'`,
          );
          return row!.n >= n;
        };
        let again: ReturnType<typeof onNetwork> | undefined;
        let settled: ReturnType<typeof settleFreeTrialRequest> | undefined;
        await serviceDb.transaction(async (tx) => {
          await tx.query(
            `select 1 from public.website_auto_economy_trial_usage where user_id = $1 for update`,
            [userId],
          );
          again = onNetwork(userId!, 'net-again', '203.0.113.7');
          again.catch(() => undefined);
          await waitUntil(waiting(1));
          settled = settleFreeTrialRequest({
            reservation: turn.reservation,
            outcome: 'completed',
            cost: { tokenMicrousd: 1_000, toolMicrousd: 0 },
          });
          await waitUntil(waiting(2));
        });
        expect(await settled).toBe(1_000);
        expect(await again).toMatchObject({ ok: false, repeated: 'in_progress' });
        expect((await counters())['public_free_all_day']).toEqual({ held: 0, spent: 1_000 });
        expect(await counted()).toEqual({ total: 1_000, spent: 1_000 });
      });
    });

    it('answers a refused request while another turn holds the shared counters', async () => {
      await openSmallDay();
      const [heavy, waiting] = await makeAccounts('ea-reserve-lock', 2, false);
      await spendAllItCan(heavy!);
      await serviceDb.transaction(async (tx) => {
        await tx.query(`select public.free_usage_lock_counters('public_free', now())`);
        const answer = await Promise.race([
          smallChat(heavy!, 'reserve-locked'),
          new Promise((resolve) => setTimeout(() => resolve('waited'), 2_000)),
        ]);
        expect(answer).toMatchObject({ ok: false, reason: 'public_budget_exhausted' });
      });
      expect(await smallChat(waiting!, 'reserve-after')).toMatchObject({ ok: true });
    });
  });

  it('names an account over its share of the stop, in the outlier log and in the trip alert', async () => {
    const STOP = ofRoom(1);
    await openPublicFree({ ceiling: STOP, perAccount: 1, floor: STOP });
    const [heavy, light, late] = await makeAccounts('ea-public-share', 3, false);
    expect((await begin(heavy!, 'share-0001', STOP * 0.15)).ok).toBe(true);
    const settledTurn = await begin(heavy!, 'share-0002', STOP * 0.2);
    if (!settledTurn.ok) throw new Error('turn refused');
    await settleFreeTrialRequest({
      reservation: settledTurn.reservation,
      outcome: 'completed',
      provider: PROVIDER,
      model: MODEL,
      usage: { promptTokens: 1_000, completionTokens: 1_000, totalTokens: 2_000 },
      cost: { tokenMicrousd: STOP * 0.12, toolMicrousd: 0 },
    });
    expect((await begin(light!, 'share-0003', STOP * 0.2)).ok).toBe(true);

    const named = await readFreeAccountShares(serviceDb, { lineId: null, periodDay: null, top: 0 });
    expect(named.map((account) => account.userId)).toEqual([heavy]);
    expect(named[0]).toMatchObject({
      lineId: 'public_free_all_day',
      limitMicrousd: STOP,
      alertPct: 25,
      overShare: true,
    });
    expect(named[0]!.committedMicrousd).toBeGreaterThan(STOP / 4);
    expect(named[0]!.committedMicrousd).toBeLessThan(STOP * 0.35);
    expect(await flagFreeUsageCostOutliers(serviceDb)).toBeGreaterThanOrEqual(1);

    const top = await readFreeAccountShares(serviceDb, {
      lineId: 'public_free_all_day',
      periodDay: null,
      top: 5,
    });
    expect(top.map((account) => [account.userId, account.overShare])).toEqual([
      [heavy, true],
      [light, false],
    ]);

    // Fill and trip the stop; its alert marks the heavy account over its
    // share and lists the light one among the largest committers.
    expect(await begin(late!, 'share-0004', STOP)).toMatchObject({
      ok: false,
      reason: 'public_budget_exhausted',
    });
    notifyIncident.mockReset();
    notifyIncident.mockResolvedValue(DELIVERED);
    await raiseFreeUsageAlerts(serviceDb);
    const trip = notifyIncident.mock.calls.find(([notification]) =>
      String(notification.subject).includes('Free budget stop'),
    )?.[0];
    expect(trip?.text).toContain('Accounts over 25% of the line at this sweep: 1.');
    expect(trip?.text).toMatch(new RegExp(`- ${heavy}: .*, over the share`));
    const lightLine = String(trip?.text)
      .split('\n')
      .find((line) => line.startsWith(`- ${light}:`));
    expect(lightLine).toContain('of the line');
    expect(lightLine).not.toContain('over the share');
    expect(trip?.publishStatus).toBe(false);
  });

  it('rejects a feature switch the program does not know', async () => {
    await expect(
      serviceDb.execute(`update public.free_usage_controls set disabled_features = '{serch}'`),
    ).rejects.toThrow(/disabled_features_known/);
  });

  describe('the usage summary reads the stop on a connection claimed for the account (0485)', () => {
    const PREVIEW = `select * from public.free_usage_admission_preview($1, $2, 'chat', 'provisional_free')`;
    const NOT_READ = /Free admission preview could not be read|Free program stop not read/;

    function pauseChat(): Promise<number> {
      return serviceDb.execute(
        `update public.free_usage_controls set disabled_features = '{chat}'`,
      );
    }

    function stopWarnings(warn: { mock: { calls: unknown[][] } }): unknown[] {
      return warn.mock.calls
        .map((call) => call[1])
        .filter((message) => NOT_READ.test(String(message)));
    }

    async function claimOn(db: DatabaseAdapter): Promise<{ claim: string | null; role: string }> {
      const [row] = await db.query<{ claim: string | null; role: string }>(
        `select public.current_app_user_id() as claim, current_user::text as role`,
      );
      return { claim: row?.claim || null, role: row?.role ?? '' };
    }

    it('is refused on a connection with no claim, and the refusal aborts a transaction it is sent in', async () => {
      await expect(serviceDb.query(PREVIEW, [OLD_ACCOUNT, PROVIDER])).rejects.toThrow(
        /free usage preview for another account/,
      );

      await serviceDb
        .transaction(async (tx) => {
          await expect(tx.query(PREVIEW, [OLD_ACCOUNT, PROVIDER])).rejects.toThrow(
            /free usage preview for another account/,
          );
          await expect(tx.query('select 1 as one')).rejects.toThrow(/transaction is aborted/);
          throw new Error('roll back');
        })
        .catch(() => undefined);
    });

    it('support assistant: reads a customer stop on the service connection, with no refused statement', async () => {
      const warn = vi.spyOn(logger, 'warn');
      try {
        const open = await getManagedUsageSummary(serviceDb, OLD_ACCOUNT);
        expect(open.has_usage_remaining).toBe(true);
        expect(open).not.toHaveProperty('program_stop');

        await pauseChat();
        const stopped = await getManagedUsageSummary(serviceDb, OLD_ACCOUNT);
        expect(stopped.has_usage_remaining).toBe(false);
        expect(stopped.program_stop).toMatchObject({ reason: 'feature_paused', resets_at: null });

        // One paused provider is a stop for that provider only: the composer stays open.
        await serviceDb.execute(
          `update public.free_usage_controls
              set disabled_features = '{}', disabled_providers = array[$1]`,
          [PROVIDER],
        );
        const oneProviderPaused = await getManagedUsageSummary(serviceDb, OLD_ACCOUNT);
        expect(oneProviderPaused.has_usage_remaining).toBe(true);
        expect(oneProviderPaused).not.toHaveProperty('program_stop');
        expect(stopWarnings(warn)).toEqual([]);
      } finally {
        warn.mockRestore();
      }
    });

    it('staff desk: shows a customer out of usage from the service connection, which carries no claim', async () => {
      const warn = vi.spyOn(logger, 'warn');
      try {
        await pauseChat();
        const context = await buildHandoffAccountContext(serviceDb, OLD_ACCOUNT);
        expect(context).toMatchObject({ planTier: 'free', hasUsageRemaining: false });
        expect(context).not.toHaveProperty('degraded');
        expect(stopWarnings(warn)).toEqual([]);
      } finally {
        warn.mockRestore();
      }
    });

    it('ends the claim with the read: the same connection then runs unclaimed, as the service role', async () => {
      const oneConnection = createDatabaseClient({
        provider: 'postgres',
        connectionString: connectionString!,
        poolSize: 1,
        statementTimeoutMs: 30_000,
      });
      try {
        await pauseChat();
        const serviceRole = (await claimOn(oneConnection)).role;
        expect(serviceRole).not.toBe('app_rls');

        const first = await getManagedUsageSummary(oneConnection, OLD_ACCOUNT);
        expect(first.program_stop).toMatchObject({ reason: 'feature_paused' });
        expect(await claimOn(oneConnection)).toEqual({ claim: null, role: serviceRole });

        // The connection has carried a claim, so it now reads an empty string where a new one
        // reads null: still no claim, and the stop is read again.
        const [raw] = await oneConnection.query<{ claim: string | null }>(
          `select public.current_app_user_id() as claim`,
        );
        expect(raw?.claim).toBe('');
        const second = await getManagedUsageSummary(oneConnection, OLD_ACCOUNT);
        expect(second.program_stop).toMatchObject({ reason: 'feature_paused' });
        expect(await claimOn(oneConnection)).toEqual({ claim: null, role: serviceRole });
      } finally {
        await oneConnection.dispose();
      }
    });

    it('reads its own account on a connection already claimed for it', async () => {
      const warn = vi.spyOn(logger, 'warn');
      try {
        await pauseChat();
        const summary = await getManagedUsageSummary(scoped(OLD_ACCOUNT), OLD_ACCOUNT);
        expect(summary.has_usage_remaining).toBe(false);
        expect(summary.program_stop).toMatchObject({ reason: 'feature_paused' });
        expect(stopWarnings(warn)).toEqual([]);
      } finally {
        warn.mockRestore();
      }
    });

    it('still refuses another account on a claimed connection, and the summary never replaces that claim', async () => {
      const [staff] = await makeAccounts('ea-staff', 1, true);
      await pauseChat();
      await expect(scoped(staff!).query(PREVIEW, [OLD_ACCOUNT, PROVIDER])).rejects.toThrow(
        /free usage preview for another account/,
      );

      const warn = vi.spyOn(logger, 'warn');
      try {
        await serviceDb
          .transaction(async (tx) => {
            await tx.execute('set local role app_rls');
            await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [staff]);

            const summary = await getManagedUsageSummary(tx, OLD_ACCOUNT);

            // The stop is lost on a staff-claimed connection, which is why the desk reads on the
            // service connection; the claim and the transaction are left exactly as they were.
            expect(summary).not.toHaveProperty('program_stop');
            expect(await claimOn(tx)).toEqual({ claim: staff, role: 'app_rls' });
            expect(stopWarnings(warn)).toEqual([
              'Free program stop not read: the connection is claimed for another account',
            ]);
            throw new Error('roll back');
          })
          .catch((error: unknown) => {
            if (!(error instanceof Error) || error.message !== 'roll back') throw error;
          });
      } finally {
        warn.mockRestore();
      }
    });

    it('not covered, by design: inside a caller transaction (fixtures only) the stop is not read; the transaction stays usable and unclaimed', async () => {
      const warn = vi.spyOn(logger, 'warn');
      try {
        await pauseChat();
        await serviceDb
          .transaction(async (tx) => {
            const role = (await claimOn(tx)).role;

            const summary = await getManagedUsageSummary(tx, OLD_ACCOUNT);

            // Chat is paused, and the summary still says usage remains: the stop is lost here.
            // No production caller hands the summary a transaction; admission still refuses.
            expect(summary.has_usage_remaining).toBe(true);
            expect(summary).not.toHaveProperty('program_stop');
            expect(await tx.query<{ one: number }>('select 1 as one')).toEqual([{ one: 1 }]);
            expect(await claimOn(tx)).toEqual({ claim: null, role });
            expect(stopWarnings(warn)).toEqual([
              'Free program stop not read: no connection could be claimed for the account',
            ]);
            throw new Error('roll back');
          })
          .catch((error: unknown) => {
            if (!(error instanceof Error) || error.message !== 'roll back') throw error;
          });
      } finally {
        warn.mockRestore();
      }
    });

    it('answers for an account its connection cannot see, without waiting on the transaction that holds it', async () => {
      const unseen = 'ea-unseen-0001';
      await pauseChat();
      await serviceDb
        .transaction(async (tx) => {
          await tx.execute(`insert into public.profiles (id) values ($1)`, [unseen]);

          await expect(
            previewFreeUsageStop(scoped(unseen), {
              userId: unseen,
              providers: [PROVIDER],
              feature: 'chat',
            }),
          ).resolves.toEqual({ reason: 'feature_paused', resetAt: null });
          throw new Error('roll back');
        })
        .catch((error: unknown) => {
          if (!(error instanceof Error) || error.message !== 'roll back') throw error;
        });
      const [row] = await serviceDb.query<{ present: boolean }>(
        `select exists (select 1 from public.profiles where id = $1) as present`,
        [unseen],
      );
      expect(row?.present).toBe(false);
    });
  });
});
