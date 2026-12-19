import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

type IdentityModule = typeof import('@/lib/server/identity');
type LoggerModule = typeof import('@/lib/logger');
type ServiceNoticesModule = typeof import('@/lib/server/service-notices');
type UserConnectorToolsModule = typeof import('@/lib/user-connector-tools');

/**
 * The tool registry against a real database (the migration 0475 schema): who
 * may run a tool on which conversation, what lands in support_tool_runs, and
 * that a repeated key replays instead of running twice. Each case runs in a
 * transaction that is rolled back. Opt in with AGI_TEST_LIVE_SUPPORT_TOOLS=1
 * and AGI_LIVE_DATABASE_URL on a loopback host.
 */

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}
const live =
  process.env['AGI_TEST_LIVE_SUPPORT_TOOLS'] === '1' && isLoopbackDatabase(liveDatabaseUrl);

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/service-notices', async (importOriginal) => ({
  ...(await importOriginal<ServiceNoticesModule>()),
  readServiceNotices: vi.fn(async () => [
    {
      id: 'incident-1',
      kind: 'incident',
      tone: 'warning',
      scope: 'product',
      message: 'Some chats answer slowly.',
      href: '/status',
      linkLabel: 'Status',
    },
  ]),
}));

vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityUser: vi.fn(async () => null),
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<UserConnectorToolsModule>()),
  getOperatorMappedConnectorIds: () => new Set<string>(),
  getUserGithubInstallations: vi.fn(async () => []),
  getUserCustomConnectorSummaries: vi.fn(async () => []),
}));

const { createSupportToolInvoker } = await import('../registry');
const { SupportToolRefusal } = await import('../types');

class RollBack extends Error {}

const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

async function inRolledBackTransaction(run: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  try {
    await database!.transaction(async (tx) => {
      await run(tx);
      throw new RollBack();
    });
  } catch (error) {
    if (!(error instanceof RollBack)) throw error;
  }
}

async function seedAccount(tx: DatabaseAdapter): Promise<string> {
  const userId = `user_tooltest_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  await tx.execute('insert into public.profiles (id) values ($1)', [userId]);
  return userId;
}

async function seedConversation(
  tx: DatabaseAdapter,
  owner: { userId: string | null; sessionKey: string },
  title = 'Help with my plan',
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.support_handoff_sessions
       (reference_id, owner_user_id, owner_session_key, surface, status, title)
     values ($1, $2, $3, 'web-app', 'active', $4)
     returning id`,
    [`SUP-${randomUUID().slice(0, 8)}`, owner.userId, owner.sessionKey, title],
  );
  return row!.id;
}

async function runsOf(tx: DatabaseAdapter, conversationId: string) {
  return tx.query<{ tool: string; status: string; error_code: string | null; actor_kind: string }>(
    `select tool, status, error_code, actor_kind from public.support_tool_runs
      where session_id = $1 order by started_at, id`,
    [conversationId],
  );
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT_TOOLS=1 and AGI_LIVE_DATABASE_URL at a loopback Postgres holding the migration chain through 0482; every write runs in a transaction that is rolled back.
describe.skipIf(!live)('support tool registry (live database)', () => {
  it('lets the owner run a tool and records a verified, redacted finding', async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await seedAccount(tx);
      await tx.execute(
        `insert into public.user_connectors (user_id, connector_id, auth_type, is_active)
         values ($1, 'github', 'oauth', true), ($1, 'notion', 'oauth', false)`,
        [userId],
      );
      const conversationId = await seedConversation(tx, { userId, sessionKey: userId });
      const invoker = await createSupportToolInvoker({
        db: tx,
        conversationId,
        viewer: { kind: 'customer', userId, sessionKey: userId },
      });

      const result = await invoker.invoke(
        'integrations.status',
        {},
        { idempotencyKey: 'turn-1:a' },
      );
      expect(result.status).toBe('succeeded');
      expect(result.findings['active_count']).toBe(1);
      expect(result.findings['connectors']).toHaveLength(2);

      const runs = await runsOf(tx, conversationId);
      expect(runs).toEqual([
        { tool: 'integrations.status', status: 'succeeded', error_code: null, actor_kind: 'ai' },
      ]);
    });
  });

  it('replays a repeated key instead of running the tool again', async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await seedAccount(tx);
      const conversationId = await seedConversation(tx, { userId, sessionKey: userId });
      const invoker = await createSupportToolInvoker({
        db: tx,
        conversationId,
        viewer: { kind: 'customer', userId, sessionKey: userId },
      });
      const first = await invoker.invoke('service.status', {}, { idempotencyKey: 'turn-2:a' });
      const second = await invoker.invoke('service.status', {}, { idempotencyKey: 'turn-2:a' });
      expect(second.runId).toBe(first.runId);
      expect(second.replayed).toBe(true);
      expect(second.findings).toEqual(first.findings);
      expect(await runsOf(tx, conversationId)).toHaveLength(1);
    });
  });

  it('never replays another conversation’s run for the same key', async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await seedAccount(tx);
      const first = await seedConversation(tx, { userId, sessionKey: userId });
      const second = await seedConversation(tx, { userId, sessionKey: userId });
      const viewer = { kind: 'customer' as const, userId, sessionKey: userId };
      const a = await (
        await createSupportToolInvoker({ db: tx, conversationId: first, viewer })
      ).invoke('service.status', {}, { idempotencyKey: 'shared-key' });
      const b = await (
        await createSupportToolInvoker({ db: tx, conversationId: second, viewer })
      ).invoke('service.status', {}, { idempotencyKey: 'shared-key' });
      expect(b.runId).not.toBe(a.runId);
      expect(b.replayed).toBeUndefined();
    });
  });

  it('refuses a customer who does not own the conversation, as not found', async () => {
    await inRolledBackTransaction(async (tx) => {
      const owner = await seedAccount(tx);
      const intruder = await seedAccount(tx);
      const conversationId = await seedConversation(tx, { userId: owner, sessionKey: owner });
      await expect(
        createSupportToolInvoker({
          db: tx,
          conversationId,
          viewer: { kind: 'customer', userId: intruder, sessionKey: intruder },
        }),
      ).rejects.toMatchObject({ code: 'conversation_not_found' });
      await expect(
        createSupportToolInvoker({
          db: tx,
          conversationId: randomUUID(),
          viewer: { kind: 'customer', userId: owner, sessionKey: owner },
        }),
      ).rejects.toBeInstanceOf(SupportToolRefusal);
    });
  });

  it('refuses every viewer but the claiming account once an anonymous conversation is claimed', async () => {
    await inRolledBackTransaction(async (tx) => {
      const claimer = await seedAccount(tx);
      const other = await seedAccount(tx);
      const cookie = `anon_${randomUUID()}`;
      // As claimAnonymousConversations leaves it: both owner columns name the account.
      const conversationId = await seedConversation(tx, { userId: claimer, sessionKey: claimer });
      // A row whose cookie key survived a claim must still answer only to the account.
      const halfClaimed = await seedConversation(tx, { userId: claimer, sessionKey: cookie });
      await expect(
        createSupportToolInvoker({
          db: tx,
          conversationId: halfClaimed,
          viewer: { kind: 'customer', userId: other, sessionKey: cookie },
        }),
      ).rejects.toMatchObject({ code: 'conversation_not_found' });
      for (const viewer of [
        { kind: 'customer' as const, userId: other, sessionKey: cookie },
        { kind: 'customer' as const, userId: other, sessionKey: other },
        { kind: 'customer' as const, userId: null, sessionKey: cookie },
      ]) {
        await expect(
          createSupportToolInvoker({ db: tx, conversationId, viewer }),
        ).rejects.toMatchObject({
          code: 'conversation_not_found',
        });
      }
      const owner = await createSupportToolInvoker({
        db: tx,
        conversationId,
        viewer: { kind: 'customer', userId: claimer, sessionKey: claimer },
      });
      expect(owner.definitions().some((tool) => tool.name === 'billing.transactions')).toBe(true);
    });
  });

  it.each(['recovery', 'appeal'])(
    'runs nothing for the customer on a %s case, whose identity is not proven',
    async (reason) => {
      await inRolledBackTransaction(async (tx) => {
        const userId = await seedAccount(tx);
        const conversationId = await seedConversation(tx, { userId, sessionKey: userId });
        await tx.execute(
          `insert into public.support_tickets
             (user_id, name, email, subject, message, handoff_session_id, escalation_reason, category)
           values ($1, 'QA', 'qa@example.test', 'Help', 'Help', $2, $3, 'account_access')`,
          [userId, conversationId, reason],
        );
        await expect(
          createSupportToolInvoker({
            db: tx,
            conversationId,
            viewer: { kind: 'customer', userId, sessionKey: userId },
          }),
        ).rejects.toMatchObject({ code: 'identity_not_verified' });
      });
    },
  );

  it('reads no account for a signed-out conversation and records the refusal', async () => {
    await inRolledBackTransaction(async (tx) => {
      const anon = `anon_${randomUUID()}`;
      const conversationId = await seedConversation(tx, { userId: null, sessionKey: anon });
      const invoker = await createSupportToolInvoker({
        db: tx,
        conversationId,
        viewer: { kind: 'customer', userId: null, sessionKey: anon },
      });
      expect(invoker.definitions().map((tool) => tool.name)).toEqual(['service.status']);
      const refused = await invoker.invoke(
        'billing.transactions',
        {},
        { idempotencyKey: 'anon-key-1' },
      );
      expect(refused).toMatchObject({ status: 'refused', errorCode: 'sign_in_required' });
      const status = await invoker.invoke('service.status', {}, { idempotencyKey: 'anon-key-2' });
      expect(status.status).toBe('succeeded');
      expect(await runsOf(tx, conversationId)).toEqual([
        {
          tool: 'billing.transactions',
          status: 'refused',
          error_code: 'sign_in_required',
          actor_kind: 'ai',
        },
        { tool: 'service.status', status: 'succeeded', error_code: null, actor_kind: 'ai' },
      ]);
    });
  });

  it('records refusals for unknown tools, bad input and a missing key', async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await seedAccount(tx);
      const conversationId = await seedConversation(tx, { userId, sessionKey: userId });
      const invoker = await createSupportToolInvoker({
        db: tx,
        conversationId,
        viewer: { kind: 'customer', userId, sessionKey: userId },
      });
      expect(
        await invoker.invoke('sql.run', { query: 'select 1' }, { idempotencyKey: 'key-unknown-1' }),
      ).toMatchObject({ status: 'refused', errorCode: 'unknown_tool' });
      expect(
        await invoker.invoke(
          'integrations.status',
          { userId: 'someone_else' },
          { idempotencyKey: 'key-input-1' },
        ),
      ).toMatchObject({ status: 'refused', errorCode: 'invalid_input' });
      expect(
        await invoker.invoke('integrations.status', {}, { idempotencyKey: 'x' }),
      ).toMatchObject({
        status: 'refused',
        errorCode: 'invalid_idempotency_key',
      });
      const runs = await runsOf(tx, conversationId);
      expect(runs.map((run) => run.error_code)).toEqual([
        'unknown_tool',
        'invalid_input',
        'invalid_idempotency_key',
      ]);
    });
  });

  it('lets a Support specialist read but not offer actions, and refuses other roles', async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await seedAccount(tx);
      const conversationId = await seedConversation(tx, { userId, sessionKey: userId });
      const support = await createSupportToolInvoker({
        db: tx,
        conversationId,
        viewer: {
          kind: 'staff',
          userId: 'staff_support_1',
          staff: { kind: 'staff', role: 'support', email: 'support@example.test' },
        },
      });
      expect(support.definitions().every((tool) => tool.kind === 'read')).toBe(true);
      const read = await support.invoke(
        'diagnostics.recent_errors',
        {},
        { idempotencyKey: 'staff-key-1' },
      );
      expect(read.status).toBe('succeeded');
      const [run] = await tx.query<{ actor_kind: string; actor_user_id: string }>(
        `select actor_kind, actor_user_id from public.support_tool_runs where id = $1`,
        [read.runId],
      );
      expect(run).toEqual({ actor_kind: 'staff', actor_user_id: 'staff_support_1' });

      await expect(
        createSupportToolInvoker({
          db: tx,
          conversationId,
          viewer: {
            kind: 'staff',
            userId: 'staff_analyst_1',
            staff: { kind: 'staff', role: 'analyst', email: 'analyst@example.test' },
          },
        }),
      ).rejects.toMatchObject({ code: 'conversation_not_found' });
    });
  });

  it('reads the subscription, usage and account of a Free account', async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await seedAccount(tx);
      const conversationId = await seedConversation(tx, { userId, sessionKey: userId });
      const invoker = await createSupportToolInvoker({
        db: tx,
        conversationId,
        viewer: { kind: 'customer', userId, sessionKey: userId },
      });
      const subscription = await invoker.invoke(
        'billing.subscription',
        {},
        { idempotencyKey: 'sub-key-1' },
      );
      expect(subscription).toMatchObject({
        status: 'succeeded',
        findings: { plan_tier: 'free', subscription_source: 'none', changeable_here: false },
      });
      const usage = await invoker.invoke('usage.limits', {}, { idempotencyKey: 'usage-key-1' });
      expect(usage.status).toBe('succeeded');
      expect(typeof usage.findings['has_usage_remaining']).toBe('boolean');
      const overview = await invoker.invoke(
        'account.overview',
        {},
        { idempotencyKey: 'overview-key-1' },
      );
      expect(overview).toMatchObject({
        status: 'succeeded',
        findings: { plan_tier: 'free', email_verification_state: 'unknown' },
      });
    });
  });

  it('lists the earlier conversations of the same owner only', async () => {
    await inRolledBackTransaction(async (tx) => {
      const userId = await seedAccount(tx);
      const other = await seedAccount(tx);
      await seedConversation(tx, { userId, sessionKey: userId }, 'Earlier question');
      await seedConversation(tx, { userId: other, sessionKey: other }, 'Someone else');
      const current = await seedConversation(tx, { userId, sessionKey: userId }, 'Now');
      const invoker = await createSupportToolInvoker({
        db: tx,
        conversationId: current,
        viewer: { kind: 'customer', userId, sessionKey: userId },
      });
      const result = await invoker.invoke(
        'support.prior_conversations',
        {},
        { idempotencyKey: 'prior-key-1' },
      );
      expect(result.findings['earlier_conversations']).toBe(1);
      expect(result.findings['conversations']).toEqual([
        expect.objectContaining({ title: 'Earlier question' }),
      ]);
    });
  });
});
