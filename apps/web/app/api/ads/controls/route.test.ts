import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  definitions: [] as Array<Record<string, unknown>>,
  getUserScopedDb: vi.fn(),
  withRateLimit: vi.fn(),
  requireCsrfToken: vi.fn(),
  plan: vi.fn(),
  readAdControls: vi.fn(),
  hasAdsData: vi.fn(),
  updateAdPreferences: vi.fn(),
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
  readAdControls: mocks.readAdControls,
  hasAdsData: mocks.hasAdsData,
  deleteAdsData: vi.fn(),
}));
vi.mock('@/lib/ads/preferences', () => ({ updateAdPreferences: mocks.updateAdPreferences }));

import { USER_ID, openAdsDefinitions } from '@/lib/ads/__tests__/fakes';

import { GET, PATCH } from './route';

const CONTROLS = { history: [], hiddenAds: [], hiddenTopics: [] };
const scoped = { db: { query: vi.fn() }, userId: USER_ID, organizationId: null, surface: 'web' };

const get = () => new NextRequest('http://localhost/api/ads/controls');
const patch = (body: unknown) =>
  new NextRequest('http://localhost/api/ads/controls', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.definitions = [];
  mocks.getUserScopedDb.mockResolvedValue(scoped);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.plan.mockResolvedValue({ plan: 'free' });
  mocks.readAdControls.mockResolvedValue(CONTROLS);
  mocks.hasAdsData.mockResolvedValue(false);
});

describe('GET /api/ads/controls', () => {
  it('is not found with every switch absent and no ads rows', async () => {
    const response = await GET(get());

    expect(response.status).toBe(404);
    expect(mocks.readAdControls).not.toHaveBeenCalled();
  });

  it('is not found, not unauthorized, for a caller it cannot authenticate while the switches are absent', async () => {
    mocks.getUserScopedDb.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 401 }));

    expect((await GET(get())).status).toBe(404);
  });

  it('shows history to a person who still holds ads rows while ads are off, and applies the checks after authenticating', async () => {
    mocks.hasAdsData.mockResolvedValue(true);

    const response = await GET(get());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(CONTROLS);
    expect(mocks.withRateLimit).toHaveBeenCalledWith(expect.anything(), 'ads-controls');
  });

  it('is not found when the master is killed and the person holds no rows', async () => {
    mocks.definitions = openAdsDefinitions({ 'ads.serving': { killSwitch: true } });

    expect((await GET(get())).status).toBe(404);
  });

  it('shows history to a person with ads on and no rows yet', async () => {
    mocks.definitions = openAdsDefinitions();

    expect((await GET(get())).status).toBe(200);
    expect(mocks.hasAdsData).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/ads/controls', () => {
  it('is not found while ads are off, even for a person who holds rows: nothing here may create ad data', async () => {
    mocks.hasAdsData.mockResolvedValue(true);

    expect((await PATCH(patch({ action: 'hide_topic', topic: 'travel' }))).status).toBe(404);
    expect(mocks.updateAdPreferences).not.toHaveBeenCalled();
    expect(mocks.requireCsrfToken).not.toHaveBeenCalled();
  });

  it.each([
    [{ action: 'hide_topic', topic: 'travel' }],
    [{ action: 'show_topic', topic: 'travel' }],
    [{ action: 'unhide_ad', adId: 'ad_1' }],
  ])('applies %j and answers the new controls', async (body) => {
    mocks.definitions = openAdsDefinitions();

    const response = await PATCH(patch(body));

    expect(response.status).toBe(200);
    expect(mocks.updateAdPreferences).toHaveBeenCalledWith(scoped.db, USER_ID, body);
    expect(await response.json()).toEqual(CONTROLS);
  });

  it.each([[{ action: 'hide_topic', topic: 'astrology' }], [{ action: 'delete_everything' }]])(
    'rejects %j',
    async (body) => {
      mocks.definitions = openAdsDefinitions();

      expect((await PATCH(patch(body))).status).toBe(400);
      expect(mocks.updateAdPreferences).not.toHaveBeenCalled();
    },
  );
});
