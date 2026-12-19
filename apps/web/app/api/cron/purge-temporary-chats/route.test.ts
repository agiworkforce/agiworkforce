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

function purgeStatements(): Array<[string, unknown[]]> {
  return mockQuery.mock.calls.filter(
    ([sql]) => !/count\(\*\)::int as count\s+from public\.\w+ candidate/i.test(String(sql)),
  ) as Array<[string, unknown[]]>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockVerifyCronRequest.mockReturnValue(true);
  mockPurgeFiles.mockResolvedValue(purgeResult());
  mockRunAdsRetention.mockResolvedValue({
    rolledUpRows: 0,
    purged: { ad_events: 0, ad_decisions: 0, ad_turn_facts: 0 },
    remaining: false,
  });
  mockSweepExpiredShares.mockResolvedValue({ redacted: 0, removed: 0, remaining: false });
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
    mockSweepExpiredShares.mockResolvedValue({ redacted: 4, removed: 2, remaining: false });

    const response = await GET(cronRequest());

    expect(response.status).toBe(200);
    expect(((await response.json()) as { expiredShares: unknown }).expiredShares).toEqual({
      redacted: 4,
      removed: 2,
      remaining: false,
    });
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

  it('sweeps the 30-day ads rows in the same run, and reports it', async () => {
    mockQuery.mockResolvedValue([{ count: 0 }]);
    const ads = {
      rolledUpRows: 4,
      purged: { ad_events: 2, ad_decisions: 1, ad_turn_facts: 3 },
      remaining: false,
    };
    mockRunAdsRetention.mockResolvedValue(ads);

    const response = await GET(cronRequest());

    expect(response.status).toBe(200);
    expect(((await response.json()) as { ads: unknown }).ads).toEqual(ads);
    expect(mockRunAdsRetention).toHaveBeenCalledWith(expect.anything(), { budgetMs: 30_000 });
  });

  it('still purges temporary chats when the ads sweep throws', async () => {
    mockQuery.mockResolvedValue([{ count: 2 }]);
    mockRunAdsRetention.mockRejectedValue(new Error('ads tables unreadable'));

    const response = await GET(cronRequest());
    const body = (await response.json()) as { purged: number; ads: unknown };

    expect(response.status).toBe(200);
    expect(body.purged).toBe(2);
    expect(body.ads).toBeNull();
  });

  it('still sweeps the ads rows when the temporary-chat purge fails', async () => {
    mockQuery.mockRejectedValue(new Error('chat purge down'));

    expect((await GET(cronRequest())).status).toBe(500);
    expect(mockRunAdsRetention).toHaveBeenCalledTimes(1);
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

  it('stops and reports a backlog when a full batch removes nothing', async () => {
    mockQuery.mockResolvedValue([{ count: 0 }]);
    mockPurgeFiles.mockResolvedValue(
      purgeResult({ purged: 0, objectsFailed: 500, remaining: true }),
    );

    const response = await GET(cronRequest());
    const body = (await response.json()) as { remaining: boolean };

    expect(mockPurgeFiles).toHaveBeenCalledTimes(1);
    expect(body.remaining).toBe(true);
  });
});

type ImportedModule0 = typeof import('@/lib/server/temporary-files');
type RevocationModule = typeof import('@/lib/services/shared-session-revocation');
