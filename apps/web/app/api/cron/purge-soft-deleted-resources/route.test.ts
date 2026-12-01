import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mockVerifyCronRequest, mockPurge, mockGetFlagDefinition } = vi.hoisted(() => ({
  mockVerifyCronRequest: vi.fn(),
  mockPurge: vi.fn(),
  mockGetFlagDefinition: vi.fn(),
}));

vi.mock('server-only', () => ({}));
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
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/resources/purge-soft-deleted', async (importOriginal) => ({
  ...(await importOriginal<PurgeSoftDeletedModule>()),
  purgeSoftDeletedResources: mockPurge,
}));
vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  getFlagDefinition: mockGetFlagDefinition,
}));

import { GET } from './route';

type LoggerModule = typeof import('@/lib/logger');
type CronAuthModule = typeof import('@/lib/server/cron-auth');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type PurgeSoftDeletedModule = typeof import('@/lib/resources/purge-soft-deleted');
type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');

const FLAG = 'SOFT_DELETED_RESOURCE_PURGE_ENABLED';

function storedLever(variant: 'on' | 'off') {
  return {
    key: 'platform.soft_deleted_purge',
    killSwitch: false,
    defaultVariant: variant,
    archivedAt: null,
  };
}

function cronRequest(): NextRequest {
  return new NextRequest('http://localhost/api/cron/purge-soft-deleted-resources');
}

beforeEach(() => {
  vi.clearAllMocks();
  mockVerifyCronRequest.mockReturnValue(true);
  mockPurge.mockResolvedValue({ purged: 4, heldFromPurge: 1, skipped: 0, failed: 0, tables: [] });
  mockGetFlagDefinition.mockResolvedValue(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET /api/cron/purge-soft-deleted-resources', () => {
  it('refuses an unsigned request', async () => {
    mockVerifyCronRequest.mockReturnValue(false);

    expect((await GET(cronRequest())).status).toBe(401);
    expect(mockPurge).not.toHaveBeenCalled();
  });

  it('destroys nothing until an operator turns the purge on', async () => {
    for (const value of [undefined, '', 'false', '1', 'yes']) {
      if (value === undefined) vi.unstubAllEnvs();
      else vi.stubEnv(FLAG, value);

      const response = await GET(cronRequest());

      expect(response.status).toBe(200);
      expect(((await response.json()) as { purged: number }).purged).toBe(0);
    }
    expect(mockPurge).not.toHaveBeenCalled();
  });

  it('purges and reports what a legal hold preserved once it is on', async () => {
    vi.stubEnv(FLAG, 'true');

    const body = (await (await GET(cronRequest())).json()) as {
      purged: number;
      heldFromPurge: number;
    };

    expect(mockPurge).toHaveBeenCalledOnce();
    expect(body).toMatchObject({ purged: 4, heldFromPurge: 1 });
  });

  it('purges when the founder console turned the lever on and the deployment leaves it open', async () => {
    mockGetFlagDefinition.mockResolvedValue(storedLever('on'));

    await GET(cronRequest());

    expect(mockPurge).toHaveBeenCalledOnce();
  });

  it('keeps the deployment variable as the break-glass: false wins over a stored on', async () => {
    vi.stubEnv(FLAG, 'false');
    mockGetFlagDefinition.mockResolvedValue(storedLever('on'));

    await GET(cronRequest());

    expect(mockPurge).not.toHaveBeenCalled();
  });

  it('lets the console pause a purge the deployment turned on', async () => {
    vi.stubEnv(FLAG, 'true');
    mockGetFlagDefinition.mockResolvedValue(storedLever('off'));

    await GET(cronRequest());

    expect(mockPurge).not.toHaveBeenCalled();
  });

  it('destroys nothing when the stored value cannot be read', async () => {
    vi.stubEnv(FLAG, 'true');
    mockGetFlagDefinition.mockRejectedValue(new Error('connection refused'));

    await GET(cronRequest());

    expect(mockPurge).not.toHaveBeenCalled();
  });

  it('answers 500 without leaking the failure when the purge throws', async () => {
    vi.stubEnv(FLAG, 'true');
    mockPurge.mockRejectedValue(new Error('connection refused at 10.0.0.5'));

    const response = await GET(cronRequest());

    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain('10.0.0.5');
  });
});
