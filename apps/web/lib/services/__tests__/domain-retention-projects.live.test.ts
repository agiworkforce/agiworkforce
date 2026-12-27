import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { renameCloudCodeSession, setCloudCodeSessionArchived } from '../cloud-code-session-service';
import { sweepOrganizationDomain } from '../domain-retention-service';

// Which projects a retention window reaches, decided by Postgres over real rows. Runs only against
// a loopback AGI_LIVE_DATABASE_URL at a migrated database (CI's test job sets one); every case
// rolls its transaction back.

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

const UNTOUCHED = '2000-01-01T00:00:00.000Z';

async function seedWorkspace(db: DatabaseAdapter) {
  const organizationId = randomUUID();
  const ownerId = `retention-${randomUUID()}`;
  await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
    ownerId,
    `${ownerId}@example.test`,
  ]);
  await db.execute(
    `insert into public.organizations (id, name, slug) values ($1, 'Retention', $2)`,
    [organizationId, `retention-${organizationId}`],
  );
  const project = async (name: string) => {
    const [row] = await db.query<{ id: string }>(
      `insert into public.user_projects (user_id, organization_id, name, created_at, updated_at)
       values ($1, $2, $3, $4, $4) returning id`,
      [ownerId, organizationId, name, UNTOUCHED],
    );
    return row!.id;
  };
  const chat = (projectId: string, userId: string, updatedAt: string, deletedAt?: string) =>
    db.execute(
      `insert into public.web_conversations
         (user_id, organization_id, project_id, created_at, updated_at, deleted_at)
       values ($1, $2, $3, $4, $5, $6)`,
      [userId, organizationId, projectId, UNTOUCHED, updatedAt, deletedAt ?? null],
    );
  const source = (projectId: string, addedAt: string) =>
    db.execute(
      `insert into public.project_knowledge_files
         (project_id, file_name, created_at, updated_at, added_at)
       values ($1, 'notes.md', $2, $2, $2)`,
      [projectId, addedAt],
    );
  const schedule = (projectId: string, status: 'active' | 'paused', lastRunAt: string | null) =>
    db.execute(
      `insert into public.scheduled_tasks
         (user_id, organization_id, project_id, name, schedule_type, cron_expression, action_type,
          is_enabled, status, last_executed_at, created_at, updated_at)
       values ($1, $2, $3, 'Daily digest', 'cron', '0 8 * * *', 'agent', $4, $5, $6, $7, $7)`,
      [ownerId, organizationId, projectId, status === 'active', status, lastRunAt, UNTOUCHED],
    );
  const remaining = async () =>
    (
      await db.query<{ name: string }>(
        `select name from public.user_projects
          where organization_id = $1 and deleted_at is null order by name`,
        [organizationId],
      )
    ).map((row) => row.name);
  return { organizationId, ownerId, project, chat, source, schedule, remaining };
}

// llm-guardrail-allow: the same gate as below.
describe.skipIf(!live)('Code session retention over real rows, live PostgreSQL', () => {
  it('counts the archive as use of a failed session, and its name as none', async () => {
    await inRolledBackTransaction(async (db) => {
      const { organizationId, ownerId } = await seedWorkspace(db);
      const owner = { userId: ownerId, organizationId };
      const failed = async (title: string) => {
        const [row] = await db.query<{ id: string }>(
          `insert into public.cloud_code_sessions
             (user_id, organization_id, request_id, title, state, created_at, updated_at)
           values ($1, $2, $3, $4, 'failed', $5, $5) returning id`,
          [ownerId, organizationId, randomUUID(), title, UNTOUCHED],
        );
        return row!.id;
      };
      await setCloudCodeSessionArchived(db, owner, await failed('archived now'), true);
      await renameCloudCodeSession(db, owner, await failed('failed'), 'renamed now');

      await sweepOrganizationDomain(db, {
        organizationId,
        domain: 'code_sessions',
        retentionDays: 90,
      });

      const left = await db.query<{ title: string }>(
        'select title from public.cloud_code_sessions where organization_id = $1',
        [organizationId],
      );
      expect(left.map(({ title }) => title)).toEqual(['archived now']);
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('project retention over real rows, live PostgreSQL', () => {
  it('spares a project with a recent chat or source, and deletes one nobody has used', async () => {
    await inRolledBackTransaction(async (db) => {
      const workspace = await seedWorkspace(db);
      const now = new Date().toISOString();
      const teammate = `teammate-${randomUUID()}`;

      await workspace.chat(await workspace.project('owner chats'), workspace.ownerId, now);
      await workspace.chat(await workspace.project('teammate chats'), teammate, now);
      await workspace.source(await workspace.project('new source'), now);
      const dormant = await workspace.project('dormant');
      await workspace.chat(dormant, workspace.ownerId, UNTOUCHED);
      await workspace.source(dormant, UNTOUCHED);
      await workspace.chat(await workspace.project('only a deleted chat'), teammate, now, now);

      const result = await sweepOrganizationDomain(db, {
        organizationId: workspace.organizationId,
        domain: 'projects',
        retentionDays: 90,
      });

      expect(result).toMatchObject({ outcome: 'deleted', recordsDeleted: 2, error: null });
      expect(await workspace.remaining()).toEqual(['new source', 'owner chats', 'teammate chats']);
    });
  });

  it('spares a project a scheduled task still uses, and deletes one whose task stopped long ago', async () => {
    await inRolledBackTransaction(async (db) => {
      const workspace = await seedWorkspace(db);
      const now = new Date().toISOString();
      await workspace.schedule(await workspace.project('runs daily'), 'active', now);
      await workspace.schedule(await workspace.project('waits to run'), 'active', null);
      await workspace.schedule(await workspace.project('ran last week'), 'paused', now);
      await workspace.schedule(await workspace.project('stopped long ago'), 'paused', UNTOUCHED);

      const result = await sweepOrganizationDomain(db, {
        organizationId: workspace.organizationId,
        domain: 'projects',
        retentionDays: 90,
      });

      expect(result).toMatchObject({ outcome: 'deleted', recordsDeleted: 1, error: null });
      expect(await workspace.remaining()).toEqual(['ran last week', 'runs daily', 'waits to run']);
    });
  });

  it('counts as held only the projects the window would have deleted', async () => {
    await inRolledBackTransaction(async (db) => {
      const workspace = await seedWorkspace(db);
      await workspace.chat(
        await workspace.project('in use'),
        workspace.ownerId,
        new Date().toISOString(),
      );
      await workspace.project('dormant');
      await db.execute(
        `insert into public.legal_holds
           (organization_id, name, scope, subject_user_id, created_by_user_id)
         values ($1, 'Matter', 'member', $2, 'owner')`,
        [workspace.organizationId, workspace.ownerId],
      );

      const result = await sweepOrganizationDomain(db, {
        organizationId: workspace.organizationId,
        domain: 'projects',
        retentionDays: 90,
      });

      expect(result).toMatchObject({ recordsDeleted: 0, recordsHeld: 1 });
      expect(await workspace.remaining()).toEqual(['dormant', 'in use']);
    });
  });
});
