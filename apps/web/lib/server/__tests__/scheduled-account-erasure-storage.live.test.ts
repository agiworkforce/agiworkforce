import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { IdentityRequestRejectedError } from '@agiworkforce/identity';
import {
  MemoryObjectStore,
  OBJECT_STORAGE_ACCESS_KEY_ID_ENV,
  OBJECT_STORAGE_BUCKET_ENV,
  OBJECT_STORAGE_ENDPOINT_ENV,
  OBJECT_STORAGE_PRIVATE_BUCKET_ENV,
  OBJECT_STORAGE_PROVIDER_ENV,
  OBJECT_STORAGE_PUBLIC_BASE_URL_ENV,
  OBJECT_STORAGE_SECRET_ACCESS_KEY_ENV,
} from '@agiworkforce/object-storage';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type ObjectBackupModule = typeof import('../object-backup');

const doubles = vi.hoisted(() => ({
  identity: { name: 'clerk', deleteUser: vi.fn(async (_subject: string) => undefined) },
  backup: null as unknown,
}));

vi.mock('server-only', () => ({}));
vi.mock('../identity', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getIdentityProvider: () => doubles.identity,
}));
vi.mock('../object-backup', async (importOriginal) => ({
  ...(await importOriginal<ObjectBackupModule>()),
  resolveObjectBackupTarget: () => doubles.backup,
}));

// An account whose deletion came due, with the files it stored and their backup copies, erased
// against PostgreSQL and a store in memory. Runs only against a loopback AGI_LIVE_DATABASE_URL at a
// migrated database (CI's test job sets one); every case removes the rows it made.
const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = liveDatabaseUrl !== '' && LOOPBACK_HOSTS.has(new URL(liveDatabaseUrl).hostname);
if (live) {
  process.env['AGI_DATABASE_URL'] = liveDatabaseUrl;
  process.env['DATABASE_URL'] = liveDatabaseUrl;
  process.env['AGI_DATABASE_PROVIDER'] = 'postgres';
  process.env['AGI_KV_PROVIDER'] = 'none';
}
const db = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;

const PRIVATE_BUCKET = 'account-private-test';
const BACKUP_BUCKET = 'account-backup-test';
const accounts: string[] = [];
let backup: MemoryObjectStore;

async function mainStore(): Promise<MemoryObjectStore> {
  const { getObjectStore } = await import('../object-storage-runtime');
  const store = getObjectStore();
  if (!(store instanceof MemoryObjectStore)) throw new Error('The test store is not in memory.');
  return store;
}

async function put(key: string): Promise<void> {
  const object = { key, body: Buffer.from('x'), contentType: 'application/octet-stream' };
  await (await mainStore()).put({ ...object, bucket: PRIVATE_BUCKET });
  await backup.put({ ...object, bucket: BACKUP_BUCKET });
}

async function dueAccount() {
  const userId = `erasure-files-${randomUUID()}`;
  accounts.push(userId);
  await db.execute(
    `insert into public.profiles
       (id, email, account_status, deletion_requested_at, deletion_scheduled_for)
     values ($1, $2, 'deletion_scheduled', now() - interval '2 days', now() - interval '1 day')`,
    [userId, `${userId}@example.test`],
  );
  await db.execute(
    `insert into public.identities (provider, subject, user_id) values ('clerk', $2, $1)`,
    [userId, `subject-${userId}`],
  );
  await db.execute(`insert into public.web_conversations (user_id, title) values ($1, 'Mine')`, [
    userId,
  ]);

  const file = `chat-attachments/${userId}/${Date.now()}_letter.pdf`;
  await db.execute(
    `insert into public.media_assets (user_id, kind, mime_type, storage_url, storage_pathname)
     values ($1, 'file', 'application/pdf', $2, $2)`,
    [userId, file],
  );
  const [project] = await db.query<{ id: string }>(
    `insert into public.user_projects (user_id, name) values ($1, 'Plan') returning id`,
    [userId],
  );
  const source = `knowledge-files/projects/${project!.id}/notes.txt`;
  await db.execute(
    `insert into public.project_knowledge_files
       (project_id, file_name, mime_type, byte_count, storage_uri, added_by_user_id)
     values ($1, 'notes.txt', 'text/plain', 1, $2, $3)`,
    [project!.id, source, userId],
  );
  for (const key of [file, source]) await put(key);
  return { userId, projectId: project!.id, file, source };
}

async function stored(keys: readonly string[]) {
  const main = await mainStore();
  const present = async (store: MemoryObjectStore, bucket: string) => {
    const heads = await Promise.all(keys.map((key) => store.head(bucket, key)));
    return keys.filter((_key, index) => heads[index] !== null);
  };
  return {
    main: await present(main, PRIVATE_BUCKET),
    backup: await present(backup, BACKUP_BUCKET),
  };
}

async function left(userId: string) {
  const [row] = await db.query<Record<string, number>>(
    `select (select count(*)::int from public.profiles where id = $1) as profile,
            (select count(*)::int from public.identities where user_id = $1) as identities,
            (select count(*)::int from public.web_conversations where user_id = $1) as chats,
            (select count(*)::int from public.media_assets where user_id = $1) as files,
            (select count(*)::int from public.user_projects where user_id = $1) as projects`,
    [userId],
  );
  return row!;
}

const GONE = { profile: 0, identities: 0, chats: 0, files: 0, projects: 0 };

async function erase(userId: string) {
  const { eraseScheduledAccount } = await import('../scheduled-account-erasure');
  return eraseScheduledAccount(userId);
}

beforeEach(async () => {
  vi.stubEnv(OBJECT_STORAGE_PROVIDER_ENV, 'memory');
  vi.stubEnv(OBJECT_STORAGE_ENDPOINT_ENV, 'http://127.0.0.1:1');
  vi.stubEnv(OBJECT_STORAGE_ACCESS_KEY_ID_ENV, 'test-access-key');
  vi.stubEnv(OBJECT_STORAGE_SECRET_ACCESS_KEY_ENV, 'test-secret-key');
  vi.stubEnv(OBJECT_STORAGE_BUCKET_ENV, 'account-public-test');
  vi.stubEnv(OBJECT_STORAGE_PUBLIC_BASE_URL_ENV, 'https://files.example.test');
  vi.stubEnv(OBJECT_STORAGE_PRIVATE_BUCKET_ENV, PRIVATE_BUCKET);
  backup = new MemoryObjectStore();
  doubles.backup = { store: backup, bucket: BACKUP_BUCKET, region: 'eu', endpoint: 'b' };
  doubles.identity.deleteUser.mockReset().mockResolvedValue(undefined);
  if (live) (await mainStore()).clear();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  for (const userId of accounts.splice(0)) {
    for (const table of ['web_conversations', 'media_assets', 'user_projects']) {
      await db.execute(`delete from public.${table} where user_id = $1`, [userId]);
    }
    await db.execute(`delete from public.erasure_tombstones where user_id = $1`, [userId]);
    await db.execute(`delete from public.profiles where id = $1`, [userId]);
  }
});
afterAll(async () => {
  await db?.dispose();
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('an account whose deletion came due', () => {
  it('goes with its files, their backup copies and its sign-in', async () => {
    const due = await dueAccount();
    const keys = [due.file, due.source];
    expect(await stored(keys)).toEqual({ main: keys, backup: keys });

    expect(await erase(due.userId)).toEqual({ status: 'purged', resurrected: false });

    expect(await stored(keys)).toEqual({ main: [], backup: [] });
    expect(await left(due.userId)).toEqual(GONE);
    expect(doubles.identity.deleteUser.mock.calls).toEqual([[`subject-${due.userId}`]]);
  });

  it.each([
    ['a chat file', (due: { file: string }) => due.file],
    ['a project source', (due: { source: string }) => due.source],
  ])('stays, with its sign-in, while the backup copy of %s is left', async (_name, pick) => {
    const due = await dueAccount();
    const stuck = pick(due as never);
    const remove = backup.delete.bind(backup);
    const refusing = vi.spyOn(backup, 'delete').mockImplementation(async (bucket, key) => {
      if (key === stuck) throw new Error('storage unavailable');
      await remove(bucket, key);
    });

    expect(await erase(due.userId)).toMatchObject({ status: 'failed', stage: 'erasure' });
    expect(await left(due.userId)).toMatchObject({ profile: 1, identities: 1 });
    expect(doubles.identity.deleteUser).not.toHaveBeenCalled();

    refusing.mockRestore();
    expect(await erase(due.userId)).toEqual({ status: 'purged', resurrected: false });
    expect(await stored([due.file, due.source])).toEqual({ main: [], backup: [] });
    expect(await left(due.userId)).toEqual(GONE);
  });

  it.each([
    ['answers 400', new IdentityRequestRejectedError('Bad request', 'bad_request')],
    ['does not answer', new Error('fetch failed: request 404-abc not found')],
  ])('keeps its profile for the next run when the sign-in provider %s', async (_name, refusal) => {
    const due = await dueAccount();
    doubles.identity.deleteUser.mockRejectedValueOnce(refusal);

    expect(await erase(due.userId)).toMatchObject({ status: 'failed', stage: 'identity' });
    expect(await left(due.userId)).toMatchObject({ profile: 1, identities: 1, chats: 0 });

    expect(await erase(due.userId)).toEqual({ status: 'purged', resurrected: false });
    expect(doubles.identity.deleteUser).toHaveBeenLastCalledWith(`subject-${due.userId}`);
    expect(await left(due.userId)).toEqual(GONE);
  });

  it('goes when the provider says the sign-in is already gone', async () => {
    const due = await dueAccount();
    doubles.identity.deleteUser.mockRejectedValueOnce(
      new IdentityRequestRejectedError('Not found', 'resource_not_found', true),
    );

    expect(await erase(due.userId)).toEqual({ status: 'purged', resurrected: false });
    expect(await left(due.userId)).toEqual(GONE);
  });

  it('can hold no source whose file the erasure could not find', async () => {
    const due = await dueAccount();

    await expect(
      db.execute(
        `update public.project_knowledge_files set storage_uri = 'https://old.example.test/a.txt'
          where project_id = $1`,
        [due.projectId],
      ),
    ).rejects.toThrow('require a canonical object key');
  });

  it('goes once when two runs meet', async () => {
    const due = await dueAccount();

    const results = await Promise.allSettled([erase(due.userId), erase(due.userId)]);

    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);
    expect(await left(due.userId)).toEqual(GONE);
    expect(await stored([due.file, due.source])).toEqual({ main: [], backup: [] });
  });
});
