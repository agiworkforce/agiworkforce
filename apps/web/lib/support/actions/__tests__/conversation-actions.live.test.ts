import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type SecurityAuditModule = typeof import('@/lib/security-audit');

/**
 * The conversation action framework against a real database: a card is
 * proposed without a token, the owner alone can mint one, it is single-use,
 * and a card whose server facts changed is void at issue and at confirm. Each
 * case rolls back. Opt in with AGI_TEST_LIVE_SUPPORT_TOOLS=1 and a loopback
 * AGI_LIVE_DATABASE_URL.
 */

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const live =
  process.env['AGI_TEST_LIVE_SUPPORT_TOOLS'] === '1' &&
  ['localhost', '127.0.0.1', '[::1]'].includes(
    (() => {
      try {
        return new URL(liveDatabaseUrl).hostname;
      } catch {
        return '';
      }
    })(),
  );

const scope = vi.hoisted(() => ({ db: null as DatabaseAdapter | null }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => scope.db,
}));

const { confirmConversationAction, issueConversationActionToken, proposeConversationAction } =
  await import('../conversation-actions');

class RollBack extends Error {}
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
afterAll(async () => {
  await database?.dispose();
});

async function inRolledBackTransaction(run: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  try {
    await database!.transaction(async (tx) => {
      scope.db = tx;
      await run(tx);
      throw new RollBack();
    });
  } catch (error) {
    if (!(error instanceof RollBack)) throw error;
  } finally {
    scope.db = null;
  }
}

async function seed(tx: DatabaseAdapter): Promise<{ userId: string; conversationId: string }> {
  const userId = `user_actiontest_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  await tx.execute('insert into public.profiles (id) values ($1)', [userId]);
  const [row] = await tx.query<{ id: string }>(
    `insert into public.support_handoff_sessions
       (reference_id, owner_user_id, owner_session_key, surface, status)
     values ($1, $2, $2, 'web-app', 'active') returning id`,
    [`SUP-${randomUUID().slice(0, 8)}`, userId],
  );
  return { userId, conversationId: row!.id };
}

/** A stand-in action whose server facts the test controls. */
const world = { amount: 1_000, executed: 0 };
const spec = {
  id: 'request_refund' as const,
  title: 'Test action',
  params: z.object({ target: z.string() }).strict(),
  async prepare() {
    return {
      summary: `Refund ${world.amount}`,
      effects: ['cannot be undone'],
      facts: [{ label: 'Amount', value: String(world.amount) }],
      reversible: false,
      expectation: { amount: world.amount },
    };
  },
  async execute() {
    world.executed += 1;
    return { outcome: 'ok' as const, message: 'done', facts: [] };
  },
};

beforeEach(() => {
  world.amount = 1_000;
  world.executed = 0;
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT_TOOLS=1 and AGI_LIVE_DATABASE_URL at a loopback Postgres holding the migration chain through 0482; every write runs in a transaction that is rolled back.
describe.skipIf(!live)('conversation actions (live database)', () => {
  it('proposes without a token, issues one to the owner, and runs it exactly once', async () => {
    await inRolledBackTransaction(async (tx) => {
      const { userId, conversationId } = await seed(tx);
      const now = new Date();
      const card = await proposeConversationAction(
        spec,
        { db: tx, userId, conversationId, now },
        { target: 'x' },
      );
      expect(card.confirmationToken).toBeUndefined();
      expect(card.reversible).toBe(false);

      const issued = await issueConversationActionToken(spec, {
        db: tx,
        userId,
        conversationId,
        proposalId: card.proposalId,
        now,
      });
      expect(issued.confirmationToken).toMatch(/^[A-Za-z0-9_-]{40,}$/);

      const done = await confirmConversationAction(spec, {
        userId,
        proposalId: card.proposalId,
        confirmationToken: issued.confirmationToken!,
        now,
      });
      expect(done).toMatchObject({ outcome: 'ok', conversationId });
      await expect(
        confirmConversationAction(spec, {
          userId,
          proposalId: card.proposalId,
          confirmationToken: issued.confirmationToken!,
          now,
        }),
      ).rejects.toMatchObject({ code: 'SUPPORT_ACTION_PROPOSAL_SPENT' });
      expect(world.executed).toBe(1);
    });
  });

  it('accepts only the newest token after a second issue', async () => {
    await inRolledBackTransaction(async (tx) => {
      const { userId, conversationId } = await seed(tx);
      const now = new Date();
      const card = await proposeConversationAction(
        spec,
        { db: tx, userId, conversationId, now },
        { target: 'x' },
      );
      const first = await issueConversationActionToken(spec, {
        db: tx,
        userId,
        conversationId,
        proposalId: card.proposalId,
        now,
      });
      const second = await issueConversationActionToken(spec, {
        db: tx,
        userId,
        conversationId,
        proposalId: card.proposalId,
        now,
      });
      await expect(
        confirmConversationAction(spec, {
          userId,
          proposalId: card.proposalId,
          confirmationToken: first.confirmationToken!,
          now,
        }),
      ).rejects.toMatchObject({ code: 'SUPPORT_ACTION_PROPOSAL_SPENT' });
      await confirmConversationAction(spec, {
        userId,
        proposalId: card.proposalId,
        confirmationToken: second.confirmationToken!,
        now,
      });
      expect(world.executed).toBe(1);
    });
  });

  it('refuses another account and another conversation', async () => {
    await inRolledBackTransaction(async (tx) => {
      const owner = await seed(tx);
      const other = await seed(tx);
      const now = new Date();
      const card = await proposeConversationAction(
        spec,
        { db: tx, ...owner, now },
        { target: 'x' },
      );
      await expect(
        issueConversationActionToken(spec, {
          db: tx,
          userId: other.userId,
          conversationId: owner.conversationId,
          proposalId: card.proposalId,
          now,
        }),
      ).rejects.toMatchObject({ status: 410 });
      await expect(
        issueConversationActionToken(spec, {
          db: tx,
          userId: owner.userId,
          conversationId: other.conversationId,
          proposalId: card.proposalId,
          now,
        }),
      ).rejects.toMatchObject({ status: 410 });
      const issued = await issueConversationActionToken(spec, {
        db: tx,
        ...owner,
        proposalId: card.proposalId,
        now,
      });
      await expect(
        confirmConversationAction(spec, {
          userId: other.userId,
          proposalId: card.proposalId,
          confirmationToken: issued.confirmationToken!,
          now,
        }),
      ).rejects.toMatchObject({ code: 'SUPPORT_ACTION_PROPOSAL_SPENT' });
      expect(world.executed).toBe(0);
    });
  });

  it('voids a card whose facts changed before it was opened', async () => {
    await inRolledBackTransaction(async (tx) => {
      const { userId, conversationId } = await seed(tx);
      const now = new Date();
      const card = await proposeConversationAction(
        spec,
        { db: tx, userId, conversationId, now },
        { target: 'x' },
      );
      world.amount = 900;
      await expect(
        issueConversationActionToken(spec, {
          db: tx,
          userId,
          conversationId,
          proposalId: card.proposalId,
          now,
        }),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        issueConversationActionToken(spec, {
          db: tx,
          userId,
          conversationId,
          proposalId: card.proposalId,
          now,
        }),
      ).rejects.toMatchObject({ status: 410 });
    });
  });

  it('does not run a confirmed card whose facts changed after it was opened', async () => {
    await inRolledBackTransaction(async (tx) => {
      const { userId, conversationId } = await seed(tx);
      const now = new Date();
      const card = await proposeConversationAction(
        spec,
        { db: tx, userId, conversationId, now },
        { target: 'x' },
      );
      const issued = await issueConversationActionToken(spec, {
        db: tx,
        userId,
        conversationId,
        proposalId: card.proposalId,
        now,
      });
      world.amount = 1_100;
      await expect(
        confirmConversationAction(spec, {
          userId,
          proposalId: card.proposalId,
          confirmationToken: issued.confirmationToken!,
          now,
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(world.executed).toBe(0);
      const [row] = await tx.query<{ outcome: string }>(
        'select outcome from public.support_action_proposals where id = $1',
        [card.proposalId],
      );
      expect(row?.outcome).toBe('denied');
    });
  });
});
