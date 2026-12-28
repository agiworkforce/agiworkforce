// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { NextRequest } from 'next/server';
import { afterAll, describe, expect, it, vi } from 'vitest';

const scope = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getVerifiedBearerUserScopedDb: async () => ({ db: scope.db }),
}));

import { CONVERSATION_ANSWERING_SELECT } from '@/lib/server/conversation-answering';
import { createCloudAgentRun } from '@/lib/services/cloud-agent-run-service';
import type { AuthGateSuccess } from './auth-gate';
import { refusalNamingRunningAnswer } from './turn-place-refusal';

type RlsDbModule = typeof import('@/lib/server/rls-db');

const connectionString = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = connectionString !== '' && LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
const pool = live ? createDatabaseClient({ provider: 'postgres', connectionString }) : null;

afterAll(async () => {
  await pool?.dispose();
});

class RollBack extends Error {}

interface Account {
  tx: DatabaseAdapter;
  chat: (title: string) => Promise<string>;
  answer: (conversationId: string) => Promise<string>;
  refused: (
    conversationId: string,
    auth?: Partial<AuthGateSuccess>,
  ) => Promise<{ status: number; error: Record<string, unknown> }>;
  marked: (conversationId: string) => Promise<boolean>;
}

async function withAccount(story: (account: Account) => Promise<void>): Promise<void> {
  await pool!
    .transaction(async (tx: DatabaseAdapter) => {
      const userId = `qa-turn-place-${randomUUID()}`;
      scope.db = tx;
      await story({
        tx,
        chat: async (title) => {
          const id = randomUUID();
          await tx.execute(
            'insert into public.web_conversations (id, user_id, title) values ($1, $2, $3)',
            [id, userId, title],
          );
          return id;
        },
        answer: async (conversationId) => {
          const run = await createCloudAgentRun(tx, {
            userId,
            requestId: `agi.chat.web.send.${randomUUID()}`,
            conversationId,
            originSurface: 'web',
            workMode: 'chat',
            provider: 'fixture-provider',
            model: 'fixture-model',
          });
          return run.id;
        },
        refused: async (conversationId, auth) => {
          const response = await refusalNamingRunningAnswer(
            new NextRequest('http://localhost/api/llm/v1/chat/completions', {
              method: 'POST',
              headers: { 'idempotency-key': 'agi.chat.web.send.next' },
              body: JSON.stringify({
                conversation_id: conversationId,
                user_message: { id: randomUUID(), content: 'Buy milk' },
              }),
            }),
            { ok: true, userId, token: 'token', ...auth } as unknown as AuthGateSuccess,
            { admitted: false, limit: 1, active: 1, slot: null, denial: 'ceiling-reached' },
          );
          return { status: response.status, error: (await response.json()).error };
        },
        marked: async (conversationId) => {
          const [row] = await tx.query<{ answering: boolean }>(
            `select ${CONVERSATION_ANSWERING_SELECT} from web_conversations
              where id = $1 and deleted_at is null`,
            [conversationId],
          );
          return row!.answering;
        },
      });
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a message over the plan’s answers at a time', () => {
  it('is told of the answer in its own chat before the plan', async () => {
    await withAccount(async ({ chat, answer, refused }) => {
      const here = await chat('Here');
      const runId = await answer(here);
      expect(await refused(here)).toMatchObject({
        status: 409,
        error: { code: 'conversation_run_in_progress', run_id: runId, question_saved: false },
      });
    });
  });

  it('is told which other chat is running', async () => {
    await withAccount(async ({ chat, answer, refused }) => {
      const running = await chat('Tea prices');
      await answer(running);
      const { status, error } = await refused(await chat('Another'));
      expect(status).toBe(429);
      expect(error).toMatchObject({
        code: 'concurrent_turn_limit_reached',
        running_chat: { conversation_id: running, title: 'Tea prices' },
      });
    });
  });

  it('does not name the chats of an account to whoever holds one of its API keys', async () => {
    await withAccount(async ({ chat, answer, refused }) => {
      await answer(await chat('Tea prices'));
      const { status, error } = await refused(await chat('Another'), { apiKeyId: 'key-1' });
      expect(status).toBe(429);
      expect(JSON.stringify(error)).not.toContain('Tea prices');
    });
  });

  it('names no chat that cannot be opened', async () => {
    await withAccount(async ({ tx, chat, answer, refused }) => {
      const deleted = await chat('Deleted');
      await answer(deleted);
      await tx.execute('update web_conversations set deleted_at = now() where id = $1', [deleted]);
      const { error } = await refused(await chat('Another'));
      expect(error).not.toHaveProperty('running_chat');
    });
  });
});

// llm-guardrail-allow: needs the same loopback AGI_LIVE_DATABASE_URL; the case rolls its transaction back.
describe.skipIf(!live)('the mark of a chat that is being answered', () => {
  it('stands while a run is held and goes when it is cancelled or left behind', async () => {
    await withAccount(async ({ tx, chat, answer, marked }) => {
      const here = await chat('Here');
      expect(await marked(here)).toBe(false);
      const runId = await answer(here);
      expect(await marked(here)).toBe(true);
      await tx.execute(
        `update cloud_agent_runs set cancellation_requested_at = now() where id = $1`,
        [runId],
      );
      expect(await marked(here)).toBe(false);
    });
  });
});
