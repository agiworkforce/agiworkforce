// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

type UsageLimitPromotionServiceModule =
  typeof import('@/lib/services/usage-limit-promotion-service');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ProductAnalyticsModule = typeof import('@/lib/server/product-analytics');
type AutoReloadServiceModule = typeof import('@/lib/services/auto-reload-service');
type LoggerModule = typeof import('@/lib/logger');

/**
 * A turn the organization spend ceiling (0436) refuses leaves a denied
 * `spend_cap_exceeded` record in the security audit log and the workspace
 * trail, at the reservation and at a provider step. The audit owner writes
 * through `getNeonDb`, bound here to the case's transaction, so every case
 * rolls back.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const auditDb = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    if (!auditDb.current) throw new Error('fixture database is not bound');
    return auditDb.current;
  },
}));
vi.mock('@/lib/server/product-analytics', async (importOriginal) => ({
  ...(await importOriginal<ProductAnalyticsModule>()),
  trackMeteredCapability: vi.fn(),
  trackAuditedProductEvent: vi.fn(),
}));
vi.mock('@/lib/services/auto-reload-service', async (importOriginal) => ({
  ...(await importOriginal<AutoReloadServiceModule>()),
  maybeTriggerAutoReload: vi.fn(),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<UsageLimitPromotionServiceModule>()),
  resolvePromotionalCaps: vi.fn(async ({ caps }: { caps: unknown }) => caps),
}));

import {
  markManagedUsageProviderStarted,
  reserveManagedUsageProviderStep,
  reserveManagedUsageRequest,
  resetManagedUsageLedgerProbeForTests,
} from '@/lib/services/managed-usage-request-service';

const USER = 'org-refusal-audit-owner';
const HASH = 'c'.repeat(64);
const TURN_MICROUSD = 91_404;

class RolledBack extends Error {}

interface AuditRow {
  event_type: string;
  user_id: string | null;
  outcome: string | null;
  organization_id: string | null;
  status: string | null;
}

async function inOrganization(
  db: DatabaseAdapter,
  capCents: number | null,
  work: (tx: DatabaseAdapter, organizationId: string) => Promise<void>,
): Promise<void> {
  resetManagedUsageLedgerProbeForTests();
  const organizationId = randomUUID();
  await expect(
    db.transaction(async (tx) => {
      auditDb.current = tx;
      await tx.execute(`insert into public.profiles (id) values ($1) on conflict do nothing`, [
        USER,
      ]);
      await tx.execute(
        `insert into public.organizations (id, name, slug, owner_user_id, licensed_seats)
         values ($1, 'Fixture', $2, $3, 2)`,
        [organizationId, `fixture-${organizationId}`, USER],
      );
      await tx.execute(
        `insert into public.organization_members (organization_id, user_id, role)
         values ($1, $2, 'owner')`,
        [organizationId, USER],
      );
      if (capCents !== null) {
        await tx.execute(
          `insert into public.organization_spend_limits (organization_id, monthly_cap_microusd, enforcement)
           values ($1, $2, 'block')`,
          [organizationId, capCents * 10_000],
        );
      }
      await tx.execute(
        `insert into public.token_credits
           (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
         values ($1, now() - interval '1 day', now() + interval '29 days', 1000, 10000000)`,
        [USER],
      );
      await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [USER]);
      await setPlanBreakerAllowance(tx);
      await work(tx, organizationId);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
  auditDb.current = undefined;
}

function turnOn(tx: DatabaseAdapter, key: string) {
  return reserveManagedUsageRequest({
    db: tx,
    userId: USER,
    // Personal scope: the ceiling still binds through the funding organization.
    organizationId: null,
    idempotencyKey: key,
    requestHash: HASH,
    provider: 'openai',
    model: 'fixture-model',
    estimatedCostMicrousd: TURN_MICROUSD,
    leaseSeconds: 86_400,
    planTier: 'premium',
    isFlagship: false,
  });
}

async function deniedAudits(tx: DatabaseAdapter): Promise<AuditRow[]> {
  return tx.query<AuditRow>(
    `select event_type, user_id, details->>'outcome' as outcome,
            details->>'organizationId' as organization_id, details->>'status' as status
       from public.security_audit_logs
      where event_type = 'spend_cap_exceeded' and user_id = $1
        and details->>'outcome' = 'denied'`,
    [USER],
  );
}

async function workspaceDenials(tx: DatabaseAdapter, organizationId: string): Promise<number> {
  const [row] = await tx.query<{ count: string }>(
    `select count(*)::text as count from public.enterprise_audit_events
      where organization_id = $1 and action = 'spend_cap_exceeded' and outcome = 'denied'`,
    [organizationId],
  );
  return Number(row?.count ?? 0);
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('organization spend ceiling refusals are audited', () => {
  let db: DatabaseAdapter;
  beforeAll(() => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 1,
      statementTimeoutMs: 30_000,
    });
  });
  afterAll(async () => {
    await db?.dispose();
  });

  it('records a denied event for the funding organization when the reservation is refused', async () => {
    await inOrganization(db, 1, async (tx, organizationId) => {
      await expect(turnOn(tx, 'agi.chat.web.send.org-refused')).rejects.toMatchObject({
        code: 'organization_spend_cap_reached',
      });
      const audits = await deniedAudits(tx);
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        organization_id: organizationId,
        status: 'organization_spend_cap',
      });
      expect(await workspaceDenials(tx, organizationId)).toBe(1);
    });
  });

  it('records a denied event when a provider step is refused', async () => {
    // 10 cents admits the turn's hold; a second step that must extend it by
    // the spend already observed takes the organization past the ceiling.
    await inOrganization(db, 10, async (tx, organizationId) => {
      const reservation = await turnOn(tx, 'agi.chat.web.send.org-step-refused');
      await markManagedUsageProviderStarted(reservation);
      const stepOf = (n: number, observedCostMicrousd: number) =>
        reserveManagedUsageProviderStep({
          reservation,
          operationKey: `provider:${n}`,
          estimatedCostMicrousd: TURN_MICROUSD,
          planTier: 'premium',
          isFlagship: false,
          observedCostMicrousd,
        });
      expect((await stepOf(1, 0)).operationResult).toBe('covered');
      expect(await deniedAudits(tx)).toHaveLength(0);
      await expect(stepOf(2, 50_000)).rejects.toMatchObject({
        code: 'organization_spend_cap_reached',
      });
      const audits = await deniedAudits(tx);
      expect(audits).toHaveLength(1);
      expect(audits[0]?.organization_id).toBe(organizationId);
    });
  });

  it('records nothing for a refusal that is not the organization ceiling', async () => {
    await inOrganization(db, null, async (tx) => {
      await tx.execute(
        `update public.token_credits
            set credits_allocated_microusd = 0, credits_allocated_cents = 0
          where user_id = $1`,
        [USER],
      );
      await expect(turnOn(tx, 'agi.chat.web.send.plan-refused')).rejects.toMatchObject({
        status: 402,
      });
      expect(await deniedAudits(tx)).toHaveLength(0);
    });
  });
});
