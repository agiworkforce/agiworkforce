// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type NextServerModule = typeof import('next/server');
type KeyValueModule = typeof import('@/lib/server/key-value');
type ClerkServerModule = typeof import('@clerk/nextjs/server');
type ClerkBackendModule = typeof import('@clerk/backend');
type SightingsModule = typeof import('@/lib/server/session-sightings');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ScopedDbModule = typeof import('@/lib/server/claimed-user-scope-db');

/**
 * The account gate itself decides here, so both routes run against the real `lib/api-auth`: only
 * the sign-in service and the database are stand-ins.
 */
const state = vi.hoisted(() => ({
  subject: null as string | null,
  statuses: new Map<string, string>(),
  erased: new Set<string>(),
  stored: [] as unknown[][],
}));

vi.mock('server-only', () => ({}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: () => undefined,
}));
vi.mock('@clerk/nextjs/server', async (importOriginal) => ({
  ...(await importOriginal<ClerkServerModule>()),
  auth: async () => ({ userId: state.subject, sessionId: null, getToken: async () => null }),
  clerkClient: async () => ({ users: { getUser: async () => null }, sessions: {} }),
}));
vi.mock('@clerk/backend', async (importOriginal) => ({
  ...(await importOriginal<ClerkBackendModule>()),
  verifyToken: async (token: string) => {
    if (token !== 'a-real-token') throw new Error('bad token');
    return { sub: 'user-suspended', sid: 'session-1' };
  },
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => null,
}));
vi.mock('@/lib/server/session-sightings', async (importOriginal) => ({
  ...(await importOriginal<SightingsModule>()),
  noteSessionSighting: vi.fn(),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: async () => null,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: async () => null,
  checkRateLimit: async () => ({ success: true, countedBySharedStore: true }),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

async function answer(sql: string, params: unknown[] = []): Promise<unknown[]> {
  const statement = sql.toLowerCase();
  if (statement.includes('insert into public.feedback')) {
    state.stored.push(params);
    return [{ id: 'stored' }];
  }
  if (statement.includes('left join public.identities')) {
    const accountId = params[1] as string;
    return [
      { identity_id: 'identity', account_id: accountId, erased: state.erased.has(accountId) },
    ];
  }
  if (statement.includes('account_status')) {
    return [
      {
        account_status: state.statuses.get(params[0] as string) ?? null,
        deletion_scheduled_for: null,
        erased: false,
      },
    ];
  }
  return [];
}
const { database } = vi.hoisted(() => ({ database: { current: null as unknown } }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => database.current,
}));
vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ScopedDbModule>()),
  createClaimedUserScopedDb: () => database.current,
}));

import { POST } from './route';
import { POST as postFromInstalledApp } from '../mobile/feedback/route';

database.current = {
  query: answer,
  execute: async () => 0,
  transaction: async (run: (tx: unknown) => unknown) => run(database.current),
};

const report = (writtenBy?: string | null) => ({
  ...(writtenBy === undefined ? {} : { written_by: writtenBy }),
  subject: 'Something is broken · Web chat',
  message: 'I cannot open my account.',
  metadata: { source: 'web', type: 'bug', platform: 'web', version: '1', user_agent: 'test' },
});

function send(body: object, headers: Record<string, string> = {}, post: typeof POST = POST) {
  return post(
    new NextRequest('http://localhost/api/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }),
  );
}

const storedUnder = () => state.stored.map(([userId]) => userId);

afterEach(() => vi.unstubAllEnvs());

beforeEach(() => {
  vi.stubEnv('CLERK_SECRET_KEY', 'test-clerk-secret-key');
  state.subject = 'user-suspended';
  state.statuses = new Map([['user-suspended', 'suspended']]);
  state.erased.clear();
  state.stored = [];
});

describe('a report from an account that is restricted', () => {
  it('is stored, and under nobody, when its own page sends it', async () => {
    const response = await send(report('user-suspended'));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ success: true });
    expect(storedUnder()).toEqual([null]);
  });

  it('is stored for an app that sends the token of the account', async () => {
    const headers = { authorization: 'Bearer a-real-token' };
    expect((await send(report(), headers)).status).toBe(200);
    const fromInstalledApp = await send(
      { type: 'bug', message: 'I cannot open my account.' },
      headers,
      postFromInstalledApp as typeof POST,
    );
    expect(fromInstalledApp.status).toBe(200);
    expect(storedUnder()).toEqual([null, null]);
  });

  it('is still refused a rating, with the reason of the gate', async () => {
    const response = await send(
      {
        ...report(),
        metadata: {
          ...report().metadata,
          type: undefined,
          feedback_context: 'response_rating',
          rating: 'up',
          message_id: 'answer-1',
        },
      },
      { authorization: 'Bearer a-real-token' },
    );
    expect(response.status).toBe(403);
  });
});

describe('a report that is not the sender\u2019s', () => {
  it('waits while the words are of another account than the restricted one', async () => {
    expect((await send(report('user-other'))).status).toBe(401);
    expect(state.stored).toEqual([]);
  });

  it('waits when nobody is signed in, and when the account no longer exists', async () => {
    state.subject = null;
    expect((await send(report('user-suspended'))).status).toBe(401);
    state.subject = 'user-suspended';
    state.erased.add('user-suspended');
    expect((await send(report('user-suspended'))).status).toBe(401);
    expect(state.stored).toEqual([]);
  });

  it('is refused under a token that proves nobody', async () => {
    const response = await send(report(), { authorization: 'Bearer made-up' });
    expect(response.status).toBe(401);
    expect(state.stored).toEqual([]);
  });
});
