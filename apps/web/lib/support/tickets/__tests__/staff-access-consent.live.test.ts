// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { WorkspaceSupportAccessEntry } from '@agiworkforce/cloud-contracts';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';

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
const ADMIN = `consent_live_admin_${RUN}`;
const SUSPENDED_ADMIN = `consent_live_suspended_${RUN}`;
const OTHER_ORG = randomUUID();
const OTHER_OWNER = `consent_live_other_${RUN}`;
const OPERATOR = `consent_live_operator_${RUN}`;
const APPROVER = `consent_live_approver_${RUN}`;
const PEOPLE = [MEMBER, OWNER, ADMIN, SUSPENDED_ADMIN, OTHER_OWNER, OPERATOR, APPROVER];
const address = (id: string) => `${id}@example.test`;
/** The sentence that says which condition of a consent a case fails. */
const REFUSED = {
  unknown: /^No support case has this reference/,
  words: /^Nothing in this support case counts as consent/,
  member: /is not an active member of this workspace with an open account now/,
} as const;
type Refused = keyof typeof REFUSED;
const DENY_IT = /does not count now.*Deny this request\.$/;
const LOCKED = /lock timeout/;

const access = () => import('@/lib/server/support-access-service');

/** What one person reads of a workspace's trail on their own connection, page by page. */
async function trailReadBy(
  tx: DatabaseAdapter,
  userId: string,
  { organizationId = ORG, pageSize = 20 } = {},
) {
  const { listWorkspaceSupportAccess } = await access();
  const reader = createClaimedUserScopedDb(
    { transaction: (run) => run(tx) },
    { userId, organizationId },
  );
  const pages: WorkspaceSupportAccessEntry[][] = [];
  let cursor: string | null = null;
  try {
    do {
      const page = await listWorkspaceSupportAccess(reader, organizationId, cursor, pageSize);
      pages.push(page.entries);
      cursor = page.nextCursor;
    } while (cursor);
  } finally {
    await tx.execute('reset role');
  }
  return pages;
}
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

/** What a request on a member's consent is refused for, or null when it is accepted. */
async function refusalOf(ticketRef: string): Promise<Refused | null> {
  const { requestSupportAccess, SupportAccessRequestError } = await access();
  let refused: Refused | null = null;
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
    } catch (error) {
      expect(error).toBeInstanceOf(SupportAccessRequestError);
      const { message } = error as Error;
      refused = (Object.keys(REFUSED) as Refused[]).find((why) => REFUSED[why].test(message))!;
      expect(refused, message).toBeDefined();
    }
  });
  return refused;
}

const counts = async (ticketRef: string) => (await refusalOf(ticketRef)) === null;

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
    await expect(approvalOf(tx, grantId)).rejects.toThrow(DENY_IT);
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

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0510.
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
             values ($1::uuid, 'Consent live test', $2, 5), ($3::uuid, 'Another', $4, 5)`,
          [ORG, `consent-${RUN}`, OTHER_ORG, `consent-other-${RUN}`],
        );
        await tx.query(
          `insert into public.organization_members (organization_id, user_id, role, status)
             values ($1::uuid, $2, 'owner', 'active'), ($1::uuid, $3, 'admin', 'active'),
                    ($4::uuid, $5, 'owner', 'active'), ($1::uuid, $6, 'admin', 'suspended')`,
          [ORG, OWNER, ADMIN, OTHER_ORG, OTHER_OWNER, SUSPENDED_ADMIN],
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
      await db.execute('delete from public.organizations where id = any($1::uuid[])', [
        [ORG, OTHER_ORG],
      ]);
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
      expect(await refusalOf(ticketId)).toBe('words');

      expect(
        await claimAnonymousConversation(db, {
          conversationId,
          anonymousSessionKey: visitor,
          userId: MEMBER,
        }),
      ).toBe('claimed');
      expect(await refusalOf(ticketId)).toBe('words');
      await expectApprovalRefused(ticketId);

      await say(conversationId, MEMBER, true);
      expect(await refusalOf(ticketId)).toBe('words');
      await say(conversationId, MEMBER);
      expect(await counts(ticketId)).toBe(true);
    });

    it('a case an operator made without a word of the member does not count', async () => {
      const conversationId = await startConversation(MEMBER, MEMBER);
      const ticketId = await takeOver(conversationId);
      expect(await refusalOf(ticketId)).toBe('words');
      await expectApprovalRefused(ticketId);
      await say(conversationId, MEMBER);
      expect(await counts(ticketId)).toBe(true);
    });

    it('a request stored on a recovery ticket is not approved', async () => {
      const ticketId = await recoveryTicket();
      expect(await refusalOf(ticketId)).toBe('words');
      await expectApprovalRefused(ticketId);
    });

    it('a request is not approved once the member has left', async () => {
      const ticket = await file();
      onTestFinished(joinWorkspace);
      await leaveWorkspace();
      expect(await refusalOf(ticket.id)).toBe('member');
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
        expect(await refusalOf(ticket.id)).toBe('member');
        await expectApprovalRefused(ticket.id);
        await setStatus('active');
        expect(await counts(ticket.id)).toBe(true);
      },
    );

    it('the reference the desk shows stands for the id of its case, under the same rule', async () => {
      const { requestSupportAccess } = await access();
      const referenceOf = async (ticketId: string) => {
        const [row] = await db.query<{ reference_id: string }>(
          `select session.reference_id from public.support_handoff_sessions session
             join public.support_tickets ticket on ticket.handoff_session_id = session.id
            where ticket.id = $1::uuid`,
          [ticketId],
        );
        return row!.reference_id;
      };
      const ticket = await file();
      const reference = await referenceOf(ticket.id);
      expect(await counts(` ${reference.toLowerCase()} `)).toBe(true);
      expect(await refusalOf('AGI-20200101-00000000')).toBe('unknown');
      expect(await refusalOf(randomUUID())).toBe('unknown');
      expect(await refusalOf('SUP-4821')).toBe('unknown');
      expect(await refusalOf(await referenceOf(await recoveryTicket()))).toBe('words');

      await undone(async (tx) => {
        for (const purpose of ['customer_consent', 'support'] as const) {
          const grant = await requestSupportAccess({
            db: tx,
            organizationId: ORG,
            requestedByUserId: OPERATOR,
            reason: 'The member asked us to look at a failed import in this workspace.',
            ticketRef: reference,
            purpose,
            scopes: ['background_jobs'],
          });
          expect(grant.ticketRef).toBe(ticket.id);
          expect((await approvalOf(tx, grant.id)).status).toBe('approved');
        }
      });
    });

    it('the owners and admins of the workspace read every step, and nobody else does', async () => {
      const service = await access();
      const ticket = await file();
      const reason = 'The member asked us to look at a failed import in this workspace.';
      await undone(async (tx) => {
        const ask = (purpose: 'customer_consent' | 'support') =>
          service.requestSupportAccess({
            db: tx,
            organizationId: ORG,
            requestedByUserId: OPERATOR,
            reason,
            ticketRef: ticket.id,
            purpose,
            scopes: ['background_jobs', 'conversations'],
          });
        const asked = await ask('customer_consent');
        const grant = await approvalOf(tx, asked.id);
        await service.recordSupportDataAccess({
          db: tx,
          grant,
          actorUserId: OPERATOR,
          resourceType: 'background_job',
          rowCount: 3,
        });
        await expect(
          service.assertSupportAccess({
            db: tx,
            organizationId: ORG,
            actorUserId: OPERATOR,
            scope: 'files',
          }),
        ).rejects.toThrow(/refused/);
        await service.revokeSupportAccess({ db: tx, grantId: grant.id, actorUserId: APPROVER });
        const denied = await ask('support');
        await service.denySupportAccess({ db: tx, grantId: denied.id, actorUserId: APPROVER });
        const withdrawn = await ask('support');
        await service.revokeSupportAccess({ db: tx, grantId: withdrawn.id, actorUserId: OPERATOR });

        const steps = [
          'withdrawn',
          'requested',
          'denied',
          'requested',
          'revoked',
          'refused',
          'accessed',
          'approved',
          'requested',
        ];
        const pages = await trailReadBy(tx, OWNER, { pageSize: 4 });
        expect(pages.map((page) => page.length)).toEqual([4, 4, 1]);
        const trail = pages.flat();
        expect(trail.map((entry) => entry.step)).toEqual(steps);
        expect(trail.at(-1)).toMatchObject({
          purpose: 'customer_consent',
          reason,
          data: ['background_jobs', 'conversations'],
        });
        expect(trail.at(-2)).toMatchObject({ accessUntil: grant.expiresAt });
        expect(trail.at(-3)).toMatchObject({ data: ['background_jobs'], entriesRead: 3 });
        expect(trail.at(-4)).toMatchObject({ data: ['files'], purpose: null, reason: null });
        const words = JSON.stringify(trail);
        for (const hidden of [...PEOPLE, ticket.id]) expect(words).not.toContain(hidden);

        expect((await trailReadBy(tx, ADMIN)).flat()).toHaveLength(steps.length);
        expect((await trailReadBy(tx, SUSPENDED_ADMIN)).flat()).toEqual([]);
        expect((await trailReadBy(tx, MEMBER)).flat()).toEqual([]);
        expect((await trailReadBy(tx, OTHER_OWNER)).flat()).toEqual([]);
        expect((await trailReadBy(tx, OTHER_OWNER, { organizationId: OTHER_ORG })).flat()).toEqual(
          [],
        );
      });
    });

    it('what the workspace reads stays as it was logged when the request is rewritten', async () => {
      const service = await access();
      await undone(async (tx) => {
        const asked = await service.requestSupportAccess({
          db: tx,
          organizationId: ORG,
          requestedByUserId: OPERATOR,
          reason: 'The nightly import of this workspace fails since Monday.',
          ticketRef: 'SUP-4821',
          purpose: 'support',
          scopes: ['background_jobs'],
        });
        const grant = await approvalOf(tx, asked.id);
        await service.revokeSupportAccess({ db: tx, grantId: grant.id, actorUserId: APPROVER });
        const before = await trailReadBy(tx, OWNER);
        expect(before.flat()).toEqual([
          expect.objectContaining({ step: 'revoked', data: ['background_jobs'] }),
          expect.objectContaining({ step: 'approved', accessUntil: grant.expiresAt }),
          expect.objectContaining({ step: 'requested', purpose: 'support', reason: grant.reason }),
        ]);

        await tx.execute(
          `update public.support_access_grants
              set reason = 'A reason nobody gave when the access was asked for.',
                  purpose = 'legal', scopes = '{billing}',
                  expires_at = requested_at + interval '8 hours'
            where id = $1::uuid`,
          [grant.id],
        );
        expect(await trailReadBy(tx, OWNER)).toEqual(before);

        await tx.execute('delete from public.support_access_grants where id = $1::uuid', [
          grant.id,
        ]);
        expect(await trailReadBy(tx, OWNER)).toEqual(before);
      });
    });

    it('an access past its end is over for staff and for the workspace, swept or not', async () => {
      const service = await access();
      await undone(async (tx) => {
        const grantId = await storedRequest(tx, 'SUP-4821', 'support');
        const grant = await service.approveSupportAccess({
          db: tx,
          grantId,
          actorUserId: APPROVER,
          ttlMs: 1,
        });
        // now() stands still inside a transaction, so the end is moved to that very moment.
        await tx.execute(
          `update public.support_access_grants
              set requested_at = now() - interval '1 minute', expires_at = now()
            where id = $1::uuid`,
          [grantId],
        );
        const statusOf = async (status: 'approved' | 'expired' | null) =>
          (await service.listSupportAccessGrants({ db: tx, organizationId: ORG, status })).map(
            (row) => row.status,
          );
        expect(await statusOf(null)).toEqual(['expired']);
        expect(await statusOf('expired')).toEqual(['expired']);
        expect(await statusOf('approved')).toEqual([]);
        await expect(approvalOf(tx, grantId)).rejects.toThrow(/already expired/);

        const later: DatabaseAdapter = Object.assign(Object.create(tx) as DatabaseAdapter, {
          query: (sql: string, params?: unknown[]) =>
            tx.query(sql.replaceAll('now()', 'clock_timestamp()'), params),
        });
        const [approved] = (await trailReadBy(later, OWNER)).flat();
        expect(approved).toMatchObject({
          step: 'approved',
          accessUntil: grant.expiresAt,
          ended: true,
          endLogged: false,
        });

        const closed = await service.revokeSupportAccess({
          db: tx,
          grantId,
          actorUserId: APPROVER,
        });
        expect(closed).toMatchObject({ status: 'expired', revokedAt: null });
        const [ended, before] = (await trailReadBy(tx, OWNER)).flat();
        expect(ended).toMatchObject({ step: 'expired', at: grant.expiresAt });
        expect(before).toMatchObject({ step: 'approved', endLogged: true });
        expect(await service.verifySupportAccessTrail(tx, ORG)).toMatchObject({ intact: true });
        await expect(
          service.revokeSupportAccess({ db: tx, grantId, actorUserId: APPROVER }),
        ).rejects.toThrow(/nothing to revoke/);
      });
    });

    it('a revocation that waits for the log past the end stays one in both lists', async () => {
      const service = await access();
      await undone(async (tx) => {
        const grantId = await storedRequest(tx, 'SUP-4821', 'support');
        const grant = await service.approveSupportAccess({
          db: tx,
          grantId,
          actorUserId: APPROVER,
          ttlMs: 1_500,
        });
        const late: DatabaseAdapter = Object.assign(Object.create(tx) as DatabaseAdapter, {
          transaction: (run: (inner: DatabaseAdapter) => Promise<unknown>) => run(late),
          query: async (sql: string, params?: unknown[]) => {
            if (sql.includes('pg_advisory_xact_lock')) await tx.query('select pg_sleep(1.6)');
            return tx.query(sql, params);
          },
        });
        await service.revokeSupportAccess({ db: late, grantId, actorUserId: APPROVER });

        const [entry] = await service
          .listSupportAccessEvents(tx, ORG, 1_000)
          .then((all) => all.slice(-1));
        expect(Date.parse(entry!.occurredAt)).toBeGreaterThan(Date.parse(grant.expiresAt!));
        const [listed] = await service.listSupportAccessGrants({ db: tx, organizationId: ORG });
        expect(listed).toMatchObject({ status: 'revoked' });
        const [revoked] = (await trailReadBy(tx, OWNER)).flat();
        expect(revoked).toMatchObject({ step: 'revoked', at: listed!.revokedAt });
        expect(await service.verifySupportAccessTrail(tx, ORG)).toMatchObject({ intact: true });
      });
    });

    it('a revocation stored after the end reads as ended in the console too', async () => {
      const service = await access();
      await undone(async (tx) => {
        const grant = await approvalOf(tx, await storedRequest(tx, 'SUP-4821', 'support'));
        await service.revokeSupportAccess({ db: tx, grantId: grant.id, actorUserId: APPROVER });
        await tx.execute(
          `update public.support_access_grants
              set requested_at = now() - interval '2 hours', expires_at = now() - interval '1 hour'
            where id = $1::uuid`,
          [grant.id],
        );
        const listed = (status: 'revoked' | 'expired') =>
          service.listSupportAccessGrants({ db: tx, organizationId: ORG, status });
        expect(await listed('revoked')).toEqual([]);
        expect(await listed('expired')).toHaveLength(1);
      });
    });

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
