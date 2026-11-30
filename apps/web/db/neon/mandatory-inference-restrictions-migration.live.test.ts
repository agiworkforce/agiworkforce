// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

/**
 * 0453 against PostgreSQL, through the store the server uses. The fixture
 * database holds the full chain and every case rolls back.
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

const ADMIN = 'user_mandatory_restriction_admin';

class RolledBack extends Error {}

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString as string,
      poolSize: 1,
    });
  }
});
afterAll(async () => {
  await db?.dispose();
});

async function rolledBack(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await check(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('mandatory inference restrictions (0453)', () => {
  it('promotes once, reads the active set and lifts under a higher revision', async () => {
    const { sqlMandatoryRestrictionStore } =
      await import('@/lib/feature-flags/mandatory-restrictions');
    await rolledBack(async (tx) => {
      const store = sqlMandatoryRestrictionStore(tx);
      const held = [{ kind: 'route' as const, id: 'gateway/held-model', reason: 'held' }];
      await store.promote(held);
      await store.promote(held);
      const first = await store.readActive();
      expect(first.subjects).toEqual(held);

      const imposed = await store.impose({
        kind: 'operator',
        id: 'held-operator',
        actorUserId: ADMIN,
        reason: 'incident',
      });
      expect(imposed.imposed).toBe(true);
      expect((await store.impose({ ...held[0]!, actorUserId: ADMIN })).imposed).toBe(false);

      const lift = await store.lift({
        kind: 'route',
        id: 'gateway/held-model',
        actorUserId: ADMIN,
        reason: 'requalified',
      });
      expect(lift.lifted).toBe(true);
      const after = await store.readActive();
      expect(after.subjects.map((subject) => subject.id)).toEqual(['held-operator']);
      expect(after.revision).toBeGreaterThan(first.revision);
      expect(lift.revision).toBe(after.revision);
    });
  });

  it('refuses a delete and a second lift', async () => {
    const { sqlMandatoryRestrictionStore } =
      await import('@/lib/feature-flags/mandatory-restrictions');
    await rolledBack(async (tx) => {
      const store = sqlMandatoryRestrictionStore(tx);
      await store.promote([{ kind: 'gateway', id: 'held-gateway', reason: 'held' }]);
      await tx.execute('savepoint before_delete');
      await expect(
        tx.execute(`delete from public.mandatory_inference_restrictions`),
      ).rejects.toThrow(/lifted, never deleted/);
      await tx.execute('rollback to savepoint before_delete');
      await store.lift({ kind: 'gateway', id: 'held-gateway', actorUserId: ADMIN, reason: 'ok' });
      await tx.execute('savepoint before_relift');
      await expect(
        tx.execute(
          `update public.mandatory_inference_restrictions set lift_reason = 'again'
            where subject_id = 'held-gateway'`,
        ),
      ).rejects.toThrow(/only be lifted, once/);
      await tx.execute('rollback to savepoint before_relift');
    });
  });
});
