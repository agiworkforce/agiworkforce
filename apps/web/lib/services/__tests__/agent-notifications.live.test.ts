// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

const sendPush = vi.hoisted(() => vi.fn());

type ProductAnalyticsModule = typeof import('@/lib/server/product-analytics');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/product-analytics', async (importOriginal) => ({
  ...(await importOriginal<ProductAnalyticsModule>()),
  trackProductAnalyticsEvent: vi.fn(),
}));
vi.mock('../push-notification-service', () => ({
  sendPushToUser: (...args: unknown[]) => sendPush(...args),
}));

/**
 * An agent run's notice against PostgreSQL: the card the thread receives, the
 * feed row and the link it resolves to, and the push, with only the push
 * transport replaced. The feed is read through the claimed-scope handle the
 * route uses, so the thread lookup runs under the person's row-level security.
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
const ALICE = `agent_notice_alice_${SUFFIX}`;

let service: DatabaseAdapter;
type Agents = typeof import('@/lib/services/custom-agent-service');
type Notices = typeof import('@/lib/services/agent-notification-service');
type Feed = typeof import('@/lib/services/notification-service');
let agents: Agents;
let notices: Notices;
let feed: Feed;
let alice: DatabaseAdapter;

beforeAll(async () => {
  if (!connectionString) return;
  service = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 4 });
  const scope = await import('@/lib/server/claimed-user-scope-db');
  agents = await import('@/lib/services/custom-agent-service');
  notices = await import('@/lib/services/agent-notification-service');
  feed = await import('@/lib/services/notification-service');
  alice = scope.createClaimedUserScopedDb(service, { userId: ALICE, organizationId: null });
  await service.execute(`insert into public.profiles (id) values ($1) on conflict do nothing`, [
    ALICE,
  ]);
});

beforeEach(() => {
  sendPush.mockReset();
  sendPush.mockResolvedValue({ sent: 1, invalidated: 0 });
});

afterAll(async () => {
  if (!service) return;
  await service.execute(`delete from public.profiles where id = $1`, [ALICE]);
  await service.dispose();
});

async function agentWithRun(state: string) {
  const agent = await agents.createAgent(alice, ALICE, null, {
    name: `Reporter ${randomUUID().slice(0, 6)}`,
  });
  const [created] = await service.query<{ id: string }>(
    `insert into public.cloud_agent_runs
       (user_id, request_id, origin_surface, work_mode, provider, model, agent_id, state)
     values ($1, $2, 'web', 'agiwork', 'openai', 'fixture-model', $3, $4)
     returning id`,
    [ALICE, `notice-${randomUUID()}`, agent.id, state],
  );
  return { agentId: agent.id, runId: created?.id as string };
}

async function cardsOf(conversationId: string) {
  return service.query<{ metadata: { agentThreadCard: { kind: string; status: string } } }>(
    `select metadata from public.web_messages
      where conversation_id = $1 and metadata ? 'agentThreadCard'`,
    [conversationId],
  );
}

run('an agent run’s notice', () => {
  it('posts a question card, records the feed row against the agent and sends one push that opens the thread', async () => {
    const { agentId, runId } = await agentWithRun('awaiting_approval');

    const sent = await notices.notifyAgentRunEvent(service, {
      userId: ALICE,
      runId,
      event: 'approval_required',
      toolName: 'execute_code',
    });

    expect(sent).toEqual({ pushed: true });
    const thread = await agents.readAgentThread(alice, agentId, ALICE);
    expect(thread).not.toBeNull();
    const conversationId = thread?.conversationId as string;
    expect((await cardsOf(conversationId)).map((row) => row.metadata.agentThreadCard)).toEqual([
      expect.objectContaining({ kind: 'question', status: 'needs_input' }),
    ]);
    expect(sendPush).toHaveBeenCalledTimes(1);
    expect(sendPush.mock.calls[0]?.[1].data).toMatchObject({
      conversationId,
      agentId,
      target: 'chat',
      targetId: conversationId,
    });
    const page = await feed.listNotifications(alice, ALICE);
    expect(page.notifications[0]).toMatchObject({
      title: 'Approval needed',
      href: `/chat/${conversationId}`,
    });
    const [row] = await service.query<{ agent_id: string; target_kind: string; target_id: string }>(
      `select agent_id::text as agent_id, target_kind, target_id
         from public.notifications where user_id = $1`,
      [ALICE],
    );
    expect(row).toEqual({ agent_id: agentId, target_kind: 'agent', target_id: agentId });
  });

  it('keeps the card and the feed row but sends no push when the agent is set to Off', async () => {
    const { agentId, runId } = await agentWithRun('failed');
    await agents.updateAgentThreadSettings(alice, agentId, ALICE, { notifyLevel: 'off' });

    const sent = await notices.notifyAgentRunEvent(service, {
      userId: ALICE,
      runId,
      event: 'failed',
    });

    expect(sent).toEqual({ pushed: false });
    expect(sendPush).not.toHaveBeenCalled();
    const thread = await agents.readAgentThread(alice, agentId, ALICE);
    expect(await cardsOf(thread?.conversationId as string)).toHaveLength(1);
  });

  it('posts a failure’s card once when the same notice arrives twice', async () => {
    const { agentId, runId } = await agentWithRun('failed');
    const notice = { userId: ALICE, runId, event: 'failed' as const };

    const first = await notices.notifyAgentRunEvent(service, notice);
    const second = await notices.notifyAgentRunEvent(service, notice);

    expect([first.pushed, second.pushed]).toEqual([true, false]);
    const thread = await agents.readAgentThread(alice, agentId, ALICE);
    expect(await cardsOf(thread?.conversationId as string)).toHaveLength(1);
  });

  it('leaves the thread alone while a turn of the thread waits on an approval, and still opens it', async () => {
    const agent = await agents.createAgent(alice, ALICE, null, {
      name: `Chatter ${randomUUID().slice(0, 6)}`,
    });
    const thread = await agents.getOrCreateAgentThread(alice, agent.id, ALICE);
    const [asked] = await service.query<{ id: string }>(
      `insert into public.web_messages (conversation_id, role, content)
       values ($1, 'user', 'Send the report') returning id`,
      [thread.conversationId],
    );
    await service.execute(
      `update public.web_conversations set active_leaf_message_id = $2 where id = $1`,
      [thread.conversationId, asked?.id],
    );
    const [turn] = await service.query<{ id: string }>(
      `insert into public.cloud_agent_runs
         (user_id, conversation_id, request_id, origin_surface, work_mode, provider, model,
          agent_id, state)
       values ($1, $2, $3, 'web', 'chat', 'openai', 'fixture-model', $4, 'awaiting_approval')
       returning id`,
      [ALICE, thread.conversationId, `notice-${randomUUID()}`, agent.id],
    );

    const sent = await notices.notifyAgentRunEvent(service, {
      userId: ALICE,
      runId: turn?.id as string,
      event: 'approval_required',
      toolName: 'send_email',
    });

    expect(sent).toEqual({ pushed: true });
    expect(await cardsOf(thread.conversationId)).toHaveLength(0);
    const [conversation] = await service.query<{ active_leaf_message_id: string | null }>(
      `select active_leaf_message_id from public.web_conversations where id = $1`,
      [thread.conversationId],
    );
    expect(conversation?.active_leaf_message_id).toBe(asked?.id);
    expect(sendPush.mock.calls[0]?.[1].data).toMatchObject({
      conversationId: thread.conversationId,
      agentId: agent.id,
    });
  });

  it('leaves a link to nothing once the agent is deleted', async () => {
    const { agentId, runId } = await agentWithRun('awaiting_approval');
    await notices.notifyAgentRunEvent(service, {
      userId: ALICE,
      runId,
      event: 'approval_required',
    });

    await agents.deleteAgent(alice, ALICE, agentId, service);

    const page = await feed.listNotifications(alice, ALICE, { limit: 100 });
    const [row] = await service.query<{ id: string }>(
      `select id from public.notifications
        where user_id = $1 and target_kind = 'agent' and target_id = $2`,
      [ALICE, agentId],
    );
    expect(page.notifications.find((item) => item.id === row?.id)?.href).toBeNull();
  });
});
