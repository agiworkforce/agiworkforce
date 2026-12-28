// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerStaffAccess = typeof import('@/lib/server/staff-access');
type ModuleLibAuthAccountLifecycle = typeof import('@/lib/auth/account-lifecycle');
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

/**
 * The case service against PostgreSQL through the real conversation service: a case
 * opens on a conversation, a specialist's reply lands in the same thread the customer
 * reads, notes stay out of it, a stale write is refused, concurrent replies both land,
 * and the outbox holds one row per event. The database must hold the migration chain
 * through 0479 and be a local disposable one whose name ends in _test. Run with
 * AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL set to such a database.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;

vi.mock('server-only', () => ({}));
// The identity provider's staff checks (two-factor, company email) are outside this
// database; every test staff id passes them, and assignable-staff.test.ts covers the rule.
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerStaffAccess>()),
  resolveStaffContext: async () => ({ kind: 'staff', role: 'support', email: 'staff@example.com' }),
}));
vi.mock('@/lib/auth/account-lifecycle', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibAuthAccountLifecycle>()),
  readAccountStatus: async () => 'active',
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));

const RUN = Date.now().toString(36);
const CUSTOMER = `desk_live_customer_${RUN}`;
const STAFF = `desk_live_staff_${RUN}`;
const OTHER_STAFF = `desk_live_staff2_${RUN}`;

async function modules() {
  const conversation = {
    ...(await import('@/lib/support/conversation')),
    ...(await import('@/lib/support/conversation/store')),
  };
  const cases = await import('../case-service');
  const store = await import('../desk-store');
  const sweep = await import('@/lib/support/sla/sweep');
  const dispatch = await import('@/lib/support/notifications/dispatch');
  return { conversation, cases, store, sweep, dispatch };
}

async function newConversation(): Promise<string> {
  const { conversation } = await modules();
  const created = await conversation.createConversation(db, {
    ownerSessionKey: CUSTOMER,
    ownerUserId: CUSTOMER,
    clientConversationId: `conv${RUN}${Math.random().toString(36).slice(2, 10)}`,
    surface: 'app',
    productSurface: 'web',
    pagePath: '/settings',
  });
  await customerSays(created.conversationId, 'My invoice shows two charges this month.');
  return created.conversationId;
}

async function customerSays(conversationId: string, body: string) {
  const { conversation, cases } = await modules();
  return db.transaction(async (tx) => {
    const sent = await conversation.appendCustomerMessage(tx, {
      conversationId,
      ownerSessionKey: CUSTOMER,
      clientMessageId: `msg${Math.random().toString(36).slice(2, 14)}`,
      body,
    });
    await cases.onCustomerMessage(tx, {
      conversationId,
      messageSeq: sent.message.seq,
      at: new Date(),
    });
    return sent;
  });
}

async function openCase(conversationId: string) {
  const { cases } = await modules();
  return db.transaction((tx) =>
    cases.openOrReopenCase(tx, {
      conversationId,
      escalationReason: 'user_requested',
      category: 'billing',
      actor: { kind: 'customer', userId: CUSTOMER },
    }),
  );
}

async function version(ticketId: string): Promise<number> {
  const rows = await db.query<{ version: number }>(
    'select version from public.support_tickets where id = $1',
    [ticketId],
  );
  return (rows[0] as { version: number }).version;
}

async function caseState(ticketId: string): Promise<Record<string, unknown>> {
  const rows = await db.query<Record<string, unknown>>(
    `select t.status, t.waiting_on, t.reopened_count, t.response_due_at is not null as due, s.handler
       from public.support_tickets t
       join public.support_handoff_sessions s on s.id = t.handoff_session_id
      where t.id = $1`,
    [ticketId],
  );
  return rows[0] ?? {};
}

async function lastSeq(conversationId: string): Promise<number> {
  const rows = await db.query<{ message_seq: string }>(
    'select message_seq from public.support_handoff_sessions where id = $1',
    [conversationId],
  );
  return Number(rows[0]?.message_seq);
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0484.
describe.skipIf(!connectionString)(
  'support case service (live database)',
  { timeout: 30_000 },
  () => {
    beforeAll(async () => {
      db = createDatabaseClient({
        provider: 'postgres',
        connectionString: connectionString as string,
      });
      for (const [id, name] of [
        [CUSTOMER, 'Casey Customer'],
        [STAFF, 'Sam Specialist'],
        [OTHER_STAFF, 'Robin Rivers'],
      ]) {
        await db.query(
          `insert into public.profiles (id, email, display_name) values ($1, $2, $3)
         on conflict (id) do nothing`,
          [id, `${id}@example.test`, name],
        );
      }
      for (const id of [STAFF, OTHER_STAFF]) {
        await db.query(
          `insert into public.staff_roles (user_id, role, granted_by) values ($1, 'support', 'desk_live_test')`,
          [id],
        );
      }
    });

    // The fixture commits what it makes and other files run beside it on this database, so it
    // takes its rows out again. A case holds its conversation in place, so cases go first; the
    // conversation then takes its messages and notifications with it.
    afterAll(async () => {
      if (!db) return;
      await db.execute(`delete from public.billing_refund_requests where user_id = $1`, [CUSTOMER]);
      await db.execute(
        `delete from public.support_tickets where handoff_session_id in (
           select id from public.support_handoff_sessions where owner_session_key = $1)`,
        [CUSTOMER],
      );
      await db.execute(`delete from public.support_handoff_sessions where owner_session_key = $1`, [
        CUSTOMER,
      ]);
      await db.execute(`delete from public.staff_roles where user_id = any($1::text[])`, [
        [STAFF, OTHER_STAFF],
      ]);
      await db.execute(`delete from public.profiles where id = any($1::text[])`, [
        [CUSTOMER, STAFF, OTHER_STAFF],
      ]);
      await db.dispose();
    });

    beforeEach(() => {
      delete process.env['RESEND_API_KEY'];
    });

    it('opens one case per conversation and tells the customer the configured commitment', async () => {
      const conversationId = await newConversation();
      const first = await openCase(conversationId);
      expect(first.created).toBe(true);
      expect(first.commitment?.text).toMatch(/within 24–48 business hours/);
      // No email provider here, so the text must not promise an email.
      expect(first.commitment?.text).not.toMatch(/notify you by email/);

      const again = await openCase(conversationId);
      expect(again.ticketId).toBe(first.ticketId);
      expect(again.alreadyOpen).toBe(true);
      expect(again.events).toEqual([]);

      const session = await db.query<{ handler: string }>(
        'select handler from public.support_handoff_sessions where id = $1',
        [conversationId],
      );
      expect(session[0]?.handler).toBe('human_requested');
      const outbox = await db.query<{ event_type: string }>(
        'select event_type from public.support_notifications where ticket_id = $1',
        [first.ticketId],
      );
      expect(outbox.map((row) => row.event_type)).toEqual(['staff_case_opened']);
    });

    it('puts a specialist reply into the customer’s thread once, and keeps notes out of it', async () => {
      const { cases, conversation } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);

      const reply = () =>
        db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId,
            staffUserId: STAFF,
            clientMessageId: `reply${RUN}aaaa`,
            body: 'I can see the duplicate charge and I am looking into it.',
            then: 'awaiting_customer',
          }),
        );
      const sent = await reply();
      const retried = await reply();
      expect(sent.replayed).toBe(false);
      expect(retried.replayed).toBe(true);

      await db.transaction((tx) =>
        cases.addCaseNote(tx, {
          ticketId,
          staffUserId: STAFF,
          clientNoteId: `note${RUN}bbbb`,
          body: 'INTERNAL: check the Stripe dashboard first',
        }),
      );

      const thread = await conversation.listConversationMessages(db, conversationId, {
        after: 0,
        limit: 200,
      });
      const agentMessages = thread.filter((message) => message.author === 'agent');
      expect(agentMessages).toHaveLength(1);
      expect(agentMessages[0]?.authorDisplayName).toBe('Sam');
      expect(thread.some((message) => message.body.includes('INTERNAL'))).toBe(false);

      const ticket = await db.query<{
        status: string;
        waiting_on: string;
        assigned_to_user_id: string | null;
        first_response_at: string | null;
        response_due_at: string | null;
      }>(
        `select status, waiting_on, assigned_to_user_id, first_response_at, response_due_at
         from public.support_tickets where id = $1`,
        [ticketId],
      );
      expect(ticket[0]).toMatchObject({
        status: 'awaiting_customer',
        waiting_on: 'customer',
        assigned_to_user_id: STAFF,
        response_due_at: null,
      });
      expect(ticket[0]?.first_response_at).not.toBeNull();
      const handler = await db.query<{ handler: string }>(
        'select handler from public.support_handoff_sessions where id = $1',
        [conversationId],
      );
      expect(handler[0]?.handler).toBe('human');

      const replies = await db.query<{ count: string }>(
        `select count(*) from public.support_notifications where ticket_id = $1 and event_type = 'staff_reply'`,
        [ticketId],
      );
      expect(Number(replies[0]?.count)).toBe(1);
    });

    it('refuses a change made from a stale version', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      const read = await version(ticketId);

      await db.transaction((tx) =>
        cases.updateCase(tx, {
          ticketId,
          staffUserId: STAFF,
          patch: { expectedVersion: read, assigneeUserId: STAFF },
        }),
      );
      await expect(
        db.transaction((tx) =>
          cases.updateCase(tx, {
            ticketId,
            staffUserId: OTHER_STAFF,
            patch: { expectedVersion: read, assigneeUserId: OTHER_STAFF },
          }),
        ),
      ).rejects.toBeInstanceOf(cases.StaleCaseVersionError);
    });

    it('stores two specialists’ concurrent replies and a customer message without a lost write', async () => {
      const { cases, conversation } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      await Promise.all([
        db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId,
            staffUserId: STAFF,
            clientMessageId: `conc${RUN}one1`,
            body: 'First specialist',
            then: 'in_progress',
          }),
        ),
        db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId,
            staffUserId: OTHER_STAFF,
            clientMessageId: `conc${RUN}two2`,
            body: 'Second specialist',
            then: 'in_progress',
          }),
        ),
        customerSays(conversationId, 'Any news?'),
      ]);
      const thread = await conversation.listConversationMessages(db, conversationId, {
        after: 0,
        limit: 200,
      });
      const seqs = thread.map((message) => message.seq);
      expect(new Set(seqs).size).toBe(seqs.length);
      expect(thread.filter((message) => message.author === 'agent')).toHaveLength(2);
      expect(thread.some((message) => message.body === 'Any news?')).toBe(true);
    });

    it('reopens a resolved case when the customer writes, but not while the assistant holds it', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      await db.transaction((tx) =>
        cases.replyToCase(tx, {
          ticketId,
          staffUserId: STAFF,
          clientMessageId: `res${RUN}cccc`,
          body: 'Refunded the duplicate.',
          then: 'resolved',
        }),
      );
      await customerSays(conversationId, 'It is still there.');
      let ticket = await db.query<{ status: string; reopened_count: number; waiting_on: string }>(
        'select status, reopened_count, waiting_on from public.support_tickets where id = $1',
        [ticketId],
      );
      expect(ticket[0]).toMatchObject({
        status: 'in_progress',
        reopened_count: 1,
        waiting_on: 'support',
      });

      await db.transaction(async (tx) =>
        cases.returnCaseToAssistant(tx, {
          ticketId,
          staffUserId: STAFF,
          expectedVersion: await version(ticketId),
        }),
      );
      await customerSays(conversationId, 'Thanks, one more question.');
      ticket = await db.query(
        'select status, reopened_count, waiting_on from public.support_tickets where id = $1',
        [ticketId],
      );
      expect(ticket[0]).toMatchObject({ waiting_on: 'none', reopened_count: 1 });
    });

    it.each(['closed', 'in progress'] as const)(
      'puts a ticket reply in front of a person when the assistant holds the %s case',
      async (state) => {
        const { cases, store } = await modules();
        const { closeTicket, replyToTicket } = await import('../service');
        const conversationId = await newConversation();
        const { ticketId } = await openCase(conversationId);
        await db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId,
            staffUserId: STAFF,
            clientMessageId: `hand${Math.random().toString(36).slice(2, 12)}`,
            body: 'I have re-sent the invoice.',
            then: 'awaiting_customer',
          }),
        );
        const expectedVersion = await version(ticketId);
        await db.transaction((tx) =>
          cases.returnCaseToAssistant(tx, { ticketId, staffUserId: STAFF, expectedVersion }),
        );
        if (state === 'closed') await closeTicket(ticketId, CUSTOMER);

        const thread = await replyToTicket({
          ticketId,
          userId: CUSTOMER,
          message: 'It still shows two charges.',
        });

        expect(thread.ticket.status).toBe('in_progress');
        expect(thread.replies.at(-1)?.message).toBe('It still shows two charges.');
        const [row] = await db.query<Record<string, unknown>>(
          `select t.status, t.waiting_on, t.reopened_count, t.escalation_reason,
                  t.response_due_at is not null as due,
                  t.last_customer_message_at > t.last_staff_message_at as answered, s.handler
             from public.support_tickets t
             join public.support_handoff_sessions s on s.id = t.handoff_session_id
            where t.id = $1`,
          [ticketId],
        );
        expect(row).toEqual({
          status: 'in_progress',
          waiting_on: 'support',
          reopened_count: state === 'closed' ? 1 : 0,
          escalation_reason: 'user_requested',
          due: true,
          answered: true,
          handler: 'human_requested',
        });
        const alerts = await db.query<{ count: string }>(
          `select count(*) from public.support_notifications
            where ticket_id = $1 and event_type in ('staff_case_opened', 'staff_customer_waiting')`,
          [ticketId],
        );
        expect(Number(alerts[0]?.count)).toBe(2);
        const waiting = await store.listDeskInbox(db, {
          viewerId: STAFF,
          canSeeEmail: true,
          query: { view: 'mine', q: thread.ticket.subject },
        });
        expect(waiting.cases.some((entry) => entry.ticketId === ticketId)).toBe(true);
      },
    );

    it('shows the case in the views that match its state', async () => {
      const { store } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      // Searched by its reference, so cases left by earlier runs on page one cannot hide it.
      const [{ reference_id: reference } = { reference_id: '' }] = await db.query<{
        reference_id: string;
      }>('select reference_id from public.support_handoff_sessions where id = $1', [
        conversationId,
      ]);
      const page = await store.listDeskInbox(db, {
        viewerId: STAFF,
        canSeeEmail: true,
        query: { view: 'new', q: reference },
      });
      expect(page.cases.some((row) => row.ticketId === ticketId)).toBe(true);
      const row = page.cases.find((entry) => entry.ticketId === ticketId);
      expect(row).toMatchObject({
        category: 'billing',
        productSurface: 'web',
        handler: 'human_requested',
        lastCustomerMessagePreview: 'My invoice shows two charges this month.',
      });
      expect(page.counts.new).toBeGreaterThanOrEqual(1);
      const mine = await store.listDeskInbox(db, {
        viewerId: STAFF,
        canSeeEmail: false,
        query: { view: 'mine', q: row?.reference },
      });
      expect(mine.cases.some((entry) => entry.ticketId === ticketId)).toBe(false);
    });

    it('records a missed deadline once and blocks email when no provider is configured', async () => {
      const { sweep, dispatch } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      await db.query(
        `update public.support_tickets set response_due_at = now() - interval '1 hour' where id = $1`,
        [ticketId],
      );
      await sweep.recordMissedDeadlines(db);
      await sweep.recordMissedDeadlines(db);
      const breaches = await db.query<{ count: string }>(
        `select count(*) from public.support_ticket_events where ticket_id = $1 and event_type = 'sla_breached'`,
        [ticketId],
      );
      expect(Number(breaches[0]?.count)).toBe(1);

      const ids = await db.query<{ id: string }>(
        'select id from public.support_notifications where ticket_id = $1',
        [ticketId],
      );
      await dispatch.dispatchSupportNotifications(db, { ids: ids.map((row) => row.id) });
      const statuses = await db.query<{ status: string; error: string | null }>(
        'select status, error from public.support_notifications where ticket_id = $1',
        [ticketId],
      );
      expect(statuses.length).toBe(2);
      expect(
        statuses.every((row) => row.status === 'blocked' && row.error === 'email_not_configured'),
      ).toBe(true);
    });

    it('keeps the deadline when a case changes status with nobody replying', async () => {
      const { cases } = await modules();
      const { ticketId } = await openCase(await newConversation());
      await db.query(
        `update public.support_tickets set response_due_at = now() - interval '2 hours' where id = $1`,
        [ticketId],
      );
      const due = async () =>
        (
          await db.query<{ due: string | null; waiting_on: string }>(
            'select response_due_at::text as due, waiting_on from public.support_tickets where id = $1',
            [ticketId],
          )
        )[0];
      const overdue = await due();
      const change = async (patch: Record<string, unknown>) =>
        db.transaction(async (tx) =>
          cases.updateCase(tx, {
            ticketId,
            staffUserId: STAFF,
            patch: { expectedVersion: await version(ticketId), ...patch },
          }),
        );
      await change({ status: 'in_progress' });
      expect(await due()).toEqual(overdue);

      // Handed back to the assistant it owes nothing, and a tag does not change that.
      await db.transaction(async (tx) =>
        cases.returnCaseToAssistant(tx, {
          ticketId,
          staffUserId: STAFF,
          expectedVersion: await version(ticketId),
        }),
      );
      await change({ tags: ['export'] });
      expect(await due()).toEqual({ due: null, waiting_on: 'none' });
    });

    it('owes the customer a reply again when a specialist takes back a case given to the assistant', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      await db.transaction(async (tx) =>
        cases.takeOverCase(tx, {
          ticketId,
          staffUserId: STAFF,
          expectedVersion: await version(ticketId),
        }),
      );
      await db.transaction(async (tx) =>
        cases.returnCaseToAssistant(tx, {
          ticketId,
          staffUserId: STAFF,
          expectedVersion: await version(ticketId),
        }),
      );
      let ticket = await db.query<{ waiting_on: string; response_due_at: string | null }>(
        'select waiting_on, response_due_at from public.support_tickets where id = $1',
        [ticketId],
      );
      expect(ticket[0]).toMatchObject({ waiting_on: 'none', response_due_at: null });
      await db.transaction(async (tx) =>
        cases.takeOverCase(tx, {
          ticketId,
          staffUserId: STAFF,
          expectedVersion: await version(ticketId),
        }),
      );
      ticket = await db.query(
        'select waiting_on, response_due_at from public.support_tickets where id = $1',
        [ticketId],
      );
      expect(ticket[0]?.waiting_on).toBe('support');
      expect(ticket[0]?.response_due_at).not.toBeNull();
    });

    it.each(['resolved', 'closed'] as const)(
      'leaves a %s case with nobody, and tells the customer nothing, when somebody tries to take it over',
      async (status) => {
        const { cases, conversation } = await modules();
        const conversationId = await newConversation();
        const { ticketId } = await openCase(conversationId);
        const change = async (to: 'resolved' | 'closed' | 'in_progress') =>
          db.transaction(async (tx) =>
            cases.updateCase(tx, {
              ticketId,
              staffUserId: STAFF,
              patch: { expectedVersion: await version(ticketId), status: to },
            }),
          );
        const takeOver = async () =>
          db.transaction(async (tx) =>
            cases.takeOverCase(tx, {
              ticketId,
              staffUserId: STAFF,
              expectedVersion: await version(ticketId),
            }),
          );
        const thread = async () =>
          conversation.listConversationMessages(db, conversationId, { after: 0, limit: 200 });
        await change(status);
        const before = { state: await caseState(ticketId), thread: await thread() };

        await expect(takeOver()).rejects.toBeInstanceOf(cases.FinishedCaseError);
        expect({ state: await caseState(ticketId), thread: await thread() }).toEqual(before);

        await change('in_progress');
        await takeOver();
        expect(await caseState(ticketId)).toMatchObject({
          status: 'in_progress',
          handler: 'human',
          waiting_on: 'support',
        });
      },
    );

    describe('a finished case, of which nobody is told that somebody handles it', () => {
      const change = async (ticketId: string, patch: Record<string, unknown>) => {
        const { cases } = await modules();
        return db.transaction(async (tx) =>
          cases.updateCase(tx, {
            ticketId,
            staffUserId: STAFF,
            patch: { expectedVersion: await version(ticketId), ...patch },
          }),
        );
      };
      const reply = async (ticketId: string, then: 'in_progress' | 'resolved') => {
        const { cases } = await modules();
        return db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId,
            staffUserId: STAFF,
            clientMessageId: `done${Math.random().toString(36).slice(2, 14)}`,
            body: 'Refunded the duplicate.',
            then,
          }),
        );
      };
      const customerReads = async (conversationId: string) => {
        const { conversation } = await modules();
        const { toConversationView } = await import('@/lib/support/conversation/views');
        const row = await conversation.getConversationById(db, conversationId);
        return toConversationView(row!).case;
      };
      const threadOf = async (conversationId: string) =>
        (await modules()).conversation.listConversationMessages(db, conversationId, {
          after: 0,
          limit: 200,
        });

      it.each(['resolved', 'closed'] as const)(
        'writes no line when a person is assigned to a %s one, and has them when it opens again',
        async (status) => {
          const conversationId = await newConversation();
          const { ticketId } = await openCase(conversationId);
          await change(ticketId, { status });
          const before = await threadOf(conversationId);

          const { messages, after } = await change(ticketId, { assigneeUserId: OTHER_STAFF });
          expect(messages).toEqual([]);
          expect(after).toEqual({ assignee: OTHER_STAFF });
          expect(await threadOf(conversationId)).toEqual(before);

          await customerSays(conversationId, 'It is still there.');
          expect(await caseState(ticketId)).toMatchObject({ status: 'in_progress', due: true });
        },
      );

      it('writes only the new status when the same change assigns a person and finishes the case', async () => {
        const { ticketId } = await openCase(await newConversation());
        const { messages } = await change(ticketId, {
          assigneeUserId: OTHER_STAFF,
          status: 'closed',
        });
        expect(messages.map((message) => message.body)).toEqual(['Case status: closed.']);
      });

      it('still names the person when the same change opens it again', async () => {
        const { ticketId } = await openCase(await newConversation());
        await change(ticketId, { status: 'resolved' });
        const { messages } = await change(ticketId, {
          assigneeUserId: OTHER_STAFF,
          status: 'in_progress',
        });
        expect(messages.map((message) => message.body)).toContain(
          'Robin from the support team has your case.',
        );
      });

      it('writes only the answer and the status when the first answer finishes the case', async () => {
        const conversationId = await newConversation();
        const { ticketId } = await openCase(conversationId);
        const { messages } = await reply(ticketId, 'resolved');
        expect(messages.map((message) => message.body)).toEqual([
          'Refunded the duplicate.',
          'Case status: resolved.',
        ]);
        expect(await caseState(ticketId)).toMatchObject({ status: 'resolved', handler: 'human' });
        expect(await customerReads(conversationId)).toMatchObject({ assigneeDisplayName: 'Sam' });
      });

      it('does not name the person before as the one who has it once it opens again', async () => {
        const conversationId = await newConversation();
        const { ticketId } = await openCase(conversationId);
        await reply(ticketId, 'in_progress');
        expect(await customerReads(conversationId)).toMatchObject({ assigneeDisplayName: 'Sam' });
        await change(ticketId, { status: 'resolved' });
        await change(ticketId, { assigneeUserId: OTHER_STAFF });
        await customerSays(conversationId, 'It is still there.');
        expect(await customerReads(conversationId)).toMatchObject({
          status: 'in_progress',
          assigned: true,
          assigneeDisplayName: null,
        });
      });

      it.each(['resolved', 'closed'] as const)(
        'refuses to give a %s one back to the assistant, and writes nothing',
        async (status) => {
          const { cases } = await modules();
          const conversationId = await newConversation();
          const { ticketId } = await openCase(conversationId);
          await reply(ticketId, 'in_progress');
          const giveBack = async () =>
            db.transaction(async (tx) =>
              cases.returnCaseToAssistant(tx, {
                ticketId,
                staffUserId: STAFF,
                expectedVersion: await version(ticketId),
              }),
            );
          await change(ticketId, { status });
          const before = {
            state: await caseState(ticketId),
            thread: await threadOf(conversationId),
          };

          await expect(giveBack()).rejects.toBeInstanceOf(cases.FinishedCaseError);
          expect({
            state: await caseState(ticketId),
            thread: await threadOf(conversationId),
          }).toEqual(before);

          await change(ticketId, { status: 'in_progress' });
          await giveBack();
          expect(await caseState(ticketId)).toMatchObject({ handler: 'ai', waiting_on: 'none' });
        },
      );
    });

    it('stops telling the customer support waits on them once the assistant answers again', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      await db.transaction((tx) =>
        cases.replyToCase(tx, {
          ticketId,
          staffUserId: STAFF,
          clientMessageId: `wait${RUN}${Math.random().toString(36).slice(2, 8)}`,
          body: 'Which invoice was it?',
          then: 'awaiting_customer',
        }),
      );
      const returned = await db.transaction(async (tx) =>
        cases.returnCaseToAssistant(tx, {
          ticketId,
          staffUserId: STAFF,
          expectedVersion: await version(ticketId),
        }),
      );
      const ticket = await db.query<{ status: string; waiting_on: string }>(
        'select status, waiting_on from public.support_tickets where id = $1',
        [ticketId],
      );
      expect(ticket[0]).toMatchObject({ status: 'in_progress', waiting_on: 'none' });
      expect(returned.messages.map((message) => message.eventType)).toContain(
        'case_status_changed',
      );
    });

    it('keeps an access recovery case with a person', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await db.transaction((tx) =>
        cases.openOrReopenCase(tx, {
          conversationId,
          escalationReason: 'recovery',
          category: 'account_access',
          actor: { kind: 'customer', userId: CUSTOMER },
        }),
      );
      await db.transaction(async (tx) =>
        cases.takeOverCase(tx, {
          ticketId,
          staffUserId: STAFF,
          expectedVersion: await version(ticketId),
        }),
      );
      await expect(
        db.transaction(async (tx) =>
          cases.returnCaseToAssistant(tx, {
            ticketId,
            staffUserId: STAFF,
            expectedVersion: await version(ticketId),
          }),
        ),
      ).rejects.toBeInstanceOf(cases.PersonOnlyCaseError);
    });

    it('keeps a recovery case with a person after the customer asks again and it is resolved and reopened', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await db.transaction((tx) =>
        cases.openOrReopenCase(tx, {
          conversationId,
          escalationReason: 'recovery',
          category: 'account_access',
          actor: { kind: 'customer', userId: CUSTOMER },
        }),
      );
      // The customer asks for a person again: the reason must stay 'recovery'.
      await db.transaction((tx) =>
        cases.openOrReopenCase(tx, {
          conversationId,
          escalationReason: 'user_requested',
          actor: { kind: 'customer', userId: CUSTOMER },
        }),
      );
      await db.transaction(async (tx) =>
        cases.takeOverCase(tx, {
          ticketId,
          staffUserId: STAFF,
          expectedVersion: await version(ticketId),
        }),
      );
      await db.transaction(async (tx) =>
        cases.updateCase(tx, {
          ticketId,
          staffUserId: STAFF,
          patch: { expectedVersion: await version(ticketId), status: 'resolved' },
        }),
      );
      // Reopened by a new escalation after it was resolved.
      await db.transaction((tx) =>
        cases.openOrReopenCase(tx, {
          conversationId,
          escalationReason: 'ai_unable',
          actor: { kind: 'customer', userId: CUSTOMER },
        }),
      );
      await db.transaction(async (tx) =>
        cases.updateCase(tx, {
          ticketId,
          staffUserId: STAFF,
          patch: { expectedVersion: await version(ticketId), status: 'awaiting_customer' },
        }),
      );
      const [row] = await db.query<{ escalation_reason: string }>(
        'select escalation_reason from public.support_tickets where id = $1',
        [ticketId],
      );
      expect(row?.escalation_reason).toBe('recovery');
      await expect(
        db.transaction(async (tx) =>
          cases.returnCaseToAssistant(tx, {
            ticketId,
            staffUserId: STAFF,
            expectedVersion: await version(ticketId),
          }),
        ),
      ).rejects.toBeInstanceOf(cases.PersonOnlyCaseError);
    });

    describe('a case the assistant holds, once a specialist says support has it', () => {
      /** Given back to the assistant, then resolved, with what the test changes next. */
      async function heldByAssistant(status?: 'resolved') {
        const { cases } = await modules();
        const conversationId = await newConversation();
        const { ticketId } = await openCase(conversationId);
        await db.transaction(async (tx) =>
          cases.returnCaseToAssistant(tx, {
            ticketId,
            staffUserId: STAFF,
            expectedVersion: await version(ticketId),
          }),
        );
        const change = (patch: Record<string, unknown>) =>
          db.transaction(async (tx) =>
            cases.updateCase(tx, {
              ticketId,
              staffUserId: STAFF,
              patch: { expectedVersion: await version(ticketId), ...patch },
            }),
          );
        if (status) await change({ status });
        expect(await caseState(ticketId)).toMatchObject({ handler: 'ai' });
        return { conversationId, ticketId, change };
      }
      const assistantClaims = async (conversationId: string) => {
        const { conversation } = await modules();
        await customerSays(conversationId, 'Is a person there?');
        return conversation.claimAssistantTurn(db, conversationId);
      };

      it('stops the assistant and owes a reply when it is assigned to a person', async () => {
        const { conversationId, ticketId, change } = await heldByAssistant();
        const { messages } = await change({ assigneeUserId: OTHER_STAFF });
        expect(await caseState(ticketId)).toMatchObject({
          handler: 'human',
          waiting_on: 'support',
          due: true,
        });
        expect(messages.map((message) => message.eventType)).toEqual([
          'case_assigned',
          'handler_changed',
        ]);
        expect(await assistantClaims(conversationId)).toBeNull();
      });

      it('goes back to waiting for a specialist when a finished one is opened again', async () => {
        const { conversationId, ticketId, change } = await heldByAssistant('resolved');
        await change({ status: 'open' });
        expect(await caseState(ticketId)).toMatchObject({
          status: 'open',
          handler: 'human_requested',
          waiting_on: 'support',
          due: true,
        });
        expect(await assistantClaims(conversationId)).toBeNull();
      });

      it.each(['in_progress', 'awaiting_customer'] as const)(
        'is with a person once its status says %s',
        async (status) => {
          const { ticketId, change } = await heldByAssistant('resolved');
          await change({ status });
          expect(await caseState(ticketId)).toMatchObject({ status, handler: 'human' });
        },
      );

      it('stops the assistant and waits for a specialist, as the customer is told, when it is unassigned', async () => {
        const { conversationId, ticketId, change } = await heldByAssistant();
        await change({ assigneeUserId: STAFF });
        await db.transaction(async (tx) =>
          (await modules()).cases.returnCaseToAssistant(tx, {
            ticketId,
            staffUserId: STAFF,
            expectedVersion: await version(ticketId),
          }),
        );
        expect(await caseState(ticketId)).toMatchObject({ handler: 'ai', waiting_on: 'none' });

        const { messages } = await change({ assigneeUserId: null });
        expect(messages.map((message) => message.body)).toEqual([
          'Waiting for a support specialist.',
        ]);
        expect(await caseState(ticketId)).toMatchObject({
          handler: 'human_requested',
          waiting_on: 'support',
          due: true,
        });
        expect(await assistantClaims(conversationId)).toBeNull();
      });

      it('tells the customer nothing when a finished one is unassigned', async () => {
        const { ticketId, change } = await heldByAssistant('resolved');
        await change({ assigneeUserId: STAFF });
        const { messages } = await change({ assigneeUserId: null });
        expect(messages).toEqual([]);
        expect(await caseState(ticketId)).toMatchObject({
          status: 'resolved',
          handler: 'ai',
          waiting_on: 'none',
          due: false,
        });
      });

      it('stays with the assistant for a change that says nothing about who has it', async () => {
        const { ticketId, change } = await heldByAssistant();
        await change({ priority: 'high', category: 'technical' });
        await change({ status: 'resolved' });
        await change({ assigneeUserId: STAFF });
        expect(await caseState(ticketId)).toMatchObject({ handler: 'ai', waiting_on: 'none' });
      });
    });

    it('tells the customer once that a case a specialist gives up waits, and only while it does', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      const change = (patch: Record<string, unknown>) =>
        db.transaction(async (tx) =>
          cases.updateCase(tx, {
            ticketId,
            staffUserId: STAFF,
            patch: { expectedVersion: await version(ticketId), ...patch },
          }),
        );
      const told = async (patch: Record<string, unknown>) =>
        (await change(patch)).messages.map((message) => message.body);

      await change({ assigneeUserId: STAFF });
      expect(await caseState(ticketId)).toMatchObject({ handler: 'human_requested' });
      expect(await told({ assigneeUserId: null })).toEqual([
        'Your case is waiting for a specialist.',
      ]);

      await db.transaction(async (tx) =>
        cases.takeOverCase(tx, {
          ticketId,
          staffUserId: STAFF,
          expectedVersion: await version(ticketId),
        }),
      );
      expect(await told({ assigneeUserId: null })).toEqual(['Waiting for a support specialist.']);
      expect(await caseState(ticketId)).toMatchObject({
        handler: 'human_requested',
        waiting_on: 'support',
        due: true,
      });

      await change({ assigneeUserId: STAFF, status: 'awaiting_customer' });
      expect(await told({ assigneeUserId: null })).toEqual([]);
      expect(await caseState(ticketId)).toMatchObject({
        status: 'awaiting_customer',
        waiting_on: 'customer',
      });
    });

    describe('a case nobody has any more, whose customer owes the next word', () => {
      const change = async (ticketId: string, patch: Record<string, unknown>) => {
        const { cases } = await modules();
        return db.transaction(async (tx) =>
          cases.updateCase(tx, {
            ticketId,
            staffUserId: STAFF,
            patch: { expectedVersion: await version(ticketId), ...patch },
          }),
        );
      };
      const waitingAlerts = async (ticketId: string) =>
        (
          await db.query(
            `select 1 from public.support_notifications
              where ticket_id = $1 and event_type = 'staff_customer_waiting'`,
            [ticketId],
          )
        ).length;

      it.each([
        ['awaiting_customer', 'in_progress'],
        ['resolved', 'open'],
      ] as const)(
        'is with no specialist once one replies with %s and gives it up, also after the customer writes',
        async (then, status) => {
          const { cases } = await modules();
          const conversationId = await newConversation();
          const { ticketId } = await openCase(conversationId);
          await db.transaction((tx) =>
            cases.replyToCase(tx, {
              ticketId,
              staffUserId: STAFF,
              clientMessageId: `reply${Math.random().toString(36).slice(2, 14)}`,
              body: 'Which of the two charges do you mean?',
              then,
            }),
          );
          expect(await caseState(ticketId)).toMatchObject({ handler: 'human' });

          const { messages } = await change(ticketId, { assigneeUserId: null });
          expect(messages).toEqual([]);
          expect(await caseState(ticketId)).toMatchObject({
            status: then,
            handler: 'human_requested',
            waiting_on: then === 'resolved' ? 'none' : 'customer',
            due: false,
          });

          await customerSays(conversationId, 'The second one.');
          expect(await caseState(ticketId)).toMatchObject({
            status,
            handler: 'human_requested',
            waiting_on: 'support',
            due: true,
          });
          expect(await waitingAlerts(ticketId)).toBe(1);
        },
      );

      it('is given up in the same change that hands the next word to the customer', async () => {
        const { cases } = await modules();
        const { ticketId } = await openCase(await newConversation());
        await change(ticketId, { assigneeUserId: STAFF });
        await db.transaction(async (tx) =>
          cases.returnCaseToAssistant(tx, {
            ticketId,
            staffUserId: STAFF,
            expectedVersion: await version(ticketId),
          }),
        );
        const { messages } = await change(ticketId, {
          assigneeUserId: null,
          status: 'awaiting_customer',
        });
        expect(messages.map((message) => message.eventType)).toEqual(['case_status_changed']);
        expect(await caseState(ticketId)).toMatchObject({
          handler: 'human_requested',
          waiting_on: 'customer',
        });
      });

      it('tells staff that the customer answered when nobody had replied before', async () => {
        const { cases } = await modules();
        const conversationId = await newConversation();
        const { ticketId } = await openCase(conversationId);
        await db.transaction(async (tx) =>
          cases.takeOverCase(tx, {
            ticketId,
            staffUserId: STAFF,
            expectedVersion: await version(ticketId),
          }),
        );
        await change(ticketId, { status: 'awaiting_customer' });
        await change(ticketId, { assigneeUserId: null });
        await customerSays(conversationId, 'Here is what you asked for.');
        expect(await waitingAlerts(ticketId)).toBe(1);
      });

      it.each([
        ['writes on', 'awaiting_customer'],
        ['writes on', 'resolved'],
        ['asks for a person on', 'awaiting_customer'],
        ['asks for a person on', 'resolved'],
      ] as const)(
        'waits for a specialist when the customer %s one that was %s and never had one',
        async (does, status) => {
          const { cases } = await modules();
          const conversationId = await newConversation();
          const { ticketId } = await openCase(conversationId);
          await db.transaction(async (tx) =>
            cases.returnCaseToAssistant(tx, {
              ticketId,
              staffUserId: STAFF,
              expectedVersion: await version(ticketId),
            }),
          );
          await change(ticketId, { status: 'awaiting_customer' });
          if (status === 'resolved') await change(ticketId, { status });
          expect(await caseState(ticketId)).toMatchObject({ status, handler: 'human' });

          if (does === 'writes on') await customerSays(conversationId, 'It still happens.');
          else await openCase(conversationId);
          expect(await caseState(ticketId)).toMatchObject({
            handler: 'human_requested',
            waiting_on: 'support',
            due: true,
          });
          if (does === 'writes on') expect(await waitingAlerts(ticketId)).toBe(1);
        },
      );
    });

    it('ends links minted before a reopen, whether the customer or staff reopens', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      const epoch = async () =>
        Number(
          (
            await db.query<{ access_epoch: number }>(
              'select access_epoch from public.support_handoff_sessions where id = $1',
              [conversationId],
            )
          )[0]?.access_epoch,
        );
      const resolve = () =>
        db.transaction(async (tx) =>
          cases.updateCase(tx, {
            ticketId,
            staffUserId: STAFF,
            patch: { expectedVersion: await version(ticketId), status: 'resolved' },
          }),
        );

      await resolve();
      const afterResolve = await epoch();
      await customerSays(conversationId, 'It is broken again.');
      expect(await epoch()).toBe(afterResolve + 1);

      await resolve();
      const afterSecondResolve = await epoch();
      await db.transaction(async (tx) =>
        cases.updateCase(tx, {
          ticketId,
          staffUserId: STAFF,
          patch: { expectedVersion: await version(ticketId), status: 'in_progress' },
        }),
      );
      expect(await epoch()).toBe(afterSecondResolve + 1);
    });

    it('takes the urgent target for an accessibility barrier, however the case gets the category', async () => {
      const { cases } = await modules();
      const priorityOf = async (ticketId: string) =>
        (
          await db.query<{ priority: string }>(
            'select priority from public.support_tickets where id = $1',
            [ticketId],
          )
        )[0]?.priority;

      // Opened as an accessibility report: urgent from the start.
      const first = await newConversation();
      const opened = await db.transaction((tx) =>
        cases.openOrReopenCase(tx, {
          conversationId: first,
          escalationReason: 'user_requested',
          category: 'accessibility',
          actor: { kind: 'customer', userId: CUSTOMER },
        }),
      );
      expect(await priorityOf(opened.ticketId)).toBe('urgent');

      // A staff category change raises it, and staff cannot queue it lower afterwards.
      const second = await newConversation();
      const { ticketId } = await openCase(second);
      expect(await priorityOf(ticketId)).toBe('normal');
      await db.transaction(async (tx) =>
        cases.updateCase(tx, {
          ticketId,
          staffUserId: STAFF,
          patch: { expectedVersion: await version(ticketId), category: 'accessibility' },
        }),
      );
      expect(await priorityOf(ticketId)).toBe('urgent');
      await db.transaction(async (tx) =>
        cases.updateCase(tx, {
          ticketId,
          staffUserId: STAFF,
          patch: { expectedVersion: await version(ticketId), priority: 'low' },
        }),
      );
      expect(await priorityOf(ticketId)).toBe('urgent');

      // Reopened as an accessibility report after it was resolved under 'other'.
      const third = await newConversation();
      const later = await db.transaction((tx) =>
        cases.openOrReopenCase(tx, {
          conversationId: third,
          escalationReason: 'user_requested',
          actor: { kind: 'customer', userId: CUSTOMER },
        }),
      );
      await db.transaction(async (tx) =>
        cases.updateCase(tx, {
          ticketId: later.ticketId,
          staffUserId: STAFF,
          patch: { expectedVersion: await version(later.ticketId), status: 'resolved' },
        }),
      );
      await db.transaction((tx) =>
        cases.openOrReopenCase(tx, {
          conversationId: third,
          escalationReason: 'user_requested',
          category: 'accessibility',
          actor: { kind: 'customer', userId: CUSTOMER },
        }),
      );
      expect(await priorityOf(later.ticketId)).toBe('urgent');
    });

    it('shows Support the refund amounts the customer sees', async () => {
      const { store } = await modules();
      const service = await import('../desk-service');
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      await db.query(
        `insert into public.billing_refund_requests
           (user_id, charge_id, charge_kind, charge_amount_cents, charge_currency, charge_created_at,
            reason, assessment, assessed_refund_cents, support_ticket_id, support_session_id,
            requested_via)
         values ($1, $2, 'plan', 2500, 'usd', now(), 'duplicate_charge', 'needs_review', 2500,
                 $3, $4, 'support_assistant')`,
        [
          CUSTOMER,
          `ch_desk_live_${RUN}_${Math.random().toString(36).slice(2, 8)}`,
          ticketId,
          conversationId,
        ],
      );
      // D-2026-12-13-13: Support sees what the customer sees, refund amounts included.
      const support = { userId: STAFF, canSeeAccount: true };

      const row = (
        await store.listDeskInbox(db, {
          viewerId: STAFF,
          canSeeEmail: true,
          query: { view: 'refund_review' },
        })
      ).cases.find((entry) => entry.ticketId === ticketId);
      expect(row?.pendingRefund).toMatchObject({ amountMinor: 2500, status: 'pending' });

      const forSupport = await service.readDeskCaseDetail(db, ticketId, support);
      expect(forSupport.case.pendingRefund?.amountMinor).toBe(2500);
      expect(forSupport.refundRequests[0]).toMatchObject({
        status: 'pending',
        chargeAmountCents: 2500,
        assessedRefundCents: 2500,
      });
    });

    it.each(['resolved', 'closed'] as const)(
      'refuses to mark a case %s over a customer message the specialist has not seen',
      async (status) => {
        const { cases } = await modules();
        const conversationId = await newConversation();
        const { ticketId } = await openCase(conversationId);
        const read = await version(ticketId);
        await customerSays(conversationId, 'Wait, it also deleted my file.');

        await expect(
          db.transaction((tx) =>
            cases.updateCase(tx, {
              ticketId,
              staffUserId: STAFF,
              patch: { expectedVersion: read, status },
            }),
          ),
        ).rejects.toBeInstanceOf(cases.StaleCaseVersionError);
        expect(await caseState(ticketId)).toMatchObject({ status: 'open', waiting_on: 'support' });
      },
    );

    it('refuses to hand a case back over a customer message the specialist has not seen', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      const read = await version(ticketId);
      await customerSays(conversationId, 'Wait, it also deleted my file.');
      await expect(
        db.transaction((tx) =>
          cases.returnCaseToAssistant(tx, { ticketId, staffUserId: STAFF, expectedVersion: read }),
        ),
      ).rejects.toBeInstanceOf(cases.StaleCaseVersionError);
      expect(await caseState(ticketId)).toMatchObject({ waiting_on: 'support' });
    });

    it('sends no resolving reply over an unseen message, and resolves once it was seen', async () => {
      const { cases, conversation } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      const seen = await lastSeq(conversationId);
      await customerSays(conversationId, 'Wait, it also deleted my file.');
      const resolve = (lastSeenSeq: number) =>
        db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId,
            staffUserId: STAFF,
            clientMessageId: `seen${RUN}${lastSeenSeq}`,
            body: 'All done.',
            then: 'resolved',
            lastSeenSeq,
          }),
        );

      await expect(resolve(seen)).rejects.toBeInstanceOf(cases.UnseenCustomerMessageError);
      expect(await caseState(ticketId)).toMatchObject({ status: 'open', waiting_on: 'support' });
      const thread = await conversation.listConversationMessages(db, conversationId, {
        after: 0,
        limit: 50,
      });
      expect(thread.some((message) => message.body === 'All done.')).toBe(false);

      await resolve(await lastSeq(conversationId));
      expect(await caseState(ticketId)).toMatchObject({ status: 'resolved', waiting_on: 'none' });
    });

    it('keeps the case with support when a reply crosses a message the specialist has not seen', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      const seen = await lastSeq(conversationId);
      await customerSays(conversationId, 'Wait, it also deleted my file.');
      const sent = await db.transaction((tx) =>
        cases.replyToCase(tx, {
          ticketId,
          staffUserId: STAFF,
          clientMessageId: `cross${RUN}0001`,
          body: 'Which invoice was it?',
          then: 'awaiting_customer',
          lastSeenSeq: seen,
        }),
      );
      expect(sent.status).toBe('in_progress');
      expect(await caseState(ticketId)).toMatchObject({
        status: 'in_progress',
        waiting_on: 'support',
        due: true,
      });
    });

    it('tells the team when a customer reopens a case a person holds, once per reopening', async () => {
      const { cases } = await modules();
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      const alerts = async () =>
        Number(
          (
            await db.query<{ count: string }>(
              `select count(*) from public.support_notifications
                where ticket_id = $1 and event_type in ('staff_case_opened', 'staff_customer_waiting')`,
              [ticketId],
            )
          )[0]?.count,
        );
      expect(await alerts()).toBe(1);
      for (const round of [1, 2]) {
        await db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId,
            staffUserId: STAFF,
            clientMessageId: `round${RUN}000${round}`,
            body: 'Refunded the duplicate.',
            then: 'resolved',
            lastSeenSeq: Number.MAX_SAFE_INTEGER,
          }),
        );
        await customerSays(conversationId, `It is still there, ${round}.`);
        expect(await alerts()).toBe(round + 1);
      }
    });

    it.each(['resolved', 'closed'] as const)(
      'reopens a %s case for a person when the customer writes in the messenger while the assistant holds it',
      async (status) => {
        const { cases } = await modules();
        const conversationId = await newConversation();
        const { ticketId } = await openCase(conversationId);
        await db.transaction(async (tx) =>
          cases.takeOverCase(tx, {
            ticketId,
            staffUserId: STAFF,
            expectedVersion: await version(ticketId),
          }),
        );
        await db.transaction(async (tx) =>
          cases.returnCaseToAssistant(tx, {
            ticketId,
            staffUserId: STAFF,
            expectedVersion: await version(ticketId),
          }),
        );
        await db.transaction(async (tx) =>
          cases.updateCase(tx, {
            ticketId,
            staffUserId: STAFF,
            patch: { expectedVersion: await version(ticketId), status },
          }),
        );

        await customerSays(conversationId, 'It is not fixed.');

        expect(await caseState(ticketId)).toMatchObject({
          status: 'in_progress',
          waiting_on: 'support',
          reopened_count: 1,
          due: true,
          handler: 'human_requested',
        });
      },
    );

    it('shows the customer what they wrote as the ticket’s message, not its title again', async () => {
      const { listTicketsPage, openTicket, readTicket } = await import('../service');
      const message = 'The export of my chats never arrives. I tried three times today.';
      const { ticket } = await openTicket({
        userId: CUSTOMER,
        name: 'Casey',
        email: `${CUSTOMER}@example.test`,
        subject: 'Export',
        message,
      });
      expect(ticket).toMatchObject({ subject: 'Export', message });
      const thread = await readTicket(ticket.id, CUSTOMER);
      expect(thread.ticket).toMatchObject({ subject: 'Export', message });
      expect(thread.replies).toEqual([]);
      const { tickets } = await listTicketsPage(CUSTOMER);
      expect(tickets.find((entry) => entry.id === ticket.id)?.message).toBe(message);
    });

    it('shows staff escalating a case the same ticket, and moves it out of new', async () => {
      const { startTicketForStaff } = await import('../store');
      const { ticketId } = await openCase(await newConversation());
      expect(await startTicketForStaff(ticketId)).toMatchObject({
        status: 'in_progress',
        message: 'My invoice shows two charges this month.',
      });
    });

    describe('a reply on the ticket itself', () => {
      const bodies = (thread: { replies: readonly { message: string; isStaff: boolean }[] }) =>
        thread.replies.filter((reply) => !reply.isStaff).map((reply) => reply.message);

      async function openedTicket() {
        const conversationId = await newConversation();
        const { ticketId } = await openCase(conversationId);
        return ticketId;
      }

      it('is a new message when the same words follow a closure, and reopens the case', async () => {
        const { closeTicket, replyToTicket } = await import('../service');
        const ticketId = await openedTicket();
        const reply = () => replyToTicket({ ticketId, userId: CUSTOMER, message: 'Still broken' });
        await reply();
        await closeTicket(ticketId, CUSTOMER);
        const thread = await reply();
        expect(bodies(thread)).toEqual(['Still broken', 'Still broken']);
        expect(await caseState(ticketId)).toMatchObject({
          waiting_on: 'support',
          reopened_count: 1,
        });
      });

      it('is a new message when the same words follow a specialist’s answer', async () => {
        const { replyToTicket } = await import('../service');
        const { cases } = await modules();
        const ticketId = await openedTicket();
        await replyToTicket({ ticketId, userId: CUSTOMER, message: 'Still broken' });
        await db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId,
            staffUserId: STAFF,
            clientMessageId: `same${RUN}0001`,
            body: 'Try it now.',
            then: 'awaiting_customer',
          }),
        );
        const thread = await replyToTicket({
          ticketId,
          userId: CUSTOMER,
          message: 'Still broken',
        });
        expect(bodies(thread)).toEqual(['Still broken', 'Still broken']);
      });

      it('is stored once when an app that sends no id retries it across a minute', async () => {
        const { closeTicket, replyToTicket } = await import('../service');
        const ticketId = await openedTicket();
        await closeTicket(ticketId, CUSTOMER);
        await replyToTicket({ ticketId, userId: CUSTOMER, message: 'Still broken' });
        // The clock of the server that reads it moved into the next minute.
        vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 61_000 });
        try {
          const thread = await replyToTicket({
            ticketId,
            userId: CUSTOMER,
            message: 'Still broken',
          });
          expect(bodies(thread)).toEqual(['Still broken']);
        } finally {
          vi.useRealTimers();
        }
      });

      it('is one message per id the app sends', async () => {
        const { replyToTicket } = await import('../service');
        const ticketId = await openedTicket();
        const reply = (clientMessageId: string) =>
          replyToTicket({ ticketId, userId: CUSTOMER, message: 'Still broken', clientMessageId });
        await reply(`phone${RUN}0001`);
        await reply(`phone${RUN}0001`);
        const thread = await reply(`phone${RUN}0002`);
        expect(bodies(thread)).toEqual(['Still broken', 'Still broken']);
      });
    });

    it('keeps no part of a secret or of a character where the issue of a case is cut', async () => {
      const { cases } = await modules();
      const refund = (tail: string) => `Refund requested. Customer's words: ${tail}`;
      const lead = 2_000 - refund('').length;
      for (const tail of [
        `${'a '.repeat(lead / 2 - 10)}AKIAABCDEFGHIJ123456 end`,
        `${'a'.repeat(lead - 1)}\u{1F600} end`,
      ]) {
        const conversationId = await newConversation();
        const { ticketId } = await db.transaction((tx) =>
          cases.openOrReopenCase(tx, {
            conversationId,
            escalationReason: 'refund_review',
            category: 'refund',
            handover: {
              issue: refund(tail),
              findings: [],
              stepsTried: [],
              actionsTaken: [],
              references: {},
            },
            actor: { kind: 'customer', userId: CUSTOMER },
          }),
        );
        const [row] = await db.query<{ message: string; handover: { issue: string } }>(
          'select message, handover from public.support_tickets where id = $1',
          [ticketId],
        );
        for (const text of [row!.message, row!.handover.issue]) {
          expect(text).toContain('Refund requested.');
          expect(text.length).toBeLessThanOrEqual(2_000);
          expect(text).not.toMatch(/AKIA|\uFFFD/);
        }
      }
    });

    it('gives the improvement engine what the form says, not only its title', async () => {
      const { openTicket } = await import('../service');
      const { readSourceText } = await import('@/lib/improvement/intake/sources');
      const { ticket } = await openTicket({
        userId: CUSTOMER,
        name: 'Casey',
        email: 'casey@example.com',
        subject: `Export stops ${RUN}`,
        message: 'It ends at row 200 every time.',
      });
      const words = await readSourceText(db, { feedbackId: null, ticketId: ticket.id });
      expect(words?.message).toBe(`Export stops ${RUN}\n\nIt ends at row 200 every time.`);
    });

    it('polls only the rows after the cursor, with the version to compare', async () => {
      const service = await import('../desk-service');
      const conversationId = await newConversation();
      const { ticketId } = await openCase(conversationId);
      const full = await service.readDeskCaseDetail(db, ticketId, {
        userId: STAFF,
        canSeeAccount: true,
      });
      await customerSays(conversationId, 'One more detail.');
      const poll = await service.readDeskCasePoll(db, ticketId, full.nextAfter);
      expect(poll.messages.map((message) => message.body)).toEqual(['One more detail.']);
      // A message the desk has not read makes every change from the version it read stale.
      expect(poll.version).toBe(full.case.version + 1);
      expect(poll.nextAfter).toBeGreaterThan(full.nextAfter);
    });
  },
);
