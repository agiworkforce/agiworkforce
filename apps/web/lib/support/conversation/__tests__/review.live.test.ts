// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

type AgentModule = typeof import('@/lib/support/agent');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type TurnModule = typeof import('@/lib/support/agent/turn');

/**
 * The review queue against PostgreSQL: the turn runner and the feedback store
 * record their signals once each, the list shows the question the assistant
 * failed on, and a second reviewer cannot overwrite the first.
 */
const connectionString = process.env['AGI_SUPPORT_CONVERSATION_TEST_DATABASE_URL'];
if (connectionString) {
  const address = new URL(connectionString);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(address.hostname) ||
    !/_test$/.test(address.pathname)
  ) {
    throw new Error('The review fixture runs only against a local database ending in _test.');
  }
}

let db: DatabaseAdapter;
const turn = vi.hoisted(() => ({ result: null as unknown }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
  getNeonChatDb: () => db,
}));
vi.mock('@/lib/support/agent/turn', async (importOriginal) => ({
  ...(await importOriginal<TurnModule>()),
  runSupportAssistantTurn: vi.fn(async () => turn.result),
}));
vi.mock('@/lib/support/agent', async (importOriginal) => ({
  ...(await importOriginal<AgentModule>()),
  isSupportAgentEnabled: vi.fn(async () => true),
}));
vi.mock('@/lib/support/conversation/model-call-gate', () => ({
  supportModelCallGate: () => async () => true,
}));

const owners: string[] = [];
const REVIEWER = `support_review_staff_${randomUUID().slice(0, 8)}`;

beforeAll(async () => {
  if (!connectionString) return;
  db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 4 });
  await db.query(`insert into public.profiles (id, display_name) values ($1, 'Riley')`, [REVIEWER]);
});

afterAll(async () => {
  if (!db) return;
  await db.execute(
    `delete from public.support_handoff_sessions where owner_session_key = any($1::text[])`,
    [owners],
  );
  await db.execute(`delete from public.profiles where id = $1`, [REVIEWER]);
  await db.dispose();
});

async function modules() {
  return {
    store: await import('../store'),
    service: await import('../service'),
    runner: await import('../assistant-turn'),
    review: await import('../review'),
  };
}

function clientId(prefix = 'id'): string {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

// llm-guardrail-allow: needs AGI_SUPPORT_CONVERSATION_TEST_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0482.
describe.skipIf(!connectionString)(
  'support review queue (live PostgreSQL)',
  { timeout: 60_000 },
  () => {
    it("queues the server's signals once each and lets one reviewer close an item", async () => {
      const { store, service, runner, review } = await modules();
      const owner = `anon-${randomUUID()}`;
      owners.push(owner);
      const { conversationId } = await store.createConversation(db, {
        ownerSessionKey: owner,
        ownerUserId: null,
        clientConversationId: clientId('conv'),
        surface: 'app',
        productSurface: 'web',
        pagePath: '/help',
      });
      const sent = await service.sendCustomerMessage({
        conversationId,
        ownerSessionKey: owner,
        clientMessageId: clientId('msg'),
        body: 'How do I export a project as PDF?',
        viaAccessLink: false,
      });
      turn.result = {
        body: "I couldn't find a reliable answer to this.",
        payload: {
          citations: [],
          abstention: 'no_relevant_source',
          offeredActions: [],
          humanOffered: true,
          verifiedFacts: [],
          turn: 'abstain',
        },
        toolRuns: [{ runId: randomUUID(), tool: 'account.overview', status: 'failed' }],
        recommendation: { kind: 'none' },
        trace: {
          intent: 'files',
          path: 'abstain',
          frustrated: false,
          route: null,
          rejectedBy: null,
          knowledgeConflict: true,
        },
      };
      await runner.runAssistantTurns({
        request: new Request('https://support.invalid/') as never,
        conversation: sent.conversation,
        ownerSessionKey: owner,
        userId: null,
        viewer: { isSignedIn: false, userId: null, organizationId: null, planTier: null },
        lease: sent.lease!,
      });
      const answerSeq = 2;
      const rate = () =>
        db.transaction((tx) =>
          store.recordFeedback(tx, {
            conversationId,
            feedback: { kind: 'answer', messageSeq: answerSeq, helpful: false, comment: null },
          }),
        );
      await rate();
      await rate();

      const open = await review.listReviewItems(db, { status: 'open' });
      const mine = open.items.filter((item) => item.conversationId === conversationId);
      expect(mine.map((item) => [item.kind, item.reason]).sort()).toEqual(
        [
          ['abstention', 'no_relevant_source'],
          ['knowledge_conflict', 'article_contradicts_team'],
          ['negative_feedback', 'answer_not_helpful'],
          ['tool_failure', 'account.overview'],
        ].sort(),
      );
      for (const item of mine) {
        expect(item.question).toBe('How do I export a project as PDF?');
        expect(item.assistantSeq).toBe(answerSeq);
        expect(item.status).toBe('open');
      }
      expect(open.counts.negative_feedback).toBeGreaterThanOrEqual(1);

      const target = mine.find((item) => item.kind === 'abstention')!;
      const [first, second] = await Promise.allSettled([
        review.markReviewItemReviewed(db, {
          itemId: target.id,
          staffUserId: REVIEWER,
          note: 'Article added.',
        }),
        review.markReviewItemReviewed(db, {
          itemId: target.id,
          staffUserId: REVIEWER,
          note: 'Other note.',
        }),
      ]);
      const outcomes = [first, second].map((r) => r.status).sort();
      expect(outcomes).toEqual(['fulfilled', 'rejected']);
      const reviewed = await review.listReviewItems(db, { status: 'reviewed', kind: 'abstention' });
      const closed = reviewed.items.find((item) => item.id === target.id)!;
      expect(closed.reviewedBy).toEqual({ userId: REVIEWER, displayName: 'Riley' });
      expect(['Article added.', 'Other note.']).toContain(closed.note);

      // Never in anything the customer reads.
      const thread = await store.listMessageRows(db, conversationId, { after: 0, limit: 50 });
      expect(JSON.stringify(thread)).not.toContain('article_contradicts_team');
    });
  },
);
