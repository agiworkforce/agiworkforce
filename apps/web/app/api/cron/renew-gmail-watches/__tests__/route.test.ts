import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  renewGmailWatches: vi.fn(),
  sweepDisconnectedGoogleResults: vi.fn(),
  db: { query: vi.fn() },
}));

vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', () => ({
  REDIS_OUTAGE_POLICY_ENV: 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY',
  acquireManagedTurnSlot: vi.fn(),
  checkRateLimit: vi.fn(),
  clientIpRateLimitIdentifier: vi.fn(),
  isSharedStoreQuotaExhausted: vi.fn(),
  rateLimitConfigs: vi.fn(),
  readManagedTurnSlots: vi.fn(),
  resolveRedisOutagePolicy: vi.fn(),
  resolveTierRateLimit: vi.fn(),
  withRateLimit: vi.fn(),
  withRateLimitHandler: vi.fn(),
  getClientIpForRateLimit: vi.fn(() => '203.0.113.7'),
}));
vi.mock('@/lib/server/neon-db', () => ({
  getStripeWebhookDb: vi.fn(),
  getNeonDb: () => mocks.db,
}));
vi.mock('@/lib/triggers/gmail-watch', () => ({
  GMAIL_PUBSUB_TOPIC_ENV: 'GMAIL_PUBSUB_TOPIC',
  readGmailNotice: vi.fn(),
  registerGmailWatch: vi.fn(),
  releaseGmailWatch: vi.fn(),
  startGmailWatch: vi.fn(),
  renewGmailWatches: mocks.renewGmailWatches,
}));

vi.mock('@/lib/connectors/google-disconnect-results', () => ({
  CONNECTOR_RESULT_REMOVED_TEXT: 'removed',
  connectorResultsNotice: vi.fn(),
  removeDisconnectedGoogleResults: vi.fn(),
  sweepDisconnectedGoogleResults: mocks.sweepDisconnectedGoogleResults,
}));

import { resetCronAuthThrottleForTests } from '@/lib/server/cron-auth';
import { GET } from '../route';

const SWEPT = { connections: 2, finished: 1, failed: 0 };
const SECRET = 'cron-secret-with-at-least-thirty-two-chars';

function request(authorization?: string): NextRequest {
  return new NextRequest('https://example.test/api/cron/renew-gmail-watches', {
    headers: authorization ? { authorization } : {},
  });
}

describe('/api/cron/renew-gmail-watches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCronAuthThrottleForTests();
    vi.stubEnv('CRON_SECRET', SECRET);
    mocks.sweepDisconnectedGoogleResults.mockResolvedValue(SWEPT);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuses a request without the cron secret', async () => {
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(mocks.renewGmailWatches).not.toHaveBeenCalled();
  });

  it('refuses a request with the wrong cron secret', async () => {
    const response = await GET(request(`Bearer ${SECRET}x`));
    expect(response.status).toBe(401);
    expect(mocks.renewGmailWatches).not.toHaveBeenCalled();
  });

  it('refuses every request when no cron secret is configured', async () => {
    vi.stubEnv('CRON_SECRET', '');
    const response = await GET(request(`Bearer ${SECRET}`));
    expect(response.status).toBe(401);
    expect(mocks.renewGmailWatches).not.toHaveBeenCalled();
  });

  it('renews the watches and returns the summary when the secret matches', async () => {
    mocks.renewGmailWatches.mockResolvedValue({ renewed: 4, failed: 1, queued: 0 });
    const response = await GET(request(`Bearer ${SECRET}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      renewed: 4,
      failed: 1,
      queued: 0,
      disconnectedResults: SWEPT,
    });
    expect(mocks.renewGmailWatches).toHaveBeenCalledWith(mocks.db);
  });

  it('renews the watches when the removal fails, and removes when the renewal fails', async () => {
    mocks.sweepDisconnectedGoogleResults.mockRejectedValueOnce(new Error('column missing'));
    mocks.renewGmailWatches.mockResolvedValueOnce({ renewed: 1, failed: 0, queued: 0 });
    expect((await GET(request(`Bearer ${SECRET}`))).status).toBe(500);
    expect(mocks.renewGmailWatches).toHaveBeenCalledWith(mocks.db);

    mocks.renewGmailWatches.mockRejectedValueOnce(new Error('provider down'));
    expect((await GET(request(`Bearer ${SECRET}`))).status).toBe(500);
    expect(mocks.sweepDisconnectedGoogleResults).toHaveBeenCalledTimes(2);
  });

  it('renews before the removal, which may use most of the time the route has', async () => {
    mocks.renewGmailWatches.mockResolvedValueOnce({ renewed: 1, failed: 0, queued: 0 });
    await GET(request(`Bearer ${SECRET}`));
    expect(mocks.renewGmailWatches.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.sweepDisconnectedGoogleResults.mock.invocationCallOrder[0]!,
    );
  });

  it('answers 500 without leaking the failure', async () => {
    mocks.renewGmailWatches.mockRejectedValue(new Error('google said token abc123 is bad'));
    const response = await GET(request(`Bearer ${SECRET}`));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Internal server error' });
  });
});
