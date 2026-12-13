import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  db: { scoped: true },
  privileged: { privileged: true },
  stripe: { stripe: true },
  requireTeamAdminAccess: vi.fn(async () => undefined),
  previewSeatReduction: vi.fn(),
  reduceTeamSeats: vi.fn(),
  recordAuditEvent: vi.fn(async () => undefined),
  invalidate: vi.fn(async () => undefined),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rate-limit')>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/csrf')>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/rls-db')>()),
  getUserScopedDb: vi.fn(async () => ({ db: mocks.db, userId: 'owner-1' })),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/neon-db')>()),
  getNeonDb: vi.fn(() => mocks.privileged),
}));
vi.mock('@/lib/server/stripe-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/stripe-client')>()),
  getStripeClient: vi.fn(() => mocks.stripe),
}));
vi.mock('@/lib/server/request-context-cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/request-context-cache')>()),
  invalidateActiveOrganizationCache: mocks.invalidate,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/security-audit')>()),
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/services/team-seat-type-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/team-seat-type-service')>()),
  previewSeatReduction: mocks.previewSeatReduction,
  reduceTeamSeats: mocks.reduceTeamSeats,
}));
vi.mock('../team-admin-access', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../team-admin-access')>()),
  requireTeamAdminAccess: mocks.requireTeamAdminAccess,
}));

import { createError } from '@/lib/errors';
import { GET, POST } from './route';

const ORGANIZATION = '11111111-1111-4111-8111-111111111111';
const URL_BASE = 'https://agiworkforce.com/api/settings/team/seats';

function preview(query: string) {
  return GET(new NextRequest(`${URL_BASE}${query}`));
}

function reduce(body: unknown, headers: Record<string, string> = { 'Idempotency-Key': 'key-1' }) {
  return POST(
    new NextRequest(URL_BASE, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireTeamAdminAccess.mockResolvedValue(undefined);
  mocks.previewSeatReduction.mockResolvedValue({
    seatsInUse: 3,
    minimumSeats: 3,
    creditCents: 1200,
  });
  mocks.reduceTeamSeats.mockResolvedValue({ standard: 3, premium: 0 });
});

describe('GET /api/settings/team/seats', () => {
  it('previews a reduction for an administrator of the workspace', async () => {
    const response = await preview(`?organizationId=${ORGANIZATION}&seats=3`);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      preview: { seatsInUse: 3, minimumSeats: 3, creditCents: 1200 },
    });
    expect(mocks.requireTeamAdminAccess).toHaveBeenCalledWith(mocks.db, 'owner-1', ORGANIZATION);
    expect(mocks.previewSeatReduction).toHaveBeenCalledWith(mocks.privileged, mocks.stripe, {
      organizationId: ORGANIZATION,
      actorId: 'owner-1',
      seats: 3,
    });
  });

  it('refuses someone who does not administer the workspace before asking Stripe', async () => {
    mocks.requireTeamAdminAccess.mockRejectedValue(createError.forbidden('Not an administrator'));

    const response = await preview(`?organizationId=${ORGANIZATION}&seats=3`);

    expect(response.status).toBe(403);
    expect(mocks.previewSeatReduction).not.toHaveBeenCalled();
  });

  it('rejects a seat count that is not a whole number', async () => {
    const response = await preview(`?organizationId=${ORGANIZATION}&seats=two`);

    expect(response.status).toBe(400);
    expect(mocks.previewSeatReduction).not.toHaveBeenCalled();
  });
});

describe('POST /api/settings/team/seats', () => {
  it('applies the quoted reduction once and records it in the audit log', async () => {
    const response = await reduce({
      organizationId: ORGANIZATION,
      seats: 3,
      prorationDate: 1_800_000_000,
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ seats: { standard: 3, premium: 0 } });
    expect(mocks.reduceTeamSeats).toHaveBeenCalledWith(
      mocks.db,
      { privileged: mocks.privileged, stripe: mocks.stripe },
      {
        organizationId: ORGANIZATION,
        actorId: 'owner-1',
        seats: 3,
        prorationDate: 1_800_000_000,
        idempotencyKey: 'key-1',
      },
    );
    expect(mocks.invalidate).toHaveBeenCalledWith('owner-1');
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'plan_changed', organizationId: ORGANIZATION }),
    );
  });

  it('refuses a reduction without an idempotency key, so a retried click cannot apply it twice', async () => {
    const response = await reduce(
      { organizationId: ORGANIZATION, seats: 3, prorationDate: 1_800_000_000 },
      {},
    );

    expect(response.status).toBe(400);
    expect(mocks.reduceTeamSeats).not.toHaveBeenCalled();
  });

  it('rejects fields the contract does not define', async () => {
    const response = await reduce({
      organizationId: ORGANIZATION,
      seats: 3,
      prorationDate: 1_800_000_000,
      creditCents: 99_999,
    });

    expect(response.status).toBe(400);
    expect(mocks.reduceTeamSeats).not.toHaveBeenCalled();
  });
});
