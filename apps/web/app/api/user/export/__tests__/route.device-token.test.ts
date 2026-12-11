import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

type DataExportArchiveModule = typeof import('@/lib/server/data-export-archive');
type ErrorHandlerModule = typeof import('@/lib/error-handler');
type CorsModule = typeof import('@/lib/cors');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type ApiAuthModule = typeof import('@/lib/api-auth');
type CsrfModule = typeof import('@/lib/csrf');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type NeonDbModule = typeof import('@/lib/server/neon-db');

const mocks = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(),
  requestDataExportArchive: vi.fn(),
  recordAuditEvent: vi.fn(async () => undefined),
  requireCsrfToken: vi.fn(async () => null),
}));

vi.mock('@/lib/error-handler', async (importOriginal) => ({
  ...(await importOriginal<ErrorHandlerModule>()),
  withErrorHandler:
    (handler: (...args: unknown[]) => unknown) =>
    (...args: unknown[]) =>
      handler(...args),
}));

vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  getSecurityHeaders: vi.fn(() => ({})),
  getCorsHeaders: vi.fn(() => ({})),
  handleCorsPreflightRequest: vi.fn(() => null),
  withCorsRoute:
    (handler: (...args: unknown[]) => unknown) =>
    (...args: unknown[]) =>
      handler(...args),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: (...args: unknown[]) => mocks.getClerkAuthUser(...args),
}));

vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));

vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: mocks.recordAuditEvent,
}));

vi.mock('@/lib/services/billing-invoice-service', () => ({
  BILLING_INVOICE_PAGE_LIMIT: 24,
  listUserBillingInvoices: vi.fn(async () => []),
  readUserBillingInvoicePage: vi.fn(async () => ({
    invoices: [],
    available: true,
    hasMore: false,
    truncatedLineItems: [],
  })),
}));

vi.mock('@/lib/services/managed-usage-summary-service', () => ({
  getManagedUsageSummary: vi.fn(async () => ({})),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => ({ query: vi.fn(async () => []), execute: vi.fn() })),
}));

vi.mock('@/lib/server/data-export-archive', async (importOriginal) => ({
  ...(await importOriginal<DataExportArchiveModule>()),
  requestDataExportArchive: mocks.requestDataExportArchive,
}));

import { GET, POST } from '../route';

const getNeonDb = vi.mocked((await import('@/lib/server/neon-db')).getNeonDb);

function exportRequest(method: 'GET' | 'POST'): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/user/export', { method });
}

describe('a developer device token on the account export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClerkAuthUser.mockResolvedValue({
      userId: 'user_export',
      email: 'u@example.com',
      surfaceClass: 'developer',
    });
  });

  it('is refused the direct whole-account download and reads nothing', async () => {
    await expect(GET(exportRequest('GET'))).rejects.toMatchObject({ statusCode: 403 });

    expect(getNeonDb).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('still requests an archive, which is what `agi export-data` does', async () => {
    mocks.requestDataExportArchive.mockResolvedValue({
      archive: {
        id: 'export-1',
        status: 'preparing',
        delivery: 'email',
        requestedAt: '2026-10-16T10:00:00.000Z',
        readyAt: null,
        expiresAt: null,
        volumes: [],
      },
      created: false,
    });

    const response = await POST(exportRequest('POST'));

    expect(response.status).toBe(202);
  });
});
