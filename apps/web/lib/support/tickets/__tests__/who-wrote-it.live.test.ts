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

  it('only a ticket a member filed signed in is their consent to staff access', async () => {
    const { fileTicket } = await import('../service');
    const { requestSupportAccess } = await import('@/lib/server/support-access-service');
    const recovery = await deskRow(LOCKED_OUT);
    const filed = await fileTicket({
      userId: LOCKED_OUT,
      name: 'Casey',
      email: address(LOCKED_OUT),
      subject: `Consent ${RUN}`,
      message: 'You may look at our workspace.',
    });
    onTestFinished(async () => {
      await db.execute(`delete from public.support_tickets where id = $1`, [filed.id]);
    });
    const undo = new Error('undo');
    // The trail of access requests is append-only, so nothing here is committed.
    await expect(
      db.transaction(async (tx) => {
        const organizationId = randomUUID();
        await tx.query(
          `insert into public.organizations (id, name, slug, licensed_seats)
             values ($1::uuid, 'Consent live test', $2, 1)`,
          [organizationId, `consent-${RUN}`],
        );
        await tx.query(
          `insert into public.organization_members (organization_id, user_id, role)
             values ($1::uuid, $2, 'member')`,
          [organizationId, LOCKED_OUT],
        );
        const nested: DatabaseAdapter = Object.assign(Object.create(tx) as DatabaseAdapter, {
          query: tx.query.bind(tx),
          execute: tx.execute.bind(tx),
          transaction: (run: (inner: DatabaseAdapter) => Promise<unknown>) => run(tx),
        });
        const consentIn = (ticketRef: string) =>
          requestSupportAccess({
            db: nested,
            organizationId,
            requestedByUserId: STAFF,
            reason: 'The member asked us to look at a failed import in this workspace.',
            ticketRef,
            purpose: 'customer_consent',
            scopes: ['background_jobs'],
          });
        await expect(consentIn(recovery.ticketId)).rejects.toThrow(/gave that consent/);
        await expect(consentIn(filed.id)).resolves.toMatchObject({ ticketRef: filed.id });
        throw undo;
      }),
    ).rejects.toBe(undo);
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
});
