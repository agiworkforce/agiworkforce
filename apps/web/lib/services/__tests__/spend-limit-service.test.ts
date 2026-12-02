import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
const alertMocks = vi.hoisted(() => ({
  dispatchSpendAlertIfDue: vi.fn(async () => ({ dispatched: false, reason: 'not_due' })),
  announceSpendCeilingCrossings: vi.fn(async () => 0),
}));
vi.mock('@/lib/services/spend-alert-service', async (importOriginal) => ({
  ...(await importOriginal<SpendAlertServiceModule>()),
  dispatchSpendAlertIfDue: alertMocks.dispatchSpendAlertIfDue,
  announceSpendCeilingCrossings: alertMocks.announceSpendCeilingCrossings,
}));
const neon = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  getNeonDb: () => neon.db,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { creditsFromCents, creditsFromMicrousd, microusdFromCredits } from '@agiworkforce/types';
import {
  __clearSpendCacheForTests,
  deletePersonalSpendLimit,
  evaluateSpendLimit,
  invalidateSpendDecision,
  readPersonalSpendState,
  readSpendState,
  SPEND_CACHE_TTL_MS,
  upsertSpendLimit,
  upsertPersonalSpendLimit,
} from '../spend-limit-service';

type LoggerModule = typeof import('@/lib/logger');
type SpendAlertServiceModule = typeof import('@/lib/services/spend-alert-service');

const ORG = '11111111-1111-4111-8111-111111111111';
const MICROUSD_PER_LEDGER_CENT = 10_000;

function harness({
  cap = 10_000 as number | null,
  enforcement = 'block' as string,
  threshold = 80,
  spent = 5_000 as number | string,
  throws = false,
  ceilingCents = null as number | null,
  billingState = 'not_invoiced',
  noRow = false,
} = {}) {
  const query = vi.fn(async (_sql?: string, _params?: unknown[]) => {
    if (throws) throw new Error('billing table unavailable');
    if (noRow) return [];
    const governed = cap !== null && enforcement === 'block';
    const ceiling = ceilingCents ?? (governed ? cap : null);
    return [
      {
        monthly_cap_microusd: cap === null ? null : cap * MICROUSD_PER_LEDGER_CENT,
        enforcement: cap === null ? null : enforcement,
        alert_threshold_pct: cap === null ? null : threshold,
        spent_microusd: typeof spent === 'string' ? spent : spent * MICROUSD_PER_LEDGER_CENT,
        governed: ceiling !== null,
        billing_state: billingState,
        ceiling_microusd: ceiling === null ? null : ceiling * MICROUSD_PER_LEDGER_CENT,
        ceiling_source:
          ceiling === null ? null : ceilingCents !== null ? 'contract' : 'customer_limit',
      },
    ];
  });
  const db = { query, execute: vi.fn() } as unknown as DatabaseAdapter;
  neon.db = db;
  return { db, query };
}

beforeEach(() => {
  vi.clearAllMocks();
  __clearSpendCacheForTests();
});

describe('readSpendState', () => {
  it('reads the cap and the month-to-date spend in one round trip', async () => {
    // Two queries would double the latency this adds to every governed turn,
    // and could disagree if a write landed between them.
    const h = harness();
    await readSpendState(ORG);
    expect(h.query).toHaveBeenCalledTimes(1);
  });

  it('counts in-flight holds as well as settled spend, from the funding organization', async () => {
    // Settled cost alone let every member's in-flight turn run past the cap.
    const h = harness();
    await readSpendState(ORG);
    const sql = String(h.query.mock.calls[0]?.[0]);

    expect(sql).toContain('organization_month_spend_microusd($1::uuid)');
    expect(sql).toContain('spend.settled_microusd + spend.held_microusd');
    expect(sql).toContain('organization_spend_ceiling_microusd($1::uuid)');
  });

  it('throws when the state returns no row rather than reporting no limit', async () => {
    harness({ noRow: true });
    await expect(readSpendState(ORG)).rejects.toThrow();
  });

  it('reports the organization ceiling and billing state beside the customer limit', async () => {
    harness({ cap: null, ceilingCents: 20_000, spent: 5_000, billingState: 'activation_pending' });
    const state = await readSpendState(ORG);

    expect(state.configured).toBe(false);
    expect(state.ceiling).toEqual({
      ceilingCredits: creditsFromCents(20_000),
      source: 'contract',
      billingState: 'activation_pending',
      usedPct: 25,
    });
  });

  it('reports an unconfigured workspace rather than a zero cap', async () => {
    // A zero cap would refuse every turn. "No limit" and "a limit of nothing"
    // must never collapse into the same value.
    harness({ cap: null });
    const state = await readSpendState(ORG);

    expect(state.configured).toBe(false);
    expect(state.monthlyCapCredits).toBeNull();
    expect(state.usedPct).toBeNull();
  });

  it('states the cap and the month-to-date spend in credits, never in money', async () => {
    harness({ cap: 10_000, spent: 5_000 });
    const state = await readSpendState(ORG);

    expect(state.monthlyCapCredits).toBe(creditsFromCents(10_000));
    expect(state.spentCredits).toBe(creditsFromCents(5_000));
    expect(state).not.toHaveProperty('monthlyCapCents');
    expect(state).not.toHaveProperty('spentCents');
  });

  it('reads a cap of an odd number of credits exactly, in micro-dollars', async () => {
    // A credit is half a cent: a cap stored in whole cents turned 5 credits into 6.
    const h = harness();
    h.query.mockResolvedValueOnce([
      {
        monthly_cap_microusd: microusdFromCredits(5),
        enforcement: 'block',
        alert_threshold_pct: 80,
        spent_microusd: microusdFromCredits(5),
        governed: true,
        billing_state: 'not_invoiced',
        ceiling_microusd: microusdFromCredits(5),
        ceiling_source: 'customer_limit',
      },
    ]);
    const state = await readSpendState(ORG);

    expect(state.monthlyCapCredits).toBe(5);
    expect(state.overCap).toBe(true);
    expect(String(h.query.mock.calls[0]?.[0])).toContain('l.monthly_cap_microusd');
  });

  it('computes the used percentage against the cap', async () => {
    harness({ cap: 10_000, spent: 2_500 });
    expect((await readSpendState(ORG)).usedPct).toBe(25);
  });

  it('sums a numeric string rather than concatenating it', async () => {
    harness({ spent: '75000000' });
    expect((await readSpendState(ORG)).spentCredits).toBe(creditsFromMicrousd(75_000_000));
  });

  it('flags the alert threshold separately from the cap', async () => {
    harness({ cap: 10_000, threshold: 80, spent: 8_500 });
    const state = await readSpendState(ORG);

    expect(state.overThreshold).toBe(true);
    expect(state.overCap).toBe(false);
  });
});

describe('workspace-wide aggregation', () => {
  it('reads the cap and the total through the privileged adapter by default', async () => {
    const h = harness({ enforcement: 'block', cap: 10_000, spent: 10_000 });
    const decision = await evaluateSpendLimit(ORG);

    expect(h.query).toHaveBeenCalledTimes(1);
    expect(decision.code).toBe('over_cap');
  });

  it('reports the same total from the settings read as from enforcement', async () => {
    harness({ enforcement: 'block', cap: 10_000, spent: 10_000 });

    expect((await readSpendState(ORG)).overCap).toBe(true);
    expect((await evaluateSpendLimit(ORG)).state?.overCap).toBe(true);
  });
});

describe('evaluateSpendLimit', () => {
  it('allows a personal-scope caller', async () => {
    const h = harness();
    expect((await evaluateSpendLimit(null)).code).toBe('ungoverned');
    expect(h.query).not.toHaveBeenCalled();
  });

  it('allows a workspace with no limit', async () => {
    harness({ cap: null });
    expect((await evaluateSpendLimit(ORG)).allowed).toBe(true);
  });

  it('refuses a blocking workspace that is over its cap', async () => {
    harness({ enforcement: 'block', cap: 10_000, spent: 10_000 });
    const decision = await evaluateSpendLimit(ORG);

    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('over_cap');
    expect(decision.reason).toMatch(/monthly spend limit/i);
  });

  it('NOTIFY never refuses, however far over the cap', async () => {
    // notify exists so a finance owner can watch a budget before deciding to
    // enforce it. Turning it into a refusal is the opposite of what they asked.
    harness({ enforcement: 'notify', cap: 10_000, spent: 90_000 });
    expect((await evaluateSpendLimit(ORG)).allowed).toBe(true);
  });

  it('OFF never refuses', async () => {
    harness({ enforcement: 'off', cap: 10_000, spent: 90_000 });
    expect((await evaluateSpendLimit(ORG)).allowed).toBe(true);
  });

  it('allows a blocking workspace still under its cap', async () => {
    harness({ enforcement: 'block', cap: 10_000, spent: 9_999 });
    expect((await evaluateSpendLimit(ORG)).allowed).toBe(true);
  });

  it('refuses work when the billing lookup fails, and does not cache the refusal', async () => {
    // A turn that cannot be shown to be within budget must not start spending.
    const h = harness({ throws: true });
    const decision = await evaluateSpendLimit(ORG, { now: 1_000 });

    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('unavailable');
    await evaluateSpendLimit(ORG, { now: 1_001 });
    expect(h.query).toHaveBeenCalledTimes(2);
  });

  it('refuses an organization whose managed spend is suspended for billing', async () => {
    harness({ cap: null, ceilingCents: 0, billingState: 'suspended', spent: 0 });
    const decision = await evaluateSpendLimit(ORG);

    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('billing_restricted');
  });

  it('refuses an organization at its contract ceiling with no customer limit', async () => {
    harness({ cap: null, ceilingCents: 10_000, billingState: 'active', spent: 10_000 });
    const decision = await evaluateSpendLimit(ORG);

    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('over_cap');
  });

  it('admits an organization under its contract ceiling', async () => {
    harness({ cap: null, ceilingCents: 10_000, billingState: 'active', spent: 9_000 });
    const decision = await evaluateSpendLimit(ORG);

    expect(decision.allowed).toBe(true);
    expect(decision.code).toBe('allowed');
  });

  it('reuses a decision within the cache window rather than re-summing', async () => {
    const h = harness();
    await evaluateSpendLimit(ORG, { now: 1_000 });
    await evaluateSpendLimit(ORG, { now: 1_000 + SPEND_CACHE_TTL_MS - 1 });
    expect(h.query).toHaveBeenCalledTimes(1);
  });

  it('recomputes once the cache window has passed', async () => {
    const h = harness();
    await evaluateSpendLimit(ORG, { now: 1_000 });
    await evaluateSpendLimit(ORG, { now: 1_000 + SPEND_CACHE_TTL_MS + 1 });
    expect(h.query).toHaveBeenCalledTimes(2);
  });

  it('frees a workspace at once when its cap is raised', async () => {
    // Otherwise an admin raising the cap watches their team stay blocked for a
    // window with no explanation.
    harness({ enforcement: 'block', cap: 10_000, spent: 10_000 });
    expect((await evaluateSpendLimit(ORG, { now: 1_000 })).allowed).toBe(false);

    invalidateSpendDecision(ORG);
    harness({ enforcement: 'block', cap: 50_000, spent: 10_000 });
    expect((await evaluateSpendLimit(ORG, { now: 1_000 })).allowed).toBe(true);
  });

  it('caches per organization, never across them', async () => {
    const other = '22222222-2222-4222-8222-222222222222';
    harness({ enforcement: 'block', cap: 10_000, spent: 10_000 });

    expect((await evaluateSpendLimit(ORG, { now: 1_000 })).allowed).toBe(false);
    harness({ cap: null });
    expect((await evaluateSpendLimit(other, { now: 1_000 })).allowed).toBe(true);
  });
});

describe('evaluateSpendLimit admin alerts', () => {
  it('offers every recomputed state to the alert dispatcher', async () => {
    harness({ enforcement: 'notify', spent: 9_000 });
    await evaluateSpendLimit(ORG, { now: 1_000 });

    expect(alertMocks.dispatchSpendAlertIfDue).toHaveBeenCalledTimes(1);
    const [organizationId, state] = alertMocks.dispatchSpendAlertIfDue.mock.calls[0] as unknown as [
      string,
      { overThreshold: boolean; enforcement: string },
    ];
    expect(organizationId).toBe(ORG);
    expect(state).toMatchObject({ overThreshold: true, enforcement: 'notify' });
  });

  it('does not re-offer a cached decision', async () => {
    harness({ enforcement: 'notify', spent: 9_000 });
    await evaluateSpendLimit(ORG, { now: 1_000 });
    await evaluateSpendLimit(ORG, { now: 2_000 });

    expect(alertMocks.dispatchSpendAlertIfDue).toHaveBeenCalledTimes(1);
  });

  it('still returns the decision when the announcement fails', async () => {
    alertMocks.dispatchSpendAlertIfDue.mockRejectedValueOnce(new Error('mail down'));
    harness({ enforcement: 'block', spent: 20_000 });

    const decision = await evaluateSpendLimit(ORG, { now: 1_000 });

    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('over_cap');
  });
});

describe('personal spend limit', () => {
  const USER = 'user_personal';
  const RESETS = new Date('2026-11-01T00:00:00.000Z');

  function personal(row: Record<string, unknown> | null, throws = false) {
    const query = vi.fn(async (_sql?: string, _params?: unknown[]) => {
      if (throws) throw new Error('billing table unavailable');
      return row ? [row] : [];
    });
    return { db: { query, execute: vi.fn() } as unknown as DatabaseAdapter, query };
  }

  it('reads the limit and the month spend past the plan from the database owner of both', async () => {
    const h = personal({
      monthly_cap_microusd: String(microusdFromCredits(2_000)),
      spent_microusd: String(microusdFromCredits(500)),
      resets_at: RESETS,
    });

    const state = await readPersonalSpendState(h.db, USER);

    expect(h.query).toHaveBeenCalledTimes(1);
    const [sql, params] = h.query.mock.calls[0]!;
    expect(String(sql)).toContain('public.personal_overage_spent_microusd($1)');
    expect(String(sql)).toContain('public.personal_spend_limits');
    expect(params).toEqual([USER]);
    expect(state).toEqual({
      configured: true,
      monthlyCapCredits: 2_000,
      spentCredits: 500,
      remainingCredits: 1_500,
      overCap: false,
      resetsAt: RESETS.toISOString(),
    });
  });

  it('reports no limit with the month spend when none is saved', async () => {
    const h = personal({
      monthly_cap_microusd: null,
      spent_microusd: String(microusdFromCredits(40)),
      resets_at: RESETS.toISOString(),
    });

    expect(await readPersonalSpendState(h.db, USER)).toEqual({
      configured: false,
      monthlyCapCredits: null,
      spentCredits: 40,
      remainingCredits: null,
      overCap: false,
      resetsAt: RESETS.toISOString(),
    });
  });

  it('marks the limit reached and never reports negative credits left', async () => {
    const h = personal({
      monthly_cap_microusd: microusdFromCredits(100),
      spent_microusd: microusdFromCredits(130),
      resets_at: RESETS,
    });

    const state = await readPersonalSpendState(h.db, USER);

    expect(state.overCap).toBe(true);
    expect(state.remainingCredits).toBe(0);
  });

  it('throws when the state cannot be read instead of reporting an unlimited account', async () => {
    await expect(readPersonalSpendState(personal(null, true).db, USER)).rejects.toThrow();
    await expect(readPersonalSpendState(personal(null).db, USER)).rejects.toThrow();
  });

  it('stores the limit in microUSD for the caller only', async () => {
    const h = personal({ user_id: USER });

    await upsertPersonalSpendLimit(h.db, USER, 2_000);

    const [sql, params] = h.query.mock.calls[0]!;
    expect(String(sql)).toContain('insert into public.personal_spend_limits');
    expect(params).toEqual([USER, microusdFromCredits(2_000)]);
  });

  it('fails a save the database did not confirm', async () => {
    await expect(upsertPersonalSpendLimit(personal(null).db, USER, 10)).rejects.toThrow();
  });

  it('removes the caller limit', async () => {
    const h = personal({ user_id: USER });

    expect(await deletePersonalSpendLimit(h.db, USER)).toBe(true);
    expect(h.query.mock.calls[0]![1]).toEqual([USER]);
  });
});

type ImportedModule0 = typeof import('@/lib/server/neon-db');

describe('upsertSpendLimit', () => {
  it('stores the cap in micro-dollars, so an odd number of credits is kept exactly', async () => {
    const query = vi.fn(async (_sql?: string, _params?: unknown[]) => [
      {
        organization_id: ORG,
        monthly_cap_microusd: String(microusdFromCredits(5)),
        enforcement: 'block',
        alert_threshold_pct: 80,
        updated_by_user_id: 'user_admin',
        updated_at: new Date('2026-11-30T00:00:00Z'),
      },
    ]);
    const db = { query, execute: vi.fn() } as unknown as DatabaseAdapter;

    const limit = await upsertSpendLimit(
      db,
      ORG,
      { monthlyCapMicrousd: microusdFromCredits(5), enforcement: 'block', alertThresholdPct: 80 },
      'user_admin',
    );

    expect(String(query.mock.calls[0]?.[0])).toContain('monthly_cap_microusd');
    // A cap written in micro-dollars clears the cents an older release wrote.
    expect(String(query.mock.calls[0]?.[0])).toMatch(/monthly_cap_cents\s*= null/);
    expect(query.mock.calls[0]?.[1]?.[1]).toBe(microusdFromCredits(5));
    expect(limit.monthlyCapMicrousd).toBe(microusdFromCredits(5));
  });
});
