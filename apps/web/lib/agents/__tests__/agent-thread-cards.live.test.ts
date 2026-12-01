// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import type { AgentThreadCard } from '@agiworkforce/cloud-contracts';

vi.mock('server-only', () => ({}));

/**
 * The thread-card writer against PostgreSQL, through the claimed-scope handle
 * the routes use, so every statement runs as app_rls with the person's
 * row-level security in force. Idempotency under concurrency cannot be shown
 * with a mock: the proof is that several callers at once leave one row.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const run = connectionString ? describe : describe.skip;
const SUFFIX = randomUUID().slice(0, 8);
const ALICE = `thread_card_alice_${SUFFIX}`;
const BOB = `thread_card_bob_${SUFFIX}`;

let service: DatabaseAdapter;
type Agents = typeof import('@/lib/services/custom-agent-service');
type Cards = typeof import('@/lib/agents/agent-thread-cards');
type Contracts = typeof import('@agiworkforce/cloud-contracts');
let agents: Agents;
let cards: Cards;
let contracts: Contracts;
let scopeAs: (userId: string) => DatabaseAdapter;

beforeAll(async () => {
  if (!connectionString) return;
  service = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 8 });
  const scope = await import('@/lib/server/claimed-user-scope-db');
  agents = await import('@/lib/services/custom-agent-service');
  cards = await import('@/lib/agents/agent-thread-cards');
  contracts = await import('@agiworkforce/cloud-contracts');
  scopeAs = (userId) => scope.createClaimedUserScopedDb(service, { userId, organizationId: null });
  await service.execute(
    `insert into public.profiles (id) values ($1), ($2) on conflict do nothing`,
    [ALICE, BOB],
  );
});

afterAll(async () => {
  if (!service) return;
  await service.execute(`delete from public.profiles where id = any($1::text[])`, [[ALICE, BOB]]);
  await service.dispose();
});

async function freshAgent(userId: string): Promise<string> {
  const created = await agents.createAgent(scopeAs(userId), userId, null, {
    name: `Helper ${randomUUID().slice(0, 6)}`,
  });
  return created.id;
}

function resultCard(runId: string, patch: Partial<AgentThreadCard> = {}): AgentThreadCard {
  return {
    kind: 'result',
    source: { type: 'run', runId },
    title: 'Weekly report',
    summary: 'Revenue is up 4 percent.',
    status: 'done',
    link: `/open/work/${runId}`,
    ...patch,
  };
}

async function rowsFor(conversationId: string) {
  return service.query<{
    id: string;
    role: string;
    content: string;
    parent_id: string | null;
    metadata: Record<string, unknown>;
  }>(
    `select id, role, content, parent_id, metadata
       from public.web_messages
      where conversation_id = $1 and metadata ? $2
      order by created_at, id`,
    [conversationId, contracts.AGENT_THREAD_CARD_METADATA_KEY],
  );
}

run('the thread-card writer', () => {
  it('posts one card when called twice for the same run and kind', async () => {
    const db = scopeAs(ALICE);
    const agentId = await freshAgent(ALICE);
    const runId = randomUUID();

    const first = await cards.postAgentThreadCard(db, {
      agentId,
      userId: ALICE,
      card: resultCard(runId),
    });
    const second = await cards.postAgentThreadCard(db, {
      agentId,
      userId: ALICE,
      card: resultCard(runId, { summary: 'A retry with other words.' }),
    });

    expect(first.status).toBe('posted');
    expect(second.status).toBe('duplicate');
    if (first.status === 'no_thread' || second.status === 'no_thread') throw new Error('no thread');
    expect(second.messageId).toBe(first.messageId);
    expect(second.conversationId).toBe(first.conversationId);
    const rows = await rowsFor(first.conversationId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.role).toBe('assistant');
    expect(rows[0]?.content).toContain('Weekly report');
    expect(contracts.readAgentThreadCard(rows[0]?.metadata)).toEqual(resultCard(runId));
  });

  it('leaves one card when several callers post the same run and kind at once', async () => {
    const agentId = await freshAgent(ALICE);
    const runId = randomUUID();

    const outcomes = await Promise.all(
      Array.from({ length: 8 }, () =>
        cards.postAgentThreadCard(scopeAs(ALICE), {
          agentId,
          userId: ALICE,
          card: resultCard(runId),
        }),
      ),
    );

    expect(outcomes.filter((outcome) => outcome.status === 'posted')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === 'duplicate')).toHaveLength(7);
    const thread = await agents.readAgentThread(scopeAs(ALICE), agentId, ALICE);
    expect(await rowsFor(thread?.conversationId as string)).toHaveLength(1);
  });

  it('posts a card for each kind of one run, and for a schedule run beside a run', async () => {
    const agentId = await freshAgent(BOB);
    const runId = randomUUID();
    const scheduleRunId = randomUUID();
    const db = scopeAs(BOB);

    const question = await cards.postAgentThreadCard(db, {
      agentId,
      userId: BOB,
      card: resultCard(runId, { kind: 'question', status: 'needs_input' }),
    });
    const result = await cards.postAgentThreadCard(db, {
      agentId,
      userId: BOB,
      card: resultCard(runId),
    });
    const scheduled = await cards.postAgentThreadCard(db, {
      agentId,
      userId: BOB,
      card: resultCard(runId, { source: { type: 'schedule_run', scheduleRunId } }),
    });

    expect([question.status, result.status, scheduled.status]).toEqual([
      'posted',
      'posted',
      'posted',
    ]);
    const thread = await agents.readAgentThread(db, agentId, BOB);
    expect(await rowsFor(thread?.conversationId as string)).toHaveLength(3);
  });

  it('opens the thread when the person has not opened it, and ends the visible path on the card', async () => {
    const agentId = await freshAgent(ALICE);
    const db = scopeAs(ALICE);
    expect(await agents.readAgentThread(db, agentId, ALICE)).toBeNull();

    const first = await cards.postAgentThreadCard(db, {
      agentId,
      userId: ALICE,
      card: resultCard(randomUUID()),
    });
    const second = await cards.postAgentThreadCard(db, {
      agentId,
      userId: ALICE,
      card: resultCard(randomUUID(), { title: 'Second' }),
    });

    if (first.status !== 'posted' || second.status !== 'posted') throw new Error('not posted');
    expect(first.conversationId).toBe(second.conversationId);
    const [conversation] = await service.query<{ active_leaf_message_id: string | null }>(
      `select active_leaf_message_id from public.web_conversations where id = $1`,
      [first.conversationId],
    );
    expect(conversation?.active_leaf_message_id).toBe(second.messageId);
    const rows = await rowsFor(first.conversationId);
    expect(rows[0]?.parent_id).toBeNull();
    expect(rows[1]?.parent_id).toBe(first.messageId);
  });

  it('continues after the last message of a thread that already has a conversation', async () => {
    const agentId = await freshAgent(BOB);
    const db = scopeAs(BOB);
    const thread = await agents.getOrCreateAgentThread(db, agentId, BOB);
    const [asked] = await service.query<{ id: string }>(
      `insert into public.web_messages (conversation_id, role, content) values ($1, 'user', 'Hi')
       returning id`,
      [thread.conversationId],
    );
    await service.execute(
      `update public.web_conversations set active_leaf_message_id = $2 where id = $1`,
      [thread.conversationId, asked?.id],
    );

    const posted = await cards.postAgentThreadCard(db, {
      agentId,
      userId: BOB,
      card: resultCard(randomUUID()),
    });

    if (posted.status !== 'posted') throw new Error('not posted');
    const rows = await rowsFor(thread.conversationId);
    expect(rows[0]?.parent_id).toBe(asked?.id);
  });

  /**
   * A turn of the thread is streaming: its question is the end of the visible
   * path and its answer will hang off that question. A card that took the end
   * of the path would leave the answer beside it as an alternative, and the
   * card would drop out of the thread the person is reading.
   */
  describe('while a turn of the thread is streaming', () => {
    async function threadWithQuestion(userId: string, activeRun: boolean) {
      const agentId = await freshAgent(userId);
      const db = scopeAs(userId);
      const thread = await agents.getOrCreateAgentThread(db, agentId, userId);
      const [earlier] = await service.query<{ id: string }>(
        `insert into public.web_messages (conversation_id, role, content)
         values ($1, 'assistant', 'Earlier answer') returning id`,
        [thread.conversationId],
      );
      const [question] = await service.query<{ id: string }>(
        `insert into public.web_messages (conversation_id, role, content, parent_id)
         values ($1, 'user', 'Next question', $2) returning id`,
        [thread.conversationId, earlier?.id],
      );
      await service.execute(
        `update public.web_conversations set active_leaf_message_id = $2 where id = $1`,
        [thread.conversationId, question?.id],
      );
      if (activeRun) {
        await service.execute(
          `insert into public.cloud_agent_runs
             (user_id, conversation_id, request_id, origin_surface, work_mode, provider, model,
              agent_id, state)
           values ($1, $2, $3, 'web', 'chat', 'openai', 'fixture-model', $4, 'running')`,
          [userId, thread.conversationId, `turn-${randomUUID()}`, agentId],
        );
      }
      return {
        agentId,
        db,
        conversationId: thread.conversationId,
        earlierId: earlier?.id as string,
        questionId: question?.id as string,
      };
    }

    async function visiblePath(conversationId: string): Promise<string[]> {
      const [conversation] = await service.query<{ leaf: string | null }>(
        `select active_leaf_message_id as leaf from public.web_conversations where id = $1`,
        [conversationId],
      );
      const rows = await service.query<{ id: string; parent_id: string | null; content: string }>(
        `select id, parent_id, content from public.web_messages where conversation_id = $1`,
        [conversationId],
      );
      const byId = new Map(rows.map((row) => [row.id, row]));
      const path: string[] = [];
      for (let id = conversation?.leaf ?? null; id; id = byId.get(id)?.parent_id ?? null) {
        path.unshift(byId.get(id)?.content.split('\n')[0] ?? '');
      }
      return path;
    }

    async function persistAnswer(conversationId: string, questionId: string) {
      const [answer] = await service.query<{ id: string }>(
        `insert into public.web_messages (conversation_id, role, content, parent_id)
         values ($1, 'assistant', 'The answer', $2) returning id`,
        [conversationId, questionId],
      );
      await service.execute(
        `update public.web_conversations set active_leaf_message_id = $2 where id = $1`,
        [conversationId, answer?.id],
      );
    }

    it('puts the card before the question, so the answer still follows the question and the card stays on the path', async () => {
      const turn = await threadWithQuestion(ALICE, true);

      const posted = await cards.postAgentThreadCard(turn.db, {
        agentId: turn.agentId,
        userId: ALICE,
        card: resultCard(randomUUID()),
      });

      expect(posted.status).toBe('posted');
      const [conversation] = await service.query<{ leaf: string }>(
        `select active_leaf_message_id as leaf from public.web_conversations where id = $1`,
        [turn.conversationId],
      );
      expect(conversation?.leaf).toBe(turn.questionId);
      await persistAnswer(turn.conversationId, turn.questionId);
      expect(await visiblePath(turn.conversationId)).toEqual([
        'Earlier answer',
        'Weekly report',
        'Next question',
        'The answer',
      ]);
    });

    it('goes after the question when nothing is streaming', async () => {
      const turn = await threadWithQuestion(BOB, false);

      await cards.postAgentThreadCard(turn.db, {
        agentId: turn.agentId,
        userId: BOB,
        card: resultCard(randomUUID()),
      });

      expect(await visiblePath(turn.conversationId)).toEqual([
        'Earlier answer',
        'Next question',
        'Weekly report',
      ]);
    });

    it('goes after the question when the question has an edited sibling', async () => {
      const turn = await threadWithQuestion(ALICE, true);
      await service.execute(
        `insert into public.web_messages (conversation_id, role, content, parent_id)
         values ($1, 'user', 'Edited question', $2)`,
        [turn.conversationId, turn.earlierId],
      );

      await cards.postAgentThreadCard(turn.db, {
        agentId: turn.agentId,
        userId: ALICE,
        card: resultCard(randomUUID()),
      });

      expect(await visiblePath(turn.conversationId)).toEqual([
        'Earlier answer',
        'Next question',
        'Weekly report',
      ]);
    });
  });

  it('does not bring back a card the person deleted when a retry arrives', async () => {
    const agentId = await freshAgent(ALICE);
    const db = scopeAs(ALICE);
    const runId = randomUUID();
    const first = await cards.postAgentThreadCard(db, {
      agentId,
      userId: ALICE,
      card: resultCard(runId),
    });
    if (first.status !== 'posted') throw new Error('not posted');
    await service.execute(`update public.web_messages set deleted_at = now() where id = $1`, [
      first.messageId,
    ]);

    const retry = await cards.postAgentThreadCard(db, {
      agentId,
      userId: ALICE,
      card: resultCard(runId),
    });

    expect(retry.status).toBe('duplicate');
    const [row] = await service.query<{ deleted: boolean }>(
      `select deleted_at is not null as deleted from public.web_messages where id = $1`,
      [first.messageId],
    );
    expect(row?.deleted).toBe(true);
  });

  it('does not post a card again into the thread that replaced a deleted one', async () => {
    const agentId = await freshAgent(BOB);
    const db = scopeAs(BOB);
    const runId = randomUUID();
    const first = await cards.postAgentThreadCard(db, {
      agentId,
      userId: BOB,
      card: resultCard(runId),
    });
    if (first.status !== 'posted') throw new Error('not posted');
    await service.execute(`update public.web_conversations set deleted_at = now() where id = $1`, [
      first.conversationId,
    ]);

    const retry = await cards.postAgentThreadCard(db, {
      agentId,
      userId: BOB,
      card: resultCard(runId),
    });
    const other = await cards.postAgentThreadCard(db, {
      agentId,
      userId: BOB,
      card: resultCard(randomUUID()),
    });

    expect(retry.status).toBe('duplicate');
    if (other.status !== 'posted') throw new Error('not posted');
    expect(other.conversationId).not.toBe(first.conversationId);
    expect(await rowsFor(other.conversationId)).toHaveLength(1);
  });

  it('posts nothing for a retired agent whose person never opened the thread', async () => {
    const db = scopeAs(BOB);
    const created = await agents.createAgent(db, BOB, null, { name: 'Retired helper' });
    await agents.setAgentStatus(db, BOB, created.id, 'retired');

    const outcome = await cards.postAgentThreadCard(db, {
      agentId: created.id,
      userId: BOB,
      card: resultCard(randomUUID()),
    });

    expect(outcome).toEqual({ status: 'no_thread' });
    const [threads] = await service.query<{ total: string }>(
      `select count(*) as total from public.user_agent_threads where agent_id = $1`,
      [created.id],
    );
    expect(Number(threads?.total)).toBe(0);
  });

  it('posts nothing for a person who cannot read the agent', async () => {
    const agentId = await freshAgent(ALICE);

    const outcome = await cards.postAgentThreadCard(scopeAs(BOB), {
      agentId,
      userId: BOB,
      card: resultCard(randomUUID()),
    });

    expect(outcome).toEqual({ status: 'no_thread' });
  });

  it('posts from a background handle that is not scoped to the person', async () => {
    const agentId = await freshAgent(BOB);
    const runId = randomUUID();

    const [first, second] = await Promise.all([
      cards.postAgentThreadCard(service, { agentId, userId: BOB, card: resultCard(runId) }),
      cards.postAgentThreadCard(service, { agentId, userId: BOB, card: resultCard(runId) }),
    ]);

    expect([first.status, second.status].sort()).toEqual(['duplicate', 'posted']);
  });

  it('refuses a card the contract does not accept', async () => {
    const agentId = await freshAgent(ALICE);

    await expect(
      cards.postAgentThreadCard(scopeAs(ALICE), {
        agentId,
        userId: ALICE,
        card: resultCard(randomUUID(), { link: 'https://example.com/run' }),
      }),
    ).rejects.toThrow();
  });
});
