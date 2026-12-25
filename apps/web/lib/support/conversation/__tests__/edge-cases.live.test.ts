// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

type AccountLifecycleModule = typeof import('@/lib/auth/account-lifecycle');
type AgentModule = typeof import('@/lib/support/agent');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type StaffAccessModule = typeof import('@/lib/server/staff-access');
type TurnModule = typeof import('@/lib/support/agent/turn');

/**
 * Edge cases from the founder's list, against PostgreSQL through the real
 * conversation and case services: a customer reply racing a status change and a
 * reassignment, a long conversation paged by cursor and bounded for the
 * assistant, and several concurrent conversations for one customer. Same
 * database rules as the other support fixtures.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;
const turnThreads = vi.hoisted(() => ({ lengths: [] as number[], fail: false, enabled: true }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));
vi.mock('@/lib/support/agent/turn', async (importOriginal) => ({
  ...(await importOriginal<TurnModule>()),
  runSupportAssistantTurn: vi.fn(async (context: { thread: unknown[] }) => {
    if (turnThreads.fail) throw new Error('provider route failed (injected)');
    turnThreads.lengths.push(context.thread.length);
    return {
      body: 'Here is what I found.',
      payload: {
        citations: [],
        abstention: null,
        offeredActions: [],
        humanOffered: false,
        verifiedFacts: [],
        turn: 'answer',
      },
      toolRuns: [],
      recommendation: { kind: 'none' },
      trace: {
        intent: 'general',
        path: 'answer',
        frustrated: false,
        route: null,
        rejectedBy: null,
      },
    };
  }),
}));
vi.mock('@/lib/support/agent', async (importOriginal) => ({
  ...(await importOriginal<AgentModule>()),
  isSupportAgentEnabled: vi.fn(async () => turnThreads.enabled),
}));
vi.mock('@/lib/support/conversation/model-call-gate', () => ({
  supportModelCallGate: () => async () => true,
}));
// Assignment eligibility also reads the identity provider (company email, two-factor)
// and the account's status, which a database fixture has no way to satisfy. These
// cases are about concurrent writes, so the seeded support staff count as eligible;
// desk's own tests cover eligibility.
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<StaffAccessModule>()),
  resolveStaffContext: vi.fn(async () => ({
    kind: 'staff',
    role: 'support',
    email: 'support@example.test',
  })),
}));
vi.mock('@/lib/auth/account-lifecycle', async (importOriginal) => ({
  ...(await importOriginal<AccountLifecycleModule>()),
  readAccountStatus: vi.fn(async () => 'active'),
}));

const RUN = randomUUID().slice(0, 8);
const owners: string[] = [];
const STAFF_A = `support_edge_a_${RUN}`;
const STAFF_B = `support_edge_b_${RUN}`;

beforeAll(async () => {
  if (!connectionString) return;
  db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 8 });
  for (const staff of [STAFF_A, STAFF_B]) {
    await db.query(`insert into public.profiles (id) values ($1) on conflict do nothing`, [staff]);
    await db.query(
      `insert into public.staff_roles (user_id, role, granted_by) values ($1, 'support', 'edge-test')`,
      [staff],
    );
  }
});

afterAll(async () => {
  if (!db) return;
  await db.execute(
    `delete from public.support_tickets where handoff_session_id in (
       select id from public.support_handoff_sessions where owner_session_key = any($1::text[]))`,
    [owners],
  );
  await db.execute(
    `delete from public.support_handoff_sessions where owner_session_key = any($1::text[])`,
    [owners],
  );
  await db.execute(`delete from public.staff_roles where user_id = any($1::text[])`, [
    [STAFF_A, STAFF_B],
  ]);
  await db.execute(`delete from public.profiles where id = any($1::text[])`, [
    [STAFF_A, STAFF_B, ...owners],
  ]);
  await db.dispose();
});

async function modules() {
  return {
    store: await import('../store'),
    service: await import('../service'),
    turn: await import('../assistant-turn'),
    cases: await import('@/lib/support/tickets/case-service'),
  };
}

function clientId(prefix = 'id'): string {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

async function customer(): Promise<string> {
  const owner = `user_edge_${randomUUID().slice(0, 10)}`;
  owners.push(owner);
  await db.query(`insert into public.profiles (id) values ($1) on conflict do nothing`, [owner]);
  return owner;
}

async function start(owner: string): Promise<string> {
  const { store } = await modules();
  return (
    await store.createConversation(db, {
      ownerSessionKey: owner,
      ownerUserId: owner,
      clientConversationId: clientId('conv'),
      surface: 'app',
      productSurface: 'web',
      pagePath: '/help',
    })
  ).conversationId;
}

async function send(id: string, owner: string, body: string, clientMessageId = clientId('msg')) {
  const { service } = await modules();
  return service.sendCustomerMessage({
    conversationId: id,
    ownerSessionKey: owner,
    clientMessageId,
    body,
    viaAccessLink: false,
  });
}

async function escalate(id: string, owner: string) {
  const { service } = await modules();
  return service.escalateConversation({
    conversationId: id,
    ownerSessionKey: owner,
    userId: owner,
    reason: 'user_requested',
    details: null,
    contactEmail: null,
    category: 'billing',
    diagnostics: null,
  });
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0484.
describe.skipIf(!connectionString)(
  'support edge cases (live PostgreSQL)',
  { timeout: 120_000 },
  () => {
    it('a customer reply racing a status change and a reassignment loses and reorders nothing', async () => {
      const { cases, store } = await modules();
      const owner = await customer();
      const id = await start(owner);
      await send(id, owner, 'Charged twice.');
      const ticketId = (await escalate(id, owner)).conversation.ticket_id!;
      const version = async () =>
        Number(
          (
            await db.query<{ version: number }>(
              `select version from public.support_tickets where id = $1`,
              [ticketId],
            )
          )[0]!.version,
        );

      // Specialist A takes it, then B reassigns it to themself while A is still typing.
      const takenAt = await version();
      await db.transaction((tx) =>
        cases.updateCase(tx, {
          ticketId,
          staffUserId: STAFF_A,
          patch: { expectedVersion: takenAt, assigneeUserId: STAFF_A, status: 'in_progress' },
        }),
      );
      const readByA = await version();
      const reassignToB = (expectedVersion: number) =>
        db.transaction((tx) =>
          cases.updateCase(tx, {
            ticketId,
            staffUserId: STAFF_B,
            patch: { expectedVersion, assigneeUserId: STAFF_B },
          }),
        );
      const assignments = async () => {
        const rows = await store.listMessageRows(db, id, { after: 0, limit: 500 });
        return rows.filter((row) => row.event_type === 'case_assigned').length;
      };
      const assignedBefore = await assignments();
      const [firstReply, reassignment, staffReply, secondReply] = await Promise.allSettled([
        send(id, owner, 'Any news?', 'race-customer-1'),
        reassignToB(readByA),
        db.transaction((tx) =>
          cases.replyToCase(tx, {
            ticketId,
            staffUserId: STAFF_A,
            clientMessageId: 'race-staff-a-1',
            body: 'Looking now.',
            then: 'awaiting_customer',
          }),
        ),
        send(id, owner, 'Hello?', 'race-customer-2'),
      ]);
      expect([firstReply, staffReply, secondReply].filter((r) => r.status === 'rejected')).toEqual(
        [],
      );

      // The reassignment names the version B read. A reply committed before it makes that
      // version stale: B is told so, nothing of it is written, and it goes through once re-read.
      if (reassignment.status === 'rejected') {
        expect(reassignment.reason).toBeInstanceOf(cases.StaleCaseVersionError);
        expect(await assignments()).toBe(assignedBefore);
        await reassignToB(await version());
      }
      expect(await assignments()).toBe(assignedBefore + 1);
      const [assigned] = await db.query<{ assigned_to_user_id: string | null }>(
        `select assigned_to_user_id from public.support_tickets where id = $1`,
        [ticketId],
      );
      expect(assigned?.assigned_to_user_id).toBe(STAFF_B);

      // A's later status change, made from the version A read, is refused as stale.
      await expect(
        db.transaction((tx) =>
          cases.updateCase(tx, {
            ticketId,
            staffUserId: STAFF_A,
            patch: { expectedVersion: readByA, status: 'resolved' },
          }),
        ),
      ).rejects.toBeInstanceOf(cases.StaleCaseVersionError);

      // A double-clicked send and a retry after a timeout are the same message.
      await Promise.all([
        send(id, owner, 'Double click', 'double-click-01'),
        send(id, owner, 'Double click', 'double-click-01'),
      ]);
      await send(id, owner, 'Double click', 'double-click-01');

      const rows = await store.listMessageRows(db, id, { after: 0, limit: 500 });
      const seqs = rows.map((row) => Number(row.seq));
      expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
      expect(new Set(seqs).size).toBe(seqs.length);
      expect(seqs.at(-1)).toBe(seqs.length);
      const bodies = rows.filter((r) => r.author !== 'system').map((r) => r.body);
      for (const body of ['Any news?', 'Looking now.', 'Hello?']) {
        expect(bodies.filter((b) => b === body)).toHaveLength(1);
      }
      expect(bodies.filter((b) => b === 'Double click')).toHaveLength(1);
    });

    it('pages a 320-message conversation by cursor and bounds what the assistant reads', async () => {
      const { store, turn } = await modules();
      const owner = await customer();
      const id = await start(owner);
      // Seed 320 rows through the seq allocator, as the store would write them.
      await db.query(
        `with s as (
         update public.support_handoff_sessions
            set message_seq = 320, last_customer_seq = 319, ai_answered_seq = 319
          where id = $1 returning id)
       insert into public.support_handoff_messages (session_id, seq, author, body, client_message_id)
       select s.id, g, case when g % 2 = 1 then 'user' else 'ai' end, 'message ' || g,
              case when g % 2 = 1 then 'seed-' || lpad(g::text, 6, '0') end
         from s, generate_series(1, 320) g`,
        [id],
      );

      const seen: number[] = [];
      let after = 0;
      for (let page = 0; page < 10; page += 1) {
        const rows = await store.listMessageRows(db, id, { after, limit: 100 });
        if (rows.length === 0) break;
        seen.push(...rows.map((row) => Number(row.seq)));
        after = Number(rows.at(-1)!.seq);
      }
      expect(seen).toEqual(Array.from({ length: 320 }, (_, i) => i + 1));

      turnThreads.lengths.length = 0;
      const sent = await send(id, owner, 'One more question after a long chat.');
      await turn.runAssistantTurns({
        request: new Request('https://support.invalid/') as never,
        conversation: sent.conversation,
        ownerSessionKey: owner,
        userId: owner,
        viewer: { isSignedIn: true, userId: owner, organizationId: null, planTier: null },
        lease: sent.lease!,
      });
      expect(turnThreads.lengths).toHaveLength(1);
      expect(turnThreads.lengths[0]).toBeLessThanOrEqual(200);
      expect(turnThreads.lengths[0]).toBeGreaterThan(100);
    });

    it('keeps several concurrent conversations of one customer apart', async () => {
      const { store } = await modules();
      const owner = await customer();
      const [first, second, third] = await Promise.all([start(owner), start(owner), start(owner)]);
      await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          send([first, second, third][i % 3]!, owner, `message ${i}`),
        ),
      );
      for (const id of [first, second, third]) {
        const rows = await store.listMessageRows(db, id, { after: 0, limit: 50 });
        expect(rows.map((row) => Number(row.seq))).toEqual([1, 2]);
      }
      const listed = await store.listOwnedConversations(db, owner, { limit: 10, cursor: null });
      expect(new Set(listed.map((row) => row.id))).toEqual(new Set([first, second, third]));
    });

    it('turns a failed or disabled assistant into one visible state, never a lasting typing indicator', async () => {
      const { turn, store } = await modules();
      const owner = await customer();
      const run = async (body: string) => {
        const id = await start(owner);
        const sent = await send(id, owner, body);
        await turn.runAssistantTurns({
          request: new Request('https://support.invalid/') as never,
          conversation: sent.conversation,
          ownerSessionKey: owner,
          userId: owner,
          viewer: { isSignedIn: true, userId: owner, organizationId: null, planTier: null },
          lease: sent.lease!,
        });
        const rows = await store.listMessageRows(db, id, { after: 0, limit: 10 });
        const after = await store.getOwnedConversation(db, owner, id);
        return { rows, after };
      };
      try {
        turnThreads.fail = true;
        const failed = await run('The provider is down.');
        const events = failed.rows.filter((row) => row.event_type === 'assistant_unavailable');
        expect(events).toHaveLength(1);
        expect(events[0]?.payload).toEqual({ answeringSeq: 1, retryable: true });
        expect(failed.rows.some((row) => row.author === 'ai')).toBe(false);
        expect(failed.after?.assistant_pending).toBe(false);

        turnThreads.fail = false;
        turnThreads.enabled = false;
        const disabled = await run('Is anyone there?');
        const off = disabled.rows.filter((row) => row.event_type === 'assistant_unavailable');
        expect(off).toHaveLength(1);
        expect(off[0]?.payload).toEqual({ answeringSeq: 1, retryable: false });
        expect(disabled.after?.assistant_pending).toBe(false);
      } finally {
        turnThreads.fail = false;
        turnThreads.enabled = true;
      }
    });
  },
);
