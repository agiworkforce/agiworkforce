import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

/** The notice against PostgreSQL: who is told, and when the stored schedule still backs it. */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error('This fixture runs only against a local database whose name ends in _test.');
  }
}

type NotificationEmailModule = typeof import('../notification-email-service');
const sendEmail = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('../notification-email-service', async (importOriginal) => ({
  ...(await importOriginal<NotificationEmailModule>()),
  sendWorkspaceDeletionEmail: (...args: unknown[]) => sendEmail(...args),
}));

import type { BackgroundJob } from '@/lib/jobs/job-service';
import {
  deliverWorkspaceDeletionNotice,
  startWorkspaceDeletionNotice,
  startWorkspaceDeletionReminders,
} from '../workspace-deletion-notice-service';

class RolledBack extends Error {}
let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
  }
});
afterAll(async () => {
  await db?.dispose();
});

async function rolledBack(run: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await db
    .transaction(async (tx) => {
      await run(tx);
      throw new RolledBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RolledBack)) throw error;
    });
}

async function workspace(tx: DatabaseAdapter, deletionInDays: number) {
  const organizationId = randomUUID();
  const people = ['owner', 'admin', 'member', 'left'].map((role) => `${role}-${organizationId}`);
  for (const id of people) {
    await tx.execute('insert into public.profiles (id, email) values ($1, $2)', [
      id,
      `${id}@example.com`,
    ]);
  }
  await tx.execute(
    `insert into public.organizations (id, name, slug, created_by, owner_user_id, licensed_seats,
                                       deletion_requested_at, deletion_scheduled_for)
     values ($1, 'Acme', $2, $3, $3, 10, now(), now() + make_interval(days => $4))`,
    [organizationId, `acme-${organizationId}`, people[0], deletionInDays],
  );
  for (const [index, role] of ['owner', 'admin', 'member', 'member'].entries()) {
    await tx.execute(
      `insert into public.organization_members (organization_id, user_id, role, status)
       values ($1, $2, $3, $4)
       on conflict (organization_id, user_id) do update set status = excluded.status`,
      [organizationId, people[index], role, index === 3 ? 'suspended' : 'active'],
    );
  }
  return { organizationId, people };
}

async function queued(tx: DatabaseAdapter, organizationId: string): Promise<BackgroundJob[]> {
  const rows = await tx.query<{ payload: Record<string, unknown> }>(
    `select payload from public.background_jobs
      where kind = 'notifications.workspace-deletion' and organization_id = $1
      order by created_at`,
    [organizationId],
  );
  return rows.map(
    ({ payload }) => ({ organizationId, userId: null, payload }) as unknown as BackgroundJob,
  );
}

function deliver(tx: DatabaseAdapter, job: BackgroundJob) {
  return deliverWorkspaceDeletionNotice({
    db: tx,
    job,
    signal: new AbortController().signal,
    isFinalAttempt: false,
  });
}

// llm-guardrail-allow: needs AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for the step that runs this file; every case rolls its transaction back.
describe.skipIf(!connectionString)('workspace deletion notices on PostgreSQL', () => {
  it('tells every active member but the one who asked, once, and drops a cancelled schedule', async () => {
    await rolledBack(async (tx) => {
      sendEmail.mockReset().mockResolvedValue({ delivered: true });
      const { organizationId, people } = await workspace(tx, 14);
      const [stored] = await tx.query<{ at: string | Date }>(
        'select deletion_scheduled_for as at from public.organizations where id = $1',
        [organizationId],
      );
      await startWorkspaceDeletionNotice(tx, {
        organizationId,
        phase: 'scheduled',
        at: new Date(stored!.at),
        actorId: people[0],
      });
      const [job] = await queued(tx, organizationId);

      expect(await deliver(tx, job!)).toEqual({ phase: 'scheduled', told: 2 });
      await deliver(tx, job!);

      const notices = await tx.query<{ user_id: string }>(
        `select user_id from public.notifications
          where dedupe_key like 'workspace-deletion:' || $1 || '%' order by user_id`,
        [organizationId],
      );
      expect(notices.map((notice) => notice.user_id)).toEqual([people[1], people[2]].sort());

      await tx.execute(
        'update public.organizations set deletion_requested_at = null, deletion_scheduled_for = null where id = $1',
        [organizationId],
      );
      expect(await deliver(tx, job!)).toEqual({ skipped: 'schedule_changed' });
    });
  });

  it('reminds everyone once when the erasure is close, and not before', async () => {
    await rolledBack(async (tx) => {
      sendEmail.mockReset().mockResolvedValue({ delivered: true });
      const close = await workspace(tx, 2);
      const far = await workspace(tx, 10);

      await startWorkspaceDeletionReminders(tx);
      await startWorkspaceDeletionReminders(tx);

      expect(await queued(tx, far.organizationId)).toHaveLength(0);
      const jobs = await queued(tx, close.organizationId);
      expect(jobs).toHaveLength(1);
      expect(await deliver(tx, jobs[0]!)).toEqual({ phase: 'reminder', told: 3 });
    });
  });
});
