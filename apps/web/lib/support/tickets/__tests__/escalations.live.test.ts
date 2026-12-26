// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import type { EscalationSeverity } from '@agiworkforce/cloud-contracts/support';

import { supportLiveDatabaseUrl } from '../../__tests__/live-database';

type NeonDbModule = typeof import('@/lib/server/neon-db');

/**
 * An engineering escalation against PostgreSQL: it is in the case history, one that pages
 * nobody reaches the improvement engine, and it can be resolved once, with its audit record.
 */
const connectionString = supportLiveDatabaseUrl();

let db: DatabaseAdapter;
const mocks = vi.hoisted(() => ({ queueReportAnalysis: vi.fn(async (..._a: unknown[]) => {}) }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));
vi.mock('@/lib/improvement/intake', () => ({ queueReportAnalysis: mocks.queueReportAnalysis }));

const RUN = randomUUID().slice(0, 8);
const CUSTOMER = `escalation_live_${RUN}`;
const STAFF = `escalation_staff_${RUN}`;
const request = new Request('https://agiworkforce.com/api/support/staff/tickets/x/escalations/y');

async function caseWith(severity: EscalationSeverity) {
  const { createConversation } = await import('@/lib/support/conversation');
  const { openOrReopenCase } = await import('../case-service');
  const { insertEscalation } = await import('../store');
  const { generateReferenceId } = await import('@/lib/support/handoff/reference-id');
  const { conversationId } = await createConversation(db, {
    ownerSessionKey: CUSTOMER,
    ownerUserId: CUSTOMER,
    clientConversationId: null,
    surface: 'app',
    productSurface: 'web',
    pagePath: null,
    title: 'Export is empty',
  });
  const { ticketId } = await db.transaction((tx) =>
    openOrReopenCase(tx, {
      conversationId,
      escalationReason: 'user_requested',
      category: 'technical',
      actor: { kind: 'customer', userId: CUSTOMER },
    }),
  );
  const paged = severity === 'p0' || severity === 'p1';
  const escalation = await insertEscalation({
    ticketId,
    referenceId: generateReferenceId(),
    severity,
    summary: 'The archive holds no files.',
    escalatedByUserId: STAFF,
    tracker: paged ? 'on-call' : 'support-engineering',
    pagedAt: paged ? new Date().toISOString() : null,
    pageOutcome: paged ? 'paged' : null,
    responders: [],
  });
  return { ticketId, escalation: escalation! };
}

async function eventsOf(ticketId: string): Promise<string[]> {
  const rows = await db.query<{ event_type: string }>(
    'select event_type from public.support_ticket_events where ticket_id = $1 order by created_at, id',
    [ticketId],
  );
  return rows.map((row) => row.event_type);
}

async function versionOf(ticketId: string): Promise<number> {
  const [row] = await db.query<{ version: number }>(
    'select version from public.support_tickets where id = $1',
    [ticketId],
  );
  return row!.version;
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0484.
describe.skipIf(!connectionString)(
  'an engineering escalation (live PostgreSQL)',
  { timeout: 60_000 },
  () => {
    beforeAll(async () => {
      db = createDatabaseClient({ provider: 'postgres', connectionString: connectionString! });
      await db.execute('insert into public.profiles (id) select unnest($1::text[])', [
        [CUSTOMER, STAFF],
      ]);
    });
    beforeEach(() => vi.clearAllMocks());
    afterAll(async () => {
      if (!db) return;
      await db.execute('delete from public.support_tickets where user_id = $1', [CUSTOMER]);
      await db.execute('delete from public.support_handoff_sessions where owner_session_key = $1', [
        CUSTOMER,
      ]);
      await db.execute('delete from public.security_audit_logs where user_id = $1', [STAFF]);
      await db.execute('delete from public.profiles where id = any($1::text[])', [
        [CUSTOMER, STAFF],
      ]);
      await db.dispose();
    });

    it('is in the history, and becomes a report only when it paged nobody', async () => {
      const { announceEscalation } = await import('../escalations');
      const quiet = await caseWith('p2');
      const before = await versionOf(quiet.ticketId);
      await announceEscalation(db, quiet.escalation);
      expect(await eventsOf(quiet.ticketId)).toContain('escalated_to_engineering');
      expect(await versionOf(quiet.ticketId)).toBe(before + 1);
      expect(mocks.queueReportAnalysis).toHaveBeenCalledWith(db, { ticketId: quiet.ticketId });

      mocks.queueReportAnalysis.mockClear();
      await announceEscalation(db, (await caseWith('p1')).escalation);
      expect(mocks.queueReportAnalysis).not.toHaveBeenCalled();
    });

    it('stands when the engine cannot take it', async () => {
      const { announceEscalation } = await import('../escalations');
      mocks.queueReportAnalysis.mockRejectedValueOnce(new Error('engine down'));
      await expect(
        announceEscalation(db, (await caseWith('p3')).escalation),
      ).resolves.toBeUndefined();
    });

    it('is resolved once, with its history and its audit record, and only on its own case', async () => {
      const { EscalationNotFoundError, resolveEscalation } = await import('../escalations');
      const { ticketId, escalation } = await caseWith('p2');
      const other = await caseWith('p2');
      const resolve = (ticket: string) =>
        db.transaction((tx) =>
          resolveEscalation(tx, {
            ticketId: ticket,
            escalationId: escalation.id,
            staffUserId: STAFF,
            request,
          }),
        );
      await expect(resolve(other.ticketId)).rejects.toBeInstanceOf(EscalationNotFoundError);

      const answers = await Promise.all([resolve(ticketId), resolve(ticketId)]);
      expect(answers.map((answer) => answer.replayed).sort()).toEqual([false, true]);
      expect(answers[0]!.resolvedAt).toBe(answers[1]!.resolvedAt);
      expect(
        (await eventsOf(ticketId)).filter((event) => event === 'escalation_resolved'),
      ).toHaveLength(1);
      const audits = await db.query(
        `select 1 from public.security_audit_logs
          where user_id = $1 and details ->> 'action' = 'support_escalation_resolved'
            and details ->> 'target' = $2`,
        [STAFF, escalation.id],
      );
      expect(audits).toHaveLength(1);
    });
  },
);
