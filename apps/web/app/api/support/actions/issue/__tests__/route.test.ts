import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  issue: vi.fn(),
  serviceDb: { query: vi.fn() },
}));

vi.hoisted(() => {
  process.env['NEXT_PUBLIC_APP_URL'] = 'https://agiworkforce.com';
  process.env['ALLOWED_ORIGINS'] = 'https://agiworkforce.com';
});

type RlsDbModule = typeof import('@/lib/server/rls-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => mocks.serviceDb,
}));
vi.mock('@/lib/support/actions/issue', () => ({ issueSupportActionToken: mocks.issue }));

import { SupportActionRefusal } from '@/lib/support/actions/types';
import { POST } from '../route';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');

const PROPOSAL = '44444444-4444-4444-8444-444444444444';
const CONVERSATION = '55555555-5555-4555-8555-555555555555';

function post(body: unknown): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/support/actions/issue', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://agiworkforce.com' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserScopedDb.mockResolvedValue({ db: {}, userId: 'session_user', organizationId: null });
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
});

describe('POST /api/support/actions/issue', () => {
  it('mints a token for the signed-in caller only, never one named in the body', async () => {
    mocks.issue.mockResolvedValue({
      proposalId: PROPOSAL,
      actionId: 'request_refund',
      title: 'Request a refund',
      summary: 'Refund $15.00',
      effects: [],
      facts: [],
      reversible: false,
      expiresAt: '2026-12-13T00:05:00.000Z',
      confirmationToken: 'token-value-for-the-owner-0123456789',
    });
    const response = await POST(
      post({ proposalId: PROPOSAL, conversationId: CONVERSATION, userId: 'someone_else' }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    await expect(response.json()).resolves.toMatchObject({
      proposal: { proposalId: PROPOSAL, confirmationToken: expect.any(String) },
    });
    expect(mocks.issue).toHaveBeenCalledWith(
      expect.objectContaining({
        db: mocks.serviceDb,
        userId: 'session_user',
        proposalId: PROPOSAL,
        conversationId: CONVERSATION,
      }),
    );
  });

  it('refuses without a valid CSRF token before reading anything', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));
    const response = await POST(post({ proposalId: PROPOSAL, conversationId: CONVERSATION }));
    expect(response.status).toBe(403);
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('honours the rate limit', async () => {
    mocks.withRateLimit.mockResolvedValue(new Response(null, { status: 429 }));
    const response = await POST(post({ proposalId: PROPOSAL, conversationId: CONVERSATION }));
    expect(response.status).toBe(429);
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('rejects a malformed body', async () => {
    const response = await POST(post({ proposalId: 'not-a-uuid', conversationId: CONVERSATION }));
    expect(response.status).toBe(400);
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('answers a spent, foreign or changed card with the refusal, not a token', async () => {
    mocks.issue.mockRejectedValue(
      new SupportActionRefusal(
        'SUPPORT_ACTION_PROPOSAL_SPENT',
        410,
        'That offer is no longer open.',
      ),
    );
    const response = await POST(post({ proposalId: PROPOSAL, conversationId: CONVERSATION }));
    expect(response.status).toBe(410);
    const body = await response.json();
    expect(body).toMatchObject({ code: 'SUPPORT_ACTION_PROPOSAL_SPENT' });
    expect(JSON.stringify(body)).not.toContain('confirmationToken');
  });
});
