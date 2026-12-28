// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type ResendModule = typeof import('@/lib/support/handoff/resend-client');

/**
 * The staff alerts and the outbox against PostgreSQL: what queues one, that it holds no
 * message text, that a refused send waits before the next try, and that one held back while
 * no sender was configured goes out once there is one.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;
const email = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));
vi.mock('@/lib/support/handoff/resend-client', async (importOriginal) => ({
  ...(await importOriginal<ResendModule>()),
  sendSupportEmail: email.send,
}));

const RUN = randomUUID().slice(0, 8);
const CUSTOMER = `alert_live_customer_${RUN}`;
const STAFF = `alert_live_staff_${RUN}`;
const VISITOR = `anon-alert-live-${RUN}`;
const SECRET_WORDS = 'zebra invoice 90210';

async function modules() {
  return {
    store: await import('@/lib/support/conversation/store'),
    cases: await import('@/lib/support/tickets/case-service'),
    dispatch: await import('../dispatch'),
    alert: await import('@/lib/support/tickets/staff-alert'),
  };
}

interface AlertRow {
  id: string;
  event_type: string;
  status: string;
  attempts: number;
  error: string | null;
}

async function alerts(ticketId: string): Promise<AlertRow[]> {
  return db.query<AlertRow>(
    `select id, event_type, status, attempts, error from public.support_notifications
      where ticket_id = $1 and event_type like 'staff\\_c%' order by created_at, id`,
    [ticketId],
  );
}

async function customerSays(
  conversationId: string,
  body: string,
  ownerSessionKey = CUSTOMER,
): Promise<void> {
  const { store, cases } = await modules();
  await db.transaction(async (tx) => {
    const sent = await store.appendCustomerMessage(tx, {
      conversationId,
      ownerSessionKey,
      clientMessageId: `msg-${randomUUID().slice(0, 12)}`,
      body,
    });
    await cases.onCustomerMessage(tx, {
      conversationId,
      messageSeq: sent.message.seq,
      at: new Date(),
    });
  });
}

async function openCase(
  account: string | null = CUSTOMER,
): Promise<{ conversationId: string; ticketId: string }> {
  const { store, cases } = await modules();
  const ownerSessionKey = account ?? VISITOR;
  const { conversationId } = await store.createConversation(db, {
    ownerSessionKey,
    ownerUserId: account,
    clientConversationId: null,
    surface: 'app',
    productSurface: 'web',
    pagePath: '/settings',
  });
  await customerSays(conversationId, SECRET_WORDS, ownerSessionKey);
  const { ticketId } = await db.transaction((tx) =>
    cases.openOrReopenCase(tx, {
      conversationId,
      escalationReason: 'user_requested',
      category: 'billing',
      actor: { kind: 'customer', userId: account },
    }),
  );
  return { conversationId, ticketId };
}

async function staffReplies(
  ticketId: string,
  then: 'awaiting_customer' | 'in_progress' | 'resolved',
): Promise<void> {
  const { cases } = await modules();
  await db.transaction((tx) =>
    cases.replyToCase(tx, {
      ticketId,
      staffUserId: STAFF,
      clientMessageId: `reply-${randomUUID().slice(0, 12)}`,
      body: 'We are looking at it.',
      then,
    }),
  );
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0484.
describe.skipIf(!connectionString)(
  'support staff alerts (live PostgreSQL)',
  { timeout: 60_000 },
  () => {
    beforeAll(async () => {
      db = createDatabaseClient({ provider: 'postgres', connectionString: connectionString! });
      for (const id of [CUSTOMER, STAFF]) {
        await db.query(`insert into public.profiles (id, email) values ($1, $2)`, [
          id,
          `${id}@example.test`,
        ]);
      }
    });

    beforeEach(() => {
      email.send.mockReset();
      email.send.mockResolvedValue({ delivered: true, providerMessageId: 'm-1' });
      vi.stubEnv('RESEND_API_KEY', 'test-sender');
      vi.stubEnv('AGI_SUPPORT_FALLBACK_EMAIL', 'team@example.test');
    });

    afterAll(async () => {
      vi.unstubAllEnvs();
      if (!db) return;
      await db.execute(
        `delete from public.support_tickets where handoff_session_id in (
           select id from public.support_handoff_sessions where owner_session_key = any($1::text[]))`,
        [[CUSTOMER, VISITOR]],
      );
      await db.execute(
        `delete from public.support_handoff_sessions where owner_session_key = any($1::text[])`,
        [[CUSTOMER, VISITOR]],
      );
      await db.execute(`delete from public.profiles where id = any($1::text[])`, [
        [CUSTOMER, STAFF],
      ]);
      await db.dispose();
    });

    it('alerts once per silence when the customer writes to a person, never with their words', async () => {
      const { dispatch } = await modules();
      const { conversationId, ticketId } = await openCase();
      await customerSays(conversationId, 'More detail before anyone looked.');
      expect((await alerts(ticketId)).map((row) => row.event_type)).toEqual(['staff_case_opened']);

      await staffReplies(ticketId, 'awaiting_customer');
      await customerSays(conversationId, SECRET_WORDS);
      await customerSays(conversationId, `${SECRET_WORDS} again`);
      expect((await alerts(ticketId)).map((row) => row.event_type)).toEqual([
        'staff_case_opened',
        'staff_customer_waiting',
      ]);

      // A reply that kept the case with support still leaves the customer's answer to report.
      await staffReplies(ticketId, 'in_progress');
      await customerSays(conversationId, 'Third.');
      const queued = await alerts(ticketId);
      expect(queued).toHaveLength(3);

      await dispatch.dispatchSupportNotifications(db, { ids: queued.map((row) => row.id) });
      const sent = email.send.mock.calls.map(([message]) => JSON.stringify(message));
      expect(sent).toHaveLength(3);
      expect(sent.filter((message) => message.includes('Customer waiting'))).toHaveLength(2);
      for (const message of sent) expect(message).not.toContain('zebra');
    });

    it('never calls a visitor without an account a customer', async () => {
      const { dispatch } = await modules();
      const { conversationId, ticketId } = await openCase(null);
      await staffReplies(ticketId, 'awaiting_customer');
      await customerSays(conversationId, 'Still broken.', VISITOR);
      const queued = await alerts(ticketId);
      expect(queued.map((row) => row.event_type)).toEqual([
        'staff_case_opened',
        'staff_customer_waiting',
      ]);
      await dispatch.dispatchSupportNotifications(db, { ids: queued.map((row) => row.id) });
      expect(email.send).toHaveBeenCalledTimes(2);
      for (const [message] of email.send.mock.calls as [Record<string, string>][]) {
        expect(`${message['subject']} ${message['text']} ${message['html']}`).not.toMatch(
          /customer/i,
        );
      }
    });

    it('alerts when a finished case is reopened by writing and when a person is asked for again', async () => {
      const { cases } = await modules();
      const { conversationId, ticketId } = await openCase();
      await staffReplies(ticketId, 'resolved');
      await customerSays(conversationId, 'It came back.');
      expect((await alerts(ticketId)).at(-1)?.event_type).toBe('staff_customer_waiting');
      expect(await alerts(ticketId)).toHaveLength(2);

      await staffReplies(ticketId, 'awaiting_customer');
      await db.transaction((tx) =>
        cases.openOrReopenCase(tx, {
          conversationId,
          escalationReason: 'user_requested',
          actor: { kind: 'customer', userId: CUSTOMER },
        }),
      );
      expect(await alerts(ticketId)).toHaveLength(3);
    });

    it('spends one attempt per pass on a refused send, and tries again only after a wait', async () => {
      const { dispatch } = await modules();
      const { ticketId } = await openCase();
      const [alert] = await alerts(ticketId);
      email.send.mockResolvedValue({ delivered: false, reason: 'rejected', detail: '500 down' });

      const ids = [alert!.id];
      await dispatch.dispatchSupportNotifications(db, { ids, limit: 10 });
      await dispatch.dispatchSupportNotifications(db, { ids, limit: 10 });
      expect(email.send).toHaveBeenCalledTimes(1);
      expect((await alerts(ticketId))[0]).toMatchObject({ status: 'failed', attempts: 1 });

      // updated_at is kept by a trigger, so the wait is passed by turning that off here.
      await db.transaction(async (tx) => {
        await tx.query(`set local session_replication_role = replica`);
        await tx.query(
          `update public.support_notifications set updated_at = now() - interval '2 minutes' where id = $1`,
          [alert!.id],
        );
      });
      email.send.mockResolvedValue({ delivered: true, providerMessageId: 'm-2' });
      await dispatch.dispatchSupportNotifications(db, { ids });
      expect((await alerts(ticketId))[0]).toMatchObject({ status: 'sent', attempts: 2 });
    });

    it('sends what was held back once a sender exists, but not a week later or for a finished case', async () => {
      const { dispatch } = await modules();
      vi.stubEnv('RESEND_API_KEY', '');
      const fresh = await openCase();
      const old = await openCase();
      const finished = await openCase();
      const ids = (
        await Promise.all([fresh, old, finished].map(({ ticketId }) => alerts(ticketId)))
      ).map((rows) => rows[0]!.id);
      await dispatch.dispatchSupportNotifications(db, { ids });
      expect((await alerts(fresh.ticketId))[0]).toMatchObject({
        status: 'blocked',
        error: 'email_not_configured',
      });
      expect(email.send).not.toHaveBeenCalled();
      await db.execute(
        `update public.support_notifications set created_at = now() - interval '8 days' where id = $1`,
        [ids[1]],
      );
      await db.execute(`update public.support_tickets set status = 'closed' where id = $1`, [
        finished.ticketId,
      ]);

      vi.stubEnv('RESEND_API_KEY', 'test-sender');
      await dispatch.dispatchSupportNotifications(db, { ids });
      expect((await alerts(fresh.ticketId))[0]?.status).toBe('sent');
      expect((await alerts(old.ticketId))[0]?.status).toBe('blocked');
      expect((await alerts(finished.ticketId))[0]).toMatchObject({
        status: 'suppressed',
        error: 'case_finished',
      });
      expect(email.send).toHaveBeenCalledTimes(1);
    });

    it('drops a late alert once support answered or handed the case back, and sends it if the wait starts again', async () => {
      const { cases, dispatch } = await modules();
      vi.stubEnv('RESEND_API_KEY', '');
      const answered = await openCase();
      const handedBack = await openCase();
      const waiting = await openCase();
      const ids = (
        await Promise.all([answered, handedBack, waiting].map(({ ticketId }) => alerts(ticketId)))
      ).map((rows) => rows[0]!.id);
      await dispatch.dispatchSupportNotifications(db, { ids });

      await staffReplies(answered.ticketId, 'awaiting_customer');
      const version = async (ticketId: string) =>
        (
          await db.query<{ version: number }>(
            'select version from public.support_tickets where id = $1',
            [ticketId],
          )
        )[0]!.version;
      const takeOver = async (ticketId: string) => {
        const expectedVersion = await version(ticketId);
        await db.transaction((tx) =>
          cases.takeOverCase(tx, { ticketId, staffUserId: STAFF, expectedVersion }),
        );
      };
      const giveBack = async (ticketId: string) => {
        const expectedVersion = await version(ticketId);
        await db.transaction((tx) =>
          cases.returnCaseToAssistant(tx, { ticketId, staffUserId: STAFF, expectedVersion }),
        );
      };
      await takeOver(handedBack.ticketId);
      await customerSays(handedBack.conversationId, 'Are you there?');
      await giveBack(handedBack.ticketId);
      const [, late] = await alerts(handedBack.ticketId);
      expect(late).toMatchObject({ event_type: 'staff_customer_waiting', status: 'pending' });

      vi.stubEnv('RESEND_API_KEY', 'test-sender');
      await dispatch.dispatchSupportNotifications(db, { ids: [...ids, late!.id] });
      const dropped = { status: 'suppressed', error: 'not_waiting_for_support' };
      expect((await alerts(answered.ticketId))[0]).toMatchObject(dropped);
      expect(await alerts(handedBack.ticketId)).toMatchObject([dropped, dropped]);
      expect((await alerts(waiting.ticketId))[0]?.status).toBe('sent');
      expect(email.send).toHaveBeenCalledTimes(1);

      await takeOver(handedBack.ticketId);
      await customerSays(handedBack.conversationId, 'Hello again?');
      await dispatch.dispatchSupportNotifications(db, { ids: [late!.id] });
      expect((await alerts(handedBack.ticketId))[1]).toMatchObject({ status: 'sent', error: null });
      expect(email.send).toHaveBeenCalledTimes(2);
    });

    it('says the team was alerted only when the email was accepted', async () => {
      const { alert } = await modules();
      const { ticketId } = await openCase();
      email.send.mockResolvedValueOnce({ delivered: false, reason: 'network', detail: 'reset' });
      await expect(alert.alertStaffOfCase(db, ticketId)).resolves.toBe(false);

      const second = await openCase();
      await expect(alert.alertStaffOfCase(db, second.ticketId)).resolves.toBe(true);
      // A double submit finds the alert already sent and sends nothing new.
      await expect(alert.alertStaffOfCase(db, second.ticketId)).resolves.toBe(true);
      expect(email.send).toHaveBeenCalledTimes(2);
    });
  },
);
