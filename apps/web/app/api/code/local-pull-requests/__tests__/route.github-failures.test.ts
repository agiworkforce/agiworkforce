import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

// The route, the local pull request service and the GitHub readers all run for
// real. Only GitHub's network answers, the installation lookup (database) and
// the installation token mint (database and App JWT) are stubbed, so every
// status below is what this route answers for that GitHub answer.
const mocks = vi.hoisted(() => ({
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  getUserScopedDb: vi.fn(),
  recordAuditEvent: vi.fn(),
  getInstallationAccessToken: vi.fn(),
  getUserGithubInstallations: vi.fn(),
}));

vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/csrf', () => ({
  generateCsrfToken: vi.fn(),
  getOrCreateAnonSession: vi.fn(),
  getSessionIdFromRequest: vi.fn(),
  isBearerTokenValid: vi.fn(),
  readCookie: vi.fn(),
  resetCsrfCache: vi.fn(),
  validateCsrfFromRequest: vi.fn(),
  verifyCsrfToken: vi.fn(),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', () => ({
  REDIS_OUTAGE_POLICY_ENV: 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY',
  acquireManagedTurnSlot: vi.fn(),
  checkRateLimit: vi.fn(),
  clientIpRateLimitIdentifier: vi.fn(),
  getClientIpForRateLimit: vi.fn(),
  isSharedStoreQuotaExhausted: vi.fn(),
  rateLimitConfigs: vi.fn(),
  readManagedTurnSlots: vi.fn(),
  resolveRedisOutagePolicy: vi.fn(),
  resolveTierRateLimit: vi.fn(),
  withRateLimitHandler: vi.fn(),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/server/rls-db', () => ({
  ACTIVE_ORG_HEADER: vi.fn(),
  getCurrentUserRlsDb: vi.fn(),
  getVerifiedBearerUserScopedDb: vi.fn(),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/security-audit', () => ({
  BLOCK_APPEAL_PATH: '/support',
  SECURITY_EVENT_ACTIVITY_REDIS_KEY: 'agi-security-audit:pending-anomaly-check',
  auditEnvelopeFields: vi.fn(),
  auditRetentionClassFor: vi.fn(),
  consumePendingSecurityAnomalyCheck: vi.fn(),
  getClientIp: vi.fn(),
  logAuthFailure: vi.fn(),
  logAuthorizationFailure: vi.fn(),
  logCsrfFailure: vi.fn(),
  logInvalidSignature: vi.fn(),
  logRateLimitExceeded: vi.fn(),
  logSecurityEvent: vi.fn(),
  logSuspiciousActivity: vi.fn(),
  sanitizeAuditDetail: vi.fn(),
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/github-app', async (importOriginal) => ({
  ...(await importOriginal<GitHubAppModule>()),
  getInstallationAccessToken: mocks.getInstallationAccessToken,
  isGitHubAppConfigured: () => true,
  isGitHubInstallationLinkingAvailable: () => true,
}));
vi.mock('@/lib/user-connector-tools', () => ({
  getUserGithubInstallations: mocks.getUserGithubInstallations,
}));

import {
  GitHubInstallationAccessError,
  describeGitHubInstallationRefusal,
} from '@/lib/github-installation-access';
import { GET, POST } from '../route';

type GitHubAppModule = typeof import('@/lib/github-app');
type Endpoint = 'list' | 'pull' | 'reviews' | 'checks' | 'create';
type Answer = () => Response | Promise<Response>;

const REMOTE = 'https://github.com/acme/app.git';
const HEAD_SHA = 'abc123';
const REFUSED = describeGitHubInstallationRefusal(
  new GitHubInstallationAccessError(403, 'repositories'),
  'app',
  'read',
);
const RECONNECT = { message: REFUSED.message, details: { reason: 'github_reconnect_required' } };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Answer {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    });
}

const notAccessible = json(403, { message: 'Resource not accessible by integration' });
const badCredentials = json(401, { message: 'Bad credentials' });
const rateLimited = json(
  403,
  { message: 'You have exceeded a secondary rate limit.' },
  { 'retry-after': '120' },
);
const badGateway = json(502, { message: 'Server Error' });
const unreachable: Answer = () => Promise.reject(new TypeError('fetch failed'));

const healthy: Record<Endpoint, Answer> = {
  list: json(200, [{ number: 12, html_url: 'https://github.com/acme/app/pull/12' }]),
  pull: json(200, { number: 12, state: 'open', draft: false, head: { sha: HEAD_SHA } }),
  reviews: json(200, []),
  checks: json(200, { check_runs: [{ name: 'ci', status: 'completed', conclusion: 'success' }] }),
  create: json(422, { message: 'Validation Failed: A pull request already exists for acme:fix.' }),
};

let answers: Record<Endpoint, Answer>;

function endpointOf(input: RequestInfo | URL, init?: RequestInit): Endpoint {
  const url = new URL(typeof input === 'string' ? input : input.toString());
  const path = url.pathname;
  if (path === '/repos/acme/app/pulls' && init?.method === 'POST') return 'create';
  if (path === '/repos/acme/app/pulls' && url.searchParams.get('state') === 'open') return 'list';
  if (path === '/repos/acme/app/pulls/12') return 'pull';
  if (path === '/repos/acme/app/pulls/12/reviews') return 'reviews';
  if (path === `/repos/acme/app/commits/${HEAD_SHA}/check-runs`) return 'checks';
  throw new Error(`Unexpected GitHub request: ${init?.method ?? 'GET'} ${url.toString()}`);
}

function read(): Promise<Response> {
  return GET(
    new NextRequest(
      `http://localhost/api/code/local-pull-requests?remoteUrl=${encodeURIComponent(REMOTE)}&head=fix&base=main`,
    ),
  );
}

function open(): Promise<Response> {
  return POST(
    new NextRequest('http://localhost/api/code/local-pull-requests', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ remoteUrl: REMOTE, head: 'fix', base: 'main', title: 'Fix it' }),
    }),
  );
}

async function expectReconnect(response: Response): Promise<void> {
  expect(response.status).toBe(422);
  expect(response.headers.get('retry-after')).toBeNull();
  expect((await response.json()).error).toMatchObject(RECONNECT);
}

async function expectWait(response: Response, retryAfter: string, message: string) {
  expect(response.status).toBe(503);
  expect(response.headers.get('retry-after')).toBe(retryAfter);
  expect((await response.json()).error.message).toBe(message);
}

const WAIT_TWO_MINUTES = 'GitHub is not answering right now. Try again in about 2 minutes.';
const WAIT_SHORTLY = 'GitHub is not answering right now. Try again shortly.';

beforeEach(() => {
  vi.clearAllMocks();
  answers = { ...healthy };
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => answers[endpointOf(input, init)]()),
  );
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.getUserScopedDb.mockResolvedValue({ db: {}, userId: 'user-1' });
  mocks.getInstallationAccessToken.mockResolvedValue('ghs_test');
  mocks.getUserGithubInstallations.mockResolvedValue([
    { installationId: 7, verifiedRepositories: ['acme/app'], writableRepositories: ['acme/app'] },
  ]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GET /api/code/local-pull-requests against GitHub', () => {
  it('answers the found pull request when GitHub answers every read', async () => {
    const response = await read();

    expect(response.status).toBe(200);
    expect((await response.json()).pullRequest).toEqual({
      number: 12,
      url: 'https://github.com/acme/app/pull/12',
      state: 'open',
      checks: 'passing',
    });
  });

  describe('when the open pull request listing fails', () => {
    it('asks the reader to reconnect when GitHub refuses the token with 403', async () => {
      answers.list = notAccessible;
      await expectReconnect(await read());
    });

    it('asks the reader to reconnect when GitHub refuses the token with 401', async () => {
      answers.list = badCredentials;
      await expectReconnect(await read());
    });

    it("answers 503 with GitHub's wait when the listing is rate limited", async () => {
      answers.list = rateLimited;
      await expectWait(await read(), '120', WAIT_TWO_MINUTES);
    });

    it('answers 503 with retry advice when GitHub answers 5xx', async () => {
      answers.list = badGateway;
      await expectWait(await read(), '5', WAIT_SHORTLY);
    });

    it('answers 503 with retry advice when GitHub cannot be reached', async () => {
      answers.list = unreachable;
      await expectWait(await read(), '5', WAIT_SHORTLY);
    });
  });

  describe('when a status read of the found pull request fails', () => {
    it('asks the reader to reconnect when GitHub refuses the pull request read with 401', async () => {
      answers.pull = badCredentials;
      await expectReconnect(await read());
    });

    it('asks the reader to reconnect when GitHub refuses the check runs read with 403', async () => {
      answers.checks = notAccessible;
      await expectReconnect(await read());
    });

    it("answers 503 with GitHub's wait when the reviews read is rate limited", async () => {
      answers.reviews = rateLimited;
      await expectWait(await read(), '120', WAIT_TWO_MINUTES);
    });

    it('answers 503 with retry advice when the pull request read answers 5xx', async () => {
      answers.pull = badGateway;
      await expectWait(await read(), '5', WAIT_SHORTLY);
    });
  });

  it('answers a refused installation token with the same 422 as the session service', async () => {
    mocks.getInstallationAccessToken.mockRejectedValue(
      new GitHubInstallationAccessError(403, 'token'),
    );
    await expectReconnect(await read());
  });
});

describe('POST /api/code/local-pull-requests against GitHub', () => {
  it("answers 503 with GitHub's wait when the already-open lookup is rate limited", async () => {
    answers.list = rateLimited;

    await expectWait(await open(), '120', WAIT_TWO_MINUTES);
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('asks the reader to reconnect when the already-open pull request cannot be read', async () => {
    answers.pull = badCredentials;

    await expectReconnect(await open());
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('answers a refused write token with the same 422 as the session service', async () => {
    mocks.getInstallationAccessToken.mockRejectedValue(
      new GitHubInstallationAccessError(403, 'token'),
    );
    await expectReconnect(await open());
  });

  it('keeps a link that never recorded its push access a 400, as the session service does', async () => {
    mocks.getUserGithubInstallations.mockResolvedValue([
      { installationId: 7, verifiedRepositories: ['acme/app'], writableRepositories: null },
    ]);

    const response = await open();

    expect(response.status).toBe(400);
    expect(response.headers.get('retry-after')).toBeNull();
    expect((await response.json()).error.details).toEqual({
      reason: 'github_reconnect_required',
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
