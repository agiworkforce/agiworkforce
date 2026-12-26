// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/** 0494 against PostgreSQL. Every case runs in a transaction it rolls back. */
const connectionString = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(value: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(value).hostname);
  } catch {
    return false;
  }
}

const live =
  process.env['AGI_TEST_LIVE_FILE_STORAGE_LOCK'] === '1' && isLoopbackDatabase(connectionString);

const MIGRATIONS = dirname(fileURLToPath(import.meta.url));

/** The migration without its own transaction, so a case can run it inside one it rolls back. */
function migrationBody(): string {
  const name = readdirSync(MIGRATIONS).find((file) =>
    file.endsWith('_restored_chats_and_removed_sources.sql'),
  );
  return readFileSync(join(MIGRATIONS, name!), 'utf8')
    .replace(/^begin;$/m, '')
    .replace(/^commit;$/m, '');
}

class RolledBack extends Error {}

let db: DatabaseAdapter;
beforeAll(() => {
  if (live) db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
});
afterAll(async () => {
  await db?.dispose();
});

async function rolledBack(check: (tx: DatabaseAdapter, userId: string) => Promise<void>) {
  await expect(
    db.transaction(async (tx) => {
      await check(tx, `qa-0492-${randomUUID()}`);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function insert(tx: DatabaseAdapter, sql: string, params: unknown[]): Promise<string> {
  const [row] = await tx.query<{ id: string }>(`${sql} returning id`, params);
  return row!.id;
}

async function seedChat(tx: DatabaseAdapter, userId: string, temporary = false) {
  const chat = await insert(
    tx,
    `insert into public.web_conversations (user_id, title, is_temporary) values ($1, 'Chat', $2)`,
    [userId, temporary],
  );
  const artifact = (deleted: boolean) =>
    insert(
      tx,
      `insert into public.web_artifacts (id, user_id, conversation_id, title, artifact_type, content, deleted_at)
       values (gen_random_uuid(), $1, $2, 'Doc', 'document', 'words', case when $3::boolean then now() end)`,
      [userId, chat, deleted],
    );
  const live = await artifact(false);
  await artifact(true);
  const report = (status: string) =>
    insert(
      tx,
      `insert into public.research_reports (user_id, request_id, conversation_id, title, status)
       values ($1, gen_random_uuid()::text, $2, 'Report', $3)`,
      [userId, chat, status],
    );
  const completed = await report('completed');
  await report('failed');
  return { chat, expected: [chat, live, completed].sort() };
}

async function indexed(tx: DatabaseAdapter, userId: string): Promise<string[]> {
  const rows = await tx.query<{ source_id: string }>(
    `select source_id from public.retrieval_documents where user_id = $1`,
    [userId],
  );
  return rows.map((row) => row.source_id).sort();
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_FILE_STORAGE_LOCK=1 and a loopback AGI_LIVE_DATABASE_URL with the migrated schema.
describe.skipIf(!live)('0494 what comes back with a chat, and what goes with a source', () => {
  it.each([
    ['archived and unarchived', 'archived = true', 'archived = false'],
    ['deleted and restored', 'deleted_at = now()', 'deleted_at = null'],
  ])('queues the artifacts and reports of a chat %s', async (_label, away, back) => {
    await rolledBack(async (tx, userId) => {
      const { chat, expected } = await seedChat(tx, userId);
      await tx.execute(`update public.web_conversations set ${away} where id = $1`, [chat]);
      expect(await indexed(tx, userId)).toEqual([]);
      await tx.execute(`update public.web_conversations set ${back} where id = $1`, [chat]);
      expect(await indexed(tx, userId)).toEqual(expected);
    });
  });

  it('queues what earlier restores left out, and nothing of a chat still withdrawn', async () => {
    await rolledBack(async (tx, userId) => {
      const { expected } = await seedChat(tx, userId);
      const { chat: archived } = await seedChat(tx, userId);
      await tx.execute(`update public.web_conversations set archived = true where id = $1`, [
        archived,
      ]);
      await tx.execute(
        `delete from public.retrieval_documents where user_id = $1 and source_kind <> 'conversation'`,
        [userId],
      );
      await tx.execute(migrationBody());
      expect(await indexed(tx, userId)).toEqual(expected);
    });
  });

  it('gives a page published from the Library the live chat of its file', async () => {
    await rolledBack(async (tx, userId) => {
      const publish = async (deleted: boolean) => {
        const { chat } = await seedChat(tx, userId);
        const asset = await insert(
          tx,
          `insert into public.media_assets (user_id, kind, mime_type, storage_url, conversation_id)
           values ($1, 'file', 'text/html', 'k', $2)`,
          [userId, chat],
        );
        if (deleted) {
          await tx.execute(`update public.web_conversations set deleted_at = now() where id = $1`, [
            chat,
          ]);
        }
        const page = await insert(
          tx,
          `insert into public.published_artifacts (token, user_id, artifact_id, kind, content)
           values ($1, $2, $3, 'html', '<p>page</p>')`,
          [randomUUID().replaceAll('-', '').slice(0, 24), userId, asset],
        );
        return { page, chat };
      };
      const kept = await publish(false);
      const orphaned = await publish(true);
      await tx.execute(migrationBody());
      const rows = await tx.query<{ id: string; conversation_id: string | null }>(
        `select id, conversation_id from public.published_artifacts where user_id = $1`,
        [userId],
      );
      expect(Object.fromEntries(rows.map((row) => [row.id, row.conversation_id]))).toEqual({
        [kept.page]: kept.chat,
        [orphaned.page]: null,
      });
    });
  });

  it('writes the project of a purged chat on the files it made or sent', async () => {
    await rolledBack(async (tx, userId) => {
      const chatIn = (project: string | null) =>
        insert(
          tx,
          `insert into public.web_conversations (user_id, title, project_id) values ($1, 'Chat', $2)`,
          [userId, project],
        );
      const file = (chat: string | null) =>
        insert(
          tx,
          `insert into public.media_assets (user_id, kind, mime_type, storage_url, conversation_id)
           values ($1, 'file', 'text/plain', 'k', $2)`,
          [userId, chat],
        );
      const send = (chat: string, attachments: unknown) =>
        insert(
          tx,
          `insert into public.web_messages (conversation_id, role, content, metadata)
           values ($1, 'user', 'see', jsonb_build_object('attachments', $2::jsonb))`,
          [chat, JSON.stringify(attachments)],
        );
      const project = randomUUID();
      const first = await chatIn(project);
      const second = await chatIn(project);
      const loose = await chatIn(null);
      const made = await file(first);
      const sent = await file(null);
      const outside = await file(loose);
      await send(first, [{ assetId: sent }, { assetId: made }, { assetId: 'not-an-id' }, 'odd']);
      await send(first, 'odd');
      await send(second, [{ assetId: sent }]);

      await tx.execute(`delete from public.web_conversations where user_id = $1`, [userId]);

      const rows = await tx.query<{ id: string; projects: string[] | null }>(
        `select id, removed_chat_project_ids as projects from public.media_assets where user_id = $1`,
        [userId],
      );
      expect(Object.fromEntries(rows.map((row) => [row.id, row.projects]))).toEqual({
        [made]: [project],
        [sent]: [project],
        [outside]: null,
      });
    });
  });

  it('marks deleted the replaced versions no source is left for, and only those', async () => {
    await rolledBack(async (tx, userId) => {
      const project = await insert(
        tx,
        `insert into public.user_projects (user_id, name) values ($1, 'Sources')`,
        [userId],
      );
      const version = (
        name: string,
        state: { replaced?: boolean; deleted?: boolean; supersedes?: string } = {},
      ) =>
        insert(
          tx,
          `insert into public.project_knowledge_files
             (project_id, file_name, superseded_at, deleted_at, supersedes_id)
           values ($1, $2, case when $3::boolean then now() end,
                   case when $4::boolean then now() end, $5::uuid)`,
          [
            project,
            name,
            state.replaced ?? false,
            state.deleted ?? false,
            state.supersedes ?? null,
          ],
        );
      const orphan = await version('gone.txt', { replaced: true });
      const removed = await version('gone.txt', { deleted: true, supersedes: orphan });
      const history = await version('kept.txt', { replaced: true });
      const current = await version('kept.txt', { supersedes: history });
      const renamedFrom = await version('Plan', { replaced: true });
      const renamed = await version('Plan FINAL', { supersedes: renamedFrom });

      await tx.execute(migrationBody());

      const rows = await tx.query<{ id: string }>(
        `select id from public.project_knowledge_files
          where project_id = $1 and deleted_at is not null`,
        [project],
      );
      expect(rows.map((row) => row.id).sort()).toEqual([orphan, removed].sort());
      expect([history, current, renamedFrom, renamed]).toHaveLength(4);
    });
  });
});
