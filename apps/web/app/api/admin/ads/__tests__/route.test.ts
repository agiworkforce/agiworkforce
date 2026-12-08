import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
type OperatorModule = typeof import('@/lib/ads/operator');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type LoggerModule = typeof import('@/lib/logger');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type AuthGuardsModule = typeof import('@/lib/auth-guards');
type AuditLastChangeModule = typeof import('@/lib/server/audit-last-change');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type FlagAdminModule = typeof import('@/lib/feature-flags/flag-admin-service');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  requirePlatformAdmin: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  readAdsSwitchState: vi.fn(),
  readAdMetricsDaily: vi.fn(),
  prepareAdsKillSwitch: vi.fn(),
  readAdsKillSwitch: vi.fn(),
  logSecurityEvent: vi.fn(async (..._args: unknown[]) => undefined),
  toggleFlagKillSwitch: vi.fn(),
  readRecentAuditedChanges: vi.fn(),
  getNeonDb: vi.fn(() => ({ query: vi.fn(), execute: vi.fn() })),
}));

vi.mock('@/lib/auth-guards', async (importOriginal) => ({
  ...(await importOriginal<AuthGuardsModule>()),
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
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  getClientIp: () => '203.0.113.9',
  logSecurityEvent: (...args: unknown[]) => mocks.logSecurityEvent(...args),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => mocks.getNeonDb(),
}));
vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<AuditLastChangeModule>()),
  readRecentAuditedChanges: (...args: unknown[]) => mocks.readRecentAuditedChanges(...args),
}));
vi.mock('@/lib/feature-flags/flag-admin-service', async (importOriginal) => ({
  ...(await importOriginal<FlagAdminModule>()),
  toggleFlagKillSwitch: (...args: unknown[]) => mocks.toggleFlagKillSwitch(...args),
}));
vi.mock('@/lib/ads/operator', async (importOriginal) => ({
  ...(await importOriginal<OperatorModule>()),
  readAdsSwitchState: (...args: unknown[]) => mocks.readAdsSwitchState(...args),
  readAdMetricsDaily: (...args: unknown[]) => mocks.readAdMetricsDaily(...args),
  prepareAdsKillSwitch: (...args: unknown[]) => mocks.prepareAdsKillSwitch(...args),
  readAdsKillSwitch: (...args: unknown[]) => mocks.readAdsKillSwitch(...args),
}));

import { killSwitchConfirmation } from '@/features/admin/lib/operator-actions';
import { createError } from '@/lib/errors';
import { GET, POST } from '../route';

const PHRASE = killSwitchConfirmation('ads');

const STATE = {
  switches: [
    {
      key: 'ads.serving',
      present: true,
      killSwitch: false,
      defaultVariant: 'off',
      ruleCount: 1,
      rules: [
        {
          id: 'pilot',
          serves: 'on',
          plans: ['free'],
          surfaces: ['web'],
          countries: ['US'],
          regions: [],
          roles: [],
          internalStaffOnly: false,
          namedAccounts: 2,
          rollout: { kind: 'percentage', percentage: 10 },
        },
      ],
      updatedAt: '2026-12-08T00:00:00.000Z',
    },
  ],
  holdout: { registered: false, runningNow: false },
};

function get(query = ''): NextRequest {
  return new NextRequest(`http://localhost:3000/api/admin/ads${query}`);
}

function post(body?: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/ads', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePlatformAdmin.mockResolvedValue({ userId: 'operator_1' });
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.readAdsSwitchState.mockResolvedValue(STATE);
  mocks.readAdMetricsDaily.mockResolvedValue([]);
  mocks.readRecentAuditedChanges.mockResolvedValue([]);
  mocks.readAdsKillSwitch.mockResolvedValue(false);
  mocks.prepareAdsKillSwitch.mockResolvedValue({ apply: true });
  mocks.toggleFlagKillSwitch.mockResolvedValue({ key: 'ads.serving', killSwitch: true });
});

describe('who may reach /api/admin/ads', () => {
  it.each([
    ['a non-admin', createError.notFound('Not found.'), 404],
    ['a signed-out caller', createError.unauthorized('Sign in.'), 401],
  ])(
    'refuses %s on read and on write before anything is read or changed',
    async (_who, error, status) => {
      mocks.requirePlatformAdmin.mockRejectedValue(error);

      expect((await GET(get())).status).toBe(status);
      expect((await POST(post({ killSwitch: 'engage', confirm: PHRASE }))).status).toBe(status);

      expect(mocks.readAdsSwitchState).not.toHaveBeenCalled();
      expect(mocks.readAdMetricsDaily).not.toHaveBeenCalled();
      expect(mocks.prepareAdsKillSwitch).not.toHaveBeenCalled();
      expect(mocks.toggleFlagKillSwitch).not.toHaveBeenCalled();
    },
  );

  it('checks the token before the rate limit and the admin on a write, and stops at the first refusal', async () => {
    mocks.requireCsrfToken.mockResolvedValue(NextResponse.json({ error: 'csrf' }, { status: 403 }));

    const response = await POST(post({ killSwitch: 'engage', confirm: PHRASE }));

    expect(response.status).toBe(403);
    expect(mocks.withRateLimit).not.toHaveBeenCalled();
    expect(mocks.requirePlatformAdmin).not.toHaveBeenCalled();
    expect(mocks.toggleFlagKillSwitch).not.toHaveBeenCalled();
  });

  it('stops a limited caller before it asks who they are', async () => {
    mocks.withRateLimit.mockResolvedValue(
      NextResponse.json({ error: 'slow down' }, { status: 429 }),
    );

    expect((await GET(get())).status).toBe(429);
    expect((await POST(post({ killSwitch: 'release' }))).status).toBe(429);
    expect(mocks.requirePlatformAdmin).not.toHaveBeenCalled();
  });
});

describe('reading the state of ads', () => {
  it('returns each switch with its targeting, the holdout, the caps and where they come from', async () => {
    const response = await GET(get());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(body.switches[0].rules[0]).toMatchObject({
      plans: ['free'],
      surfaces: ['web'],
      countries: ['US'],
      namedAccounts: 2,
      rollout: { kind: 'percentage', percentage: 10 },
    });
    expect(body.holdout).toEqual({ registered: false, runningNow: false });
    expect(body.allowlist.surfaces).toEqual(['web', 'desktop']);
    expect(body.caps.map((cap: { key: string }) => cap.key)).toEqual(
      expect.arrayContaining(['maxAdsPerDay', 'decisionDeadlineMs']),
    );
    expect(body.caps.map((cap: { key: string }) => cap.key)).not.toContain('clientBudgetMs');
    expect(body.caps.every((cap: { source: string }) => typeof cap.source === 'string')).toBe(true);
    expect(body.killSwitchPhrase).toBe(PHRASE);
  });

  it('carries who last engaged or released the kill switch, and nothing about another flag', async () => {
    mocks.readRecentAuditedChanges.mockResolvedValue([
      {
        resourceId: 'capability.can_use_voice',
        change: { actorLabel: 'other@example.com', status: 'killed' },
      },
      {
        resourceId: 'ads.serving',
        change: { actorLabel: 'ops@example.com', at: '2026-12-08T10:00:00.000Z', status: 'killed' },
      },
    ]);

    const body = await (await GET(get())).json();

    expect(mocks.readRecentAuditedChanges).toHaveBeenCalledWith(
      'feature_flag_changed',
      ['killed', 'restored'],
      expect.any(Number),
    );
    expect(body.killSwitchLastChange).toMatchObject({ actorLabel: 'ops@example.com' });
    expect(JSON.stringify(body)).not.toContain('other@example.com');
  });

  it('has no last change when the kill switch was never engaged or released', async () => {
    const body = await (await GET(get())).json();

    expect(body.killSwitchLastChange).toBeNull();
  });

  it('reads the last fourteen days by default and totals them per arm', async () => {
    mocks.readAdMetricsDaily.mockResolvedValue([
      { day: '2026-12-06', arm: 'ads', metric: 'exposed_turns', value: 50 },
      { day: '2026-12-06', arm: 'ads', metric: 'ads_shown', value: 10 },
      { day: '2026-12-07', arm: 'ads', metric: 'exposed_turns', value: 50 },
      { day: '2026-12-07', arm: 'ads', metric: 'ads_shown', value: 20 },
    ]);

    const body = await (await GET(get('?to=2026-12-07'))).json();

    expect(mocks.readAdMetricsDaily).toHaveBeenCalledWith(expect.anything(), {
      from: '2026-11-24',
      to: '2026-12-07',
    });
    expect(body.range).toEqual({ from: '2026-11-24', to: '2026-12-07' });
    expect(body.totals.totals.ads).toMatchObject({
      exposedTurns: 100,
      adsShown: 30,
      fillRate: 0.3,
    });
    expect(body.totals.days).toHaveLength(2);
  });

  it('keeps the switches readable when the totals cannot be read', async () => {
    mocks.readAdMetricsDaily.mockRejectedValue(new Error('relation does not exist'));

    const response = await GET(get());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.totals).toBeNull();
    expect(body.switches).toHaveLength(1);
  });

  it.each([
    ['a date written the wrong way', '?from=12/01/2026'],
    ['a date that does not exist', '?from=2026-02-30&to=2026-03-05'],
    ['a range that ends before it starts', '?from=2026-12-08&to=2026-12-01'],
    ['a range longer than ninety-two days', '?from=2026-01-01&to=2026-12-01'],
  ])('refuses %s without reading the totals', async (_label, query) => {
    const response = await GET(get(query));

    expect(response.status).toBe(400);
    expect(mocks.readAdMetricsDaily).not.toHaveBeenCalled();
  });
});

describe('the ads kill switch', () => {
  it('engages for everyone only after the operator typed the phrase, and says who did it', async () => {
    const response = await POST(post({ killSwitch: 'engage', confirm: PHRASE }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ killSwitch: true, changed: true });
    expect(mocks.prepareAdsKillSwitch).toHaveBeenCalledWith(true);
    const [actor, key, engaged] = mocks.toggleFlagKillSwitch.mock.calls[0] ?? [];
    expect(actor).toMatchObject({ userId: 'operator_1' });
    expect(key).toBe('ads.serving');
    expect(engaged).toBe(true);
    const [event, options] = mocks.logSecurityEvent.mock.calls[0] ?? [];
    expect(event).toMatchObject({
      userId: 'operator_1',
      eventType: 'admin_action',
      details: {
        action: 'ads_kill_switch',
        resource_id: 'ads.serving',
        status: 'killed',
        changesBefore: ['killSwitch: released'],
        changesAfter: ['killSwitch: engaged'],
      },
    });
    expect(options).toEqual({ required: true });
    expect(mocks.logSecurityEvent.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.prepareAdsKillSwitch.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('leaves the switch untouched when the audit record cannot be written', async () => {
    mocks.logSecurityEvent.mockRejectedValueOnce(new Error('audit table unavailable'));

    const response = await POST(post({ killSwitch: 'engage', confirm: PHRASE }));

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(mocks.prepareAdsKillSwitch).not.toHaveBeenCalled();
    expect(mocks.toggleFlagKillSwitch).not.toHaveBeenCalled();
  });

  it('also refuses to release without its audit record', async () => {
    mocks.readAdsKillSwitch.mockResolvedValue(true);
    mocks.logSecurityEvent.mockRejectedValueOnce(new Error('audit table unavailable'));

    const response = await POST(post({ killSwitch: 'release' }));

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(mocks.toggleFlagKillSwitch).not.toHaveBeenCalled();
  });

  it('records a flip that then failed as not applied, and still reports the failure', async () => {
    mocks.toggleFlagKillSwitch.mockRejectedValue(new Error('connection lost'));

    const response = await POST(post({ killSwitch: 'engage', confirm: PHRASE }));

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(2);
    expect(
      (mocks.logSecurityEvent.mock.calls[1]?.[0] as { details: { status: string } }).details.status,
    ).toBe('not_applied');
  });

  it.each([
    ['no phrase', {}],
    ['the wrong phrase', { confirm: 'turn off chat' }],
  ])('refuses to engage with %s and changes nothing', async (_label, extra) => {
    const response = await POST(post({ killSwitch: 'engage', ...extra }));

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    expect(mocks.prepareAdsKillSwitch).not.toHaveBeenCalled();
    expect(mocks.toggleFlagKillSwitch).not.toHaveBeenCalled();
  });

  it('releases without a phrase', async () => {
    mocks.readAdsKillSwitch.mockResolvedValue(true);
    mocks.toggleFlagKillSwitch.mockResolvedValue({ key: 'ads.serving', killSwitch: false });

    const response = await POST(post({ killSwitch: 'release' }));

    expect(await response.json()).toEqual({ killSwitch: false, changed: true });
    expect(mocks.toggleFlagKillSwitch.mock.calls[0]?.[2]).toBe(false);
  });

  it('changes and audits nothing when the switch is already in the requested state', async () => {
    const response = await POST(post({ killSwitch: 'release' }));

    expect(await response.json()).toEqual({ killSwitch: false, changed: false });
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
    expect(mocks.prepareAdsKillSwitch).not.toHaveBeenCalled();
    expect(mocks.toggleFlagKillSwitch).not.toHaveBeenCalled();
  });

  it('records a flip another request already made as not applied', async () => {
    mocks.prepareAdsKillSwitch.mockResolvedValue({ apply: false, killSwitch: true });

    const response = await POST(post({ killSwitch: 'engage', confirm: PHRASE }));

    expect(await response.json()).toEqual({ killSwitch: true, changed: false });
    expect(mocks.toggleFlagKillSwitch).not.toHaveBeenCalled();
    expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['an unknown verb', { killSwitch: 'pause' }],
    ['an extra field', { killSwitch: 'release', key: 'ads.surface' }],
    ['no body', undefined],
  ])('refuses %s', async (_label, body) => {
    const response = await POST(post(body));

    expect(response.status).toBe(400);
    expect(mocks.toggleFlagKillSwitch).not.toHaveBeenCalled();
  });
});
