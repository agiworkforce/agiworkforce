// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  SupportDeskCaseRow,
  SupportStaffLiveConversationEntry,
} from '@agiworkforce/cloud-contracts/support';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

type NeonDbModule = typeof import('@/lib/server/neon-db');

/**
 * Who the desk and the messenger say wrote something, against PostgreSQL: the words of
 * somebody who had not signed in never read as those of the account they name.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));

const RUN = randomUUID().slice(0, 8);
const LOCKED_OUT = `wrote_live_locked_${RUN}`;
const SUSPENDED = `wrote_live_suspended_${RUN}`;
const STAFF = `wrote_live_staff_${RUN}`;
const STRANGER = `stranger-${RUN}@example.test`;
const address = (id: string) => `${id}@example.test`;

async function deskRow(search: string): Promise<SupportDeskCaseRow> {
  const { listDeskInbox } = await import('../desk-store');
  const { cases } = await listDeskInbox(db, {
    viewerId: STAFF,
    canSeeEmail: true,
    query: { view: 'all_open', q: search },
  });
  expect(cases).toHaveLength(1);
  return cases[0]!;
}

async function listed(conversationId: string): Promise<SupportStaffLiveConversationEntry> {
  const { listStaffConversations } = await import('../desk-store');
  const entries = await listStaffConversations(db, {
    state: 'all',
    handler: undefined,
    canSeeEmail: true,
    limit: 100,
    cursor: null,
  });
  return entries.find((entry) => entry.conversationId === conversationId)!;
}

async function threadMarks(conversationId: string): Promise<(string | null)[]> {
  const { listConversationMessages } = await import('@/lib/support/conversation');
  const rows = await listConversationMessages(db, conversationId, { after: 0, limit: 100 });
  return rows.flatMap((row) => (row.author === 'user' ? [row.payload.via ?? null] : []));
}

async function customerEvents(ticketId: string) {
  return db.query<{ event_type: string; actor_user_id: string | null; via: string | null }>(
    `select event_type, actor_user_id, detail ->> 'via' as via
       from public.support_ticket_events
      where ticket_id = $1 and actor_kind = 'customer' order by created_at, id`,
    [ticketId],
  );
}

/** What a message looked like before its sender was marked in it. */
async function forgetMarks(conversationId: string): Promise<void> {
  await db.execute(
    `update public.support_handoff_messages set payload = '{}'::jsonb where session_id = $1`,
    [conversationId],
  );
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0509.
describe.skipIf(!connectionString)('who wrote it (live PostgreSQL)', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    vi.stubEnv('CSRF_SECRET', 'who-wrote-it-live-secret-of-32-bytes');
    db = createDatabaseClient({ provider: 'postgres', connectionString: connectionString! });
    await db.query(
      `insert into public.profiles (id, email, display_name, account_status)
         select id, id || '@example.test', 'Name of ' || id,
                case when id = $2 then 'suspended' else 'active' end
           from unnest($1::text[]) id`,
      [[LOCKED_OUT, SUSPENDED, STAFF], SUSPENDED],
    );
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    if (!db) return;
    const cases = await db.query<{ handoff_session_id: string }>(
      `delete from public.support_tickets where user_id = any($1::text[])
         returning handoff_session_id`,
      [[LOCKED_OUT, SUSPENDED]],
    );
    await db.execute(`delete from public.support_handoff_sessions where id = any($1::uuid[])`, [
      cases.map((row) => row.handoff_session_id),
    ]);
    await db.execute(`delete from public.profiles where id = any($1::text[])`, [
      [LOCKED_OUT, SUSPENDED, STAFF],
    ]);
    await db.dispose();
  });

  it('a recovery request is about the account and from the address its sender gave', async () => {
    const { submitAccountRecoveryRequest } = await import('../recovery');
    await submitAccountRecoveryRequest({
      accountEmail: address(LOCKED_OUT),
      contactEmail: STRANGER,
      lost: 'factor',
      details: 'My phone is gone.',
      request: new Request('https://support.invalid/'),
    });

    const check = async () => {
      const row = await deskRow(LOCKED_OUT);
      expect(row.lastCustomerMessageVia).toBe('signed_out');
      expect(row.customer).toMatchObject({
        userId: LOCKED_OUT,
        isSender: false,
        email: address(LOCKED_OUT),
        senderEmail: STRANGER,
      });
      const entry = await listed(row.conversationId);
      expect(entry.lastMessageVia).toBe('signed_out');
      expect(entry.customer).toMatchObject({ userId: null, email: STRANGER });
      expect(await threadMarks(row.conversationId)).toEqual(['signed_out']);
      return row;
    };
    const row = await check();
    expect(await customerEvents(row.ticketId)).toEqual([
      { event_type: 'case_opened', actor_user_id: null, via: 'signed_out' },
    ]);
    await forgetMarks(row.conversationId);
    await check();
  });

  it.each([
    ['the account’s email', address(LOCKED_OUT)],
    ['part of it, in capitals', LOCKED_OUT.toUpperCase()],
    ['the address its sender gave', STRANGER],
  ])('finds the recovery request by %s', async (_what, search) => {
    expect((await deskRow(search)).title).toBe('Account recovery request');
  });

  it('a signed-out appeal is marked beside what the owner wrote signed in', async () => {
    const { submitSignedOutAppeal, submitAccountAppeal, readLatestAppeal } =
      await import('../appeals');
    await submitSignedOutAppeal({ email: address(SUSPENDED), message: 'Let me in.' });

    let row = await deskRow(SUSPENDED);
    expect(row.lastCustomerMessageVia).toBe('signed_out');
    expect(row.customer).toMatchObject({
      userId: SUSPENDED,
      isSender: false,
      email: address(SUSPENDED),
      senderEmail: null,
    });
    expect(await listed(row.conversationId)).toMatchObject({
      lastMessageVia: 'signed_out',
      customer: { userId: SUSPENDED, isSender: false },
    });

    await submitAccountAppeal(SUSPENDED, 'This is the owner.');
    row = await deskRow(SUSPENDED);
    expect(row.lastCustomerMessageVia).toBeNull();

    const { sendCustomerMessage } = await import('@/lib/support/conversation/service');
    await sendCustomerMessage({
      conversationId: row.conversationId,
      ownerSessionKey: SUSPENDED,
      clientMessageId: `link-${RUN}-0001`,
      body: 'Change the address.',
      viaAccessLink: true,
    });
    const marks = ['signed_out', null, 'access_link'];
    expect(await threadMarks(row.conversationId)).toEqual(marks);
    const events = await customerEvents(row.ticketId);
    expect(events[0]).toMatchObject({ actor_user_id: null, via: 'signed_out' });
    expect(events.every((event) => (event.via === null) === (event.actor_user_id !== null))).toBe(
      true,
    );

    // The owner's own list and ticket, which every app shows as theirs, say so in the words.
    const { listOwnedConversations } = await import('@/lib/support/conversation/store');
    const [mine] = await listOwnedConversations(db, SUSPENDED, { limit: 5, cursor: null });
    expect(mine).toMatchObject({ last_message_author: 'user', last_message_via: 'access_link' });
    const appeal = await readLatestAppeal(SUSPENDED);
    expect(appeal?.ticket.message).toMatch(/^\[Sent while signed out\./);
    expect(appeal?.replies.map((reply) => reply.message)).toEqual([
      'This is the owner.',
      expect.stringMatching(/^\[Sent from an email link\./),
    ]);

    await forgetMarks(row.conversationId);
    expect(await threadMarks(row.conversationId)).toEqual(['signed_out', null, null]);
    expect((await deskRow(SUSPENDED)).customer.isSender).toBe(false);
  });

  it('a case the account opened signed in is the customer’s', async () => {
    const { fileTicket } = await import('../service');
    const { id } = await fileTicket({
      userId: LOCKED_OUT,
      name: 'Casey',
      email: address(LOCKED_OUT),
      subject: `Export ${RUN}`,
      message: 'No email came.',
    });
    const row = await deskRow(`Export ${RUN}`);
    expect(row.lastCustomerMessageVia).toBeNull();
    expect(row.customer).toMatchObject({ isSender: true, senderEmail: null });
    expect(await customerEvents(id)).toEqual([
      { event_type: 'case_opened', actor_user_id: LOCKED_OUT, via: null },
    ]);
  });

  describe('a conversation written signed out and then added to an account', () => {
    const words = 'I am the owner. Please change my address.';

    async function added(options: { withCase: boolean }) {
      const { claimAnonymousConversation, createConversation } =
        await import('@/lib/support/conversation/store');
      const { escalateConversation, sendCustomerMessage } =
        await import('@/lib/support/conversation/service');
      const visitor = `anon_${randomUUID()}`;
      const { conversationId } = await createConversation(db, {
        ownerSessionKey: visitor,
        ownerUserId: null,
        clientConversationId: randomUUID(),
        surface: 'app',
        productSurface: 'web',
        pagePath: null,
      });
      const send = (ownerSessionKey: string, body: string) =>
        sendCustomerMessage({
          conversationId,
          ownerSessionKey,
          clientMessageId: randomUUID(),
          body,
          viaAccessLink: false,
        });
      await send(visitor, words);
      if (options.withCase) {
        await escalateConversation({
          conversationId,
          ownerSessionKey: visitor,
          userId: null,
          reason: 'user_requested',
          details: null,
          contactEmail: STRANGER,
          category: null,
          diagnostics: null,
        });
      }
      onTestFinished(async () => {
        await db.execute('delete from public.support_review_items where session_id = $1::uuid', [
          conversationId,
        ]);
        await db.execute('delete from public.support_tickets where handoff_session_id = $1::uuid', [
          conversationId,
        ]);
        await db.execute('delete from public.support_handoff_sessions where id = $1::uuid', [
          conversationId,
        ]);
      });
      const claim = () =>
        claimAnonymousConversation(db, {
          conversationId,
          anonymousSessionKey: visitor,
          userId: LOCKED_OUT,
        });
      return { conversationId, claim, send };
    }

    async function onTheDesk(conversationId: string) {
      const { readDeskCaseDetail } = await import('../desk-service');
      const [row] = await db.query<{ id: string }>(
        'select id from public.support_tickets where handoff_session_id = $1::uuid',
        [conversationId],
      );
      return readDeskCaseDetail(db, row!.id, { userId: STAFF, canSeeAccount: true });
    }

    const vias = (messages: readonly { author: string; payload: object }[]) =>
      messages.flatMap((message) =>
        message.author === 'user' ? [(message.payload as { via?: string }).via ?? null] : [],
      );

    it('is marked on the desk, and what the account writes afterwards is not', async () => {
      const { readStaffConversationDetail } = await import('../desk-service');
      const { listReviewItems } = await import('@/lib/support/conversation/review');
      const { conversationId, claim, send } = await added({ withCase: true });
      await db.execute(
        `insert into public.support_review_items (session_id, kind, reason)
           values ($1::uuid, 'abstention', 'live_test')`,
        [conversationId],
      );
      const questionVia = async () =>
        (await listReviewItems(db, { status: 'open' })).items.find(
          (item) => item.conversationId === conversationId,
        )?.questionVia;

      let detail = await onTheDesk(conversationId);
      expect(vias(detail.messages)).toEqual([null]);
      expect(detail.conversation.visitor).toBe(true);
      expect(detail.case.customer.isSender).toBe(true);
      expect(await questionVia()).toBeNull();

      expect(await claim()).toBe('claimed');
      detail = await onTheDesk(conversationId);
      expect(vias(detail.messages)).toEqual(['signed_out']);
      expect(detail.case.lastCustomerMessageVia).toBe('signed_out');
      expect(detail.case.customer).toMatchObject({
        userId: LOCKED_OUT,
        isSender: false,
        email: address(LOCKED_OUT),
        senderEmail: STRANGER,
      });
      const byCustomer = () =>
        detail.events
          .filter((event) => event.actorKind === 'customer')
          .map((event) => event.detail['via'] ?? null);
      expect(byCustomer()).toEqual(['signed_out']);
      expect(await listed(conversationId)).toMatchObject({
        lastMessageVia: 'signed_out',
        customer: { userId: LOCKED_OUT, isSender: false },
      });
      expect(
        vias((await readStaffConversationDetail(db, conversationId))!.detail.messages),
      ).toEqual(['signed_out']);
      expect(await questionVia()).toBe('signed_out');

      await db.execute(
        `update public.support_tickets set status = 'awaiting_customer', waiting_on = 'customer'
          where handoff_session_id = $1::uuid`,
        [conversationId],
      );
      await send(LOCKED_OUT, 'It is me, signed in.');
      detail = await onTheDesk(conversationId);
      expect(vias(detail.messages)).toEqual(['signed_out', null]);
      expect(detail.case.lastCustomerMessageVia).toBeNull();
      expect(byCustomer()).toEqual(['signed_out', null]);
      expect(detail.case.customer.isSender).toBe(false);
      expect(await listed(conversationId)).toMatchObject({
        lastMessageVia: null,
        customer: { isSender: false },
      });
    });

    const askForPerson = async (conversationId: string, details: string | null) => {
      const { escalateConversation } = await import('@/lib/support/conversation/service');
      await escalateConversation({
        conversationId,
        ownerSessionKey: LOCKED_OUT,
        userId: LOCKED_OUT,
        reason: 'user_requested',
        details,
        contactEmail: null,
        category: null,
        diagnostics: null,
      });
    };
    const openedBy = async (conversationId: string, actor: 'ai' | 'staff') => {
      const { openOrReopenCase } = await import('../case-service');
      await db.transaction((tx) =>
        openOrReopenCase(tx, {
          conversationId,
          escalationReason: actor === 'staff' ? 'staff_initiated' : 'ai_recommended',
          actor: actor === 'staff' ? { kind: 'staff', userId: STAFF } : { kind: 'ai' },
        }),
      );
    };

    it.each([
      ['with words in the form', 'It is me, please call.', ['signed_out', null]],
      ['with the button alone', null, ['signed_out']],
    ])(
      'is the customer’s case when they ask for a person signed in, %s',
      async (_how, details, marks) => {
        const { caseEventText } = await import('@/features/support-desk/lib/desk-format');
        const { conversationId, claim } = await added({ withCase: false });
        await claim();
        expect((await listed(conversationId)).customer.isSender).toBe(false);
        await askForPerson(conversationId, details);

        const detail = await onTheDesk(conversationId);
        expect(vias(detail.messages)).toEqual(marks);
        expect(detail.case.customer).toMatchObject({
          userId: LOCKED_OUT,
          isSender: true,
          email: address(LOCKED_OUT),
          senderEmail: null,
        });
        const opened = detail.events.find((event) => event.eventType === 'case_opened')!;
        expect(
          caseEventText(opened, {
            isSender: detail.case.customer.isSender,
            visitor: detail.conversation.visitor,
          }),
        ).toEqual({ label: 'Case opened', actor: 'Customer' });
        expect((await listed(conversationId)).customer.isSender).toBe(true);
      },
    );

    it.each(['ai', 'staff'] as const)(
      'is the customer’s case when the %s opened it only if they had written signed in',
      async (actor) => {
        const before = await added({ withCase: false });
        await before.claim();
        await openedBy(before.conversationId, actor);
        expect((await onTheDesk(before.conversationId)).case.customer.isSender).toBe(false);
        await before.send(LOCKED_OUT, 'It is me, signed in.');
        expect((await onTheDesk(before.conversationId)).case.customer.isSender).toBe(false);

        const after = await added({ withCase: false });
        await after.claim();
        await after.send(LOCKED_OUT, 'It is me, signed in.');
        expect((await listed(after.conversationId)).customer.isSender).toBe(true);
        await openedBy(after.conversationId, actor);
        expect((await onTheDesk(after.conversationId)).case.customer.isSender).toBe(true);
      },
    );

    it('stays a visitor’s case when the account that added it asks for a person again', async () => {
      const { conversationId, claim } = await added({ withCase: true });
      await claim();
      await db.execute(
        `update public.support_tickets set status = 'resolved', waiting_on = 'none'
          where handoff_session_id = $1::uuid`,
        [conversationId],
      );
      await askForPerson(conversationId, 'Now signed in.');
      const detail = await onTheDesk(conversationId);
      expect(detail.case.customer.isSender).toBe(false);
      expect((await listed(conversationId)).customer.isSender).toBe(false);
    });

    it('stays the account holder’s own in their apps, and for the assistant and the engine', async () => {
      const { claimAssistantTurn, listMessageRows, listOwnedConversations, toMessageView } =
        await import('@/lib/support/conversation/store').then(async (store) => ({
          ...store,
          ...(await import('@/lib/support/conversation/views')),
        }));
      const { readTicket } = await import('../service');
      const { caseSenderSql, engineeringWordsSql } = await import('../case-words');
      const { conversationId, claim } = await added({ withCase: true });
      await claim();

      const rows = await listMessageRows(db, conversationId, { after: 0, limit: 50 });
      expect(vias(rows.map(toMessageView))).toEqual([null]);
      const mine = await listOwnedConversations(db, LOCKED_OUT, { limit: 50, cursor: null });
      expect(mine.find((row) => row.id === conversationId)).toMatchObject({
        last_message_via: null,
      });
      const [ticket] = await db.query<{ id: string; sender: string; words: string }>(
        `select t.id, ${caseSenderSql('t')} as sender, ${engineeringWordsSql('t').message} as words
           from public.support_tickets t where t.handoff_session_id = $1::uuid`,
        [conversationId],
      );
      expect(ticket!.sender).toBe(LOCKED_OUT);
      expect(ticket!.words).toContain(words);
      const { ticket: own } = await readTicket(ticket!.id, LOCKED_OUT);
      expect(own.message).toBe(words);

      const unanswered = await added({ withCase: false });
      await unanswered.claim();
      await db.execute(
        `update public.support_handoff_sessions set ai_turn_token = null, ai_turn_started_at = null, ai_turn_through_seq = null
          where id = $1::uuid`,
        [unanswered.conversationId],
      );
      expect(
        await claimAssistantTurn(db, unanswered.conversationId, { unattended: true }),
      ).not.toBeNull();
    });
  });
});
