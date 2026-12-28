// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type TierUnitQuotaServiceModule = typeof import('@/lib/services/tier-unit-quota-service');
type GenerateTitleModule = typeof import('../generate-title');
type IndexArtifactsModule = typeof import('../index-artifacts');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => ({
  ...(await importOriginal<TierUnitQuotaServiceModule>()),
  assertFreeDailyAllowance: vi.fn(async () => undefined),
}));
vi.mock('../generate-title', async (importOriginal) => ({
  ...(await importOriginal<GenerateTitleModule>()),
  scheduleConversationTitleGeneration: vi.fn(),
}));
vi.mock('../index-artifacts', async (importOriginal) => ({
  ...(await importOriginal<IndexArtifactsModule>()),
  scheduleArtifactIndexing: vi.fn(),
}));
vi.mock('../resolve-source-urls', () => ({
  resolveSavedMessageSourceUrls: async (metadata: Record<string, unknown>) => metadata,
}));

const { persistConversationMessage } = await import('../persist-message');
const { earlierTurnStands, giveUpEarlierTurn } =
  await import('@/app/api/llm/v1/chat/completions/lib/replaced-turn');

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

function joined(tx: DatabaseAdapter): DatabaseAdapter {
  return {
    query: (sql, params) => tx.query(sql, params),
    execute: (sql, params) => tx.execute(sql, params),
    transaction: (run) => run(tx),
    withUser: (token) => tx.withUser(token),
    withOrg: (organizationId) => tx.withOrg(organizationId),
    dispose: () => tx.dispose(),
  };
}

interface StoredThread {
  rows: Array<{ id: string; role: string; content: string; parent_id: string | null }>;
  leaf: string | null;
}

async function startWorkOver(earlierTurn: boolean): Promise<{
  thread: StoredThread;
  ids: Record<string, string>;
}> {
  let outcome: { thread: StoredThread; ids: Record<string, string> } | undefined;
  const userId = `qa-replace-turn-${randomUUID()}`;
  await database!
    .transaction(async (tx) => {
      const conversationId = randomUUID();
      const ids = {
        earlierQuestion: randomUUID(),
        earlierAnswer: randomUUID(),
        request: randomUUID(),
        plan: randomUUID(),
        startedRequest: randomUUID(),
      };
      await tx.execute(`insert into public.web_conversations (id, user_id) values ($1, $2)`, [
        conversationId,
        userId,
      ]);
      const insert = (id: string, role: string, content: string, parentId: string | null) =>
        tx.execute(
          `insert into public.web_messages (id, conversation_id, role, content, metadata, parent_id)
           values ($1, $2, $3, $4, '{}'::jsonb, $5)`,
          [id, conversationId, role, content, parentId],
        );
      if (earlierTurn) {
        await insert(ids['earlierQuestion'], 'user', 'Earlier question', null);
        await insert(ids['earlierAnswer'], 'assistant', 'Earlier answer', ids['earlierQuestion']);
      }
      await insert(
        ids.request,
        'user',
        'Make a checklist',
        earlierTurn ? ids['earlierAnswer'] : null,
      );
      await insert(ids.plan, 'assistant', 'Plan: 1. Read 2. Write', ids.request);
      await tx.execute(
        `update public.web_conversations set active_leaf_message_id = $1 where id = $2`,
        [ids.plan, conversationId],
      );

      await persistConversationMessage({
        db: joined(tx),
        scope: { conversationId, userId, organizationId: null },
        message: {
          id: ids['startedRequest'],
          role: 'user',
          content: 'Make a checklist',
          parentId: earlierTurn ? ids['earlierAnswer'] : null,
          replacesMessageIds: [ids.request, ids.plan],
        },
      });

      const rows = await tx.query<StoredThread['rows'][number]>(
        `select id, role, content, parent_id from public.web_messages
          where conversation_id = $1 order by created_at, id`,
        [conversationId],
      );
      const [conversation] = await tx.query<{ active_leaf_message_id: string | null }>(
        `select active_leaf_message_id from public.web_conversations where id = $1`,
        [conversationId],
      );
      outcome = { thread: { rows, leaf: conversation?.active_leaf_message_id ?? null }, ids };
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
  return outcome!;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('Start work replacing the planned turn in one write', () => {
  it('leaves one request and no old plan, with the new request as the leaf', async () => {
    const { thread, ids } = await startWorkOver(false);

    expect(thread.rows.map((row) => row.id)).toEqual([ids['startedRequest']]);
    expect(thread.rows[0]).toMatchObject({ role: 'user', parent_id: null });
    expect(thread.leaf).toBe(ids['startedRequest']);
  });

  it('keeps the earlier turns and hangs the new request where the old one was', async () => {
    const { thread, ids } = await startWorkOver(true);

    expect(thread.rows.map((row) => row.id).sort()).toEqual(
      [ids['earlierQuestion'], ids['earlierAnswer'], ids['startedRequest']].sort(),
    );
    expect(thread.rows.find((row) => row.id === ids['startedRequest'])?.parent_id).toBe(
      ids['earlierAnswer'],
    );
    expect(thread.leaf).toBe(ids['startedRequest']);
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a run that replaces an earlier turn', () => {
  it('gives that turn up once, also when its step runs again', async () => {
    const seen: unknown[] = [];
    await database!
      .transaction(async (tx) => {
        const userId = `qa-replacing-run-${randomUUID()}`;
        const conversationId = randomUUID();
        const [question, answer, corrected] = [randomUUID(), randomUUID(), randomUUID()];
        await tx.execute(`insert into public.web_conversations (id, user_id) values ($1, $2)`, [
          conversationId,
          userId,
        ]);
        for (const [id, role] of [
          [question, 'user'],
          [answer, 'assistant'],
        ]) {
          await tx.execute(
            `insert into public.web_messages (id, conversation_id, role, content, created_at)
             values ($1, $2, $3, $3, now() - interval '1 minute')`,
            [id, conversationId, role],
          );
        }
        const replacing = () => ({
          conversationId,
          organizationId: null,
          replacingQuestion: {
            id: corrected,
            content: 'Shorter',
            metadata: {},
            replacesMessageIds: [question, answer],
          },
        });
        const giveUp = () =>
          giveUpEarlierTurn({
            db: joined(tx),
            userId,
            runId: randomUUID(),
            processed: replacing() as never,
          });
        const chat = () =>
          tx.query(
            `select content, parent_id from public.web_messages
              where conversation_id = $1 and deleted_at is null order by created_at, id`,
            [conversationId],
          );

        seen.push(await earlierTurnStands(joined(tx), replacing()));
        seen.push(await giveUp(), await earlierTurnStands(joined(tx), replacing()), await chat());
        seen.push(await giveUp(), await chat());
        throw new RollBack();
      })
      .catch((error: unknown) => {
        if (!(error instanceof RollBack)) throw error;
      });

    const shorter = [{ content: 'Shorter', parent_id: null }];
    expect(seen).toEqual([true, null, false, shorter, null, shorter]);
  });
});
