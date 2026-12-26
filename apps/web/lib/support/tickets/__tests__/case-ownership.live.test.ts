// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { RECOVERY_TICKET_SUBJECT } from '@agiworkforce/cloud-contracts/support';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type ApiAuthModule = typeof import('@/lib/api-auth');
type RateLimitModule = typeof import('@/lib/rate-limit');
type InvoiceModule = typeof import('@/lib/services/billing-invoice-service');
type AuditModule = typeof import('@/lib/security-audit');

/**
 * Who may follow a case, against PostgreSQL. A recovery request is about an account and is
 * filed by somebody who cannot sign in to it, so whoever is signed in there (perhaps the
 * person who took it over) must not list, read, answer, close or export it. The cases the
 * account filed while signed in keep working on the same paths.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: async () => ({ userId: ACCOUNT, email: `${ACCOUNT}@example.test` }),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: async () => null,
}));
vi.mock('@/lib/services/billing-invoice-service', async (importOriginal) => ({
  ...(await importOriginal<InvoiceModule>()),
  readUserBillingInvoicePage: async () => ({
    invoices: [],
    available: true,
    hasMore: false,
    truncatedLineItems: [],
  }),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<AuditModule>()),
  recordAuditEvent: async () => undefined,
}));

const RUN = randomUUID().slice(0, 8);
const ACCOUNT = `ownership_live_account_${RUN}`;
const STAFF = `ownership_live_staff_${RUN}`;
const CONTACT = `locked-out-${RUN}@example.test`;
const OWN_SUBJECT = `Export never arrives ${RUN}`;
const STAFF_REPLY = 'Please send proof of identity to this conversation.';

let recoveryTicketId: string;
let recoveryConversationId: string;

async function ticket(id: string): Promise<{ status: string; access_epoch: number }> {
  const [row] = await db.query<{ status: string; access_epoch: number }>(
    `select t.status, s.access_epoch from public.support_tickets t
       join public.support_handoff_sessions s on s.id = t.handoff_session_id
      where t.id = $1`,
    [id],
  );
  return row!;
}

async function staffReply(ticketId: string, body: string): Promise<void> {
  const { replyToCase } = await import('../case-service');
  await db.transaction((tx) =>
    replyToCase(tx, {
      ticketId,
      staffUserId: STAFF,
      clientMessageId: `reply-${randomUUID().slice(0, 12)}`,
      body,
      then: 'awaiting_customer',
    }),
  );
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0484.
describe.skipIf(!connectionString)(
  'whose case it is (live PostgreSQL)',
  { timeout: 60_000 },
  () => {
    beforeAll(async () => {
      vi.stubEnv('CSRF_SECRET', 'ownership-live-test-secret-of-32-bytes');
      db = createDatabaseClient({ provider: 'postgres', connectionString: connectionString! });
      await db.query(
        `insert into public.profiles (id, email) select id, id || '@example.test' from unnest($1::text[]) id`,
        [[ACCOUNT, STAFF]],
      );
      const { submitAccountRecoveryRequest } = await import('../recovery');
      await submitAccountRecoveryRequest({
        accountEmail: `${ACCOUNT}@example.test`,
        contactEmail: CONTACT,
        lost: 'password',
        details: 'Somebody changed my password.',
        request: new Request('https://support.invalid/'),
      });
      const [row] = await db.query<{ id: string; handoff_session_id: string }>(
        `select id, handoff_session_id from public.support_tickets
          where user_id = $1 and escalation_reason = 'recovery'`,
        [ACCOUNT],
      );
      recoveryTicketId = row!.id;
      recoveryConversationId = row!.handoff_session_id;
      await staffReply(recoveryTicketId, STAFF_REPLY);
    });

    afterAll(async () => {
      vi.unstubAllEnvs();
      if (!db) return;
      await db.execute(
        `with cases as (
           delete from public.support_tickets where user_id = $1 returning handoff_session_id)
         select count(*) from cases`,
        [ACCOUNT],
      );
      await db.execute(
        `delete from public.support_handoff_sessions where owner_session_key = $1 or id = $2`,
        [ACCOUNT, recoveryConversationId],
      );
      await db.execute(`delete from public.profiles where id = any($1::text[])`, [
        [ACCOUNT, STAFF],
      ]);
      await db.dispose();
    });

    it('never shows, answers or closes a recovery request for whoever is signed in to the account', async () => {
      const service = await import('../service');
      const before = await ticket(recoveryTicketId);

      expect((await service.listTicketsPage(ACCOUNT)).tickets).toEqual([]);
      await expect(service.findLatestTicket(ACCOUNT, RECOVERY_TICKET_SUBJECT)).resolves.toBeNull();
      await expect(service.readTicket(recoveryTicketId, ACCOUNT)).rejects.toBeInstanceOf(
        service.TicketNotFoundError,
      );
      await expect(
        service.replyToTicket({
          ticketId: recoveryTicketId,
          userId: ACCOUNT,
          message: 'It was me, close this.',
        }),
      ).rejects.toBeInstanceOf(service.TicketNotFoundError);
      await expect(service.closeTicket(recoveryTicketId, ACCOUNT)).rejects.toBeInstanceOf(
        service.TicketNotFoundError,
      );
      // Closing would also have ended the requester's emailed link.
      expect(await ticket(recoveryTicketId)).toEqual(before);
    });

    it('leaves the requester their emailed link to it', async () => {
      const { mintConversationAccessToken, ownerKeyFromAccessToken } =
        await import('@/lib/support/conversation/access-token');
      const { getOwnedConversation, listMessageRows } =
        await import('@/lib/support/conversation/store');
      const token = await mintConversationAccessToken(db, recoveryConversationId);
      const owner = await ownerKeyFromAccessToken(db, recoveryConversationId, token);
      expect(owner).toMatch(/^recovery:/);
      expect((await getOwnedConversation(db, owner!, recoveryConversationId))?.id).toBe(
        recoveryConversationId,
      );
      expect(await getOwnedConversation(db, ACCOUNT, recoveryConversationId)).toBeNull();
      const rows = await listMessageRows(db, recoveryConversationId, { after: 0, limit: 50 });
      expect(rows.map((row) => row.body)).toContain(STAFF_REPLY);
    });

    it('lets the account list, read, answer, export and close the case it filed while signed in', async () => {
      const service = await import('../service');
      const filed = await service.fileTicket({
        userId: ACCOUNT,
        name: 'Casey',
        email: `${ACCOUNT}@example.test`,
        subject: OWN_SUBJECT,
        message: 'No email came.',
      });
      await staffReply(filed.id, 'It is on its way.');

      const { tickets } = await service.listTicketsPage(ACCOUNT);
      expect(tickets.map((item) => item.id)).toEqual([filed.id]);
      expect((await service.findLatestTicket(ACCOUNT, OWN_SUBJECT))?.id).toBe(filed.id);
      expect((await service.readTicket(filed.id, ACCOUNT)).replies).toMatchObject([
        { message: 'It is on its way.', isStaff: true },
      ]);
      const answered = await service.replyToTicket({
        ticketId: filed.id,
        userId: ACCOUNT,
        message: 'Thank you, it arrived.',
      });
      expect(answered.replies).toHaveLength(2);

      const { GET } = await import('@/app/api/user/export/route');
      const response = await GET(new NextRequest('https://agiworkforce.com/api/user/export'));
      const { data } = (await response.json()) as {
        data: { support_tickets: { id: string }[]; support_ticket_replies: unknown[] };
      };
      expect(data.support_tickets.map((item) => item.id)).toEqual([filed.id]);

      expect((await service.closeTicket(filed.id, ACCOUNT)).status).toBe('closed');
    });

    it('exports only the replies on the account’s own cases', async () => {
      await db.query(
        `insert into public.support_ticket_replies (ticket_id, user_id, message, is_staff)
         select t.id, $2, 'legacy ' || coalesce(s.owner_user_id, 'signed out'), true
           from public.support_tickets t
           join public.support_handoff_sessions s on s.id = t.handoff_session_id
          where t.user_id = $1`,
        [ACCOUNT, STAFF],
      );
      const { GET } = await import('@/app/api/user/export/route');
      const response = await GET(new NextRequest('https://agiworkforce.com/api/user/export'));
      const { data } = (await response.json()) as {
        data: { support_ticket_replies: { message: string }[] };
      };
      expect(data.support_ticket_replies.map((reply) => reply.message)).toEqual([
        `legacy ${ACCOUNT}`,
      ]);
    });
  },
);
