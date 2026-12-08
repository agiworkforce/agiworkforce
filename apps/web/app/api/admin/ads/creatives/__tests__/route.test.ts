import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
type OperatorModule = typeof import('@/lib/ads/operator');
type ChangeArg = import('@/lib/ads/operator').CreativeChange;
type LoggerModule = typeof import('@/lib/logger');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type AuthGuardsModule = typeof import('@/lib/auth-guards');
type AuditLastChangeModule = typeof import('@/lib/server/audit-last-change');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type SecurityAuditModule = typeof import('@/lib/security-audit');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  requirePlatformAdmin: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  logSecurityEvent: vi.fn(async (..._args: unknown[]) => undefined),
  readLastAuditedChanges: vi.fn(),
  listHouseCreatives: vi.fn(),
  getHouseCreative: vi.fn(),
  createHouseCreative: vi.fn(),
  updateHouseCreative: vi.fn(),
  reviewHouseCreative: vi.fn(),
  approveHouseCreative: vi.fn(),
  pauseHouseCreative: vi.fn(),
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
  getNeonDb: () => ({ query: vi.fn(), execute: vi.fn() }),
}));
vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<AuditLastChangeModule>()),
  readLastAuditedChanges: (...args: unknown[]) => mocks.readLastAuditedChanges(...args),
}));
vi.mock('@/lib/ads/operator', async (importOriginal) => ({
  ...(await importOriginal<OperatorModule>()),
  listHouseCreatives: (...args: unknown[]) => mocks.listHouseCreatives(...args),
  getHouseCreative: (...args: unknown[]) => mocks.getHouseCreative(...args),
  applyCreativeChange: async (db: unknown, change: ChangeArg, actorId: string) => {
    switch (change.action) {
      case 'create':
        return {
          ok: true,
          creative: await mocks.createHouseCreative(db, change.creative, change.id),
        };
      case 'update':
        return mocks.updateHouseCreative(db, change.id, change.creative);
      case 'review':
        return mocks.reviewHouseCreative(db, change.id, actorId);
      case 'approve':
        return mocks.approveHouseCreative(db, change.id);
      case 'pause':
        return mocks.pauseHouseCreative(db, change.id);
    }
  },
}));

import { createError } from '@/lib/errors';
import { GET, POST } from '../route';

const ID = '55555555-5555-4555-8555-555555555555';

const DRAFT = {
  id: ID,
  status: 'draft',
  locale: 'en',
  topics: ['travel'],
  title: 'Plan your next trip',
  body: 'A body.',
  ctaLabel: 'Learn more',
  href: '/pricing',
  imagePath: null,
  reviewedBy: null,
  reviewedAt: null,
  startsAt: null,
  endsAt: null,
  createdAt: '2026-12-08T00:00:00.000Z',
};
const REVIEWED = { ...DRAFT, reviewedBy: 'operator_1', reviewedAt: '2026-12-08T10:00:00.000Z' };
const APPROVED = { ...REVIEWED, status: 'approved' };
const PAUSED = { ...DRAFT, status: 'paused' };

const INPUT = {
  locale: 'en',
  topics: ['travel'],
  title: 'Plan your next trip',
  body: 'A body.',
  ctaLabel: 'Learn more',
  href: '/pricing',
};

function get(query = ''): NextRequest {
  return new NextRequest(`http://localhost:3000/api/admin/ads/creatives${query}`);
}

function post(body?: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/ads/creatives', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'console-test' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function auditDetails(): Record<string, unknown> {
  const [event] = mocks.logSecurityEvent.mock.calls[0] ?? [];
  return (event as { details: Record<string, unknown> }).details;
}

function notChanged() {
  expect(mocks.createHouseCreative).not.toHaveBeenCalled();
  expect(mocks.updateHouseCreative).not.toHaveBeenCalled();
  expect(mocks.reviewHouseCreative).not.toHaveBeenCalled();
  expect(mocks.approveHouseCreative).not.toHaveBeenCalled();
  expect(mocks.pauseHouseCreative).not.toHaveBeenCalled();
  expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePlatformAdmin.mockResolvedValue({ userId: 'operator_1' });
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.readLastAuditedChanges.mockResolvedValue(new Map());
  mocks.listHouseCreatives.mockResolvedValue([DRAFT]);
  mocks.getHouseCreative.mockResolvedValue(DRAFT);
  mocks.createHouseCreative.mockResolvedValue(DRAFT);
  mocks.updateHouseCreative.mockResolvedValue({ ok: true, creative: DRAFT });
  mocks.reviewHouseCreative.mockResolvedValue({ ok: true, creative: REVIEWED });
  mocks.approveHouseCreative.mockResolvedValue({ ok: true, creative: APPROVED });
  mocks.pauseHouseCreative.mockResolvedValue({ ok: true, creative: PAUSED });
});

describe('who may reach the catalogue routes', () => {
  it.each([
    ['a non-admin', createError.notFound('Not found.'), 404],
    ['a signed-out caller', createError.unauthorized('Sign in.'), 401],
  ])('refuses %s on read and on every write', async (_who, error, status) => {
    mocks.requirePlatformAdmin.mockRejectedValue(error);

    expect((await GET(get())).status).toBe(status);
    for (const body of [
      { action: 'create', creative: INPUT },
      { action: 'update', id: ID, creative: INPUT },
      { action: 'review', id: ID },
      { action: 'approve', id: ID },
      { action: 'pause', id: ID },
    ]) {
      expect((await POST(post(body))).status).toBe(status);
    }

    expect(mocks.listHouseCreatives).not.toHaveBeenCalled();
    expect(mocks.getHouseCreative).not.toHaveBeenCalled();
    notChanged();
  });

  it('refuses a write with no valid token before it asks who the caller is', async () => {
    mocks.requireCsrfToken.mockResolvedValue(NextResponse.json({ error: 'csrf' }, { status: 403 }));

    const response = await POST(post({ action: 'approve', id: ID }));

    expect(response.status).toBe(403);
    expect(mocks.requirePlatformAdmin).not.toHaveBeenCalled();
    notChanged();
  });

  it('stops a limited caller before it asks who they are', async () => {
    mocks.withRateLimit.mockResolvedValue(
      NextResponse.json({ error: 'slow down' }, { status: 429 }),
    );

    expect((await GET(get())).status).toBe(429);
    expect((await POST(post({ action: 'approve', id: ID }))).status).toBe(429);
    expect(mocks.requirePlatformAdmin).not.toHaveBeenCalled();
  });
});

describe('listing the catalogue', () => {
  it('lists each ad with who last changed it, and never a user', async () => {
    mocks.readLastAuditedChanges.mockResolvedValue(
      new Map([
        [ID, { actorLabel: 'ops@example.com', at: '2026-12-08T10:00:00.000Z', status: 'created' }],
      ]),
    );

    const response = await GET(get());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.viewer).toBe('operator_1');
    expect(body.creatives).toEqual([
      expect.objectContaining({
        id: ID,
        status: 'draft',
        lastChange: expect.objectContaining({ actorLabel: 'ops@example.com' }),
      }),
    ]);
    expect(mocks.readLastAuditedChanges).toHaveBeenCalledWith('admin_action', [ID]);
  });

  it('filters by status and language, and refuses a filter the catalogue does not have', async () => {
    mocks.listHouseCreatives.mockResolvedValue([DRAFT, { ...DRAFT, id: 'x', locale: 'de' }]);

    const body = await (await GET(get('?status=draft&locale=en'))).json();

    expect(mocks.listHouseCreatives).toHaveBeenCalledWith(expect.anything(), { status: 'draft' });
    expect(body.creatives).toHaveLength(1);
    expect((await GET(get('?status=deleted'))).status).toBe(400);
    expect((await GET(get('?locale=xx'))).status).toBe(400);
  });
});

describe('creating and editing', () => {
  it('creates a draft and audits who created it, with nothing before', async () => {
    const response = await POST(post({ action: 'create', creative: INPUT }));

    expect(response.status).toBe(201);
    expect((await response.json()).creative.status).toBe('draft');
    const [, , createdId] = mocks.createHouseCreative.mock.calls[0] ?? [];
    expect(mocks.createHouseCreative).toHaveBeenCalledWith(expect.anything(), INPUT, createdId);
    expect(createdId).toMatch(/^[0-9a-f-]{36}$/);
    const [event, options] = mocks.logSecurityEvent.mock.calls[0] ?? [];
    expect(event).toMatchObject({
      userId: 'operator_1',
      eventType: 'admin_action',
      ipAddress: '203.0.113.9',
      userAgent: 'console-test',
      endpoint: '/api/admin/ads/creatives',
    });
    expect(options).toEqual({ required: true });
    expect(auditDetails()).toMatchObject({
      action: 'ad_catalogue_change',
      resource_type: 'ad_house_creative',
      resource_id: createdId,
      status: 'created',
      changesBefore: [],
    });
    expect(mocks.logSecurityEvent.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.createHouseCreative.mock.invocationCallOrder[0] ?? 0,
    );
    expect(auditDetails()['changesAfter']).toEqual(
      expect.arrayContaining(['status: draft', 'title: Plan your next trip']),
    );
  });

  it('edits an ad, and the audit shows the fields that changed and the review it voided', async () => {
    mocks.getHouseCreative.mockResolvedValue(APPROVED);
    mocks.updateHouseCreative.mockResolvedValue({
      ok: true,
      creative: { ...DRAFT, title: 'A new title' },
    });

    const response = await POST(
      post({ action: 'update', id: ID, creative: { ...INPUT, title: 'A new title' } }),
    );

    expect(response.status).toBe(200);
    expect((await response.json()).creative.status).toBe('draft');
    expect(mocks.updateHouseCreative).toHaveBeenCalledWith(expect.anything(), ID, {
      ...INPUT,
      title: 'A new title',
    });
    expect(auditDetails()).toMatchObject({ status: 'updated' });
    expect(auditDetails()['changedKeys']).toEqual(
      expect.arrayContaining(['status', 'title', 'reviewedBy', 'reviewedAt']),
    );
    expect(auditDetails()['changesBefore']).toEqual(
      expect.arrayContaining([
        'status: approved',
        'title: Plan your next trip',
        'reviewedBy: operator_1',
      ]),
    );
    expect(auditDetails()['changesAfter']).toEqual(
      expect.arrayContaining(['status: draft', 'title: A new title', 'reviewedBy: none']),
    );
  });

  it('answers not found for an ad that does not exist, without writing', async () => {
    mocks.getHouseCreative.mockResolvedValue(null);

    for (const body of [
      { action: 'update', id: ID, creative: INPUT },
      { action: 'review', id: ID },
      { action: 'approve', id: ID },
      { action: 'pause', id: ID },
    ]) {
      expect((await POST(post(body))).status).toBe(404);
    }
    notChanged();
  });
});

describe('review, approval and pausing', () => {
  it("records the reviewing admin's account id, in the catalogue and in the audit", async () => {
    const response = await POST(post({ action: 'review', id: ID }));

    expect(response.status).toBe(200);
    expect(mocks.reviewHouseCreative).toHaveBeenCalledWith(expect.anything(), ID, 'operator_1');
    expect(mocks.logSecurityEvent.mock.calls[0]?.[0]).toMatchObject({ userId: 'operator_1' });
    expect(auditDetails()).toMatchObject({ status: 'reviewed' });
    expect(auditDetails()['changesAfter']).toEqual(
      expect.arrayContaining(['reviewedBy: operator_1']),
    );
  });

  it('approves a reviewed ad and audits the status moving from draft to approved', async () => {
    mocks.getHouseCreative.mockResolvedValue(REVIEWED);

    const response = await POST(post({ action: 'approve', id: ID }));

    expect(response.status).toBe(200);
    expect(auditDetails()).toMatchObject({
      status: 'approved',
      changedKeys: ['status'],
      changesBefore: ['status: draft'],
      changesAfter: ['status: approved'],
    });
  });

  it('refuses to approve an ad nobody reviewed, says so, and records that it was not applied', async () => {
    mocks.approveHouseCreative.mockResolvedValue({ ok: false, reason: 'not_reviewed' });

    const response = await POST(post({ action: 'approve', id: ID }));

    expect(response.status).toBe(409);
    expect(JSON.stringify(await response.json())).toContain('Review');
    expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(2);
    const [followUp] = mocks.logSecurityEvent.mock.calls[1] ?? [];
    expect((followUp as { details: unknown }).details).toMatchObject({
      resource_id: ID,
      status: 'not_applied',
      changedKeys: [],
    });
  });

  it.each([
    ['approve', 'approveHouseCreative'],
    ['review', 'reviewHouseCreative'],
    ['pause', 'pauseHouseCreative'],
  ] as const)(
    'refuses to %s an ad in the wrong state and says it was not applied',
    async (action, fn) => {
      mocks[fn].mockResolvedValue({ ok: false, reason: 'wrong_status' });

      const response = await POST(post({ action, id: ID }));

      expect(response.status).toBe(409);
      expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(2);
      expect(
        (mocks.logSecurityEvent.mock.calls[1]?.[0] as { details: { status: string } }).details
          .status,
      ).toBe('not_applied');
    },
  );

  it('pauses an approved ad and audits that its review no longer stands', async () => {
    mocks.getHouseCreative.mockResolvedValue(APPROVED);
    mocks.pauseHouseCreative.mockResolvedValue({
      ok: true,
      creative: { ...PAUSED, reviewedBy: null },
    });

    const response = await POST(post({ action: 'pause', id: ID }));

    expect(response.status).toBe(200);
    expect(auditDetails()).toMatchObject({ status: 'paused' });
    expect(auditDetails()['changedKeys']).toEqual(
      expect.arrayContaining(['status', 'reviewedBy', 'reviewedAt']),
    );
  });

  it('resumes a paused ad only through a fresh review, then approval', async () => {
    mocks.getHouseCreative.mockResolvedValue(PAUSED);
    mocks.approveHouseCreative.mockResolvedValue({ ok: false, reason: 'not_reviewed' });
    expect((await POST(post({ action: 'approve', id: ID }))).status).toBe(409);

    mocks.reviewHouseCreative.mockResolvedValue({
      ok: true,
      creative: { ...PAUSED, reviewedBy: 'operator_1', reviewedAt: '2026-12-08T11:00:00.000Z' },
    });
    expect((await POST(post({ action: 'review', id: ID }))).status).toBe(200);

    mocks.getHouseCreative.mockResolvedValue({
      ...PAUSED,
      reviewedBy: 'operator_1',
      reviewedAt: '2026-12-08T11:00:00.000Z',
    });
    mocks.approveHouseCreative.mockResolvedValue({ ok: true, creative: APPROVED });
    expect((await POST(post({ action: 'approve', id: ID }))).status).toBe(200);
    expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(4);
  });
});

describe('a change is never applied without its audit record', () => {
  const ACTIONS = [
    ['create', { action: 'create', creative: INPUT }],
    ['update', { action: 'update', id: ID, creative: INPUT }],
    ['review', { action: 'review', id: ID }],
    ['approve', { action: 'approve', id: ID }],
    ['pause', { action: 'pause', id: ID }],
  ] as const;

  it.each(ACTIONS)(
    'leaves the catalogue unchanged when the audit write for %s fails',
    async (_name, body) => {
      mocks.logSecurityEvent.mockRejectedValueOnce(new Error('audit table unavailable'));

      const response = await POST(post(body));

      expect(response.status).toBeGreaterThanOrEqual(500);
      expect(mocks.createHouseCreative).not.toHaveBeenCalled();
      expect(mocks.updateHouseCreative).not.toHaveBeenCalled();
      expect(mocks.reviewHouseCreative).not.toHaveBeenCalled();
      expect(mocks.approveHouseCreative).not.toHaveBeenCalled();
      expect(mocks.pauseHouseCreative).not.toHaveBeenCalled();
      expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(1);
      expect(mocks.logSecurityEvent.mock.calls[0]?.[1]).toEqual({ required: true });
    },
  );

  it('writes the record before the change, and records a change that then failed as not applied', async () => {
    mocks.approveHouseCreative.mockRejectedValue(new Error('connection lost'));

    const response = await POST(post({ action: 'approve', id: ID }));

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(mocks.logSecurityEvent).toHaveBeenCalledTimes(2);
    expect(mocks.logSecurityEvent.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.approveHouseCreative.mock.invocationCallOrder[0] ?? 0,
    );
    expect(
      (mocks.logSecurityEvent.mock.calls[1]?.[0] as { details: { status: string } }).details.status,
    ).toBe('not_applied');
  });

  it('still reports the failure when the not-applied record cannot be written either', async () => {
    mocks.approveHouseCreative.mockRejectedValue(new Error('connection lost'));
    mocks.logSecurityEvent
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('down'));

    const response = await POST(post({ action: 'approve', id: ID }));

    expect(response.status).toBeGreaterThanOrEqual(500);
  });
});

describe('what the catalogue refuses to take', () => {
  it.each([
    ['a link off this origin', { creative: { ...INPUT, href: 'https://example.com' } }],
    ['a protocol-relative link', { creative: { ...INPUT, href: '//example.com' } }],
    ['a language the product does not have', { creative: { ...INPUT, locale: 'xx' } }],
    ['a topic outside the list', { creative: { ...INPUT, topics: ['astrology'] } }],
    ['a title over the limit', { creative: { ...INPUT, title: 'x'.repeat(91) } }],
    [
      'a window that ends before it starts',
      { creative: { ...INPUT, startsAt: '2026-12-10T00:00:00Z', endsAt: '2026-12-09T00:00:00Z' } },
    ],
    [
      'a window whose offsets hide the order',
      {
        creative: {
          ...INPUT,
          startsAt: '2026-12-09T00:00:00-14:00',
          endsAt: '2026-12-09T12:00:00Z',
        },
      },
    ],
    ['a field the catalogue does not have', { creative: { ...INPUT, status: 'approved' } }],
  ])('refuses a create with %s', async (_label, extra) => {
    const response = await POST(post({ action: 'create', ...extra }));

    expect(response.status).toBe(400);
    notChanged();
  });

  it.each([
    ['an id that is not a uuid', { action: 'approve', id: 'not-a-uuid' }],
    ['an unknown action', { action: 'publish', id: ID }],
    ['an extra field on a transition', { action: 'approve', id: ID, status: 'approved' }],
    ['a reviewer chosen by the caller', { action: 'review', id: ID, reviewer: 'Someone' }],
    ['no body', undefined],
  ])('refuses %s', async (_label, body) => {
    const response = await POST(post(body));

    expect(response.status).toBe(400);
    notChanged();
  });
});
