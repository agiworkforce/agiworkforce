// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * The settings registry against PostgreSQL through the real service code, the real audit
 * writer and the real staff limits. The database must hold the migration chain through
 * 0472 and be a local disposable one whose name ends in _test; the cases reset the
 * settings rows and the limit they change (the audit rows are append-only and stay). Run with AGI_SETTINGS_REGISTRY_TEST_DATABASE_URL set to such a database.
 */
const connectionString = process.env['AGI_SETTINGS_REGISTRY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The settings registry fixture runs only against a local database ending in _test.',
    );
  }
}

let serviceDb: DatabaseAdapter;

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => serviceDb,
  getNeonChatDb: () => serviceDb,
}));

// The audit table is append-only, so each run writes as an actor of its own and reads back only its rows.
const ACTOR = `settings_live_${Date.now().toString(36)}`;
const GATE = 'route_health_max_ttft_p95_ratio';
const LIMIT = 'finance_refund_max_microusd';
const request = new Request('http://localhost:3000/api/admin/settings', {
  headers: { 'user-agent': 'settings-registry-live-test' },
});
const actor = { userId: ACTOR, staff: { kind: 'platform_admin' } as const, request };

const incumbent = {
  available: true,
  sampleCount: 100,
  successRate: 0.99,
  serverErrorRate: 0.005,
  timeoutRate: 0.005,
  ttftP95Ms: 1000,
};
const slowTarget = { ...incumbent, ttftP95Ms: 1400 };
const config = { reliabilityFloor: 0.9, minSamples: 20 };

async function modules() {
  process.env['AGI_PLATFORM_ADMIN_USER_IDS'] = ACTOR;
  const registry = await import('@/lib/server/settings-registry');
  const routing = await import('@/lib/server/managed-cloud-routing/route-override-admin');
  return { registry, routing };
}

async function reset() {
  await serviceDb.execute('delete from public.platform_settings');
  await serviceDb.execute('update public.staff_limits set finance_refund_max_microusd = 100000000');
}

// llm-guardrail-allow: needs AGI_SETTINGS_REGISTRY_TEST_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the chain through 0472; the fake adapter never executes the SQL, so without one there is nothing to run.
describe.skipIf(!connectionString)('the settings registry against Postgres', () => {
  beforeAll(() => {
    serviceDb = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 4,
      statementTimeoutMs: 30_000,
    });
  });
  afterAll(async () => {
    await reset();
    await serviceDb?.dispose();
  });
  beforeEach(async () => {
    await reset();
    (await modules()).registry.clearSettingsCache();
  });

  it('changes the gate, the consumer decides differently on a cold cache, and a rollback restores it, with the real audit rows', async () => {
    const { registry, routing } = await modules();
    const refusal = async () =>
      routing.routeHealthGateRefusal(
        slowTarget,
        incumbent,
        await routing.readRouteHealthGate(),
        config,
      );

    expect(await refusal()).toContain('slowest first tokens');
    await registry.setSetting(actor, GATE, 1.5);
    registry.clearSettingsCache();
    expect(await registry.readSetting(GATE)).toBe(1.5);
    expect(await refusal()).toBeNull();

    const listed = (await registry.listSettings(actor.staff)).settings.find(
      (entry) => entry.key === GATE,
    );
    expect(listed).toMatchObject({
      value: 1.5,
      default: 1.25,
      source: 'override',
      rollback: { value: null, confirmPhrase: null },
    });
    expect(listed?.lastChange).toMatchObject({
      status: 'set',
      before: [`${GATE}=null`],
      after: [`${GATE}=1.5`],
    });

    await registry.rollBackSetting(actor, GATE, null);
    registry.clearSettingsCache();
    expect(await registry.readSetting(GATE)).toBe(1.25);
    expect(await refusal()).toContain('slowest first tokens');

    const rows = await serviceDb.query<{ details: Record<string, unknown> }>(
      `select details from public.security_audit_logs where user_id = $1 order by created_at, id`,
      [ACTOR],
    );
    expect(rows.map((row) => row.details['status'])).toEqual(['set', 'rolled_back']);
    expect(rows[0]?.details).toMatchObject({
      resource_type: 'platform_setting',
      resource_id: GATE,
      actorRole: 'platform_admin',
      source: 'settings_registry',
      changesBefore: [`${GATE}=null`],
      changesAfter: [`${GATE}=1.5`],
    });
    expect(rows[1]?.details).toMatchObject({
      changesBefore: [`${GATE}=1.5`],
      changesAfter: [`${GATE}=null`],
    });
  });

  it('lists a staff limit with its declared default read from the table, changes it through the staff limits owner and rolls it back', async () => {
    const { registry } = await modules();
    const before = (await registry.listSettings(actor.staff)).settings.find(
      (entry) => entry.key === LIMIT,
    );
    expect(before).toMatchObject({ value: 100_000_000, default: 100_000_000, source: 'default' });

    await registry.setSetting(actor, LIMIT, 25_000_000);
    const after = (await registry.listSettings(actor.staff)).settings.find(
      (entry) => entry.key === LIMIT,
    );
    expect(after).toMatchObject({ value: 25_000_000, source: 'override' });
    expect(after?.lastChange).toMatchObject({ after: [`${LIMIT}=25000000`] });
    expect(after?.rollback).toEqual({ value: 100_000_000, confirmPhrase: null });

    await registry.rollBackSetting(actor, LIMIT, 100_000_000);
    const [row] = await serviceDb.query<{ value: string }>(
      'select finance_refund_max_microusd::text as value from public.staff_limits',
    );
    expect(row?.value).toBe('100000000');
  });

  it('rejects a value outside its bounds and a role that does not own the setting, writing nothing', async () => {
    const { registry } = await modules();
    await expect(registry.setSetting(actor, GATE, 9)).rejects.toThrow('from 1 to 3');
    await expect(
      registry.setSetting(
        { ...actor, staff: { kind: 'staff', role: 'engineering', email: 'e@example.test' } },
        GATE,
        1.5,
      ),
    ).rejects.toThrow('needs the CEO');
    const [count] = await serviceDb.query<{ count: string }>(
      'select count(*)::text as count from public.platform_settings',
    );
    expect(count?.count).toBe('0');
  });
});
