import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DATA_REGION_IDS } from '@agiworkforce/compliance';
import { OPERATOR_DATA_REGION_PATH } from '@agiworkforce/cloud-contracts';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  requirePlatformAdmin: vi.fn(),
  requireCsrfToken: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
  withRateLimit: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
  list: vi.fn(),
  complete: vi.fn(),
}));

vi.mock('@/lib/auth-guards', () => ({
  requirePlatformAdmin: (...args: unknown[]) => mocks.requirePlatformAdmin(...args),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: (...args: unknown[]) => mocks.requireCsrfToken(...args),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: (...args: unknown[]) => mocks.withRateLimit(...args),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ name: 'owner-db' }),
}));
vi.mock('@/lib/server/data-region', async (importOriginal) => ({
  ...(await importOriginal<DataRegionModule>()),
  listPendingRegionMoves: (...args: unknown[]) => mocks.list(...args),
  completeOrganizationRegionMove: (...args: unknown[]) => mocks.complete(...args),
}));

import { createError } from '@/lib/errors';
import { RegionMoveNotRequestedError } from '@/lib/server/data-region';
import { GET, POST } from '../route';

type LoggerModule = typeof import('@/lib/logger');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type DataRegionModule = typeof import('@/lib/server/data-region');

const ORGANIZATION = '0190a000-0000-7000-8000-0000000000f1';
const URL_OF_ROUTE = `http://localhost:3000${OPERATOR_DATA_REGION_PATH}`;

function post(body: unknown): NextRequest {
  return new NextRequest(URL_OF_ROUTE, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.requirePlatformAdmin.mockResolvedValue({ userId: 'user_operator' });
  mocks.list.mockResolvedValue([]);
  mocks.complete.mockResolvedValue(DATA_REGION_IDS[0]);
});

describe('/api/admin/data-region', () => {
  it('lists pending moves only for a platform operator', async () => {
    mocks.list.mockResolvedValue([{ organizationId: ORGANIZATION, target: 'eu' }]);
    const response = await GET(new NextRequest(URL_OF_ROUTE));

    expect(mocks.requirePlatformAdmin).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      moves: [{ organizationId: ORGANIZATION, target: 'eu' }],
    });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('refuses everyone who is not a platform operator before reading anything', async () => {
    mocks.requirePlatformAdmin.mockRejectedValue(createError.notFound('Not found.'));
    const response = await GET(new NextRequest(URL_OF_ROUTE));

    expect(response.status).toBe(404);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('completes a move to a region the residency registry names', async () => {
    const region = DATA_REGION_IDS[DATA_REGION_IDS.length - 1];
    mocks.complete.mockResolvedValue(region);
    const response = await POST(post({ organizationId: ORGANIZATION, region }));

    expect(response.status).toBe(200);
    expect(mocks.complete).toHaveBeenCalledWith({
      db: { name: 'owner-db' },
      organizationId: ORGANIZATION,
      actorUserId: 'user_operator',
      target: region,
    });
  });

  it('refuses a region the residency registry does not name, and an extra field', async () => {
    const unknown = await POST(post({ organizationId: ORGANIZATION, region: 'mars' }));
    const extra = await POST(
      post({ organizationId: ORGANIZATION, region: DATA_REGION_IDS[0], force: true }),
    );

    expect(unknown.status).toBe(400);
    expect(extra.status).toBe(400);
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('answers a conflict when the workspace asked for no move', async () => {
    mocks.complete.mockRejectedValue(
      new RegionMoveNotRequestedError(ORGANIZATION, DATA_REGION_IDS[0]),
    );
    const response = await POST(post({ organizationId: ORGANIZATION, region: DATA_REGION_IDS[0] }));

    expect(response.status).toBe(409);
  });

  it('stops at the CSRF check before the operator gate', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));
    const response = await POST(post({ organizationId: ORGANIZATION, region: DATA_REGION_IDS[0] }));

    expect(response.status).toBe(403);
    expect(mocks.requirePlatformAdmin).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });
});
