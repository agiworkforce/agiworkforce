import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiKeyScope } from '@/lib/api-key-scopes';

type NeonDbModule = typeof import('@/lib/server/neon-db');

const scope = vi.hoisted(() => ({ owner: null as DatabaseAdapter | null }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => scope.owner),
}));

// The life of an API key and of the project it belongs to, against PostgreSQL with row security as
// in production. Runs only against a loopback AGI_LIVE_DATABASE_URL at a migrated database (CI's
// test job sets one); every case removes the rows it made.
const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = liveDatabaseUrl !== '' && LOOPBACK_HOSTS.has(new URL(liveDatabaseUrl).hostname);
const db = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;
scope.owner = db;

const SCOPES: ApiKeyScope[] = ['inference:write'];
const people: string[] = [];
const workspaces: string[] = [];

async function person(): Promise<string> {
  const userId = `keys-${randomUUID()}`;
  people.push(userId);
  await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
    userId,
    `${userId}@example.test`,
  ]);
  return userId;
}

async function workspaceOf(owner: string): Promise<string> {
  const id = randomUUID();
  workspaces.push(id);
  await db.execute(
    `insert into public.organizations (id, name, slug, licensed_seats)
     values ($1::uuid, 'Key probe', $2, 5)`,
    [id, `keys-${id}`],
  );
  await db.execute(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'owner')`,
    [id, owner],
  );
  return id;
}

async function as(userId: string, organizationId: string | null = null): Promise<DatabaseAdapter> {
  const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');
  return createClaimedUserScopedDb(db, { userId, organizationId });
}

const keys = async () => (await import('../api-key-service')).ApiKeyService;
const projects = () => import('../developer-project-service');
const works = async (raw: string) => (await (await keys()).verifyKey(raw)) !== null;

async function liveKeys(userId: string): Promise<number> {
  const [row] = await db.query<{ count: number }>(
    `select count(*)::int as count from public.api_keys where user_id = $1 and revoked_at is null`,
    [userId],
  );
  return row!.count;
}

afterEach(async () => {
  const [made, joined] = [people.splice(0), workspaces.splice(0)];
  await db.execute(`delete from public.api_keys where user_id = any($1::text[])`, [made]);
  await db.execute(`delete from public.developer_projects where user_id = any($1::text[])`, [made]);
  await db.execute(`delete from public.organizations where id = any($1::uuid[])`, [joined]);
  await db.execute(`delete from public.profiles where id = any($1::text[])`, [made]);
});
afterAll(async () => {
  await db?.dispose();
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('a developer project that is archived', () => {
  it('takes its keys of every workspace with it, and no other key', async () => {
    const { archiveDeveloperProject, createDeveloperProject } = await projects();
    const service = await keys();
    const owner = await person();
    const workspace = await workspaceOf(owner);
    const project = await createDeveloperProject(await as(owner), owner, {
      name: 'Bot',
      monthlyCreditLimit: null,
    });
    const make = async (organizationId: string | null, projectId: string | null) =>
      service.createApiKey(await as(owner, organizationId), owner, 'Key', SCOPES, null, projectId);
    const personal = await make(null, project.id);
    const shared = await make(workspace, project.id);
    const free = await make(workspace, null);

    const { revokedKeyIds } = await archiveDeveloperProject(db, owner, project.id);

    expect(revokedKeyIds.sort()).toEqual([personal.apiKey.id, shared.apiKey.id].sort());
    expect([await works(personal.rawKey), await works(shared.rawKey)]).toEqual([false, false]);
    expect(await works(free.rawKey)).toBe(true);
    const [listed] = await (
      await as(owner, workspace)
    ).query<{ revoked_at: Date | null }>(`select revoked_at from public.api_keys where id = $1`, [
      shared.apiKey.id,
    ]);
    expect(listed?.revoked_at).not.toBeNull();
    await expect(make(null, project.id)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('stays as it is for a stranger, and ends once for two requests', async () => {
    const { archiveDeveloperProject, createDeveloperProject } = await projects();
    const [owner, stranger] = [await person(), await person()];
    const project = await createDeveloperProject(await as(owner), owner, {
      name: 'Bot',
      monthlyCreditLimit: null,
    });

    await expect(archiveDeveloperProject(db, stranger, project.id)).rejects.toMatchObject({
      statusCode: 404,
    });
    const twice = await Promise.allSettled([
      archiveDeveloperProject(db, owner, project.id),
      archiveDeveloperProject(db, owner, project.id),
    ]);
    expect(twice.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  });

  it('leaves no working key behind when one is made at the same moment', async () => {
    const { archiveDeveloperProject, createDeveloperProject } = await projects();
    const service = await keys();
    const owner = await person();
    const scoped = await as(owner);
    const project = await createDeveloperProject(scoped, owner, {
      name: 'Bot',
      monthlyCreditLimit: null,
    });

    await Promise.allSettled([
      service.createApiKey(scoped, owner, 'Late', SCOPES, null, project.id),
      archiveDeveloperProject(db, owner, project.id),
    ]);

    expect(await liveKeys(owner)).toBe(0);
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('an API key that is regenerated', () => {
  it('is replaced by one with the same name, scopes, expiry and project', async () => {
    const { createDeveloperProject } = await projects();
    const service = await keys();
    const owner = await person();
    const scoped = await as(owner);
    const project = await createDeveloperProject(scoped, owner, {
      name: 'Bot',
      monthlyCreditLimit: null,
    });
    const expiry = new Date(Date.now() + 86_400_000);
    const old = await service.createApiKey(scoped, owner, 'Bot key', SCOPES, expiry, project.id);

    const next = await service.rotateApiKey(scoped, owner, old.apiKey.id);

    expect([await works(old.rawKey), await works(next.rawKey)]).toEqual([false, true]);
    expect(next.apiKey).toMatchObject({ name: 'Bot key', scopes: SCOPES, project_id: project.id });
    expect(new Date(next.apiKey.expires_at!).getTime()).toBe(expiry.getTime());
  });

  it('gives one new key to two requests, and none to a stranger', async () => {
    const service = await keys();
    const [owner, stranger] = [await person(), await person()];
    const scoped = await as(owner);
    const old = await service.createApiKey(scoped, owner, 'Key', SCOPES);

    await expect(
      service.rotateApiKey(await as(stranger), stranger, old.apiKey.id),
    ).rejects.toMatchObject({ reason: 'not_found' });
    const twice = await Promise.allSettled([
      service.rotateApiKey(scoped, owner, old.apiKey.id),
      service.rotateApiKey(scoped, owner, old.apiKey.id),
    ]);

    expect(twice.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await liveKeys(owner)).toBe(1);
  });

  it('keeps working when its replacement cannot be stored', async () => {
    const service = await keys();
    const owner = await person();
    const scoped = await as(owner);
    const old = await service.createApiKey(scoped, owner, 'Key', SCOPES);
    const failing = Object.assign(Object.create(scoped) as DatabaseAdapter, {
      transaction: <T>(run: (tx: DatabaseAdapter) => Promise<T>) =>
        scoped.transaction((tx) =>
          run(
            Object.assign(Object.create(tx) as DatabaseAdapter, {
              query: async (sql: string, params?: unknown[]) => {
                if (/insert into api_keys/i.test(sql)) throw new Error('connection lost');
                return tx.query(sql, params);
              },
              execute: (sql: string, params?: unknown[]) => tx.execute(sql, params),
            }),
          ),
        ),
    });

    await expect(service.rotateApiKey(failing, owner, old.apiKey.id)).rejects.toThrow(
      'connection lost',
    );

    expect(await works(old.rawKey)).toBe(true);
  });
});
