import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { freeUsageRefusalMessage } from '@/lib/early-access/free-usage-program';
import { exclusiveSupportLiveDatabaseUrl } from '../../__tests__/live-database';

type IdentityModule = typeof import('@/lib/server/identity');
type LoggerModule = typeof import('@/lib/logger');
type ServiceNoticesModule = typeof import('@/lib/server/service-notices');
type UserConnectorToolsModule = typeof import('@/lib/user-connector-tools');

/**
 * A Free program stop as the support assistant meets it in production: its
 * tools run on the service connection, outside any transaction, for an account
 * whose rows are committed. Migration 0485's preview answers only on a
 * connection claimed for that account, so this is the path that told the
 * assistant "usage remains" during a stop (WEB-USAGE-FREE-STOP-NEEDS-ACCOUNT-CLAIM-01)
 * and then "a plan limit is reached" (WEB-SUPPORT-USAGE-TOOL-HIDES-PROGRAM-STOP-01).
 * The registry fixture cannot show it: inside its rolled-back transaction the
 * stop is by design not read.
 */

const warn = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn },
}));
vi.mock('@/lib/server/service-notices', async (importOriginal) => ({
  ...(await importOriginal<ServiceNoticesModule>()),
  readServiceNotices: vi.fn(async () => []),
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

const connectionString = exclusiveSupportLiveDatabaseUrl();
const database = connectionString ? new PostgresDatabaseAdapter({ connectionString }) : null;
const db = database as PostgresDatabaseAdapter;

const userId = `user_usagestop_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
let conversationId = '';
let featuresBefore: string[] | null = null;

function stopWarnings(): string[] {
  return warn.mock.calls
    .map((call) => String(call[1]))
    .filter((message) =>
      /Free (program stop not read|admission preview could not be read)/.test(message),
    );
}

async function invoker() {
  return createSupportToolInvoker({
    db,
    conversationId,
    viewer: { kind: 'customer', userId, sessionKey: userId },
  });
}

beforeAll(async () => {
  if (!database) return;
  const [controls] = await db.query<{ disabled_features: string[] }>(
    'select disabled_features from public.free_usage_controls where id',
  );
  if (!controls) throw new Error('This database has no Free usage controls row.');
  featuresBefore = controls.disabled_features;
  await db.execute('insert into public.profiles (id) values ($1)', [userId]);
  const [row] = await db.query<{ id: string }>(
    `insert into public.support_handoff_sessions
       (reference_id, owner_user_id, owner_session_key, surface, status, title)
     values ($1, $2, $3, 'web-app', 'active', 'Why can I not send a message?')
     returning id`,
    [`SUP-${randomUUID().slice(0, 8)}`, userId, userId],
  );
  conversationId = row!.id;
});

afterAll(async () => {
  if (!database) return;
  if (featuresBefore) {
    await db.execute('update public.free_usage_controls set disabled_features = $1::text[]', [
      featuresBefore,
    ]);
  }
  await db.execute('delete from public.support_handoff_sessions where owner_session_key = $1', [
    userId,
  ]);
  await db.execute('delete from public.profiles where id = $1', [userId]);
  await db.dispose();
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT_EXCLUSIVE=1 and AGI_LIVE_DATABASE_URL at a local disposable Postgres whose name ends in _test, holds the migration chain through 0485, and is used by no other test file while this runs: it pauses chat on the Free plan for the whole database, which the web test job's one shared database cannot take.
describe.skipIf(!database)(
  'support usage tools during a Free program stop (live database, exclusive)',
  () => {
    // What an account outside a cohort is told with nothing paused depends on how this
    // database's Free program is configured (a fresh one opens it by invitation only), so
    // this pins only the difference the pause makes.
    it('names no paused feature while chat is not paused', async () => {
      await db.execute(
        `update public.free_usage_controls set disabled_features = array_remove(disabled_features, 'chat')`,
      );
      warn.mockClear();

      const usage = await (
        await invoker()
      ).invoke('usage.limits', {}, { idempotencyKey: 'usage-open-1' });

      expect(usage).toMatchObject({ status: 'succeeded' });
      expect(usage.findings['stop_reason']).not.toBe('feature_paused');
      expect(stopWarnings()).toEqual([]);
    });

    it('tells the assistant the Free program has stopped turns, on the service connection, and never that a plan limit is reached', async () => {
      await db.execute(
        `update public.free_usage_controls
            set disabled_features = array_append(array_remove(disabled_features, 'chat'), 'chat')`,
      );
      warn.mockClear();
      const tools = await invoker();

      const usage = await tools.invoke('usage.limits', {}, { idempotencyKey: 'usage-stopped-1' });

      expect(usage).toMatchObject({ status: 'succeeded' });
      expect(usage.summary).not.toMatch(/plan limit/i);
      expect(usage.findings).toMatchObject({
        has_usage_remaining: false,
        stop_reason: 'feature_paused',
        stop_message: freeUsageRefusalMessage('feature_paused', null),
        stop_lifts_at: null,
      });

      const overview = await tools.invoke(
        'account.overview',
        {},
        { idempotencyKey: 'overview-stopped-1' },
      );
      expect(overview).toMatchObject({ status: 'succeeded' });
      expect(overview.findings).toMatchObject({ plan_tier: 'free', has_usage_remaining: false });

      // Read, not refused and swallowed: neither tool fell back to "the stop could not be read".
      expect(stopWarnings()).toEqual([]);
      // The claim the read bound ended with it: the service connection is unclaimed again.
      const [after] = await db.query<{ claim: string | null; role: string }>(
        'select public.current_app_user_id() as claim, current_user::text as role',
      );
      expect(after?.claim || null).toBeNull();
      expect(after?.role).not.toBe('app_rls');

      const runs = await db.query<{ tool: string; status: string }>(
        `select tool, status from public.support_tool_runs
          where session_id = $1 and tool in ('usage.limits', 'account.overview')
          order by started_at, id`,
        [conversationId],
      );
      expect(runs.filter((run) => run.status !== 'succeeded')).toEqual([]);
      expect(runs.length).toBe(3);
    });
  },
);
