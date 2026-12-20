import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockVerifyCronRequest,
  mockQuery,
  mockPurgeFiles,
  mockRunAdsRetention,
  mockSweepExpiredShares,
} = vi.hoisted(() => ({
  mockVerifyCronRequest: vi.fn(),
  mockQuery: vi.fn(),
  mockPurgeFiles: vi.fn(),
  mockRunAdsRetention: vi.fn(),
  mockSweepExpiredShares: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/cron-auth', () => ({ verifyCronRequest: mockVerifyCronRequest }));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: (...args: unknown[]) => mockQuery(...args) }),
}));
type RetentionModule = typeof import('@/lib/ads/retention');
vi.mock('@/lib/ads/retention', async (importOriginal) => ({
  ...(await importOriginal<RetentionModule>()),
  runAdsRetention: mockRunAdsRetention,
}));
vi.mock('@/lib/services/shared-session-revocation', async (importOriginal) => ({
  ...(await importOriginal<RevocationModule>()),
  sweepExpiredSharedSessions: mockSweepExpiredShares,
}));
vi.mock('@/lib/server/temporary-files', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  purgeTemporaryChatFiles: mockPurgeFiles,
}));

import type { AdsRetentionResult } from '@/lib/ads/retention';
import type { ExpiredShareSweepResult } from '@/lib/services/shared-session-revocation';
import { logger } from '@/lib/logger';
import { GET } from './route';

function cronRequest(): NextRequest {
  return new NextRequest('http://localhost/api/cron/purge-temporary-chats');
}

function purgeResult(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    candidates: 0,
    objectsDeleted: 0,
    objectsFailed: 0,
    purged: 0,
    heldFromPurge: 0,
    remaining: false,
    ...overrides,
  };
}

function adsResult(overrides: Partial<AdsRetentionResult> = {}): AdsRetentionResult {
  return {
    rolledUpRows: 0,
    cohortRows: 0,
    purged: { ad_events: 0, ad_decisions: 0, ad_turn_facts: 0 },
    remaining: false,
    backlog: 0,
    failures: [],
    ...overrides,
  };
}

function sweepResult(overrides: Partial<ExpiredShareSweepResult> = {}): ExpiredShareSweepResult {
  return {
    revokedForDeletedChats: 0,
    redacted: 0,
    removed: 0,
    remaining: false,
    failures: [],
    ...overrides,
  };
}

function purgeStatements(): Array<[string, unknown[]]> {
  return mockQuery.mock.calls.filter(
    ([sql]) => !/count\(\*\)::int as count\s+from public\.\w+ candidate/i.test(String(sql)),
  ) as Array<[string, unknown[]]>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockVerifyCronRequest.mockReturnValue(true);
  mockPurgeFiles.mockResolvedValue(purgeResult());
  mockRunAdsRetention.mockResolvedValue(adsResult());
  mockSweepExpiredShares.mockResolvedValue(sweepResult());
});

describe('GET /api/cron/purge-temporary-chats', () => {
  it('refuses an unsigned request', async () => {
    mockVerifyCronRequest.mockReturnValue(false);

    expect((await GET(cronRequest())).status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockPurgeFiles).not.toHaveBeenCalled();
    expect(mockRunAdsRetention).not.toHaveBeenCalled();
    expect(mockSweepExpiredShares).not.toHaveBeenCalled();
  });

  // WEB-EXPIRED-SHARE-RETAINS-TRANSCRIPT-01
  it('empties expired share links in the same run, within its own budget, and reports it', async () => {
    mockQuery.mockResolvedValue([{ count: 0 }]);
    mockSweepExpiredShares.mockResolvedValue(
      sweepResult({ revokedForDeletedChats: 1, redacted: 4, removed: 2 }),
    );

    const response = await GET(cronRequest());

    expect(response.status).toBe(200);
    expect(((await response.json()) as { expiredShares: unknown }).expiredShares).toEqual(
      sweepResult({ revokedForDeletedChats: 1, redacted: 4, removed: 2 }),
    );
    const [, options] = mockSweepExpiredShares.mock.calls[0] as [
      unknown,
      { maxBatches: number; stepBudgetMs: number },
    ];
    expect(options.maxBatches).toBeGreaterThan(0);
    expect(options.stepBudgetMs).toBeGreaterThan(0);
    expect(options.stepBudgetMs * 2).toBeLessThanOrEqual(30_000);
  });

  it('still purges temporary chats when the expired share sweep throws, and answers as failed', async () => {
    mockQuery.mockResolvedValue([{ count: 2 }]);
    mockSweepExpiredShares.mockRejectedValue(
      Object.assign(new Error('function public.legal_hold_preserves does not exist'), {
        code: '42883',
      }),
    );

    const response = await GET(cronRequest());
    const body = (await response.json()) as {
      purged: number;
      expiredShares: unknown;
      error?: string;
    };

    expect(response.status).toBe(500);
    expect(body.purged).toBe(2);
    expect(body.expiredShares).toBeNull();
    expect(body.error).toBe('The expired share sweep failed');
    expect(JSON.stringify(body)).not.toContain('legal_hold_preserves');
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'expired_share_sweep_failed', sqlState: '42883' }),
      expect.any(String),
    );
  });

  it('answers as failed when a step of the share sweep failed, and keeps the steps that ran', async () => {
    mockQuery.mockResolvedValue([{ count: 2 }]);
    const expiredShares = sweepResult({
      redacted: 3,
      removed: 1,
      failures: ['revokedForDeletedChats'],
    });
    mockSweepExpiredShares.mockResolvedValue(expiredShares);

    const response = await GET(cronRequest());
    const body = (await response.json()) as {
      purged: number;
      expiredShares: unknown;
      error?: string;
      failedSteps?: string[];
    };

    expect(response.status).toBe(500);
    expect(body.purged).toBe(2);
    expect(body.failedSteps).toEqual(['expired_share_sweep']);
    expect(body.error).toBe('The expired share sweep failed');
    expect(body.expiredShares).toEqual(expiredShares);
  });

  it('names a share sweep step failure alongside a failed temporary-chat purge', async () => {
    mockQuery.mockRejectedValue(new Error('chat purge down'));
    const expiredShares = sweepResult({ removed: 5, failures: ['redacted'] });
    mockSweepExpiredShares.mockResolvedValue(expiredShares);

    const response = await GET(cronRequest());
    const body = (await response.json()) as { expiredShares: unknown; failedSteps?: string[] };

    expect(response.status).toBe(500);
    expect(body.failedSteps).toEqual(['temporary_chat_purge', 'expired_share_sweep']);
    expect(body.expiredShares).toEqual(expiredShares);
  });

  it('sweeps the 30-day ads rows in the same run, and reports it', async () => {
    mockQuery.mockResolvedValue([{ count: 0 }]);
    const ads = adsResult({
      rolledUpRows: 4,
      purged: { ad_events: 2, ad_decisions: 1, ad_turn_facts: 3 },
    });
    mockRunAdsRetention.mockResolvedValue(ads);

    const response = await GET(cronRequest());

    expect(response.status).toBe(200);
    expect(((await response.json()) as { ads: unknown }).ads).toEqual(ads);
    expect(mockRunAdsRetention).toHaveBeenCalledWith(expect.anything(), { budgetMs: 30_000 });
  });

  // WEB-CRON-ADS-RETENTION-FAILURE-SILENT-01: a failed step the ads sweep carries past is a failed
  // run. route.ads-retention.test.ts proves it with the real sweep over a failing purge.
  it('still purges temporary chats when the ads sweep reports a failed step, and answers as failed', async () => {
    mockQuery.mockResolvedValue([{ count: 2 }]);
    const ads = adsResult({ remaining: true, backlog: 40, failures: ['purge:ad_events'] });
    mockRunAdsRetention.mockResolvedValue(ads);

    const response = await GET(cronRequest());
    const body = (await response.json()) as {
      purged: number;
      ads: unknown;
      error?: string;
      failedSteps?: string[];
    };

    expect(response.status).toBe(500);
    expect(body.purged).toBe(2);
    expect(body.ads).toEqual(ads);
    expect(body.error).toBe('The ads retention step failed');
    expect(body.failedSteps).toEqual(['ads_retention']);
  });

  it('answers 200 when the ads sweep only ran out of time', async () => {
    mockQuery.mockResolvedValue([{ count: 0 }]);
    mockRunAdsRetention.mockResolvedValue(adsResult({ remaining: true, backlog: 600_000 }));

    const response = await GET(cronRequest());

    expect(response.status).toBe(200);
    expect(((await response.json()) as { failedSteps?: string[] }).failedSteps).toBeUndefined();
  });

  it('still purges temporary chats when the ads sweep throws, and answers as failed', async () => {
    mockQuery.mockResolvedValue([{ count: 2 }]);
    mockRunAdsRetention.mockRejectedValue(
      Object.assign(new TypeError('relation "ad_events" cannot be read'), { code: '57014' }),
    );

    const response = await GET(cronRequest());
    const body = (await response.json()) as {
      purged: number;
      ads: unknown;
      expiredShares: unknown;
      error?: string;
      failedSteps?: string[];
    };

    expect(response.status).toBe(500);
    expect(body.purged).toBe(2);
    expect(body.ads).toBeNull();
    expect(body.expiredShares).toEqual(sweepResult());
    expect(body.error).toBe('The ads retention step failed');
    expect(body.failedSteps).toEqual(['ads_retention']);
    expect(JSON.stringify(body)).not.toContain('ad_events');
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'ads_retention_failed', sqlState: '57014' }),
      expect.any(String),
    );
  });

  // WEB-CRON-ADS-RETENTION-FAILURE-SILENT-01
  it('names every sweep that failed when more than one did', async () => {
    mockQuery.mockResolvedValue([{ count: 0 }]);
    mockRunAdsRetention.mockRejectedValue(new Error('ads down'));
    mockSweepExpiredShares.mockRejectedValue(new Error('shares down'));

    const response = await GET(cronRequest());
    const body = (await response.json()) as { error?: string; failedSteps?: string[] };

    expect(response.status).toBe(500);
    expect(body.failedSteps).toEqual(['ads_retention', 'expired_share_sweep']);
    expect(body.error).toBe('The ads retention step failed; The expired share sweep failed');
  });

  it('still sweeps the ads rows when the temporary-chat purge fails', async () => {
    mockQuery.mockRejectedValue(new Error('chat purge down'));

    const response = await GET(cronRequest());
    const body = (await response.json()) as { failedSteps?: string[] };

    expect(response.status).toBe(500);
    expect(body.failedSteps).toEqual(['temporary_chat_purge']);
    expect(mockRunAdsRetention).toHaveBeenCalledTimes(1);
  });

  // WEB-CRON-ADS-RETENTION-FAILURE-SILENT-01
  it('names a failed ads sweep alongside a failed temporary-chat purge', async () => {
    mockQuery.mockRejectedValue(new Error('chat purge down'));
    mockRunAdsRetention.mockRejectedValue(new Error('ads down'));

    const response = await GET(cronRequest());
    const body = (await response.json()) as { failedSteps?: string[] };

    expect(response.status).toBe(500);
    expect(body.failedSteps).toEqual(['temporary_chat_purge', 'ads_retention']);
  });

  it('hard-deletes the files a temporary chat received on the same clock as the chat', async () => {
    mockQuery
      .mockResolvedValueOnce([{ count: 0 }])
      .mockResolvedValueOnce([{ count: 3 }])
      .mockResolvedValueOnce([{ count: 1 }]);
    mockPurgeFiles.mockResolvedValue(purgeResult({ purged: 2, heldFromPurge: 4 }));

    const response = await GET(cronRequest());
    const body = (await response.json()) as {
      purged: number;
      jobsPurged: number;
      attachmentsRetired: number;
      heldAttachments: number;
    };

    expect(response.status).toBe(200);
    expect(body.purged).toBe(3);
    expect(body.jobsPurged).toBe(1);
    expect(body.attachmentsRetired).toBe(2);
    expect(body.heldAttachments).toBe(4);

    const [conversationSql] = purgeStatements()[0] as [string, unknown[]];
    expect(conversationSql).toMatch(/delete from web_conversations/i);
    expect(conversationSql).toMatch(/delete from public\.image_generation_jobs/i);
    expect(conversationSql).toMatch(/delete from public\.video_generation_jobs/i);
    const [jobsSql] = purgeStatements()[1] as [string, unknown[]];
    expect(jobsSql).toMatch(/job\.conversation_id is null/i);
    expect(jobsSql).toMatch(/job\.temporary_chat/i);
    expect(mockPurgeFiles).toHaveBeenCalledTimes(1);
  });

  it('never parks a temporary-chat file behind the Library recovery window', async () => {
    mockQuery.mockResolvedValue([{ count: 0 }]);

    await GET(cronRequest());

    for (const [sql] of purgeStatements()) {
      expect(sql).not.toMatch(/update public\.media_assets/i);
      expect(sql).not.toMatch(/set deleted_at/i);
    }
    expect(mockPurgeFiles).toHaveBeenCalledTimes(1);
  });

  it('keeps sweeping files while batches come back full and make progress', async () => {
    mockQuery.mockResolvedValue([{ count: 0 }]);
    mockPurgeFiles
      .mockResolvedValueOnce(purgeResult({ purged: 500, remaining: true }))
      .mockResolvedValueOnce(purgeResult({ purged: 120, remaining: false }));

    const response = await GET(cronRequest());
    const body = (await response.json()) as { attachmentsRetired: number; remaining: boolean };

    expect(mockPurgeFiles).toHaveBeenCalledTimes(2);
    expect(body.attachmentsRetired).toBe(620);
    expect(body.remaining).toBe(false);
  });

  it('answers as failed when storage refuses to delete temporary-chat files', async () => {
    mockQuery.mockResolvedValue([{ count: 0 }]);
    mockPurgeFiles
      .mockResolvedValueOnce(purgeResult({ purged: 497, objectsFailed: 3, remaining: true }))
      .mockResolvedValueOnce(purgeResult({ purged: 10, objectsFailed: 2, remaining: false }));

    const response = await GET(cronRequest());
    const body = (await response.json()) as {
      error?: string;
      failedSteps?: string[];
      attachmentsRetired: number;
      attachmentObjectsFailed: number;
    };

    expect(response.status).toBe(500);
    expect(body.failedSteps).toEqual(['temporary_file_storage']);
    expect(body.error).toBe('Storage kept some temporary chat files past their retention');
    expect(body.attachmentsRetired).toBe(507);
    expect(body.attachmentObjectsFailed).toBe(5);
  });

  it('stops and reports a backlog when a full batch removes nothing', async () => {
    mockQuery.mockResolvedValue([{ count: 0 }]);
    mockPurgeFiles.mockResolvedValue(
      purgeResult({ purged: 0, objectsFailed: 500, remaining: true }),
    );

    const response = await GET(cronRequest());
    const body = (await response.json()) as { remaining: boolean; failedSteps?: string[] };

    expect(mockPurgeFiles).toHaveBeenCalledTimes(1);
    expect(body.remaining).toBe(true);
    expect(response.status).toBe(500);
    expect(body.failedSteps).toEqual(['temporary_file_storage']);
  });
});

type ImportedModule0 = typeof import('@/lib/server/temporary-files');
type RevocationModule = typeof import('@/lib/services/shared-session-revocation');
