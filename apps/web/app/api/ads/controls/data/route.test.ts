import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  definitions: [] as Array<Record<string, unknown>>,
  getUserScopedDb: vi.fn(),
  withRateLimit: vi.fn(),
  requireCsrfToken: vi.fn(),
  plan: vi.fn(),
  hasAdsData: vi.fn(),
  deleteAdsData: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/feature-flags/flag-store', () => ({
  getActiveFlagDefinitions: vi.fn(async () => mocks.definitions),
  getSubjectOverrides: vi.fn(async () => []),
}));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: mocks.getUserScopedDb }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: mocks.withRateLimit }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: mocks.requireCsrfToken }));
vi.mock('@/lib/services/entitlement-resolution', () => ({ resolveEntitlementBundle: mocks.plan }));
vi.mock('@/lib/ads/controls', () => ({
  hasAdsData: mocks.hasAdsData,
  deleteAdsData: mocks.deleteAdsData,
  readAdControls: vi.fn(),
}));

import { USER_ID, openAdsDefinitions } from '@/lib/ads/__tests__/fakes';

import { DELETE } from './route';

const scoped = { db: { query: vi.fn() }, userId: USER_ID, organizationId: null, surface: 'web' };
const del = () => new NextRequest('http://localhost/api/ads/controls/data', { method: 'DELETE' });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.definitions = [];
  mocks.getUserScopedDb.mockResolvedValue(scoped);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.plan.mockResolvedValue({ plan: 'free' });
  mocks.hasAdsData.mockResolvedValue(false);
  mocks.deleteAdsData.mockResolvedValue(4);
});

describe('DELETE /api/ads/controls/data', () => {
  it('is not found with every switch absent and no ads rows, before CSRF or the rate limit', async () => {
    const response = await DELETE(del());

    expect(response.status).toBe(404);
    expect(mocks.deleteAdsData).not.toHaveBeenCalled();
    expect(mocks.requireCsrfToken).not.toHaveBeenCalled();
    expect(mocks.withRateLimit).not.toHaveBeenCalled();
  });

  it('is not found, not unauthorized, for a caller it cannot authenticate', async () => {
    mocks.getUserScopedDb.mockRejectedValue(new Error('signed out'));

    expect((await DELETE(del())).status).toBe(404);
  });

  it('deletes the person data while ads are off, once they hold a row', async () => {
    mocks.hasAdsData.mockResolvedValue(true);

    const response = await DELETE(del());

    expect(response.status).toBe(204);
    expect(mocks.deleteAdsData).toHaveBeenCalledWith(scoped.db, USER_ID);
    expect(mocks.requireCsrfToken).toHaveBeenCalled();
    expect(mocks.withRateLimit).toHaveBeenCalledWith(expect.anything(), 'ads-controls');
  });

  it('still needs a CSRF token once the person is known to hold rows', async () => {
    mocks.hasAdsData.mockResolvedValue(true);
    mocks.requireCsrfToken.mockResolvedValue(new Response('{}', { status: 403 }));

    expect((await DELETE(del())).status).toBe(403);
    expect(mocks.deleteAdsData).not.toHaveBeenCalled();
  });

  it('deletes while ads are on, with or without rows', async () => {
    mocks.definitions = openAdsDefinitions();

    expect((await DELETE(del())).status).toBe(204);
    expect(mocks.deleteAdsData).toHaveBeenCalledTimes(1);
  });

  it('is not found after a kill for a person who holds no rows', async () => {
    mocks.definitions = openAdsDefinitions({ 'ads.serving': { killSwitch: true } });

    expect((await DELETE(del())).status).toBe(404);
  });

  it('deletes after a kill for a person who still holds rows, because a right to delete outranks the switch', async () => {
    mocks.definitions = openAdsDefinitions({ 'ads.serving': { killSwitch: true } });
    mocks.hasAdsData.mockResolvedValue(true);

    expect((await DELETE(del())).status).toBe(204);
  });
});
