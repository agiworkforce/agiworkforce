import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { fakeDb, type FakeDb } from '@/lib/ads/__tests__/fakes';

// The real runAdsRetention runs here over a database double, so a failure it
// catches inside itself is what the route has to report.
const { mockVerifyCronRequest, mockPurgeFiles, mockSweepExpiredShares, db } = vi.hoisted(() => ({
  mockVerifyCronRequest: vi.fn(),
  mockPurgeFiles: vi.fn(),
  mockSweepExpiredShares: vi.fn(),
  db: { current: null as FakeDb | null },
}));

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
type CronAuthModule = typeof import('@/lib/server/cron-auth');
type NeonDbModule = typeof import('@/lib/server/neon-db');

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/cron-auth', async (importOriginal) => ({
  ...(await importOriginal<CronAuthModule>()),
  verifyCronRequest: mockVerifyCronRequest,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db.current,
}));
vi.mock('@/lib/services/shared-session-revocation', async (importOriginal) => ({
  ...(await importOriginal<RevocationModule>()),
  sweepExpiredSharedSessions: mockSweepExpiredShares,
}));
vi.mock('@/lib/server/temporary-files', async (importOriginal) => ({
  ...(await importOriginal<TemporaryFilesModule>()),
  purgeTemporaryChatFiles: mockPurgeFiles,
}));

import { GET } from './route';

type Handler = (sql: string, params: unknown[]) => unknown[];

const fails =
  (error: unknown): Handler =>
  () => {
    throw error;
  };

/**
 * Every statement the run sends, routed: an unrouted one would be swallowed by
 * runAdsRetention as a failure and fail the run for the wrong reason.
 */
function routeDb(overrides: { rollup?: Handler; adEventsPurge?: Handler } = {}): FakeDb {
  return fakeDb([
    [/select distinct day\s+from public\.ad_metrics_daily/, []],
    [/with cohort as/, []],
    [/from unnest\(\$2::text\[\]/, []],
    [
      /insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+select/,
      overrides.rollup ?? [{ inserted: 0 }],
    ],
    [/insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+values/, []],
    [/select 1\s+from public\.ad_(events|decisions|turn_facts)/, [{ count: 0 }]],
    [/from public\.ad_events\s+where created_at/, overrides.adEventsPurge ?? [{ count: 0 }]],
    [/from public\.ad_(decisions|turn_facts)\s+where created_at/, [{ count: 0 }]],
    [/from public\.web_conversations candidate/, [{ count: 0 }]],
    [/job\.conversation_id is null/, [{ count: 0 }]],
    [/delete from web_conversations/, [{ count: 2 }]],
  ]);
}

function cronRequest(): NextRequest {
  return new NextRequest('http://localhost/api/cron/purge-temporary-chats');
}

type Body = {
  purged?: number;
  error?: string;
  failedSteps?: string[];
  ads?: { failures?: string[] } | null;
};

beforeEach(() => {
  vi.clearAllMocks();
  mockVerifyCronRequest.mockReturnValue(true);
  mockPurgeFiles.mockResolvedValue({
    candidates: 0,
    objectsDeleted: 0,
    objectsFailed: 0,
    purged: 0,
    heldFromPurge: 0,
    remaining: false,
  });
  mockSweepExpiredShares.mockResolvedValue({
    revokedForDeletedChats: 0,
    redacted: 0,
    removed: 0,
    remaining: false,
    failures: [],
  });
});

describe('GET /api/cron/purge-temporary-chats with the real ads retention step', () => {
  // WEB-CRON-ADS-RETENTION-FAILURE-SILENT-01
  it('answers as failed when an ads purge batch fails inside the ads step', async () => {
    db.current = routeDb({
      adEventsPurge: fails(Object.assign(new Error('lock timeout'), { code: '55P03' })),
    });

    const response = await GET(cronRequest());
    const body = (await response.json()) as Body;

    expect(response.status).toBe(500);
    expect(body.failedSteps).toEqual(['ads_retention']);
    expect(body.error).toBe('The ads retention step failed');
    expect(body.ads?.failures).toEqual(['purge:ad_events']);
    expect(body.purged).toBe(2);
  });

  it('answers 200 when every ads step ran', async () => {
    db.current = routeDb();

    const response = await GET(cronRequest());
    const body = (await response.json()) as Body;

    expect(response.status).toBe(200);
    expect(body.failedSteps).toBeUndefined();
    expect(body.ads?.failures).toEqual([]);
  });

  it('answers 200 when the ads tables are not on this database yet', async () => {
    db.current = routeDb({
      rollup: fails(Object.assign(new Error('relation does not exist'), { code: '42P01' })),
    });

    const response = await GET(cronRequest());
    const body = (await response.json()) as Body;

    expect(response.status).toBe(200);
    expect(body.failedSteps).toBeUndefined();
    expect(body.ads?.failures).toEqual([]);
  });
});

type RevocationModule = typeof import('@/lib/services/shared-session-revocation');
type TemporaryFilesModule = typeof import('@/lib/server/temporary-files');
