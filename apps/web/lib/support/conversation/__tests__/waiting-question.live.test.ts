// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { EMPTY_SUPPORT_ASSISTANT_PAYLOAD } from '@agiworkforce/cloud-contracts/support';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

type AgentModule = typeof import('@/lib/support/agent');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type PriorityModule = typeof import('@/lib/support/handoff/priority');
type ResendModule = typeof import('@/lib/support/handoff/resend-client');
type TurnModule = typeof import('@/lib/support/agent/turn');

/**
 * A question nobody is answering, against PostgreSQL: one asked before a specialist gave the
 * conversation back, and one whose send died before it claimed the turn. Also what a case the
 * assistant opens does at once: alert the team, at the priority the account's plan promises.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;
const turnResult = vi.hoisted(() => ({ current: null as unknown }));
const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  priority: vi.fn(),
  run: vi.fn(async (_context: unknown) => turnResult.current),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));
vi.mock('@/lib/support/agent/turn', async (importOriginal) => ({
  ...(await importOriginal<TurnModule>()),
  runSupportAssistantTurn: mocks.run,
}));
vi.mock('@/lib/support/agent', async (importOriginal) => ({
  ...(await importOriginal<AgentModule>()),
  isSupportAgentEnabled: vi.fn(async () => true),
}));
vi.mock('@/lib/support/conversation/model-call-gate', () => ({
  supportModelCallGate: () => async () => true,
}));
vi.mock('@/lib/support/handoff/priority', async (importOriginal) => ({
  ...(await importOriginal<PriorityModule>()),
  resolveSupportPriority: mocks.priority,
}));
vi.mock('@/lib/support/handoff/resend-client', async (importOriginal) => ({
  ...(await importOriginal<ResendModule>()),
  sendSupportEmail: mocks.send,
}));

const RUN = randomUUID().slice(0, 8);
const CUSTOMER = `waiting_live_customer_${RUN}`;
const STAFF = `waiting_live_staff_${RUN}`;

const ANSWER = {
  body: 'Open Settings, then Data.',
  payload: { ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD, turn: 'answer' },
  toolRuns: [],
  recommendation: { kind: 'none' },
  trace: {
    intent: 'general',
    path: 'answer',
    frustrated: false,
    route: null,
    rejectedBy: null,
    knowledgeConflict: false,
  },
};

const request = new Request('https://support.invalid/') as never;

async function modules() {
  return {
    store: await import('../store'),
    service: await import('../service'),
    turn: await import('../assistant-turn'),
    cases: await import('@/lib/support/tickets/case-service'),
  };
}

async function start(): Promise<string> {
  const { store } = await modules();
  const created = await store.createConversation(db, {
    ownerSessionKey: CUSTOMER,
    ownerUserId: CUSTOMER,
    clientConversationId: null,
    surface: 'app',
    productSurface: 'web',
    pagePath: '/help',
  });
  return created.conversationId;
}

async function send(
  id: string,
  body: string,
  options: { clientMessageId?: string; viaAccessLink?: boolean } = {},
) {
  const { service } = await modules();
  return service.sendCustomerMessage({
    conversationId: id,
    ownerSessionKey: CUSTOMER,
    clientMessageId: options.clientMessageId ?? `msg-${randomUUID().slice(0, 12)}`,
    body,
    viaAccessLink: options.viaAccessLink ?? false,
  });
}

async function staffReplies(ticketId: string): Promise<void> {
  const { cases } = await modules();
  await db.transaction((tx) =>
    cases.replyToCase(tx, {
      ticketId,
      staffUserId: STAFF,
      clientMessageId: `reply-${randomUUID().slice(0, 12)}`,
      body: 'Your refund is on its way.',
      then: 'awaiting_customer',
    }),
  );
}

async function heldByPerson(id: string): Promise<string> {
  const { cases } = await modules();
  const { ticketId } = await db.transaction((tx) =>
    cases.openOrReopenCase(tx, {
      conversationId: id,
      escalationReason: 'user_requested',
      actor: { kind: 'customer', userId: CUSTOMER },
    }),
  );
  await staffReplies(ticketId);
  return ticketId;
}

async function giveBack(ticketId: string): Promise<void> {
  const { cases } = await modules();
  const [row] = await db.query<{ version: number }>(
    'select version from public.support_tickets where id = $1',
    [ticketId],
  );
  await db.transaction((tx) =>
    cases.returnCaseToAssistant(tx, {
      ticketId,
      staffUserId: STAFF,
      expectedVersion: row!.version,
    }),
  );
}

async function takeOver(ticketId: string): Promise<void> {
  const { cases } = await modules();
  const [row] = await db.query<{ version: number }>(
    'select version from public.support_tickets where id = $1',
    [ticketId],
  );
  await db.transaction((tx) =>
    cases.takeOverCase(tx, { ticketId, staffUserId: STAFF, expectedVersion: row!.version }),
  );
}

type SentMessage = Awaited<ReturnType<typeof send>>;

function turnFor(sent: SentMessage) {
  return {
    request,
    conversation: sent.conversation,
    ownerSessionKey: CUSTOMER,
    userId: CUSTOMER,
    viewer: { isSignedIn: true, userId: CUSTOMER, organizationId: null },
    lease: sent.lease!,
  };
}

/** What each turn was given to read, oldest turn first. */
function threadsRead(): string[][] {
  return mocks.run.mock.calls.map(([context]) =>
    (context as { thread: { kind: string; body: string }[] }).thread
      .filter((message) => message.kind === 'message')
      .map((message) => message.body),
  );
}

async function assistantReplies(id: string): Promise<string[]> {
  const { store } = await modules();
  const rows = await store.listMessageRows(db, id, { after: 0, limit: 200 });
  return rows.filter((row) => row.author === 'ai').map((row) => row.body);
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0484.
describe.skipIf(!connectionString)(
  'a support question nobody is answering (live PostgreSQL)',
  { timeout: 60_000 },
  () => {
    beforeAll(async () => {
      db = createDatabaseClient({ provider: 'postgres', connectionString: connectionString! });
      await db.query(
        `insert into public.profiles (id, email) select id, id || '@example.test' from unnest($1::text[]) id`,
        [[CUSTOMER, STAFF]],
      );
    });

    beforeEach(() => {
      vi.clearAllMocks();
      turnResult.current = ANSWER;
      mocks.priority.mockResolvedValue({ priority: 'normal', supportTier: null });
      mocks.send.mockResolvedValue({ delivered: true, providerMessageId: 'm-1' });
      vi.stubEnv('RESEND_API_KEY', 'test-sender');
    });

    afterAll(async () => {
      vi.unstubAllEnvs();
      if (!db) return;
      await db.execute(
        `delete from public.support_tickets where handoff_session_id in (
           select id from public.support_handoff_sessions where owner_session_key = $1)`,
        [CUSTOMER],
      );
      await db.execute(`delete from public.support_handoff_sessions where owner_session_key = $1`, [
        CUSTOMER,
      ]);
      await db.execute(`delete from public.profiles where id = any($1::text[])`, [
        [CUSTOMER, STAFF],
      ]);
      await db.dispose();
    });

    it('answers the question a customer asked before the case went back to the assistant, as its owner', async () => {
      const { turn } = await modules();
      const id = await start();
      const ticketId = await heldByPerson(id);
      await send(id, 'And how do I export my data?');
      await giveBack(ticketId);

      await expect(turn.answerReturnedConversation({ request, conversationId: id })).resolves.toBe(
        true,
      );
      expect(await assistantReplies(id)).toEqual([ANSWER.body]);
      expect(mocks.run).toHaveBeenCalledWith(
        expect.objectContaining({
          viewer: { isSignedIn: true, userId: CUSTOMER, organizationId: null },
        }),
      );
      // Once: a second hand-over or poll finds nothing left.
      await expect(turn.answerReturnedConversation({ request, conversationId: id })).resolves.toBe(
        false,
      );
    });

    it('answers nothing when the specialist had already replied last', async () => {
      const { turn } = await modules();
      const id = await start();
      const ticketId = await heldByPerson(id);
      await send(id, 'Where is my refund?');
      await staffReplies(ticketId);
      await giveBack(ticketId);

      await expect(turn.answerReturnedConversation({ request, conversationId: id })).resolves.toBe(
        false,
      );
      expect(mocks.run).not.toHaveBeenCalled();
    });

    it('answers a question whose answer was discarded when a specialist took over and gave the case back unanswered', async () => {
      const { turn, store } = await modules();
      const id = await start();
      const ticketId = await heldByPerson(id);
      await giveBack(ticketId);
      const sent = await send(id, 'And how do I export my data?');
      mocks.run.mockImplementationOnce(async () => {
        await takeOver(ticketId);
        return turnResult.current;
      });
      await turn.runAssistantTurns(turnFor(sent));
      expect(await assistantReplies(id)).toEqual([]);

      await giveBack(ticketId);
      expect((await store.getOwnedConversation(db, CUSTOMER, id))?.assistant_due).toBe(true);
      await expect(turn.answerReturnedConversation({ request, conversationId: id })).resolves.toBe(
        true,
      );
      expect(await assistantReplies(id)).toEqual([ANSWER.body]);
    });

    it('does not answer again what the assistant answered before a specialist took over', async () => {
      const { turn } = await modules();
      const id = await start();
      const ticketId = await heldByPerson(id);
      await giveBack(ticketId);
      await turn.runAssistantTurns(turnFor(await send(id, 'How do I export my data?')));
      await takeOver(ticketId);
      await giveBack(ticketId);
      await expect(turn.answerReturnedConversation({ request, conversationId: id })).resolves.toBe(
        false,
      );
      expect(await assistantReplies(id)).toEqual([ANSWER.body]);
    });

    it('answers a second quick message with its first answer in view, after what it answered', async () => {
      const { turn } = await modules();
      const id = await start();
      const sent = await send(id, 'How do I cancel?');
      mocks.run.mockImplementationOnce(async () => {
        await send(id, 'yes please');
        await send(id, 'at the end of the month');
        return { ...ANSWER, body: 'Do you want me to prepare that?' };
      });
      await turn.runAssistantTurns(turnFor(sent));
      expect(threadsRead()).toEqual([
        ['How do I cancel?'],
        [
          'How do I cancel?',
          'Do you want me to prepare that?',
          'yes please',
          'at the end of the month',
        ],
      ]);
    });

    it('keeps a question a specialist answered before their answer', async () => {
      const { turn } = await modules();
      const id = await start();
      const ticketId = await heldByPerson(id);
      await send(id, 'Where is my refund?');
      await staffReplies(ticketId);
      await send(id, 'And how do I export my data?');
      await giveBack(ticketId);
      await turn.answerReturnedConversation({ request, conversationId: id });
      expect(threadsRead()).toEqual([
        [
          'Your refund is on its way.',
          'Where is my refund?',
          'Your refund is on its way.',
          'And how do I export my data?',
        ],
      ]);
    });

    it('hands the next message back when too little time is left to answer it', async () => {
      const { turn, store } = await modules();
      const id = await start();
      const sent = await send(id, 'How do I export my data?');
      const clock = vi.spyOn(Date, 'now');
      mocks.run.mockImplementationOnce(async () => {
        await send(id, 'And my files?');
        const late = performance.timeOrigin + performance.now() + 40_000;
        clock.mockImplementation(() => late);
        return turnResult.current;
      });
      try {
        await turn.runAssistantTurns(turnFor(sent));
      } finally {
        clock.mockRestore();
      }
      expect(mocks.run).toHaveBeenCalledTimes(1);
      const conversation = await store.getOwnedConversation(db, CUSTOMER, id);
      expect(conversation).toMatchObject({ assistant_due: true, assistant_pending: false });
      const rows = await store.listMessageRows(db, id, { after: 0, limit: 50 });
      expect(rows.map((row) => row.event_type)).not.toContain('assistant_unavailable');
    });

    it('leaves a message sent through an emailed link into an account conversation to a person', async () => {
      const { turn } = await modules();
      const id = await start();
      const ticketId = await heldByPerson(id);
      await send(id, 'What is my card number?', { viaAccessLink: true });
      await giveBack(ticketId);
      await expect(turn.answerReturnedConversation({ request, conversationId: id })).resolves.toBe(
        false,
      );
    });

    it('starts the answer on a retry when the first send stored the message and died', async () => {
      const { store, cases } = await modules();
      const id = await start();
      const clientMessageId = `msg-${randomUUID().slice(0, 12)}`;
      // The first request got as far as the commit.
      await db.transaction(async (tx) => {
        const sent = await store.appendCustomerMessage(tx, {
          conversationId: id,
          ownerSessionKey: CUSTOMER,
          clientMessageId,
          body: 'Is my file safe?',
        });
        await cases.onCustomerMessage(tx, {
          conversationId: id,
          messageSeq: sent.message.seq,
          at: new Date(),
        });
      });
      expect((await store.getOwnedConversation(db, CUSTOMER, id))?.assistant_due).toBe(true);

      const retried = await send(id, 'Is my file safe?', { clientMessageId });
      expect(retried.stored.replayed).toBe(true);
      expect(retried.lease).not.toBeNull();
      await store.releaseAssistantTurn(db, { conversationId: id, lease: retried.lease! });
      const again = await send(id, 'Is my file safe?', { clientMessageId });
      expect(again.lease).toBeNull();
    });

    it('opens the case with what the assistant learned when the customer presses the button', async () => {
      const { service } = await modules();
      const id = await start();
      await send(id, 'I was charged twice this month.');
      await db.query(
        `insert into public.support_tool_runs
           (session_id, actor_kind, tool, kind, status, summary, started_at, finished_at)
         values ($1, 'ai', 'billing.transactions', 'read', 'succeeded', 'Read 2 web payments.', now(), now()),
                ($1, 'ai', 'billing.subscription', 'read', 'failed', 'Could not be checked.', now(), now())`,
        [id],
      );
      const opened = await service.escalateConversation({
        conversationId: id,
        ownerSessionKey: CUSTOMER,
        userId: CUSTOMER,
        reason: 'user_requested',
        details: null,
        contactEmail: null,
        category: null,
        diagnostics: null,
      });
      const [row] = await db.query<{
        category: string;
        handover: { issue: string; findings: { label: string; value: string }[] };
      }>('select category, handover from public.support_tickets where id = $1', [
        opened.conversation.ticket_id,
      ]);
      expect(row?.category).toBe('billing');
      expect(row?.handover.issue).toContain('charged twice');
      expect(row?.handover.findings).toEqual([
        { label: 'billing.transactions', value: 'Read 2 web payments.' },
      ]);
    });

    it('alerts the team at once for a case the assistant opened, at the plan priority', async () => {
      const { turn } = await modules();
      const id = await start();
      const sent = await send(id, 'talk to a human');
      mocks.priority.mockResolvedValue({ priority: 'high', supportTier: null });
      turnResult.current = {
        ...ANSWER,
        recommendation: {
          kind: 'escalate_now',
          reason: 'user_requested',
          category: 'other',
          priority: 'normal',
          handover: { issue: 'talk to a human' },
        },
      };
      await turn.runAssistantTurns({
        request,
        conversation: sent.conversation,
        ownerSessionKey: CUSTOMER,
        userId: CUSTOMER,
        viewer: { isSignedIn: true, userId: CUSTOMER, organizationId: null },
        lease: sent.lease!,
      });

      const [row] = await db.query<{ priority: string; status: string }>(
        `select t.priority, n.status from public.support_tickets t
           join public.support_notifications n on n.ticket_id = t.id
          where t.handoff_session_id = $1 and n.event_type = 'staff_case_opened'`,
        [id],
      );
      expect(row).toEqual({ priority: 'high', status: 'sent' });
    });
  },
);
