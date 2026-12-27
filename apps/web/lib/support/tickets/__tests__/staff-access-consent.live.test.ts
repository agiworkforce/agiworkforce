// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

type NeonDbModule = typeof import('@/lib/server/neon-db');

/**
 * Which support tickets are a workspace member's consent to staff access, against PostgreSQL,
 * when the access is asked for and again when a second operator approves it.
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
const ORG = randomUUID();
const MEMBER = `consent_live_member_${RUN}`;
const OWNER = `consent_live_owner_${RUN}`;
const OPERATOR = `consent_live_operator_${RUN}`;
const APPROVER = `consent_live_approver_${RUN}`;
const PEOPLE = [MEMBER, OWNER, OPERATOR, APPROVER];
const address = (id: string) => `${id}@example.test`;
const REFUSED = /signed in, gave that consent/;
const LOCKED = /lock timeout/;

const access = () => import('@/lib/server/support-access-service');
const conversations = () => import('@/lib/support/conversation/service');

/** Runs `work` in a transaction that is undone, because the trail of requests is append-only. */
async function undone(work: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  const undo = new Error('undo');
  await expect(
    db.transaction(async (tx) => {
      const nested: DatabaseAdapter = Object.assign(Object.create(tx) as DatabaseAdapter, {
        query: tx.query.bind(tx),
        execute: tx.execute.bind(tx),
        transaction: (run: (inner: DatabaseAdapter) => Promise<unknown>) => run(tx),
      });
      await work(nested);
      throw undo;
    }),
  ).rejects.toBe(undo);
}

async function counts(ticketRef: string): Promise<boolean> {
  const { requestSupportAccess, SupportAccessRequestError } = await access();
  let accepted = false;
  await undone(async (tx) => {
    try {
      await requestSupportAccess({
        db: tx,
        organizationId: ORG,
        requestedByUserId: OPERATOR,
        reason: 'The member asked us to look at a failed import in this workspace.',
        ticketRef,
        purpose: 'customer_consent',
        scopes: ['background_jobs'],
      });
      accepted = true;
    } catch (error) {
      expect(error).toBeInstanceOf(SupportAccessRequestError);
      expect((error as Error).message).toMatch(REFUSED);
    }
  });
  return accepted;
}

/** A request as it is stored, whatever rule was in force when it was asked for. */
async function storedRequest(
  tx: DatabaseAdapter,
  ticketRef: string,
  purpose = 'customer_consent',
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.support_access_grants
       (organization_id, requested_by_user_id, reason, ticket_ref, scopes, purpose)
     values ($1::uuid, $2, 'The member asked us to look at a failed import.', $3,
             '{background_jobs}', $4)
     returning id`,
    [ORG, OPERATOR, ticketRef, purpose],
  );
  return row!.id;
}

async function approvalOf(tx: DatabaseAdapter, grantId: string) {
  const { approveSupportAccess } = await access();
  return approveSupportAccess({ db: tx, grantId, actorUserId: APPROVER });
}

async function expectApprovalRefused(ticketRef: string): Promise<void> {
  await undone(async (tx) => {
    const grantId = await storedRequest(tx, ticketRef);
    await expect(approvalOf(tx, grantId)).rejects.toThrow(REFUSED);
    const [grant] = await tx.query<{ status: string }>(
      'select status from public.support_access_grants where id = $1::uuid',
      [grantId],
    );
    expect(grant!.status).toBe('pending');
    const events = await tx.query(
      `select 1 from public.support_access_events where grant_id = $1::uuid`,
      [grantId],
    );
    expect(events).toEqual([]);
  });
}

async function file(productSurface: 'web' | 'ios' | 'cli' = 'web') {
  const { fileTicket } = await import('../service');
  return fileTicket({
    userId: MEMBER,
    name: 'Casey',
    email: address(MEMBER),
    subject: `Consent ${randomUUID()}`,
    message: 'You may look at our workspace.',
    productSurface,
  });
}

async function startConversation(sessionKey: string, userId: string | null): Promise<string> {
  const { createConversation } = await import('@/lib/support/conversation/store');
  const { conversationId } = await createConversation(db, {
    ownerSessionKey: sessionKey,
    ownerUserId: userId,
    clientConversationId: randomUUID(),
    surface: 'app',
    productSurface: 'web',
    pagePath: null,
  });
  return conversationId;
}

async function say(conversationId: string, sessionKey: string, viaAccessLink = false) {
  const { sendCustomerMessage } = await conversations();
  await sendCustomerMessage({
    conversationId,
    ownerSessionKey: sessionKey,
    clientMessageId: randomUUID(),
    body: 'You may look at our workspace.',
    viaAccessLink,
  });
}

async function askForPerson(conversationId: string, sessionKey: string, userId: string | null) {
  const { escalateConversation } = await conversations();
  await escalateConversation({
    conversationId,
    ownerSessionKey: sessionKey,
    userId,
    reason: 'user_requested',
    details: null,
    contactEmail: userId ? null : address(MEMBER),
    category: null,
    diagnostics: null,
  });
  return ticketOf(conversationId);
}

async function takeOver(conversationId: string): Promise<string> {
  const { openOrReopenCase } = await import('../case-service');
  await db.transaction((tx) =>
    openOrReopenCase(tx, {
      conversationId,
      escalationReason: 'staff_initiated',
      actor: { kind: 'staff', userId: OPERATOR },
    }),
  );
  return ticketOf(conversationId);
}

async function ticketOf(conversationId: string): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    'select id from public.support_tickets where handoff_session_id = $1::uuid',
    [conversationId],
  );
  return row!.id;
}

async function recoveryTicket(): Promise<string> {
  const { submitAccountRecoveryRequest } = await import('../recovery');
  await submitAccountRecoveryRequest({
    accountEmail: address(MEMBER),
    contactEmail: `stranger-${RUN}@example.test`,
    lost: 'factor',
    details: 'You may look at our workspace.',
    request: new Request('https://support.invalid/'),
  });
  const [row] = await db.query<{ id: string }>(
    `select id from public.support_tickets where user_id = $1 and escalation_reason = 'recovery'`,
    [MEMBER],
  );
  return row!.id;
}

async function joinWorkspace(): Promise<void> {
  await db.execute(
    `insert into public.organization_members (organization_id, user_id, role)
       values ($1::uuid, $2, 'member') on conflict do nothing`,
    [ORG, MEMBER],
  );
}

const leaveWorkspace = () =>
  db.execute(
    'delete from public.organization_members where organization_id = $1::uuid and user_id = $2',
    [ORG, MEMBER],
  );

const setStatus = (status: string) =>
  db.execute('update public.profiles set account_status = $2 where id = $1', [MEMBER, status]);

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0509.
describe.skipIf(!connectionString)(
  'consent to staff access (live PostgreSQL)',
  { timeout: 60_000 },
  () => {
    beforeAll(async () => {
      vi.stubEnv('CSRF_SECRET', 'staff-access-consent-live-32-bytes-ok');
      db = createDatabaseClient({ provider: 'postgres', connectionString: connectionString! });
      await db.query(
        `insert into public.profiles (id, email, display_name, account_status)
           select id, id || '@example.test', id, 'active' from unnest($1::text[]) id`,
        [PEOPLE],
      );
      await db.transaction(async (tx) => {
        await tx.query(
          `insert into public.organizations (id, name, slug, licensed_seats)
             values ($1::uuid, 'Consent live test', $2, 5)`,
          [ORG, `consent-${RUN}`],
        );
        await tx.query(
          `insert into public.organization_members (organization_id, user_id, role)
             values ($1::uuid, $2, 'owner')`,
          [ORG, OWNER],
        );
      });
      await joinWorkspace();
    });

    afterAll(async () => {
      vi.unstubAllEnvs();
      if (!db) return;
      await db.execute('delete from public.feedback where user_id = $1', [MEMBER]);
      const cases = await db.query<{ handoff_session_id: string }>(
        'delete from public.support_tickets where user_id = $1 returning handoff_session_id',
        [MEMBER],
      );
      await db.execute('delete from public.support_handoff_sessions where id = any($1::uuid[])', [
        cases.map((row) => row.handoff_session_id),
      ]);
      await db.execute('delete from public.organizations where id = $1::uuid', [ORG]);
      await db.execute('delete from public.profiles where id = any($1::text[])', [PEOPLE]);
      await db.dispose();
    });

    it.each(['web', 'ios', 'cli'] as const)(
      'a ticket filed signed in from %s counts, asked for and approved',
      async (surface) => {
        const ticket = await file(surface);
        expect(await counts(ticket.id)).toBe(true);
        await undone(async (tx) => {
          const grant = await approvalOf(tx, await storedRequest(tx, ticket.id));
          expect(grant.status).toBe('approved');
        });
      },
    );

    it('a signed-in report from the command line that staff made a case counts', async () => {
      const { openTicketFromFeedback } = await import('@/features/admin/services/founder-feedback');
      const [report] = await db.query<{ id: string }>(
        `insert into public.feedback (user_id, subject, message, metadata)
           values ($1, 'Bug', 'You may look at our workspace.', '{"source":"cli"}') returning id`,
        [MEMBER],
      );
      const { ticketId } = await openTicketFromFeedback(report!.id, OPERATOR);
      expect(await counts(ticketId)).toBe(true);
    });

    it('a messenger conversation of the signed-in member counts', async () => {
      const conversationId = await startConversation(MEMBER, MEMBER);
      await say(conversationId, MEMBER);
      expect(await counts(await askForPerson(conversationId, MEMBER, MEMBER))).toBe(true);
    });

    it('the member’s ticket still counts after a signed-out reply reopened it', async () => {
      const { closeTicket } = await import('../service');
      const ticket = await file();
      await closeTicket(ticket.id, MEMBER);
      await say(ticket.handoffSessionId!, MEMBER, true);
      const [row] = await db.query<{ reopened_count: number }>(
        'select reopened_count from public.support_tickets where id = $1::uuid',
        [ticket.id],
      );
      expect(row!.reopened_count).toBe(1);
      expect(await counts(ticket.id)).toBe(true);
    });

    it('words written signed out count only once the member writes after adding them', async () => {
      const { claimAnonymousConversation } = await import('@/lib/support/conversation/store');
      const visitor = `anon_${randomUUID()}`;
      const conversationId = await startConversation(visitor, null);
      await say(conversationId, visitor);
      const ticketId = await askForPerson(conversationId, visitor, null);
      expect(await counts(ticketId)).toBe(false);

      expect(
        await claimAnonymousConversation(db, {
          conversationId,
          anonymousSessionKey: visitor,
          userId: MEMBER,
        }),
      ).toBe('claimed');
      expect(await counts(ticketId)).toBe(false);
      await expectApprovalRefused(ticketId);

      await say(conversationId, MEMBER, true);
      expect(await counts(ticketId)).toBe(false);
      await say(conversationId, MEMBER);
      expect(await counts(ticketId)).toBe(true);
    });

    it('a case an operator made without a word of the member does not count', async () => {
      const conversationId = await startConversation(MEMBER, MEMBER);
      const ticketId = await takeOver(conversationId);
      expect(await counts(ticketId)).toBe(false);
      await expectApprovalRefused(ticketId);
      await say(conversationId, MEMBER);
      expect(await counts(ticketId)).toBe(true);
    });

    it('a request stored on a recovery ticket is not approved', async () => {
      const ticketId = await recoveryTicket();
      expect(await counts(ticketId)).toBe(false);
      await expectApprovalRefused(ticketId);
    });

    it('a request is not approved once the member has left', async () => {
      const ticket = await file();
      onTestFinished(joinWorkspace);
      await leaveWorkspace();
      expect(await counts(ticket.id)).toBe(false);
      await expectApprovalRefused(ticket.id);
    });

    it.each(['suspended', 'banned', 'locked'])(
      'a ticket of an account that is %s now does not count',
      async (status) => {
        const ticket = await file();
        onTestFinished(async () => {
          await setStatus('active');
        });
        await setStatus(status);
        expect(await counts(ticket.id)).toBe(false);
        await expectApprovalRefused(ticket.id);
        await setStatus('active');
        expect(await counts(ticket.id)).toBe(true);
      },
    );

    it('approval of another purpose needs no ticket of a member', async () => {
      await undone(async (tx) => {
        const grant = await approvalOf(tx, await storedRequest(tx, 'SUP-4821', 'support'));
        expect(grant.status).toBe('approved');
      });
    });

    it('nobody leaves, is suspended or loses the ticket while the approval is written', async () => {
      const ticket = await file();
      const rival = (sql: string, params: unknown[]) =>
        db.transaction(async (other) => {
          await other.execute(`set local lock_timeout = '200ms'`);
          await other.execute(sql, params);
          throw new Error('nothing held the row');
        });
      await undone(async (tx) => {
        await approvalOf(tx, await storedRequest(tx, ticket.id));
        await expect(
          rival(
            'delete from public.organization_members where organization_id = $1::uuid and user_id = $2',
            [ORG, MEMBER],
          ),
        ).rejects.toThrow(LOCKED);
        await expect(
          rival(`update public.profiles set account_status = 'suspended' where id = $1`, [MEMBER]),
        ).rejects.toThrow(LOCKED);
        await expect(
          rival('delete from public.support_tickets where id = $1::uuid', [ticket.id]),
        ).rejects.toThrow(LOCKED);
      });
    });
  },
);
