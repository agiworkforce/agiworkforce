// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

type IdentityModule = typeof import('@/lib/server/identity');

/**
 * Account erasure of a fresh, local-only test profile (never a shared account)
 * through the real eraseUserAccountData: the customer's support conversations,
 * case, notes, history, feedback, tool runs and notifications go; another
 * customer's case and a staff member's work on it stay; the desk still reads.
 */
const connectionString = process.env['AGI_SUPPORT_CONVERSATION_TEST_DATABASE_URL'];
if (connectionString) {
  const address = new URL(connectionString);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(address.hostname) ||
    !/_test$/.test(address.pathname)
  ) {
    throw new Error('The erasure fixture runs only against a local database ending in _test.');
  }
  process.env['AGI_DATABASE_URL'] = connectionString;
  process.env['DATABASE_URL'] = connectionString;
  process.env['AGI_DATABASE_PROVIDER'] = 'postgres';
  process.env['AGI_KV_PROVIDER'] = 'none';
}

const identity = vi.hoisted(() => ({ name: 'clerk', deleteUser: vi.fn(async () => undefined) }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityProvider: () => identity,
}));

const RUN = randomUUID().slice(0, 8);
const SUBJECT = `support-erasure-${RUN}`;
const OTHER = `support-erasure-other-${RUN}`;
const STAFF = `support-erasure-staff-${RUN}`;

let db: DatabaseAdapter;

beforeAll(async () => {
  if (!connectionString) return;
  db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 2 });
  for (const id of [SUBJECT, OTHER, STAFF]) {
    await db.query(`insert into public.profiles (id, email) values ($1, $2)`, [
      id,
      `${id}@example.test`,
    ]);
  }
});

afterAll(async () => {
  if (!db) return;
  await db.execute(
    `delete from public.support_tickets where handoff_session_id in (
       select id from public.support_handoff_sessions where owner_session_key = any($1::text[]))`,
    [[SUBJECT, OTHER]],
  );
  await db.execute(
    `delete from public.support_handoff_sessions where owner_session_key = any($1::text[])`,
    [[SUBJECT, OTHER]],
  );
  await db.execute(`delete from public.billing_refund_requests where charge_id = any($1::text[])`, [
    ['ch_erasure_probe', 'ch_erasure_decided'],
  ]);
  await db.execute(`delete from public.profiles where id = any($1::text[])`, [
    [SUBJECT, OTHER, STAFF],
  ]);
  await db.dispose();
});

async function seedCase(owner: string): Promise<{ conversationId: string; ticketId: string }> {
  const [session] = await db.query<{ id: string }>(
    `insert into public.support_handoff_sessions
       (reference_id, owner_user_id, owner_session_key, surface, status, handler, message_seq, contact_email)
     values ($1, $2, $2, 'web-app', 'active', 'human', 2, $3) returning id`,
    [`AGI-20261213-${randomUUID().slice(0, 8).toUpperCase()}`, owner, `${owner}@example.test`],
  );
  const conversationId = session!.id;
  await db.query(
    `insert into public.support_handoff_messages (session_id, seq, author, body)
     values ($1, 1, 'user', 'my invoice'), ($1, 2, 'ai', 'let me check')`,
    [conversationId],
  );
  const [ticket] = await db.query<{ id: string }>(
    `insert into public.support_tickets (user_id, name, email, subject, message, handoff_session_id, escalation_reason)
     values ($1, 'T', $2, 'Invoice', 'my invoice', $3, 'user_requested') returning id`,
    [owner, `${owner}@example.test`, conversationId],
  );
  const ticketId = ticket!.id;
  await db.query(
    `insert into public.support_ticket_notes (ticket_id, author_user_id, body) values ($1, $2, 'internal')`,
    [ticketId, STAFF],
  );
  await db.query(
    `insert into public.support_ticket_events (ticket_id, actor_kind, actor_user_id, event_type) values ($1, 'staff', $2, 'assigned')`,
    [ticketId, STAFF],
  );
  await db.query(
    `insert into public.support_feedback (session_id, ticket_id, kind, rating) values ($1, $2, 'csat', 4)`,
    [conversationId, ticketId],
  );
  await db.query(
    `insert into public.support_tool_runs (session_id, ticket_id, actor_kind, tool, kind, status, summary, finished_at)
     values ($1, $2, 'ai', 'account.overview', 'read', 'succeeded', 'plan read', now())`,
    [conversationId, ticketId],
  );
  await db.query(
    `insert into public.support_notifications (session_id, ticket_id, channel, event_type, dedupe_key)
     values ($1, $2, 'email', 'human_reply', $3)`,
    [conversationId, ticketId, `erasure-${conversationId}`],
  );
  return { conversationId, ticketId };
}

async function count(table: string, column: string, value: string): Promise<number> {
  const [row] = await db.query<{ n: string }>(
    `select count(*) as n from public.${table} where ${column} = $1`,
    [value],
  );
  return Number(row!.n);
}

// llm-guardrail-allow: needs AGI_SUPPORT_CONVERSATION_TEST_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0482.
describe.skipIf(!connectionString)(
  'support data in account erasure (live PostgreSQL)',
  { timeout: 120_000 },
  () => {
    it("erases the subject's support data and leaves other customers and the desk intact", async () => {
      const subject = await seedCase(SUBJECT);
      const other = await seedCase(OTHER);
      const { eraseUserAccountData } = await import('@/lib/server/account-erasure');

      // A refund still under review when the account is erased, and one decided earlier.
      const [refund] = await db.query<{ id: string }>(
        `insert into public.billing_refund_requests
         (user_id, charge_id, charge_kind, charge_amount_cents, charge_currency, charge_created_at,
          reason, assessment, support_session_id, support_ticket_id, requested_via)
       values ($1, 'ch_erasure_probe', 'plan', 2500, 'usd', now() - interval '2 days',
               'not_as_expected', 'needs_review', $2, $3, 'support_assistant')
       returning id`,
        [SUBJECT, subject.conversationId, subject.ticketId],
      );
      const [decided] = await db.query<{ id: string }>(
        `insert into public.billing_refund_requests
           (user_id, charge_id, charge_kind, charge_amount_cents, charge_currency, charge_created_at,
            reason, details, assessment, status, refund_amount_cents, stripe_refund_id, decided_by,
            decided_at, decision_note)
         values ($1, 'ch_erasure_decided', 'top_up', 1000, 'usd', now() - interval '20 days',
                 'accidental_purchase', 'my card, my email me@example.test', 'unused_within_policy',
                 'refunded', 1000, 're_erasure_probe', 'operator', now() - interval '19 days',
                 'Refunded: customer explained on a call')
         returning id`,
        [SUBJECT],
      );

      const report = await eraseUserAccountData(SUBJECT);
      for (const table of ['support_tickets', 'support_handoff_sessions']) {
        expect(report.tables[table], table).toMatchObject({ deleted: true });
      }

      expect(await count('support_handoff_sessions', 'id', subject.conversationId)).toBe(0);
      expect(await count('support_handoff_messages', 'session_id', subject.conversationId)).toBe(0);
      expect(await count('support_tickets', 'id', subject.ticketId)).toBe(0);
      for (const [table, column] of [
        ['support_ticket_notes', 'ticket_id'],
        ['support_ticket_events', 'ticket_id'],
        ['support_feedback', 'ticket_id'],
        ['support_tool_runs', 'ticket_id'],
        ['support_notifications', 'ticket_id'],
      ] as const) {
        expect(await count(table, column, subject.ticketId), table).toBe(0);
      }

      // Refund decisions are kept as financial records: closed if pending, detached, free text cleared.
      const [kept] = await db.query<Record<string, unknown>>(
        `select user_id, status, decided_by, decision_note, details, charge_id, charge_amount_cents,
                support_ticket_id, support_session_id
           from public.billing_refund_requests where id = $1`,
        [refund!.id],
      );
      expect(kept).toMatchObject({
        user_id: null,
        status: 'declined',
        decided_by: 'automatic',
        decision_note: 'account deleted',
        details: null,
        charge_id: 'ch_erasure_probe',
        support_ticket_id: null,
        support_session_id: null,
      });
      expect(Number(kept!['charge_amount_cents'])).toBe(2500);
      const [decidedRow] = await db.query<Record<string, unknown>>(
        `select user_id, status, decision_note, details, stripe_refund_id
           from public.billing_refund_requests where id = $1`,
        [decided!.id],
      );
      expect(decidedRow).toMatchObject({
        user_id: null,
        status: 'refunded',
        decision_note: null,
        details: null,
        stripe_refund_id: 're_erasure_probe',
      });

      // The other customer's case, and the staff member's note and history on it, remain.
      expect(await count('support_handoff_messages', 'session_id', other.conversationId)).toBe(2);
      expect(await count('support_ticket_notes', 'ticket_id', other.ticketId)).toBe(1);
      expect(await count('support_ticket_events', 'ticket_id', other.ticketId)).toBe(1);

      // No orphan breaks the desk: the inbox and the remaining case still read.
      const desk = await import('@/lib/support/tickets/desk-service');
      const viewer = { userId: STAFF, canSeeAccount: true };
      const inbox = await desk.readDeskInbox(db, viewer, { view: 'all_open' } as never);
      expect(inbox.cases.some((row) => row.ticketId === subject.ticketId)).toBe(false);
      const detail = await desk.readDeskCaseDetail(db, other.ticketId, viewer);
      expect(detail.notes).toHaveLength(1);
    });
  },
);
