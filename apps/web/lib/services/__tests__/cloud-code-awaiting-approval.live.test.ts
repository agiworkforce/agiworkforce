// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
const { getCloudCodeSession, listCloudCodeSessions } =
  await import('../cloud-code-session-service');

class RollBack extends Error {}

const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

async function inRolledBackTransaction(work: (tx: DatabaseAdapter) => Promise<void>) {
  await database!
    .transaction(async (tx) => {
      await work(tx);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

async function sessionWithApproval(
  tx: DatabaseAdapter,
  userId: string,
  {
    turnState = 'awaiting_approval',
    approvalState = 'pending',
    expiresIn = '30 minutes',
  }: { turnState?: string; approvalState?: string; expiresIn?: string } = {},
): Promise<string> {
  const [session] = await tx.query<{ id: string }>(
    `insert into cloud_code_sessions (user_id, request_id, title, state)
     values ($1, $2, 'Upgrade the linter', 'ready') returning id`,
    [userId, randomUUID()],
  );
  const [turn] = await tx.query<{ id: string }>(
    `insert into cloud_code_agent_turns (session_id, user_id, goal, idempotency_key, state)
     values ($1, $2, 'upgrade it', $3, $4) returning id`,
    [session!.id, userId, randomUUID(), turnState],
  );
  await tx.query(
    `insert into cloud_code_agent_approvals (turn_id, step_index, command, reason, state, expires_at)
     values ($1, 0, 'pnpm add eslint', 'It changes a dependency.', $2, now() + $3::interval)`,
    [turn!.id, approvalState, expiresIn],
  );
  return session!.id;
}

describe.runIf(live)('which Code sessions wait for an approval', () => {
  it('marks the session in the list and when it is read alone', async () => {
    await inRolledBackTransaction(async (tx) => {
      const owner = { userId: randomUUID(), organizationId: null };
      const waiting = await sessionWithApproval(tx, owner.userId);

      const listed = await listCloudCodeSessions(tx, owner, 'open');
      expect(listed.map((row) => [row.id, row.awaitingApproval])).toEqual([[waiting, true]]);
      expect((await getCloudCodeSession(tx, owner, waiting)).awaitingApproval).toBe(true);
    });
  });

  it('never marks a session for an approval that belongs to another person', async () => {
    await inRolledBackTransaction(async (tx) => {
      const owner = { userId: randomUUID(), organizationId: null };
      const mine = await sessionWithApproval(tx, owner.userId, { approvalState: 'approved' });
      const theirs = await sessionWithApproval(tx, randomUUID());

      const listed = await listCloudCodeSessions(tx, owner);
      expect(listed.map((row) => [row.id, row.awaitingApproval])).toEqual([[mine, false]]);
      await expect(getCloudCodeSession(tx, owner, theirs)).rejects.toThrow(
        'Code session not found',
      );
    });
  });

  it.each([
    ['has expired', { expiresIn: '-1 minute' }],
    ['belongs to a turn that ended', { turnState: 'completed' }],
    ['was already answered', { approvalState: 'rejected' }],
  ])('does not count an approval that %s', async (_name, row) => {
    await inRolledBackTransaction(async (tx) => {
      const owner = { userId: randomUUID(), organizationId: null };
      await sessionWithApproval(tx, owner.userId, row);

      const [listed] = await listCloudCodeSessions(tx, owner);
      expect(listed?.awaitingApproval).toBe(false);
    });
  });
});
