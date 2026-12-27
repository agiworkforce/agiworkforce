// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

import { readSupportMetrics } from '../metrics';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

/**
 * Every support metric against a hand count. The scenario is seeded inside a
 * transaction that is rolled back: window metrics use a window no other row
 * falls in, and queue metrics ("now") are read before and after seeding, so the
 * difference is exactly what the scenario added.
 */
const connectionString = supportLiveDatabaseUrl();

class RolledBack extends Error {}

let db: DatabaseAdapter;
beforeAll(() => {
  if (connectionString)
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
});
afterAll(async () => {
  await db?.dispose();
});

const FROM = new Date('2001-03-01T00:00:00Z');
const TO = new Date('2001-03-08T00:00:00Z');
const NOW = new Date('2001-03-10T00:00:00Z');
const at = (day: number, hour = 0) => new Date(Date.UTC(2001, 2, day, hour)).toISOString();

type Tx = Pick<DatabaseAdapter, 'query'>;

async function conversation(
  tx: Tx,
  input: {
    createdAt: string;
    handler?: string;
    status?: string;
    resolution?: string | null;
    resolutionAt?: string | null;
  },
): Promise<string> {
  const rows = await tx.query<{ id: string }>(
    `insert into public.support_handoff_sessions
       (reference_id, owner_session_key, surface, status, handler, created_at, last_activity_at,
        resolution, resolution_at)
     values ($1, $2, 'web-app', $3, $4, $5, $5, $6, $7) returning id`,
    [
      `AGI-20010301-${randomUUID().slice(0, 8).toUpperCase()}`,
      `anon-${randomUUID()}`,
      input.status ?? 'active',
      input.handler ?? 'ai',
      input.createdAt,
      input.resolution ?? null,
      input.resolutionAt ?? null,
    ],
  );
  return rows[0]!.id;
}

async function ticket(
  tx: Tx,
  sessionId: string,
  input: Record<string, unknown> & { created_at: string },
): Promise<string> {
  const columns = Object.keys(input);
  const rows = await tx.query<{ id: string }>(
    `insert into public.support_tickets
       (user_id, name, email, subject, message, handoff_session_id, ${columns.join(', ')})
     values (null, 'T', 't@example.test', 'S', 'M', $1, ${columns.map((_, i) => `$${i + 2}`).join(', ')})
     returning id`,
    [sessionId, ...Object.values(input)],
  );
  return rows[0]!.id;
}

async function caseEvent(
  tx: Tx,
  ticketId: string,
  eventType: string,
  createdAt: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  await tx.query(
    `insert into public.support_ticket_events (ticket_id, actor_kind, event_type, detail, created_at)
     values ($1, 'system', $2, $3::jsonb, $4)`,
    [ticketId, eventType, JSON.stringify(detail), createdAt],
  );
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0484.
describe.skipIf(!connectionString)('support metrics (live PostgreSQL)', () => {
  it('equals a hand count of a seeded week', async () => {
    await expect(
      db.transaction(async (tx) => {
        const before = await readSupportMetrics(tx, { from: FROM, to: TO }, NOW);

        // Conversations in the window: 6 (one more falls outside it).
        const c1 = await conversation(tx, {
          createdAt: at(1),
          resolution: 'ai_confirmed',
          resolutionAt: at(1, 2),
        });
        const c2 = await conversation(tx, {
          createdAt: at(2),
          resolution: 'ai_confirmed',
          resolutionAt: at(9),
        });
        const c3 = await conversation(tx, { createdAt: at(2), handler: 'human' });
        const c4 = await conversation(tx, { createdAt: at(3), handler: 'human_requested' });
        const c5 = await conversation(tx, {
          createdAt: at(4),
          status: 'closed',
          resolution: 'human',
          resolutionAt: at(5),
        });
        const c6 = await conversation(tx, { createdAt: at(5) });
        await conversation(tx, { createdAt: at(9) });

        // Cases: 4 opened in the window, 3 escalated from a conversation, 1 from a form.
        await ticket(tx, c3, {
          created_at: at(2),
          status: 'in_progress',
          category: 'billing',
          escalation_reason: 'user_requested',
          assigned_to_user_id: null,
          waiting_on: 'support',
          response_due_at: at(3),
          first_response_due_at: at(3),
          first_response_at: at(2, 6),
        });
        await ticket(tx, c4, {
          created_at: at(3),
          status: 'open',
          category: 'billing',
          escalation_reason: 'ai_recommended',
          waiting_on: 'support',
          response_due_at: at(20),
          first_response_due_at: at(4),
        });
        await ticket(tx, c5, {
          created_at: at(4),
          status: 'resolved',
          category: 'refund',
          escalation_reason: 'refund_review',
          waiting_on: 'none',
          first_response_due_at: at(5),
          first_response_at: at(5, 12),
          resolved_at: at(5, 12),
          reopened_at: at(6),
          reopened_count: 1,
        });
        await ticket(tx, c6, {
          created_at: at(5),
          status: 'closed',
          category: 'technical',
          escalation_reason: 'form',
          waiting_on: 'none',
          resolved_at: at(6),
          closed_at: at(6),
        });

        // Feedback: two CSAT ratings (4 and 2) in the window.
        await tx.query(
          `insert into public.support_feedback (session_id, kind, rating, created_at)
           values ($1, 'csat', 4, $3), ($2, 'csat', 2, $3)`,
          [c5, c6, at(6)],
        );

        // Two knowledge-gap abstentions in the window (one is a refusal, not a gap).
        await tx.query(
          `insert into public.support_handoff_messages (session_id, seq, author, body, created_at)
           values ($1, 1, 'user', 'How do I export a project as PDF?', $2)`,
          [c1, at(1)],
        );
        await tx.query(
          `insert into public.support_handoff_messages (session_id, seq, author, body, payload, created_at)
           values ($1, 2, 'ai', 'I could not find that.', '{"abstention":"no_relevant_source"}', $2),
                  ($3, 1, 'ai', 'No source.', '{"abstention":"no_source"}', $4),
                  ($3, 2, 'ai', 'I cannot help with legal advice.', '{"abstention":"hard_abstain_legal"}', $4)`,
          [c1, at(1, 1), c2, at(2, 1)],
        );

        const after = await readSupportMetrics(tx, { from: FROM, to: TO }, NOW);

        expect(after.conversations).toBe(6);
        expect(after.casesOpened).toBe(4);
        expect(after.escalated).toBe(3);
        expect(after.reopened).toBe(1);
        expect(after.aiResolved).toBe(1); // c2 confirmed after the window
        expect(after.unassigned - before.unassigned).toBe(2); // c3 in_progress and c4 open, no assignee
        expect(after.activeHuman - before.activeHuman).toBe(1); // c3
        expect(after.overdue - before.overdue).toBe(1); // c3 due day 3, now day 10
        expect(after.firstResponse.count).toBe(2); // 360 and 2160 minutes
        expect(after.firstResponse.medianMinutes).toBe(1260);
        expect(after.resolutionTime.count).toBe(2); // c5 day 4 -> 5 12h (2160), c6 day 5 -> 6 (1440)
        expect(after.resolutionTime.medianMinutes).toBe(1800);
        // Deadlines in the window: c3 met, c4 never answered (breached), c5 answered late (breached).
        expect(after.sla).toEqual({ met: 1, breached: 2, complianceRate: 0.333 });
        expect(after.csat).toEqual({ responses: 2, average: 3, distribution: [0, 1, 0, 1, 0] });
        expect(after.topCategories).toEqual([
          { category: 'billing', count: 2 },
          { category: 'refund', count: 1 },
          { category: 'technical', count: 1 },
        ]);
        expect(after.unansweredQuestions.count).toBe(2);
        expect(after.unansweredQuestions.recent.map((q) => q.question)).toEqual([
          '',
          'How do I export a project as PDF?',
        ]);
        throw new RolledBack();
      }),
    ).rejects.toBeInstanceOf(RolledBack);
  });

  it('counts the pending refund requests the desk lists, and no other', async () => {
    await expect(
      db.transaction(async (tx) => {
        const before = await readSupportMetrics(tx, { from: FROM, to: TO }, NOW);
        const refund = (link: { ticketId?: string; sessionId?: string }) =>
          tx.query(
            `insert into public.billing_refund_requests
               (charge_id, charge_kind, charge_amount_cents, charge_currency, charge_created_at,
                reason, assessment, assessed_refund_cents, support_ticket_id, support_session_id,
                requested_via)
             values ($1, 'plan', 2500, 'usd', $4, 'duplicate_charge', 'needs_review', 2500, $2, $3,
                     'support_assistant')`,
            [`ch_${randomUUID()}`, link.ticketId ?? null, link.sessionId ?? null, at(1)],
          );
        const held = await conversation(tx, { createdAt: at(1) });
        const open = await ticket(tx, held, { created_at: at(1), status: 'open' });
        const finished = await conversation(tx, { createdAt: at(1) });
        const closed = await ticket(tx, finished, { created_at: at(1), status: 'closed' });
        await refund({ ticketId: open });
        await refund({ sessionId: held });
        await refund({ ticketId: closed });
        await refund({});

        const after = await readSupportMetrics(tx, { from: FROM, to: TO }, NOW);
        expect(after.pendingRefunds - before.pendingRefunds).toBe(2);
        throw new RolledBack();
      }),
    ).rejects.toBeInstanceOf(RolledBack);
  });

  it('counts who is handled now, a case closed in time as no miss, and every later deadline', async () => {
    await expect(
      db.transaction(async (tx) => {
        const before = await readSupportMetrics(tx, { from: FROM, to: TO }, NOW);
        // A specialist held it and resolved it: nobody is handling it now.
        const done = await conversation(tx, { createdAt: at(1), handler: 'human' });
        await ticket(tx, done, {
          created_at: at(1),
          status: 'resolved',
          waiting_on: 'none',
          resolved_at: at(1, 5),
        });
        // Closed by the customer ten minutes in, long before the reply was due.
        const closed = await conversation(tx, { createdAt: at(2) });
        await ticket(tx, closed, {
          created_at: at(2),
          status: 'closed',
          waiting_on: 'none',
          first_response_due_at: at(3),
          resolved_at: at(2, 1),
          closed_at: at(2, 1),
        });
        // Answered in time at first; the second question got its reply three days late, the third in time.
        const long = await conversation(tx, { createdAt: at(2) });
        const ticketId = await ticket(tx, long, {
          created_at: at(2),
          status: 'awaiting_customer',
          waiting_on: 'customer',
          first_response_due_at: at(3),
          first_response_at: at(2, 2),
        });
        await caseEvent(tx, ticketId, 'staff_replied', at(2, 2));
        await caseEvent(tx, ticketId, 'customer_replied', at(2, 4), { dueAt: at(3, 4) });
        await caseEvent(tx, ticketId, 'staff_replied', at(6));
        await caseEvent(tx, ticketId, 'customer_replied', at(6, 1), { dueAt: at(6, 20) });
        await caseEvent(tx, ticketId, 'staff_replied', at(6, 2));

        const after = await readSupportMetrics(tx, { from: FROM, to: TO }, NOW);
        expect(after.activeHuman - before.activeHuman).toBe(0);
        expect(after.sla).toEqual({ met: 2, breached: 1, complianceRate: 0.667 });
        throw new RolledBack();
      }),
    ).rejects.toBeInstanceOf(RolledBack);
  });
});
