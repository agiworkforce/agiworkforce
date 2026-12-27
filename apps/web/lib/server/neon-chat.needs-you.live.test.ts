// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { createCloudAgentRun } from '@/lib/services/cloud-agent-run-service';
import { CONVERSATION_NEEDS_YOU_SELECT } from './neon-chat';

const connectionString = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = connectionString !== '' && LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
const pool = live ? createDatabaseClient({ provider: 'postgres', connectionString }) : null;

afterAll(async () => {
  await pool?.dispose();
});

class RollBack extends Error {}

const ASKED_MINUTES_AGO = 5;

interface Chat {
  save(
    role: 'user' | 'assistant',
    minutesAgo: number,
    options?: { id?: string; metadata?: Record<string, unknown> },
  ): Promise<void>;
  startRun(minutesAgo: number, requestId?: string): Promise<string>;
  answerId: string;
  runId: string;
}

async function needsYou(
  story: (chat: Chat) => Promise<void>,
  request: { namesTheAnswer?: boolean; minutesAgo?: number } = {},
): Promise<boolean> {
  let result: boolean | undefined;
  await pool!
    .transaction(async (tx: DatabaseAdapter) => {
      const userId = `qa-needs-you-${randomUUID()}`;
      const conversationId = randomUUID();
      const answerId = randomUUID();
      const asked = request.minutesAgo ?? ASKED_MINUTES_AGO;
      await tx.execute(`insert into public.web_conversations (id, user_id) values ($1, $2)`, [
        conversationId,
        userId,
      ]);

      const startRun: Chat['startRun'] = async (minutesAgo, requestId) => {
        const run = await createCloudAgentRun(tx, {
          userId,
          requestId: requestId ?? `agi.chat.mobile.send.${randomUUID()}`,
          conversationId,
          originSurface: 'mobile',
          workMode: 'chat',
          provider: 'fixture-provider',
          model: 'fixture-model',
        });
        await tx.execute(
          `update public.cloud_agent_runs
              set created_at = now() - make_interval(mins => $2)
            where id = $1`,
          [run.id, minutesAgo],
        );
        return run.id;
      };

      const runId = await startRun(asked + 1);
      await tx.execute(
        `update public.cloud_agent_runs set state = 'awaiting_input' where id = $1`,
        [runId],
      );
      await tx.execute(
        `insert into public.cloud_agent_approval_checkpoints
           (run_id, user_id, version, session_id, turn_id, next_event_sequence,
            request, messages, pending_tool_calls, created_at)
         values ($1, $2, 1, 'session-1', 'turn-1', 1,
                 $3::jsonb, '[]'::jsonb, '[{"id":"call-1"}]'::jsonb,
                 now() - make_interval(mins => $4))`,
        [
          runId,
          userId,
          JSON.stringify(request.namesTheAnswer ? { assistant_message_id: answerId } : {}),
          asked,
        ],
      );

      await story({
        answerId,
        runId,
        startRun,
        save: async (role, minutesAgo, options = {}) => {
          await tx.execute(
            `insert into public.web_messages (id, conversation_id, role, content, metadata, created_at)
             values ($1, $2, $3, 'fixture', $4::jsonb, now() - make_interval(mins => $5))`,
            [
              options.id ?? randomUUID(),
              conversationId,
              role,
              JSON.stringify(options.metadata ?? {}),
              minutesAgo,
            ],
          );
        },
      });

      const [row] = await tx.query<{ needs_you: boolean }>(
        `select ${CONVERSATION_NEEDS_YOU_SELECT} from web_conversations where id = $1`,
        [conversationId],
      );
      result = row!.needs_you;
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
  return result!;
}

const askedBy = (runId: string) => ({ metadata: { cloudAgentRun: { runId } } });

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('whether a chat with a waiting run needs the person', () => {
  it('does while the question was saved before the request', async () => {
    expect(
      await needsYou(async ({ save, answerId }) => {
        await save('user', 6);
        await save('assistant', 5, { id: answerId });
      }),
    ).toBe(true);
  });

  it('does when the phone saved the question of that turn only after the request', async () => {
    expect(
      await needsYou(async ({ save, runId }) => {
        await save('user', 4);
        await save('assistant', 3, askedBy(runId));
      }),
    ).toBe(true);
  });

  it('does while that question is there and its answer is still on its way', async () => {
    expect(await needsYou(async ({ save }) => save('user', 4))).toBe(true);
  });

  it('does not once a message was sent after the answer that asks, though no turn came of it', async () => {
    expect(
      await needsYou(async ({ save, runId }) => {
        await save('user', 4);
        await save('assistant', 3, askedBy(runId));
        await save('user', 1);
      }),
    ).toBe(false);
    expect(
      await needsYou(
        async ({ save, answerId }) => {
          await save('user', 6);
          await save('assistant', 5, { id: answerId });
          await save('user', 1);
        },
        { namesTheAnswer: true },
      ),
    ).toBe(false);
  });

  it('does not once a later turn has started, unless that is a council', async () => {
    expect(await needsYou(async ({ startRun }) => void (await startRun(1)))).toBe(false);
    expect(
      await needsYou(async ({ startRun }) => void (await startRun(1, `council:${randomUUID()}`))),
    ).toBe(true);
  });

  it('does not once the time of the request is over', async () => {
    expect(await needsYou(async () => {}, { minutesAgo: 25 * 60 })).toBe(false);
  });
});
