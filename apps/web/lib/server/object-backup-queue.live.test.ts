// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BackupTarget } from './object-backup';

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
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

type NeonDbModule = typeof import('@/lib/server/neon-db');
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => database,
}));

const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');
const {
  countUnreplicatedObjects,
  dueObjectBackups,
  forgetQueuedBackups,
  postponeObjectBackup,
  queueFilesStoredBefore,
  settleObjectBackup,
} = await import('./object-backup-queue');
const { queueBackupDeletions, reconcileBackupDeletions, recordBackupReplica } =
  await import('./object-backup');

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; it removes what it made.
describe.skipIf(!live)('the queue of files waiting for their backup copy (0512)', () => {
  const account = `qa-backup-queue-${randomUUID()}`;

  const store = (db: DatabaseAdapter, key: string) =>
    db.execute(
      `insert into public.media_assets (user_id, kind, mime_type, storage_url, storage_pathname)
       values ($1, 'image', 'image/png', $2, $2)`,
      [account, key],
    );
  const waiting = async () => (await dueObjectBackups(100)).map((item) => item.reference);
  const newKey = () => `private-media/image/${account}/${randomUUID()}.png`;

  beforeAll(async () => {
    await database!.execute('insert into public.profiles (id, email) values ($1, $2)', [
      account,
      `${account}@example.test`,
    ]);
  });

  const forgetCopies = () =>
    database!.execute('delete from public.object_backup_replicas where object_key like $1', [
      `private-media/image/${account}/%`,
    ]);

  beforeEach(async () => {
    await forgetCopies();
    await database!.execute('delete from public.media_assets where user_id = $1', [account]);
    await database!.execute('delete from public.object_backup_queue');
  });

  afterAll(async () => {
    if (!database) return;
    await database.execute('delete from public.media_assets where user_id = $1', [account]);
    await database.execute('delete from public.object_backup_queue');
    await forgetCopies();
    await database.execute('delete from public.profiles where id = $1', [account]);
    await database.dispose();
  });

  it('holds a file whose row commits after a later one was already copied', async () => {
    const [slow, fast] = [newKey(), newKey()];
    let commit!: () => void;
    let wrote!: () => void;
    const written = new Promise<void>((resolve) => (wrote = resolve));
    const open = database!.transaction(async (tx) => {
      await store(tx, slow);
      wrote();
      await new Promise<void>((resolve) => (commit = resolve));
    });
    await written;
    await store(database!, fast);
    const [first] = await dueObjectBackups(100);
    expect(first?.reference).toBe(fast);
    await settleObjectBackup(first!);
    commit();
    await open;
    expect(await waiting()).toEqual([slow]);
  });

  it('holds a file that went to the trash before its copy was made', async () => {
    const key = newKey();
    await store(database!, key);
    await database!.execute(
      'update public.media_assets set deleted_at = now() where storage_pathname = $1',
      [key],
    );
    expect(await waiting()).toEqual([key]);
  });

  it('is filled by a person who may not read it', async () => {
    const key = newKey();
    const scoped = createClaimedUserScopedDb(database!, { userId: account, organizationId: null });
    await store(scoped, key);
    expect(await waiting()).toEqual([key]);
    await expect(scoped.query('select 1 from public.object_backup_queue')).rejects.toThrow(
      /permission denied/,
    );
  });

  it('keeps a file that changed while it was being copied', async () => {
    const key = newKey();
    await store(database!, key);
    const [claimed] = await dueObjectBackups(100);
    await database!.execute(
      'update public.media_assets set byte_size = 20 where storage_pathname = $1',
      [key],
    );
    await settleObjectBackup(claimed!);
    expect(await waiting()).toEqual([key]);
  });

  it('queues the files from before the triggers page by page, each one once', async () => {
    const older = Array.from({ length: 5 }, newKey);
    for (const key of older) await store(database!, key);
    await database!.execute('delete from public.object_backup_queue');
    await database!.execute(
      `insert into public.object_backup_replicas (object_key, backup_bucket, bytes)
       values ($1, 'backup', 1)`,
      [older[0]],
    );
    await database!.execute(
      `update public.object_backup_backfills set finished_at = null,
              after_id = '00000000-0000-0000-0000-000000000000'`,
    );
    expect(await queueFilesStoredBefore('media')).toBe(true);
    expect((await waiting()).sort()).toEqual(older.slice(1).sort());

    await database!.execute('delete from public.object_backup_queue');
    expect(await queueFilesStoredBefore('media')).toBe(true);
    expect(await waiting()).toEqual([]);
  });

  it('takes a file that failed before only after every file that did not', async () => {
    const [failing, good] = [newKey(), newKey()];
    await store(database!, failing);
    await postponeObjectBackup((await dueObjectBackups(1))[0]!, 'failed');
    await store(database!, good);
    await database!.execute(
      `update public.object_backup_queue set next_attempt_at = now() - interval '2 days'
        where object_reference = $1`,
      [failing],
    );
    expect(await waiting()).toEqual([good, failing]);
    const [index] = await database!.query<{ indexdef: string }>(
      `select indexdef from pg_indexes where indexname = 'idx_object_backup_queue_due'`,
    );
    expect(index?.indexdef).toContain('(attempts, next_attempt_at)');
  });

  it('deletes a copy the store refused at the head of the next sweep', async () => {
    const [refused, unrecorded, fresh] = [newKey(), newKey(), newKey()];
    await recordBackupReplica(refused, 5, 'backup');
    await recordBackupReplica(fresh, 5, 'backup');
    await queueBackupDeletions([refused, unrecorded], 'backup');
    const copies = {
      head: vi.fn(async () => ({ contentLength: 5 })),
      delete: vi.fn(async (_bucket: string, _key: string) => undefined),
    };

    const swept = await reconcileBackupDeletions(1, {
      source: { head: async () => null } as never,
      sourceBucket: 'main',
      target: { store: copies, bucket: 'backup' } as unknown as BackupTarget,
      until: Date.now() + 5_000,
    });

    expect(copies.delete.mock.calls.map(([, key]) => key).sort()).toEqual(
      [refused, unrecorded].sort(),
    );
    expect(swept).toMatchObject({ checked: 2, deleted: 2, failed: 0 });
    const left = await database!.query<{ object_key: string }>(
      'select object_key from public.object_backup_replicas where object_key = any($1)',
      [[refused, unrecorded, fresh]],
    );
    expect(left.map((row) => row.object_key)).toEqual([fresh]);
  });

  it('puts a refused file off, drops a missing one after five tries and forgets an erased one', async () => {
    const [large, missing, erased] = [newKey(), newKey(), newKey()];
    for (const key of [large, missing, erased]) await store(database!, key);
    const claimed = await dueObjectBackups(100);
    const item = (key: string) => claimed.find((entry) => entry.reference === key)!;

    await postponeObjectBackup(item(large), 'too-large');
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await postponeObjectBackup(item(missing), 'missing-source');
    }
    expect(await countUnreplicatedObjects()).toBe(3);
    await postponeObjectBackup(item(missing), 'missing-source');
    await forgetQueuedBackups([erased]);
    expect(await waiting()).toEqual([]);
    expect(await countUnreplicatedObjects()).toBe(1);
  });
});
