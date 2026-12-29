import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/services/free-trial-service');

const {
  mockVerifyCron,
  mockGetNeonDb,
  mockProcessPendingSettlements,
  mockReleaseExpiredFree,
  mockSettleAbandonedVoice,
  mockReleaseImageFailures,
  mockLogger,
  mockGetKeyValueStore,
  mockFlagOutliers,
} = vi.hoisted(() => ({
  mockGetKeyValueStore: vi.fn(),
  mockFlagOutliers: vi.fn(),
  mockVerifyCron: vi.fn(),
  mockGetNeonDb: vi.fn(),
  mockProcessPendingSettlements: vi.fn(),
  mockReleaseExpiredFree: vi.fn(),
  mockSettleAbandonedVoice: vi.fn(),
  mockReleaseImageFailures: vi.fn(),
  mockLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({ logger: mockLogger }));
vi.mock('@/lib/server/cron-auth', () => ({ verifyCronRequest: mockVerifyCron }));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: mockGetNeonDb }));
vi.mock('@/lib/early-access/free-usage-program', () => ({
  admitFreeUsage: vi.fn(),
  freeCapacityIsBusy: vi.fn(async () => false),
  reserveFreeUsage: vi.fn(),
  readStoredFreeWindows: vi.fn(),
  recordFreeBudgetStop: vi.fn(),
  reserveFreeNetworkSpend: vi.fn(),
  raiseFreeUsageAlerts: vi.fn(async () => 2),
  flagFreeUsageCostOutliers: mockFlagOutliers,
}));
vi.mock('@/lib/server/key-value', () => ({
  getKeyValueStore: mockGetKeyValueStore,
  getKeyValueRateLimiter: () => null,
  getKeyValueProvider: () => 'memory',
}));
vi.mock('@/lib/services/credit-service', () => ({
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: { processPendingSettlements: mockProcessPendingSettlements },
}));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  releaseExpiredFreeTrialReservations: mockReleaseExpiredFree,
}));

vi.mock('@/app/api/voice/live/sessions/lib/voice-session-reconcile', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  settleAbandonedVoiceSessions: mockSettleAbandonedVoice,
}));
vi.mock('@/app/api/media/image/lib/image-job-executor', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  releaseUnresumedImageFailures: mockReleaseImageFailures,
}));

import { GET } from './route';

function cronRequest(): NextRequest {
  return new NextRequest('http://localhost:3000/api/cron/recover-reservations');
}

const SERVICE_DB = { query: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  mockVerifyCron.mockReturnValue(true);
  mockGetNeonDb.mockReturnValue(SERVICE_DB);
  mockReleaseExpiredFree.mockResolvedValue({ released: 0, absorbedMicrousd: 0 });
  mockSettleAbandonedVoice.mockResolvedValue(0);
  mockReleaseImageFailures.mockResolvedValue(0);
  mockFlagOutliers.mockResolvedValue(1);
  mockGetKeyValueStore.mockReturnValue(null);
  mockProcessPendingSettlements.mockResolvedValue({
    processed: 3,
    succeeded: 3,
    pending: 0,
    terminal: 0,
  });
});

describe('GET /api/cron/recover-reservations', () => {
  it('drains stranded reservations and reports what it settled', async () => {
    const response = await GET(cronRequest());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      processed: 3,
      succeeded: 3,
      pending: 0,
      terminal: 0,
      free: { released: 0, absorbedMicrousd: 0 },
      voice: 0,
      images: 0,
      freeAlerts: 2,
      freeOutliers: 1,
    });
  });

  it('hands the outlier sweep the key-value store, so an account over its share is named once a period', async () => {
    const store = { set: vi.fn() };
    mockGetKeyValueStore.mockReturnValue(store);

    await GET(cronRequest());

    expect(mockFlagOutliers).toHaveBeenCalledWith(SERVICE_DB, expect.any(Number), store);
  });

  it('still runs the outlier sweep, logging every time, when the key-value store cannot be built', async () => {
    mockGetKeyValueStore.mockImplementation(() => {
      throw new Error('no key-value configuration');
    });

    const response = await GET(cronRequest());

    expect(response.status).toBe(200);
    expect(mockFlagOutliers).toHaveBeenCalledWith(SERVICE_DB, expect.any(Number), null);
  });

  it('asks for the whole batch the SQL will allow, not the default of 100', async () => {
    await GET(cronRequest());
    expect(mockProcessPendingSettlements).toHaveBeenCalledWith(500, SERVICE_DB);
    expect(mockReleaseExpiredFree).toHaveBeenCalledWith(SERVICE_DB, 500);
  });

  it('releases Free reservations whose turn lease expired and reports what it absorbed', async () => {
    mockReleaseExpiredFree.mockResolvedValue({ released: 2, absorbedMicrousd: 5_350 });

    const response = await GET(cronRequest());

    await expect(response.json()).resolves.toMatchObject({
      free: { released: 2, absorbedMicrousd: 5_350 },
    });
    expect(mockLogger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'free_usage_reservation_recovery',
        released: 2,
        absorbedMicrousd: 5_350,
      }),
      expect.any(String),
    );
    expect(mockLogger.warn).not.toHaveBeenCalled();
  });

  it('says so when the Free sweep fills its batch and leaves a backlog behind', async () => {
    mockReleaseExpiredFree.mockResolvedValue({ released: 500, absorbedMicrousd: 900_000 });

    await GET(cronRequest());

    expect(mockLogger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'free_usage_reservation_recovery_saturated' }),
      expect.any(String),
    );
  });

  it('answers 500 when the Free sweep cannot run', async () => {
    mockReleaseExpiredFree.mockRejectedValue(new Error('database unreachable'));

    const response = await GET(cronRequest());

    expect(response.status).toBe(500);
  });

  it('says so when a sweep fills its batch and leaves a backlog behind', async () => {
    mockProcessPendingSettlements.mockResolvedValue({
      processed: 500,
      succeeded: 500,
      pending: 0,
      terminal: 0,
    });
    await GET(cronRequest());
    expect(mockLogger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'managed_usage_reservation_recovery_saturated' }),
      expect.any(String),
    );
  });

  it('refuses a request that is not the scheduler', async () => {
    mockVerifyCron.mockReturnValue(false);
    const response = await GET(cronRequest());
    expect(response.status).toBe(401);
    expect(mockProcessPendingSettlements).not.toHaveBeenCalled();
    expect(mockReleaseExpiredFree).not.toHaveBeenCalled();
  });

  it('answers 500 rather than reporting a sweep that did not happen', async () => {
    mockProcessPendingSettlements.mockRejectedValue(new Error('database unreachable'));
    const response = await GET(cronRequest());
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ error: expect.any(String) });
  });

  it('settles voice sessions whose tab stopped checking in, across users and as each owner', async () => {
    mockSettleAbandonedVoice.mockResolvedValue(2);

    const response = await GET(cronRequest());

    expect(response.status).toBe(200);
    expect(mockSettleAbandonedVoice).toHaveBeenCalledWith(
      expect.objectContaining({ db: SERVICE_DB, userId: null, claimOwner: true, limit: 500 }),
    );
    expect(await response.json()).toMatchObject({ voice: 2 });
  });

  it('releases failed images nobody tried again before lease recovery takes their holds', async () => {
    mockReleaseImageFailures.mockResolvedValue(2);

    const response = await GET(cronRequest());

    expect(mockReleaseImageFailures).toHaveBeenCalledWith(SERVICE_DB, 500);
    expect(mockReleaseImageFailures.mock.invocationCallOrder[0]!).toBeLessThan(
      mockProcessPendingSettlements.mock.invocationCallOrder[0]!,
    );
    expect(await response.json()).toMatchObject({ images: 2 });
  });
});
