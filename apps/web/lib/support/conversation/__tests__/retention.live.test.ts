// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
const readSettingStrict = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/settings-registry', async (importOriginal) => ({
  ...(await importOriginal<SettingsRegistryModule>()),
  readSettingStrict,
}));

import { purgeExpiredConversations } from '../retention';

type SettingsRegistryModule = typeof import('@/lib/server/settings-registry');

/** The support retention sweep against PostgreSQL (D-2026-12-13-11). */
const connectionString = process.env['AGI_SUPPORT_CONVERSATION_TEST_DATABASE_URL'];
if (connectionString) {
  const address = new URL(connectionString);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(address.hostname) ||
    !/_test$/.test(address.pathname)
  ) {
    throw new Error('The retention fixture runs only against a local database ending in _test.');
  }
}

let db: DatabaseAdapter;
const keys: string[] = [];

beforeAll(() => {
  if (connectionString)
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 2 });
});
afterAll(async () => {
  if (!db) return;
  await db.execute(
    `delete from public.support_tickets where handoff_session_id in (
       select id from public.support_handoff_sessions where owner_session_key = any($1::text[]))`,
    [keys],
  );
  await db.execute(
    `delete from public.support_handoff_sessions where owner_session_key = any($1::text[])`,
    [keys],
  );
  await db.dispose();
});

async function conversation(input: { signedIn: boolean; daysIdle: number }): Promise<string> {
  const key = input.signedIn ? `user_${randomUUID().slice(0, 12)}` : `anon-${randomUUID()}`;
  keys.push(key);
  const rows = await db.query<{ id: string }>(
    `insert into public.support_handoff_sessions
       (reference_id, owner_user_id, owner_session_key, surface, status, handler, last_activity_at)
     values ($1, $2, $3, 'web-app', 'active', 'ai', now() - make_interval(days => $4::int))
     returning id`,
    [
      `AGI-20261213-${randomUUID().slice(0, 8).toUpperCase()}`,
      input.signedIn ? key : null,
      key,
      input.daysIdle,
    ],
  );
  return rows[0]!.id;
}

async function caseFor(
  conversationId: string,
  input: { signedIn: boolean; closedDaysAgo: number | null },
) {
  await db.query(
    `insert into public.support_tickets
       (user_id, name, email, subject, message, handoff_session_id, status, closed_at, escalation_reason)
     select case when $2 then s.owner_session_key end, 'Test', 'test@example.test', 'Help', 'Help',
            s.id, case when $3::int is null then 'open' else 'closed' end,
            case when $3::int is null then null else now() - make_interval(days => $3::int) end,
            'user_requested'
       from public.support_handoff_sessions s where s.id = $1`,
    [conversationId, input.signedIn, input.closedDaysAgo],
  );
}

async function exists(id: string): Promise<boolean> {
  return (
    (await db.query(`select 1 from public.support_handoff_sessions where id = $1`, [id])).length ===
    1
  );
}

// llm-guardrail-allow: needs AGI_SUPPORT_CONVERSATION_TEST_DATABASE_URL at a local disposable Postgres whose name ends in _test and holds the migration chain through 0482.
describe.skipIf(!connectionString)('support retention sweep (live PostgreSQL)', () => {
  it('deletes only what has no account and no live case, after its window', async () => {
    readSettingStrict.mockImplementation(async (key: string) =>
      key === 'AGI_SUPPORT_HANDOFF_RETENTION_DAYS' ? { value: 90 } : { value: 365 },
    );
    const oldSignedOut = await conversation({ signedIn: false, daysIdle: 120 });
    const recentSignedOut = await conversation({ signedIn: false, daysIdle: 10 });
    const oldSignedIn = await conversation({ signedIn: true, daysIdle: 400 });
    const oldWithOpenCase = await conversation({ signedIn: false, daysIdle: 400 });
    await caseFor(oldWithOpenCase, { signedIn: false, closedDaysAgo: null });
    const longClosedCase = await conversation({ signedIn: false, daysIdle: 500 });
    await caseFor(longClosedCase, { signedIn: false, closedDaysAgo: 400 });
    const recentlyClosedCase = await conversation({ signedIn: false, daysIdle: 200 });
    await caseFor(recentlyClosedCase, { signedIn: false, closedDaysAgo: 30 });
    const signedInClosedCase = await conversation({ signedIn: true, daysIdle: 900 });
    await caseFor(signedInClosedCase, { signedIn: true, closedDaysAgo: 800 });

    const result = await purgeExpiredConversations(db);

    expect(await exists(oldSignedOut)).toBe(false);
    expect(await exists(longClosedCase)).toBe(false);
    expect(await exists(recentSignedOut)).toBe(true);
    expect(await exists(oldSignedIn)).toBe(true);
    expect(await exists(oldWithOpenCase)).toBe(true);
    expect(await exists(recentlyClosedCase)).toBe(true);
    expect(await exists(signedInClosedCase)).toBe(true);
    expect(result.conversations).toBeGreaterThanOrEqual(1);
    expect(result.cases).toBeGreaterThanOrEqual(1);
    expect(result.skipped).toEqual([]);
  });

  it('deletes nothing when a window cannot be read', async () => {
    readSettingStrict.mockResolvedValue(null);
    const old = await conversation({ signedIn: false, daysIdle: 4000 });
    const result = await purgeExpiredConversations(db);
    expect(result).toEqual({ conversations: 0, cases: 0, skipped: ['conversations', 'cases'] });
    expect(await exists(old)).toBe(true);
  });
});
