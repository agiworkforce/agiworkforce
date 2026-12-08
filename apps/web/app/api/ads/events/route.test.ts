import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  definitions: [] as Array<Record<string, unknown>>,
  getUserScopedDb: vi.fn(),
  withRateLimit: vi.fn(),
  requireCsrfToken: vi.fn(),
  plan: vi.fn(),
  recordAdEvent: vi.fn(),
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
vi.mock('@/lib/ads/events', () => ({ recordAdEvent: mocks.recordAdEvent }));

import { DECISION_ID, USER_ID, openAdsDefinitions } from '@/lib/ads/__tests__/fakes';

import { POST } from './route';

const post = (body: unknown) =>
  new NextRequest('http://localhost/api/ads/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vercel-ip-country': 'US' },
    body: JSON.stringify(body),
  });

const scoped = {
  db: { query: vi.fn() },
  userId: USER_ID,
  organizationId: null,
  surface: 'desktop',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.definitions = [];
  mocks.getUserScopedDb.mockResolvedValue(scoped);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.plan.mockResolvedValue({ plan: 'basic' });
  mocks.recordAdEvent.mockResolvedValue('recorded');
});

describe('POST /api/ads/events with the switches off', () => {
  it('is not found with an empty flag store and touches nothing', async () => {
    const response = await POST(post({ decisionId: DECISION_ID, type: 'impression' }));

    expect(response.status).toBe(404);
    expect(mocks.getUserScopedDb).not.toHaveBeenCalled();
    expect(mocks.requireCsrfToken).not.toHaveBeenCalled();
    expect(mocks.withRateLimit).not.toHaveBeenCalled();
    expect(mocks.recordAdEvent).not.toHaveBeenCalled();
  });

  it('is not found once the master switch is killed, so a card already on screen has its events dropped', async () => {
    mocks.definitions = openAdsDefinitions({ 'ads.serving': { killSwitch: true } });

    expect((await POST(post({ decisionId: DECISION_ID, type: 'click' }))).status).toBe(404);
    expect(mocks.recordAdEvent).not.toHaveBeenCalled();
  });
});

describe('POST /api/ads/events with the switches on', () => {
  beforeEach(() => {
    mocks.definitions = openAdsDefinitions();
  });

  it.each([
    [{ decisionId: DECISION_ID, type: 'impression' }],
    [{ decisionId: DECISION_ID, type: 'click' }],
    [{ decisionId: DECISION_ID, type: 'hide' }],
    [{ decisionId: DECISION_ID, type: 'report', reason: 'misleading' }],
    [{ decisionId: DECISION_ID, type: 'report' }],
  ])('records %j and answers no content', async (body) => {
    const response = await POST(post(body));

    expect(response.status).toBe(204);
    expect(mocks.recordAdEvent).toHaveBeenCalledWith(scoped.db, USER_ID, body);
    expect(mocks.withRateLimit).toHaveBeenCalledWith(expect.anything(), 'ads-event');
  });

  it('answers a repeated event the same way, so a retry is harmless', async () => {
    mocks.recordAdEvent.mockResolvedValue('duplicate');

    expect((await POST(post({ decisionId: DECISION_ID, type: 'impression' }))).status).toBe(204);
  });

  it('is not found for a decision the person does not own', async () => {
    mocks.recordAdEvent.mockResolvedValue('unknown_decision');

    expect((await POST(post({ decisionId: DECISION_ID, type: 'click' }))).status).toBe(404);
  });

  it.each([
    [{ decisionId: DECISION_ID, type: 'purchase' }],
    [{ decisionId: DECISION_ID, type: 'impression', reason: 'misleading' }],
    [{ decisionId: DECISION_ID, type: 'report', reason: 'because' }],
    [{ decisionId: 'x', type: 'click' }],
    [{ decisionId: DECISION_ID, type: 'click', adText: 'a title' }],
  ])('rejects the body %j', async (body) => {
    expect((await POST(post(body))).status).toBe(400);
    expect(mocks.recordAdEvent).not.toHaveBeenCalled();
  });

  it('refuses a request with no CSRF token before authenticating', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response('{}', { status: 403 }));

    expect((await POST(post({ decisionId: DECISION_ID, type: 'click' }))).status).toBe(403);
    expect(mocks.getUserScopedDb).not.toHaveBeenCalled();
  });
});
