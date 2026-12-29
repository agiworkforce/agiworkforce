import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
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
import type { JobHandlerContext } from '@/lib/jobs/job-drain';
import type { BackgroundJob } from '@/lib/jobs/job-service';

type IdentityModule = typeof import('../identity');

vi.mock('server-only', () => ({}));
vi.mock('../identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityUser: vi.fn(async () => null),
}));

// An export of one's data, from the request to its deletion, against PostgreSQL with row security
// and a store in memory. Runs only against a loopback AGI_LIVE_DATABASE_URL at a migrated database
// (CI's test job sets one); every case removes the rows it made.
const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = liveDatabaseUrl !== '' && LOOPBACK_HOSTS.has(new URL(liveDatabaseUrl).hostname);
const db = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;

const BUCKET = 'export-private-test';
const people: string[] = [];
const workspaces: string[] = [];

async function person(): Promise<string> {
  const userId = `export-${randomUUID()}`;
  people.push(userId);
  await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
    userId,
    `${userId}@example.test`,
  ]);
  return userId;
}

async function workspaceOf(owner: string, member: string): Promise<string> {
  const id = randomUUID();
  workspaces.push(id);
  await db.execute(
    `insert into public.organizations (id, name, slug, licensed_seats)
     values ($1::uuid, 'Export probe', $2, 5)`,
    [id, `export-${id}`],
  );
  for (const [userId, role] of [
    [owner, 'owner'],
    [member, 'member'],
  ]) {
    await db.execute(
      `insert into public.organization_members (organization_id, user_id, role) values ($1, $2, $3)`,
      [id, userId, role],
    );
  }
  return id;
}

async function memory(): Promise<MemoryObjectStore> {
  const { getObjectStore } = await import('../object-storage-runtime');
  const store = getObjectStore();
  if (!(store instanceof MemoryObjectStore)) throw new Error('The test store is not in memory.');
  return store;
}

async function kept(userId: string): Promise<number> {
  return (await (await memory()).listObjects(BUCKET, `exports/${userId}/`)).length;
}

async function scoped(userId: string) {
  const { createClaimedUserScopedDb } = await import('../claimed-user-scope-db');
  return createClaimedUserScopedDb(db, { userId, organizationId: null });
}

async function request(userId: string, collect: () => Promise<unknown> = async () => ({})) {
  const { requestDataExportArchive } = await import('../data-export-archive');
  return requestDataExportArchive({
    db: await scoped(userId),
    serviceDb: db,
    userId,
    origin: 'https://app.example.test',
    collect,
  });
}

async function buildContext(exportId: string): Promise<JobHandlerContext> {
  const [job] = await db.query<{ id: string; userId: string; payload: Record<string, unknown> }>(
    `select id, user_id as "userId", payload from public.background_jobs
      where kind = 'data-export.build-archive' and payload->>'exportId' = $1`,
    [exportId],
  );
  return {
    db,
    job: job as unknown as BackgroundJob,
    signal: new AbortController().signal,
    isFinalAttempt: false,
  };
}

async function build(exportId: string): Promise<void> {
  const { buildDataExportArchiveVolume } = await import('../data-export-archive');
  const context = await buildContext(exportId);
  const result = await buildDataExportArchiveVolume(context);
  await db.execute(
    `update public.background_jobs
        set status = 'succeeded', completed_at = now(), result = $2::jsonb where id = $1`,
    [context.job.id, JSON.stringify(result)],
  );
}

/** Runs every deletion queued for an owner, as the drain does when each comes due. */
async function runQueuedDeletions(ownerId: string): Promise<number> {
  const { expireDataExportArchive } = await import('../data-export-archive');
  const jobs = await db.query<{ payload: Record<string, unknown> }>(
    `select payload from public.background_jobs
      where kind = 'data-export.expire-archive' and user_id is null and payload->>'ownerId' = $1`,
    [ownerId],
  );
  for (const job of jobs) {
    await expireDataExportArchive({
      db,
      job: job as unknown as BackgroundJob,
      signal: new AbortController().signal,
      isFinalAttempt: false,
    });
  }
  return jobs.length;
}

async function read(userId: string) {
  const { readDataExportArchive } = await import('../data-export-archive');
  return readDataExportArchive(await scoped(userId), userId);
}

async function download(userId: string, exportId: string) {
  const { resolveDataExportDownload } = await import('../data-export-archive');
  return resolveDataExportDownload(await scoped(userId), userId, exportId, 1);
}

beforeEach(async () => {
  vi.stubEnv(OBJECT_STORAGE_PROVIDER_ENV, 'memory');
  vi.stubEnv(OBJECT_STORAGE_ENDPOINT_ENV, 'http://127.0.0.1:1');
  vi.stubEnv(OBJECT_STORAGE_ACCESS_KEY_ID_ENV, 'test-access-key');
  vi.stubEnv(OBJECT_STORAGE_SECRET_ACCESS_KEY_ENV, 'test-secret-key');
  vi.stubEnv(OBJECT_STORAGE_BUCKET_ENV, 'export-public-test');
  vi.stubEnv(OBJECT_STORAGE_PUBLIC_BASE_URL_ENV, 'https://files.example.test');
  vi.stubEnv(OBJECT_STORAGE_PRIVATE_BUCKET_ENV, BUCKET);
  if (live) (await memory()).clear();
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const id of workspaces.splice(0)) {
    await db.execute(`delete from public.organizations where id = $1`, [id]);
  }
  for (const userId of people.splice(0)) {
    await db.execute(`delete from public.background_jobs where payload->>'ownerId' = $1`, [userId]);
    await db.execute(`delete from public.profiles where id = $1`, [userId]);
  }
});
afterAll(async () => {
  await db?.dispose();
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('an export of a person who works in a workspace', () => {
  it.each([
    [
      'was removed from it',
      `delete from public.organization_members where organization_id = $1 and user_id = $2`,
    ],
    [
      'is suspended in it',
      `update public.organization_members set status = 'suspended'
        where organization_id = $1 and user_id = $2`,
    ],
  ])('is withheld from a member who %s, and from everybody else at all times', async (_n, sql) => {
    const [owner, member, stranger] = [await person(), await person(), await person()];
    const workspace = await workspaceOf(owner, member);
    const { archive } = await request(member);
    await build(archive.id);

    expect(await read(member)).toMatchObject({ id: archive.id, status: 'ready' });
    expect(await download(member, archive.id)).toHaveProperty('key');
    await expect(download(stranger, archive.id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(download(owner, archive.id)).rejects.toMatchObject({ statusCode: 404 });

    await db.execute(sql, [workspace, member]);

    expect(await read(member)).toMatchObject({ status: 'expired', volumes: [] });
    await expect(download(member, archive.id)).rejects.toMatchObject({ statusCode: 404 });

    const next = await request(member);
    await build(next.archive.id);
    expect(await download(member, next.archive.id)).toHaveProperty('key');
  });

  it('is withheld when the workspace closed while the data was being read', async () => {
    const [owner, member] = [await person(), await person()];
    const workspace = await workspaceOf(owner, member);

    const { archive } = await request(member, async () => {
      await db.execute(
        `delete from public.organization_members where organization_id = $1 and user_id = $2`,
        [workspace, member],
      );
      return { read: 'before the removal' };
    });
    await build(archive.id);

    await expect(download(member, archive.id)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('is made once when it is asked for twice at once', async () => {
    const asking = await person();

    const [first, second] = await Promise.all([request(asking), request(asking)]);

    expect(first.archive.id).toBe(second.archive.id);
    expect([first.created, second.created].sort()).toEqual([false, true]);
    expect(await kept(asking)).toBe(1);
  });

  it('leaves nothing when storage finishes a part after the account was erased', async () => {
    const leaving = await person();
    const { archive } = await request(leaving);
    const store = await memory();
    const finish = store.completeMultipartUpload.bind(store);
    vi.spyOn(store, 'completeMultipartUpload').mockImplementation(async (input) => {
      const { eraseUserDataExportArchives } = await import('../data-export-archive');
      expect(await eraseUserDataExportArchives(db, leaving)).toEqual({ deleted: 2, failed: 0 });
      await db.execute(`delete from public.profiles where id = $1`, [leaving]);
      await finish(input);
      throw new Error('socket hang up');
    });

    await expect(build(archive.id)).rejects.toThrow('socket hang up');
    expect(await kept(leaving)).toBe(1);

    expect(await runQueuedDeletions(leaving)).toBeGreaterThan(0);
    expect(await kept(leaving)).toBe(0);
  });

  it('leaves nothing when storage kept a copy and its answer was lost', async () => {
    const asking = await person();
    const store = await memory();
    const put = store.put.bind(store);
    vi.spyOn(store, 'put').mockImplementationOnce(async (input) => {
      await put(input);
      throw new Error('socket hang up');
    });

    await expect(request(asking)).rejects.toThrow('socket hang up');
    expect(await kept(asking)).toBe(1);

    await runQueuedDeletions(asking);
    expect(await kept(asking)).toBe(0);
  });
});
