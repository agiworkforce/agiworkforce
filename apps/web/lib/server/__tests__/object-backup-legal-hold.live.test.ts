import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');

const connection = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => connection.current,

  getStripeWebhookDb: vi.fn(),
}));

import { reconcileBackupDeletions, type BackupTarget } from '@/lib/server/object-backup';

// Whether a removed project source keeps its backup copy, answered by Postgres with the real
// triggers and the real hold function. Runs only against a loopback AGI_LIVE_DATABASE_URL at a
// migrated database (CI's test job sets one); every case rolls its transaction back.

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

/** A workspace whose member removed a project source, and whose main bucket then lost the object. */
async function sweepRemovedSource(options: { held: boolean }) {
  const userId = `backup-hold-${randomUUID()}`;
  const organizationId = randomUUID();
  const projectId = randomUUID();
  const key = `project-knowledge/${projectId}/contract.pdf`;
  const main = { head: vi.fn(async () => null) };
  const backup = {
    head: vi.fn(async () => ({ contentLength: 1 })),
    delete: vi.fn(async () => undefined),
  };
  let result: Awaited<ReturnType<typeof reconcileBackupDeletions>> | undefined;

  await database!
    .transaction(async (tx: DatabaseAdapter) => {
      connection.current = tx;
      await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
      await tx.execute(
        `insert into public.organizations (id, name, slug) values ($1::uuid, 'Held', $2)`,
        [organizationId, userId],
      );
      await tx.execute(
        `insert into public.user_projects (id, user_id, organization_id, name)
         values ($1::uuid, $2, $3::uuid, 'Case')`,
        [projectId, userId, organizationId],
      );
      await tx.execute(
        `insert into public.project_knowledge_files
           (project_id, file_name, mime_type, byte_count, storage_uri)
         values ($1::uuid, 'contract.pdf', 'application/pdf', 1, $2)`,
        [projectId, key],
      );
      await tx.execute(
        `update public.project_knowledge_files set deleted_at = now() where project_id = $1::uuid`,
        [projectId],
      );
      if (options.held) {
        await tx.execute(
          `insert into public.legal_holds (organization_id, name, scope, created_by_user_id)
           values ($1::uuid, 'Dispute', 'organization', $2)`,
          [organizationId, userId],
        );
      }
      await tx.execute(
        `insert into public.object_backup_replicas (object_key, backup_bucket, bytes, verified_at)
         values ($1, 'backup', 1, '-infinity')`,
        [key],
      );
      result = await reconcileBackupDeletions(1, {
        source: main as never,
        sourceBucket: 'main',
        target: { store: backup, bucket: 'backup' } as unknown as BackupTarget,
      });
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
  return { result, deleted: backup.delete.mock.calls };
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('the backup copy of a removed project source', () => {
  it('stays while a legal hold preserves the object, and its loss is reported', async () => {
    const { result, deleted } = await sweepRemovedSource({ held: true });

    expect(deleted).toEqual([]);
    expect(result).toMatchObject({ checked: 1, deleted: 0, missingPrimary: 1, failed: 0 });
  });

  it('goes with the object when nothing holds it', async () => {
    const { result, deleted } = await sweepRemovedSource({ held: false });

    expect(deleted).toEqual([['backup', expect.stringContaining('/contract.pdf')]]);
    expect(result).toMatchObject({ checked: 1, deleted: 1, missingPrimary: 0, failed: 0 });
  });
});
