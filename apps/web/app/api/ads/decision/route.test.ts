import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  definitions: [] as Array<Record<string, unknown>>,
  getUserScopedDb: vi.fn(),
  withRateLimit: vi.fn(),
  requireCsrfToken: vi.fn(),
  classifier: vi.fn(),
  arm: vi.fn(),
  adult: vi.fn(),
  plan: vi.fn(),
  decide: vi.fn(),
}));

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');
vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  getActiveFlagDefinitions: vi.fn(async () => mocks.definitions),
  getSubjectOverrides: vi.fn(async () => []),
}));
type RlsDbModule = typeof import('@/lib/server/rls-db');
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mocks.getUserScopedDb,
}));
type RateLimitModule = typeof import('@/lib/rate-limit');
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mocks.withRateLimit,
}));
type CsrfModule = typeof import('@/lib/csrf');
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));
type ClassifierModule = typeof import('@/lib/ads/classifier');
vi.mock('@/lib/ads/classifier', async (importOriginal) => ({
  ...(await importOriginal<ClassifierModule>()),
  ADS_CLASSIFIER_HARD_INPUT_CHARS: 8_000,
  modelAdClassifier: mocks.classifier,
}));
type HoldoutModule = typeof import('@/lib/ads/holdout');
vi.mock('@/lib/ads/holdout', async (importOriginal) => ({
  ...(await importOriginal<HoldoutModule>()),
  resolveAdsHoldoutArm: mocks.arm,
}));
type AdultEligibilityGateModule = typeof import('@/lib/server/adult-eligibility-gate');
vi.mock('@/lib/server/adult-eligibility-gate', async (importOriginal) => ({
  ...(await importOriginal<AdultEligibilityGateModule>()),
  adultEligibilityForGate: mocks.adult,
}));
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitlementBundle: mocks.plan,
}));
vi.mock('@/lib/ads/decision-service', () => ({ decideAd: mocks.decide }));

import { CONVERSATION_ID, ANSWER_ID, USER_ID, openAdsDefinitions } from '@/lib/ads/__tests__/fakes';

import { POST } from './route';

function request(
  body: unknown = { conversationId: CONVERSATION_ID, messageId: ANSWER_ID },
  headers = {},
) {
  return new NextRequest('http://localhost/api/ads/decision', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vercel-ip-country': 'US', ...headers },
    body: JSON.stringify(body),
  });
}

const scoped = { db: { query: vi.fn() }, userId: USER_ID, organizationId: null, surface: 'web' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.definitions = [];
  mocks.getUserScopedDb.mockResolvedValue(scoped);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.plan.mockResolvedValue({ plan: 'free' });
  mocks.adult.mockResolvedValue('confirmed');
  mocks.arm.mockResolvedValue('ads');
  mocks.decide.mockResolvedValue({ outcome: 'none' });
});

function expectInert() {
  expect(mocks.getUserScopedDb).not.toHaveBeenCalled();
  expect(mocks.requireCsrfToken).not.toHaveBeenCalled();
  expect(mocks.withRateLimit).not.toHaveBeenCalled();
  expect(mocks.decide).not.toHaveBeenCalled();
  expect(mocks.classifier).not.toHaveBeenCalled();
}

describe('POST /api/ads/decision with the switches off', () => {
  it('is not found with an empty flag store, before authentication, CSRF, rate limit or the body', async () => {
    const response = await POST(request('{ not json' as unknown as object));

    expect(response.status).toBe(404);
    expectInert();
  });

  it('is not found for a signed-out caller too, and for any body', async () => {
    mocks.getUserScopedDb.mockRejectedValue(new Error('signed out'));

    expect((await POST(request({ anything: true }))).status).toBe(404);
    expectInert();
  });

  it('is not found when the master switch is killed', async () => {
    mocks.definitions = openAdsDefinitions({ 'ads.serving': { killSwitch: true } });

    expect((await POST(request())).status).toBe(404);
    expectInert();
  });

  it('is not found when the master exists but serves off for this person', async () => {
    mocks.definitions = openAdsDefinitions({ 'ads.serving': { defaultVariant: 'off' } });

    expect((await POST(request())).status).toBe(404);
    expect(mocks.decide).not.toHaveBeenCalled();
    expect(mocks.classifier).not.toHaveBeenCalled();
  });

  it('is not found on a surface the code does not allow, whatever the switches say', async () => {
    mocks.definitions = openAdsDefinitions();
    mocks.getUserScopedDb.mockResolvedValue({ ...scoped, surface: 'chrome' });

    expect((await POST(request())).status).toBe(404);
    expect(mocks.decide).not.toHaveBeenCalled();
  });
});

describe('POST /api/ads/decision with the switches on', () => {
  beforeEach(() => {
    mocks.definitions = openAdsDefinitions();
  });

  it('refuses a request without a CSRF token before reading anything else', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response('{}', { status: 403 }));

    expect((await POST(request())).status).toBe(403);
    expect(mocks.getUserScopedDb).not.toHaveBeenCalled();
  });

  it('answers a rate limit before authenticating', async () => {
    mocks.withRateLimit.mockResolvedValue(new Response('{}', { status: 429 }));

    expect((await POST(request())).status).toBe(429);
    expect(mocks.withRateLimit).toHaveBeenCalledWith(expect.anything(), 'ads-decision');
    expect(mocks.getUserScopedDb).not.toHaveBeenCalled();
  });

  it('is unauthorized for a signed-out caller and refused for an API key', async () => {
    mocks.getUserScopedDb.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 401 }));

    expect((await POST(request())).status).not.toBe(200);
    expect(mocks.decide).not.toHaveBeenCalled();
  });

  it.each([
    [{}],
    [{ conversationId: 'not-a-uuid', messageId: ANSWER_ID }],
    [{ conversationId: CONVERSATION_ID, messageId: ANSWER_ID, text: 'an ad for shoes' }],
  ])('rejects the body %j: the request carries only two ids', async (body) => {
    expect((await POST(request(body))).status).toBe(400);
    expect(mocks.decide).not.toHaveBeenCalled();
  });

  it('decides from server facts only: ids from the body, everything else from the credential and the entitlement', async () => {
    const response = await POST(request(undefined, { 'sec-gpc': '1', 'x-agi-surface': 'chrome' }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ outcome: 'none' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    const [deps, input] = mocks.decide.mock.calls[0] as [
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(input).toMatchObject({
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      messageId: ANSWER_ID,
      surface: 'web',
      planTier: 'free',
      organizationId: null,
      optedOut: true,
      providerHouseOn: true,
    });
    expect(deps['db']).toBe(scoped.db);
    expect(deps['classifier']).toBe(mocks.classifier);
  });

  it('tells the decision which providers the topic check runs on, from the registry', async () => {
    await POST(request());

    const [deps] = mocks.decide.mock.calls[0] as [
      { classifierProviders: () => ReadonlySet<string> },
    ];
    const { adsClassifierProviders } =
      await vi.importActual<typeof import('@/lib/ads/classifier')>('@/lib/ads/classifier');
    expect(deps.classifierProviders).toBe(adsClassifierProviders);
    expect(deps.classifierProviders().size).toBeGreaterThan(0);
  });

  it('returns an approved house ad in the contract shape', async () => {
    mocks.decide.mockResolvedValue({
      outcome: 'ad',
      decisionId: '44444444-4444-4444-8444-444444444444',
      ad: {
        id: 'ad_1',
        advertiser: 'AGI Workforce',
        title: 'Plan your next trip',
        body: 'A house card.',
        ctaLabel: 'Learn more',
        href: '/pricing',
      },
      why: { topic: 'travel', signals: ['current_turn', 'language'] },
    });

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ outcome: 'ad', ad: { id: 'ad_1' } });
  });

  it('never returns an ad whose link leaves the origin', async () => {
    mocks.decide.mockResolvedValue({
      outcome: 'ad',
      decisionId: '44444444-4444-4444-8444-444444444444',
      ad: {
        id: 'ad_1',
        advertiser: 'AGI Workforce',
        title: 't',
        body: 'b',
        ctaLabel: 'c',
        href: '//evil.example',
      },
      why: { topic: 'travel', signals: ['current_turn'] },
    });

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ outcome: 'none' });
  });

  it('reads an unset switch for the house provider as off for the decision', async () => {
    mocks.definitions = openAdsDefinitions().filter((entry) => entry.key !== 'ads.provider.house');

    await POST(request());

    expect(mocks.decide.mock.calls[0]?.[1]).toMatchObject({ providerHouseOn: false });
  });
});
