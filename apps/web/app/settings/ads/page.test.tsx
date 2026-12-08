import { NextRequest } from 'next/server';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  definitions: [] as Array<Record<string, unknown>>,
  getUserScopedDb: vi.fn(),
  withRateLimit: vi.fn(),
  requireCsrfToken: vi.fn(),
  plan: vi.fn(),
  readAdControls: vi.fn(),
  hasAdsData: vi.fn(),
  headers: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: mocks.headers }));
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
vi.mock('@/lib/client/csrf', () => ({ addCsrfHeaders: async () => ({}) }));

import { GET } from '@/app/api/ads/controls/route';
import { USER_ID, openAdsDefinitions } from '@/lib/ads/__tests__/fakes';

import { CONTROLS } from '@/features/ads/__tests__/ads-test-kit';

import AdsControlsPage from './page';

const scoped = { db: { query: vi.fn() }, userId: USER_ID, organizationId: null, surface: 'web' };

const notFound = { digest: expect.stringContaining('404') };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.definitions = [];
  mocks.headers.mockResolvedValue(new Headers({ host: 'localhost:3000' }));
  mocks.getUserScopedDb.mockResolvedValue(scoped);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.plan.mockResolvedValue({ plan: 'free' });
  mocks.readAdControls.mockResolvedValue(CONTROLS);
  mocks.hasAdsData.mockResolvedValue(false);
});

describe('the Ads controls page', () => {
  it('is not found with every switch absent and no ads rows', async () => {
    await expect(AdsControlsPage()).rejects.toMatchObject(notFound);
    expect(mocks.readAdControls).not.toHaveBeenCalled();
  });

  it('is not found when the switch is killed and the person holds no rows', async () => {
    mocks.definitions = openAdsDefinitions({ 'ads.serving': { killSwitch: true } });

    await expect(AdsControlsPage()).rejects.toMatchObject(notFound);
  });

  it('is not found for a person it cannot authenticate', async () => {
    mocks.definitions = openAdsDefinitions();
    mocks.getUserScopedDb.mockRejectedValue(new Error('signed out'));

    await expect(AdsControlsPage()).rejects.toMatchObject(notFound);
  });

  it('is not found when the availability cannot be read', async () => {
    mocks.hasAdsData.mockRejectedValue(new Error('database down'));

    await expect(AdsControlsPage()).rejects.toMatchObject(notFound);
  });

  it('shows every section while ads are on', async () => {
    mocks.definitions = openAdsDefinitions();

    render(await AdsControlsPage());

    expect(screen.getByRole('region', { name: 'Hidden ads' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Topics' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete ads data' })).toBeInTheDocument();
    expect(mocks.hasAdsData).not.toHaveBeenCalled();
  });

  it('shows history and delete only while ads are off for a person who still holds rows', async () => {
    mocks.hasAdsData.mockResolvedValue(true);

    render(await AdsControlsPage());

    expect(
      screen.getByRole('region', { name: 'Ads shown in the last 30 days' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete ads data' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Topics' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Hidden ads' })).toBeNull();
  });

  it('shows the same history after a kill for a person who still holds rows', async () => {
    mocks.definitions = openAdsDefinitions({ 'ads.serving': { killSwitch: true } });
    mocks.hasAdsData.mockResolvedValue(true);

    render(await AdsControlsPage());

    expect(screen.queryByRole('region', { name: 'Topics' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete ads data' })).toBeInTheDocument();
  });
});

describe('the page and the controls route apply one rule', () => {
  const cases: Array<[string, () => void]> = [
    ['absent, no rows', () => {}],
    ['absent, with rows', () => mocks.hasAdsData.mockResolvedValue(true)],
    ['on, no rows', () => (mocks.definitions = openAdsDefinitions())],
    [
      'killed, no rows',
      () => (mocks.definitions = openAdsDefinitions({ 'ads.serving': { killSwitch: true } })),
    ],
    [
      'killed, with rows',
      () => {
        mocks.definitions = openAdsDefinitions({ 'ads.serving': { killSwitch: true } });
        mocks.hasAdsData.mockResolvedValue(true);
      },
    ],
  ];

  it.each(cases)('agrees with GET /api/ads/controls: %s', async (_label, arrange) => {
    arrange();

    const route = await GET(new NextRequest('http://localhost/api/ads/controls'));
    const page = await AdsControlsPage().then(
      () => 'found',
      () => 'not found',
    );

    expect(page).toBe(route.status === 200 ? 'found' : 'not found');
  });
});
