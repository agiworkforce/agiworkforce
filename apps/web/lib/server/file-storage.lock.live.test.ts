import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live =
  process.env['AGI_TEST_LIVE_FILE_STORAGE_LOCK'] === '1' && isLoopbackDatabase(liveDatabaseUrl);

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

const { assertFileStorageFitsUnderLock } = await import('./file-storage');
const { isAppError } = await import('@/lib/errors');

const USED_BYTES = 5_000;
const FILE_BYTES = 1_000;
const ALLOWANCE = { planTier: 'premium', limitBytes: USED_BYTES + FILE_BYTES } as const;
const WAIT_LIMIT_MS = 5_000;

const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
const userIds: string[] = [];
const organizationIds: string[] = [];

afterAll(async () => {
  if (database) {
    for (const userId of userIds) {
      await database.query(`delete from public.media_assets where user_id = $1`, [userId]);
    }
    for (const organizationId of organizationIds) {
      await database.query(`delete from public.organizations where id = $1::uuid`, [
        organizationId,
      ]);
    }
  }
  await database?.dispose();
});

interface Scope {
  userId: string;
  organizationId: string | null;
}

async function seedAccount(db: DatabaseAdapter, workspace: boolean): Promise<Scope> {
  const userId = `live-file-storage-lock-${randomUUID()}`;
  userIds.push(userId);
  let organizationId: string | null = null;
  if (workspace) {
    organizationId = randomUUID();
    organizationIds.push(organizationId);
    await db.query(`insert into public.organizations (id, name, slug) values ($1::uuid, $2, $3)`, [
      organizationId,
      'File storage lock live test',
      `live-file-storage-lock-${organizationId}`,
    ]);
  }
  await insertCountedFile(db, { userId, organizationId }, USED_BYTES);
  return { userId, organizationId };
}

async function insertCountedFile(db: DatabaseAdapter, scope: Scope, bytes: number): Promise<void> {
  const key = `live-file-storage-lock/${scope.userId}/${randomUUID()}`;
  await db.query(
    `insert into public.media_assets
       (user_id, organization_id, kind, mime_type, byte_size, storage_url, storage_pathname, metadata, temporary_chat)
     values ($1, $2::uuid, 'file', 'text/plain', $3, $4, $4, '{}'::jsonb, false)`,
    [scope.userId, scope.organizationId, bytes, key],
  );
}

// The real primitive with only its advisory lock statement dropped, so the
// same check shows what it admits when nothing serialises it.
function withoutAdvisoryLock(tx: DatabaseAdapter): DatabaseAdapter {
  return new Proxy(tx, {
    get(target, property) {
      if (property === 'query') {
        return async (sql: string, params?: unknown[]) =>
          /pg_advisory_xact_lock/.test(sql) ? [] : target.query(sql, params);
      }
      const value: unknown = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

async function storageLockHasWaiter(db: DatabaseAdapter, scope: Scope): Promise<boolean> {
  const [row] = await db.query<{ waiting: string | number }>(
    `with key as (
       select hashtextextended($1, 0) as h
     )
     select count(*) as waiting
       from pg_locks, key
      where locktype = 'advisory'
        and not granted
        and objsubid = 1
        and classid = ((key.h >> 32) & 4294967295)::oid
        and objid = (key.h & 4294967295)::oid`,
    [`agi:file-storage:${scope.userId}:${scope.organizationId ?? 'personal'}`],
  );
  return Number(row?.waiting ?? 0) > 0;
}

type Outcome = 'admitted' | 'refused';

/**
 * Two counted admissions for one account on two connections. Each holds its
 * insert after its check until the other has checked too, or until the other
 * is seen queued on the storage lock: under the lock only the second can
 * happen, and without it both checks pass before either row exists.
 */
async function raceTwoAdmissions(
  db: DatabaseAdapter,
  scope: Scope,
  takeLock: boolean,
): Promise<Outcome[]> {
  let checked = 0;
  const admit = (): Promise<Outcome> =>
    db.transaction(async (tx): Promise<Outcome> => {
      await tx.query(`set local lock_timeout = '10s'`);
      const checkedTx = takeLock ? tx : withoutAdvisoryLock(tx);
      try {
        await assertFileStorageFitsUnderLock(checkedTx, scope, FILE_BYTES, ALLOWANCE);
      } catch (error) {
        if (isAppError(error) && error.statusCode === 400) return 'refused';
        throw error;
      }
      checked += 1;
      const deadline = Date.now() + WAIT_LIMIT_MS;
      while (checked < 2 && !(await storageLockHasWaiter(db, scope))) {
        if (Date.now() > deadline) throw new Error('the other admission never arrived');
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await insertCountedFile(tx, scope, FILE_BYTES);
      return 'admitted';
    });
  return Promise.all([admit(), admit()]);
}

async function countedBytes(db: DatabaseAdapter, scope: Scope): Promise<number> {
  const [row] = await db.query<{ total: string | number }>(
    `select coalesce(sum(byte_size), 0) as total
       from public.media_assets
      where user_id = $1
        and organization_id is not distinct from $2::uuid
        and deleted_at is null
        and not temporary_chat`,
    [scope.userId, scope.organizationId],
  );
  return Number(row?.total ?? 0);
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_FILE_STORAGE_LOCK=1 and a loopback AGI_LIVE_DATABASE_URL with the migrated schema.
describe.skipIf(!live)('file storage lock against Postgres, at the cap minus one file', () => {
  for (const workspace of [false, true]) {
    const label = workspace ? 'a workspace' : 'a personal account';

    it(`admits exactly one of two concurrent files for ${label}`, async () => {
      const db = database!;
      const scope = await seedAccount(db, workspace);

      const outcomes = await raceTwoAdmissions(db, scope, true);

      expect([...outcomes].sort()).toEqual(['admitted', 'refused']);
      expect(await countedBytes(db, scope)).toBe(USED_BYTES + FILE_BYTES);
    });

    it(`admits both, past the cap, when the lock is skipped for ${label}`, async () => {
      const db = database!;
      const scope = await seedAccount(db, workspace);

      const outcomes = await raceTwoAdmissions(db, scope, false);

      expect(outcomes).toEqual(['admitted', 'admitted']);
      expect(await countedBytes(db, scope)).toBe(USED_BYTES + 2 * FILE_BYTES);
    });
  }
});
