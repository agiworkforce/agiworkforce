// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getDefaultModelFor, getModelMetadataById, MICROUSD_PER_CREDIT } from '@agiworkforce/types';

import { allowOnlyTestDatabase } from './fixtures/local-only-network';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type UsageLimitPromotionServiceModule =
  typeof import('@/lib/services/usage-limit-promotion-service');

/**
 * One paid Team seat, many people, against real PostgreSQL with the whole chain
 * (0500). Every case rolls back.
 */
const connectionString = allowOnlyTestDatabase(process.env['AGI_PAY_PER_USE_TEST_DATABASE_URL']);

const bound = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const actual = await importOriginal<NeonDbModule>();
  return { ...actual, getNeonDb: () => bound.db ?? actual.getNeonDb() };
});
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
const audit = vi.hoisted(() => ({ record: vi.fn(async () => undefined) }));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: audit.record,
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<UsageLimitPromotionServiceModule>()),
  resolvePromotionalCaps: vi.fn(async ({ caps }: { caps: unknown }) => caps),
}));

const OWNER = 'seat-allowance-owner';
const SEATS = 2;
const MODEL = getModelMetadataById(getDefaultModelFor('team', 'chat')!)!;
const TURN_MICROUSD = 1_000;

class RolledBack extends Error {}

let service: DatabaseAdapter;
let usage: typeof import('@/lib/services/managed-usage-request-service');
let getManagedUsageSummary: typeof import('@/lib/services/managed-usage-summary-service').getManagedUsageSummary;
let grantBonusCredits: typeof import('@/lib/services/bonus-credit-service').grantBonusCredits;
let policy: typeof import('@/lib/server/managed-usage-policy');

interface Team {
  db: DatabaseAdapter;
  organizationId: string;
  subscriptionId: string;
  allowance: number;
}

async function withTeam(run: (team: Team) => Promise<void>): Promise<void> {
  try {
    await service.transaction(async (db) => {
      bound.db = db;
      await db.execute('insert into public.profiles (id) values ($1)', [OWNER]);
      const [subscription] = await db.query<{ id: string }>(
        `insert into public.subscriptions
           (user_id, plan_tier, status, stripe_subscription_id, current_period_start, current_period_end)
         values ($1, 'team', 'active', 'sub_seat_allowance',
                 now() - interval '10 days', now() + interval '20 days')
         returning id`,
        [OWNER],
      );
      const [organization] = await db.query<{ id: string }>(
        `insert into public.organizations
           (name, slug, created_by, licensed_seats, billing_plan_tier, stripe_subscription_id)
         values ('Fixture', 'seat-allowance', $1, $2, 'team', 'sub_seat_allowance')
         returning id`,
        [OWNER, SEATS],
      );
      const team = {
        db,
        organizationId: organization!.id,
        subscriptionId: subscription!.id,
        allowance: policy.getPlanUsageBudgetMicrousd({ tier: 'team', catalogVersion: null }),
      };
      await db.execute(
        `insert into public.organization_members (organization_id, user_id, role, joined_at)
         values ($1, $2, 'owner', now() - interval '60 days')`,
        [team.organizationId, OWNER],
      );
      await openPeriod(team, OWNER, 0);
      await run(team);
      throw new RolledBack();
    });
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  } finally {
    bound.db = undefined;
  }
}

async function openPeriod(team: Team, userId: string, usedMicrousd: number): Promise<void> {
  await team.db.query(
    `select public.get_or_create_credit_account_microusd(
       $1, $2, now() - interval '10 days', now() + interval '20 days', $3)`,
    [userId, team.subscriptionId, team.allowance],
  );
  await team.db.execute(
    'update public.token_credits set credits_used_microusd = $2 where user_id = $1',
    [userId, usedMicrousd],
  );
}

async function join(team: Team, userId: string, joinedDaysAgo = 0): Promise<void> {
  await team.db.execute('insert into public.profiles (id) values ($1)', [userId]);
  await team.db.execute(
    `insert into public.organization_members (organization_id, user_id, role, joined_at)
     values ($1, $2, 'member', now() - make_interval(days => $3))`,
    [team.organizationId, userId, joinedDaysAgo],
  );
}

async function leave(team: Team, userId: string): Promise<void> {
  await team.db.execute(
    'delete from public.organization_members where organization_id = $1 and user_id = $2',
    [team.organizationId, userId],
  );
}

/** Joins, uses the whole allowance of the seat and is removed from the workspace. */
async function passThrough(team: Team, userId: string): Promise<void> {
  await join(team, userId);
  await openPeriod(team, userId, team.allowance);
  await leave(team, userId);
}

async function give(team: Team, userId: string, credits: number): Promise<void> {
  await grantBonusCredits(team.db, {
    userId,
    source: 'promo',
    credits,
    referenceId: `seat-allowance-${userId}`,
  });
}

async function buy(team: Team, userId: string, microusd: number): Promise<void> {
  await team.db.query(
    `select public.add_credits_microusd($1::text, account.id, $2::bigint, 'Credit pack', 'purchase')
       from public.token_credits account where account.user_id = $1`,
    [userId, microusd],
  );
  await team.db.execute('update public.profiles set usage_credits_enabled = true where id = $1', [
    userId,
  ]);
}

async function reserve(team: Team, userId: string, estimatedCostMicrousd = TURN_MICROUSD) {
  await team.db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  return usage.reserveManagedUsageRequest({
    db: team.db,
    userId,
    idempotencyKey: `seat-${randomUUID()}`,
    requestHash: 'a'.repeat(64),
    provider: MODEL.provider,
    model: MODEL.id,
    estimatedCostMicrousd,
    planTier: 'team',
    isFlagship: false,
  });
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain.
describe.skipIf(!connectionString)('the usage of a Team seat that changes hands', () => {
  beforeAll(async () => {
    service = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 2,
    });
    usage = await import('@/lib/services/managed-usage-request-service');
    policy = await import('@/lib/server/managed-usage-policy');
    ({ getManagedUsageSummary } = await import('@/lib/services/managed-usage-summary-service'));
    ({ grantBonusCredits } = await import('@/lib/services/bonus-credit-service'));
  }, 120_000);

  afterAll(async () => {
    await service?.dispose();
  });

  it('gives the person who replaces a member a full allowance of their own', async () => {
    await withTeam(async (team) => {
      await passThrough(team, 'seat-first');
      await join(team, 'seat-second');
      await openPeriod(team, 'seat-second', 0);

      await expect(reserve(team, 'seat-second')).resolves.toMatchObject({
        fundedByUsageCredits: false,
      });
    });
  });

  it('stops giving new people allowances once the seats were used twice over', async () => {
    await withTeam(async (team) => {
      for (const userId of ['seat-1', 'seat-2', 'seat-3', 'seat-4']) {
        await passThrough(team, userId);
      }
      await join(team, 'seat-5');
      await openPeriod(team, 'seat-5', 0);

      await expect(reserve(team, 'seat-5')).rejects.toMatchObject({
        code: 'organization_seat_allowance_reached',
        status: 402,
        limitContext: { resetsAt: expect.any(String) },
      });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: 'spend_cap_exceeded', userId: 'seat-5' }),
      );
    });
  });

  it('never refuses someone who was in the workspace when the period began', async () => {
    await withTeam(async (team) => {
      for (const userId of ['seat-1', 'seat-2', 'seat-3', 'seat-4']) {
        await passThrough(team, userId);
      }
      await join(team, 'seat-long-standing', 30);
      await openPeriod(team, 'seat-long-standing', 0);

      await expect(reserve(team, 'seat-long-standing')).resolves.toBeDefined();
      await expect(reserve(team, OWNER)).resolves.toBeDefined();
    });
  });

  it('lets a new person go on with credits of their own, and does not count those', async () => {
    await withTeam(async (team) => {
      for (const userId of ['seat-1', 'seat-2', 'seat-3', 'seat-4']) {
        await passThrough(team, userId);
      }
      await join(team, 'seat-buyer');
      await openPeriod(team, 'seat-buyer', 0);
      await buy(team, 'seat-buyer', 5_000_000);

      await expect(reserve(team, 'seat-buyer')).resolves.toMatchObject({
        fundedByUsageCredits: true,
      });
    });
  });

  it('lets a new person go on with given credits alone, and with given and bought together', async () => {
    await withTeam(async (team) => {
      for (const userId of ['seat-1', 'seat-2', 'seat-3', 'seat-4']) {
        await passThrough(team, userId);
      }
      await join(team, 'seat-given');
      await openPeriod(team, 'seat-given', 0);
      await give(team, 'seat-given', 1_000);

      await expect(reserve(team, 'seat-given')).resolves.toMatchObject({
        fundedByUsageCredits: true,
      });

      await leave(team, 'seat-given');
      await join(team, 'seat-both');
      await openPeriod(team, 'seat-both', 0);
      await give(team, 'seat-both', 1);
      await buy(team, 'seat-both', MICROUSD_PER_CREDIT);

      await expect(reserve(team, 'seat-both', 2 * MICROUSD_PER_CREDIT)).resolves.toMatchObject({
        fundedByUsageCredits: true,
      });
      await expect(reserve(team, 'seat-both')).rejects.toMatchObject({
        code: 'organization_seat_allowance_reached',
      });
    });
  });

  it('answers usage left exactly while a request would be admitted, once the plan is spent', async () => {
    await withTeam(async (team) => {
      await join(team, 'seat-spent', 30);
      await openPeriod(team, 'seat-spent', team.allowance);
      await team.db.query(`select set_config('request.jwt.claim.sub', 'seat-spent', true)`);

      const before = await getManagedUsageSummary(team.db, 'seat-spent');
      expect(before).toMatchObject({ usage_percentage: 100, has_usage_remaining: false });
      await expect(reserve(team, 'seat-spent')).rejects.toMatchObject({ status: 402 });

      await give(team, 'seat-spent', 1_000);
      const after = await getManagedUsageSummary(team.db, 'seat-spent');
      expect(after).toMatchObject({ usage_percentage: 100, has_usage_remaining: true });
      await expect(reserve(team, 'seat-spent')).resolves.toMatchObject({
        fundedByUsageCredits: true,
      });
    });
  });
});
