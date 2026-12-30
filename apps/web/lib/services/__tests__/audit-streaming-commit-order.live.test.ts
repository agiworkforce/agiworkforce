// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);

type EgressModule = typeof import('@/lib/egress-policy');
type KeysModule = typeof import('@/lib/server/organization-encryption-keys');
type KeyValueModule = typeof import('@/lib/server/key-value');

const ring = vi.hoisted(() => ({
  active: { id: 'test-key', material: Buffer.alloc(32, 7) },
  retired: [],
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/egress-policy', async (importOriginal) => ({
  ...(await importOriginal<EgressModule>()),
  assertResolvedPublicHostname: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => null,
}));
vi.mock('@/lib/server/organization-encryption-keys', async (importOriginal) => ({
  ...(await importOriginal<KeysModule>()),
  organizationKeyRing: vi.fn(async () => ({ ring })),
}));

const { sealEnvelope } = await import('@/lib/crypto/envelope');
const { auditStreamContinuity, drainAuditDestination } =
  await import('@/lib/services/audit-streaming-service');

const database = live
  ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl, poolSize: 20 })
  : null;

const owner = `qa-audit-stream-${randomUUID()}`;
const received: string[] = [];
const fetchImpl = (async (_url: string, init: { body: string }) => {
  const body = JSON.parse(init.body) as { events: Array<{ id: string }> };
  received.push(...body.events.map((event) => event.id));
  return new Response(null, { status: 202 });
}) as unknown as typeof fetch;

const drain = (organizationId: string) =>
  drainAuditDestination(database!, organizationId, { fetchImpl });

async function record(db: DatabaseAdapter, organizationId: string): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `select public.record_enterprise_audit_event(
       $1::uuid, $2, 'web', 'member_role_changed', 'organization_member', $2,
       'success', 'info', '{}'::jsonb) as id`,
    [organizationId, owner],
  );
  return row!.id;
}

async function workspace(): Promise<string> {
  const id = randomUUID();
  await database!.execute(
    `insert into public.organizations (id, name, slug, owner_user_id) values ($1, 'QA', $2, $3)`,
    [id, `qa-${id}`, owner],
  );
  await database!.execute(
    `insert into public.organization_audit_destinations
       (organization_id, endpoint_url, secret_hash, secret_ciphertext, secret_prefix,
        created_by_user_id)
     values ($1, 'https://siem.example.test/hook', $2, $3, 'abcdef01', $4)`,
    [
      id,
      randomUUID(),
      sealEnvelope(ring, 'fixture', 'versioned', `organization-audit-destination:${id}`),
      owner,
    ],
  );
  return id;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; it removes what it made.
describe.skipIf(!live)('the audit stream against events that commit late (0512)', () => {
  const workspaces: string[] = [];
  const newWorkspace = async () => {
    const id = await workspace();
    workspaces.push(id);
    received.length = 0;
    return id;
  };

  beforeAll(async () => {
    await database!.execute('insert into public.profiles (id, email) values ($1, $2)', [
      owner,
      `${owner}@example.test`,
    ]);
  });

  afterAll(async () => {
    if (!database) return;
    await database.execute('delete from public.organizations where id = any($1::uuid[])', [
      workspaces,
    ]);
    await database.execute('delete from public.profiles where id = $1', [owner]);
    await database.dispose();
  });

  it('delivers an event that began first and committed last', async () => {
    const id = await newWorkspace();
    let commit!: () => void;
    let slow = '';
    let wrote!: () => void;
    const written = new Promise<void>((resolve) => (wrote = resolve));
    const open = database!.transaction(async (tx) => {
      slow = await record(tx, id);
      wrote();
      await new Promise<void>((resolve) => (commit = resolve));
    });
    await written;
    const fast = await record(database!, id);

    await expect(drain(id)).resolves.toMatchObject({ status: 'nothing_due' });
    commit();
    await open;
    await expect(drain(id)).resolves.toMatchObject({ status: 'delivered', delivered: 2 });
    expect(received).toEqual([slow, fast]);
  });

  it('sends the events from before positions first, by the old cursor', async () => {
    const id = await newWorkspace();
    const before = [await record(database!, id), await record(database!, id)];
    await database!.execute(
      'update public.enterprise_audit_events set stream_position = null where organization_id = $1',
      [id],
    );
    await database!.execute(
      `update public.organization_audit_destinations d
          set last_delivered_at = e.created_at, last_delivered_id = e.id
         from public.enterprise_audit_events e
        where d.organization_id = $1 and e.id = $2`,
      [id, before[0]],
    );
    const after = await record(database!, id);

    const [held] = await auditStreamContinuity(database!, new Date(), id);
    expect(held?.buffered).toBe(2);
    await drain(id);
    await drain(id);
    expect(received).toEqual([before[1], after]);
    await expect(drain(id)).resolves.toMatchObject({ status: 'nothing_due' });
    const [caughtUp] = await auditStreamContinuity(database!, new Date(), id);
    expect(caughtUp?.buffered).toBe(0);
  });

  it('delivers every event once while many writers commit out of order', async () => {
    const id = await newWorkspace();
    const written: string[] = [];
    let writing = true;
    const writers = Array.from({ length: 12 }, async (_, writer) => {
      for (let event = 0; event < 40; event += 1) {
        await database!.transaction(async (tx) => {
          const recorded = await record(tx, id);
          if ((event + writer) % 5 === 0) await tx.query('select pg_sleep(0.01)');
          written.push(recorded);
        });
      }
    });
    const reader = (async () => {
      while (writing) await drain(id);
    })();
    await Promise.all(writers);
    writing = false;
    await reader;
    while ((await drain(id)).status === 'delivered');

    expect(written).toHaveLength(480);
    expect([...received].sort()).toEqual([...written].sort());
  }, 60_000);
});
