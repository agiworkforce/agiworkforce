import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

type SecurityAuditModule = typeof import('@/lib/security-audit');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));

import { retireOwnedProjectInTransaction } from '@/lib/server/project-deletion';
import { clearDeletedProjects } from '../deleted-projects';

// What a deleted project leaves behind, executed by Postgres with the real triggers. Runs only
// against a loopback AGI_LIVE_DATABASE_URL at a migrated database (CI's test job sets one); every
// case rolls its transaction back.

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

afterAll(async () => {
  await database?.dispose();
});

class RollBack extends Error {}

async function inRolledBackTransaction(work: (db: DatabaseAdapter) => Promise<void>) {
  await database!
    .transaction(async (tx) => {
      const db = {
        query: tx.query.bind(tx),
        execute: tx.execute.bind(tx),
        transaction: async <T>(run: (inner: DatabaseAdapter) => Promise<T>) => run(tx),
      } as unknown as DatabaseAdapter;
      await work(db);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

interface Seeded {
  id: string;
  userId: string;
  organizationId: string | null;
}

async function seedProject(
  db: DatabaseAdapter,
  options: {
    deletedDaysAgo?: number;
    organizationId?: string;
    space?: 'health';
    userId?: string;
  } = {},
): Promise<Seeded> {
  const userId = options.userId ?? `deleted-project-${randomUUID()}`;
  const organizationId = options.organizationId ?? null;
  if (!options.userId) {
    await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
      userId,
      `${userId}@example.test`,
    ]);
  }
  const [project] = await db.query<{ id: string }>(
    `insert into public.user_projects
       (user_id, organization_id, name, description, instructions, metadata, icon_emoji,
        chat_defaults, space_kind, deleted_at)
     values ($1, $2, 'Divorce', 'About the house', 'Never mention Sam', '{"note":"private"}',
             'x', '{"style":"Plain"}', $3, now() - make_interval(days => $4))
     returning id`,
    [userId, organizationId, options.space ?? null, options.deletedDaysAgo ?? null],
  );
  return { id: project!.id, userId, organizationId };
}

async function addMemory(db: DatabaseAdapter, project: Seeded, userId = project.userId) {
  await db.execute(
    `insert into public.user_memories (user_id, organization_id, project_id, content)
     values ($1, $2, $3, 'Sam wants the house')`,
    [userId, project.organizationId, project.id],
  );
}

interface TaskState {
  status: 'active' | 'paused' | 'completed';
  paused_reason?: 'approval_required' | 'credit_cap_reached' | null;
}

async function addTask(db: DatabaseAdapter, project: Seeded, state: TaskState): Promise<string> {
  const [task] = await db.query<{ id: string }>(
    `insert into public.scheduled_tasks
       (user_id, organization_id, project_id, name, schedule_type, cron_expression, timezone,
        action_type, prompt, status, paused_reason, is_enabled, next_execution_at)
     values ($1, $2, $3, 'Brief', 'cron', '0 9 * * *', 'UTC', 'agent', 'Brief me', $4::text, $5,
             $4 = 'active', case when $4 = 'active' then now() + interval '1 day' end)
     returning id`,
    [project.userId, project.organizationId, project.id, state.status, state.paused_reason ?? null],
  );
  return task!.id;
}

async function taskState(db: DatabaseAdapter, id: string) {
  const [task] = await db.query<Record<string, unknown>>(
    `select project_id, status, paused_reason, is_enabled, next_execution_at
       from public.scheduled_tasks where id = $1`,
    [id],
  );
  return task;
}

const PAUSED_WITHOUT_PROJECT = {
  project_id: null,
  status: 'paused',
  paused_reason: null,
  is_enabled: false,
  next_execution_at: null,
};

async function memories(db: DatabaseAdapter, projectId: string) {
  return db.query<{ content: string; is_deleted: boolean }>(
    `select content, is_deleted from public.user_memories where project_id = $1`,
    [projectId],
  );
}

async function row(db: DatabaseAdapter, projectId: string) {
  const [found] = await db.query<Record<string, unknown>>(
    `select id, name, description, instructions, metadata, icon_emoji, chat_defaults,
            deleted_at is not null as deleted, server_version::text as server_version
       from public.user_projects where id = $1`,
    [projectId],
  );
  return found!;
}

const CLEARED = { content: '', is_deleted: true };

const MIGRATIONS = path.resolve(__dirname, '../../../../db/neon');

function memoryBackfill(): string {
  const file = readdirSync(MIGRATIONS).find((name) =>
    name.endsWith('_shared_project_handover.sql'),
  );
  const sql = readFileSync(path.join(MIGRATIONS, file!), 'utf8');
  return /^update public\.user_memories memory\n[^;]+;/m.exec(sql)![0];
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('what a deleted project leaves behind, live PostgreSQL', () => {
  it('empties a project past its window, once, and keeps its row', async () => {
    await inRolledBackTransaction(async (db) => {
      const project = await seedProject(db, { deletedDaysAgo: 31 });

      await expect(clearDeletedProjects(db)).resolves.toMatchObject({ projectsCleared: 1 });

      const cleared = await row(db, project.id);
      expect(cleared).toMatchObject({
        id: project.id,
        deleted: true,
        name: 'Deleted project',
        description: null,
        instructions: null,
        metadata: null,
        icon_emoji: null,
        chat_defaults: {},
      });

      await expect(clearDeletedProjects(db)).resolves.toMatchObject({ projectsCleared: 0 });
      expect((await row(db, project.id))['server_version']).toBe(cleared['server_version']);
    });
  });

  it('leaves a live project and one still inside its window alone', async () => {
    await inRolledBackTransaction(async (db) => {
      const liveProject = await seedProject(db);
      const recent = await seedProject(db, { deletedDaysAgo: 29 });

      await clearDeletedProjects(db);

      expect((await row(db, liveProject.id))['instructions']).toBe('Never mention Sam');
      expect((await row(db, recent.id))['instructions']).toBe('Never mention Sam');
    });
  });

  it('keeps a project a legal hold covers until the hold is released', async () => {
    await inRolledBackTransaction(async (db) => {
      const organizationId = randomUUID();
      await db.execute(
        `insert into public.organizations (id, name, slug) values ($1, 'Held', $2)`,
        [organizationId, `held-${organizationId}`],
      );
      const project = await seedProject(db, { deletedDaysAgo: 31, organizationId });
      await db.execute(
        `insert into public.legal_holds (organization_id, name, scope, created_by_user_id)
         values ($1, 'Matter', 'organization', 'owner')`,
        [organizationId],
      );

      const held = await clearDeletedProjects(db);
      expect(held.heldFromPurge).toBeGreaterThanOrEqual(1);
      expect((await row(db, project.id))['instructions']).toBe('Never mention Sam');

      await db.execute(
        `update public.legal_holds set released_at = now(), released_by_user_id = 'owner' where organization_id = $1`,
        [organizationId],
      );
      await clearDeletedProjects(db);
      expect((await row(db, project.id))['instructions']).toBeNull();
    });
  });

  it.each([['an ordinary project', undefined] as const, ['Health', 'health'] as const])(
    'deletes every member memory of %s with it, and no other memory',
    async (_case, space) => {
      await inRolledBackTransaction(async (db) => {
        const project = await seedProject(db, { space });
        await addMemory(db, project);
        await addMemory(db, project, `teammate-${randomUUID()}`);
        await db.execute(
          `insert into public.user_memories (user_id, content) values ($1, 'Lives in Leeds')`,
          [project.userId],
        );

        await expect(
          retireOwnedProjectInTransaction(db, {
            projectId: project.id,
            userId: project.userId,
            organizationId: null,
          }),
        ).resolves.toBe(true);

        expect(await memories(db, project.id)).toEqual([CLEARED, CLEARED]);
        const [kept] = await db.query(
          `select content, is_deleted from public.user_memories
            where user_id = $1 and project_id is null`,
          [project.userId],
        );
        expect(kept).toEqual({ content: 'Lives in Leeds', is_deleted: false });
      });
    },
  );

  it('pauses the tasks of a deleted project and takes the project off them, and no other task', async () => {
    await inRolledBackTransaction(async (db) => {
      const project = await seedProject(db);
      const kept = await seedProject(db, { userId: project.userId });
      const active = await addTask(db, project, { status: 'active' });
      const waiting = await addTask(db, project, {
        status: 'paused',
        paused_reason: 'approval_required',
      });
      const capped = await addTask(db, project, {
        status: 'paused',
        paused_reason: 'credit_cap_reached',
      });
      const finished = await addTask(db, project, { status: 'completed' });
      const elsewhere = await addTask(db, kept, { status: 'active' });

      await retireOwnedProjectInTransaction(db, {
        projectId: project.id,
        userId: project.userId,
        organizationId: null,
      });

      expect(await taskState(db, active)).toEqual(PAUSED_WITHOUT_PROJECT);
      expect(await taskState(db, waiting)).toEqual(PAUSED_WITHOUT_PROJECT);
      expect(await taskState(db, capped)).toEqual({
        ...PAUSED_WITHOUT_PROJECT,
        paused_reason: 'credit_cap_reached',
      });
      expect(await taskState(db, finished)).toEqual({
        ...PAUSED_WITHOUT_PROJECT,
        status: 'completed',
      });
      expect(await taskState(db, elsewhere)).toMatchObject({
        project_id: kept.id,
        status: 'active',
        is_enabled: true,
      });
    });
  });

  it('clears once what the Health dialog already said was gone, and no memory the customer still sees', async () => {
    await inRolledBackTransaction(async (db) => {
      const ordinary = await seedProject(db, { deletedDaysAgo: 90 });
      const health = await seedProject(db, { deletedDaysAgo: 1, space: 'health' });
      await addMemory(db, ordinary);
      await addMemory(db, health);

      await db.execute(memoryBackfill());

      expect(await memories(db, health.id)).toEqual([CLEARED]);
      expect(await memories(db, ordinary.id)).toEqual([
        { content: 'Sam wants the house', is_deleted: false },
      ]);
    });
  });

  it('finds the memories of one project by index, not by reading those of everybody', async () => {
    const indexes = await database!.query<{ definition: string }>(
      `select pg_get_indexdef(index.indexrelid) as definition
         from pg_index index
         join pg_attribute col on col.attrelid = index.indrelid and col.attnum = index.indkey[0]
        where index.indrelid = 'public.user_memories'::regclass
          and index.indisvalid
          and col.attname = 'project_id'`,
    );
    expect(indexes).toHaveLength(1);
  });
});
