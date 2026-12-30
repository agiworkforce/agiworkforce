import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

type CronAuthModule = typeof import('@/lib/server/cron-auth');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type SecurityLogRetentionModule = typeof import('@/lib/server/security-log-retention');

const mocks = vi.hoisted(() => ({
  verifyCronRequest: vi.fn(() => true),
  purgeExpiredSecurityAuditLogs: vi.fn(),
  query: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/cron-auth', async (importOriginal) => ({
  ...(await importOriginal<CronAuthModule>()),
  verifyCronRequest: mocks.verifyCronRequest,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: mocks.query }),
}));
vi.mock('@/lib/server/security-log-retention', async (importOriginal) => ({
  ...(await importOriginal<SecurityLogRetentionModule>()),
  purgeExpiredSecurityAuditLogs: mocks.purgeExpiredSecurityAuditLogs,
}));

import { DOWNLOAD_RECORD_RETENTION_DAYS } from '@/lib/server/release-download-retention';
import { GET } from './route';

const request = () =>
  new Request('https://example.test/api/cron/purge-security-audit-logs') as never;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyCronRequest.mockReturnValue(true);
  mocks.purgeExpiredSecurityAuditLogs.mockResolvedValue({ deleted: 1, retentionHolds: true });
  mocks.query.mockResolvedValue([{ deleted: 7 }]);
});

describe('GET /api/cron/purge-security-audit-logs', () => {
  it('deletes nothing without cron authorization', async () => {
    mocks.verifyCronRequest.mockReturnValue(false);

    expect((await GET(request())).status).toBe(401);
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.purgeExpiredSecurityAuditLogs).not.toHaveBeenCalled();
  });

  it('deletes old download records too, and reports how many', async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(String(mocks.query.mock.calls[0]?.[0])).toContain('cleanup_old_download_records()');
    await expect(response.json()).resolves.toMatchObject({
      deleted: 1,
      downloadRecords: { deleted: 7, retentionDays: DOWNLOAD_RECORD_RETENTION_DAYS },
    });
  });

  it('still deletes download records when the audit log purge fails, and says it failed', async () => {
    mocks.purgeExpiredSecurityAuditLogs.mockRejectedValue(new Error('database unavailable'));

    const response = await GET(request());

    expect(response.status).toBe(500);
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });

  it('publishes the window the database function applies', () => {
    const sql = readFileSync(join(process.cwd(), 'db/neon/0020_functions.sql'), 'utf8');
    const body = sql.slice(sql.indexOf('function public.cleanup_old_download_records'));

    expect(body.slice(0, body.indexOf('$$;'))).toContain(
      `interval '${DOWNLOAD_RECORD_RETENTION_DAYS} days'`,
    );
  });
});
