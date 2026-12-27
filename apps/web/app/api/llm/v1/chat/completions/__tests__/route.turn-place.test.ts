import { describe, it, expect, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
type ScanModule0 = typeof import('@/lib/server/terms');
type ScanModule1 = typeof import('@/lib/server/neon-db');

const taken = vi.hoisted(() => ({ acquire: vi.fn(), refuse: vi.fn() }));
vi.mock('@/app/api/llm/v1/chat/completions/lib/turn-place-refusal', () => ({
  refusalNamingRunningAnswer: taken.refuse,
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  readAdultEligibilityState: vi.fn(async () => 'confirmed'),
}));
vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),

  withRateLimit: vi.fn().mockResolvedValue(null),
  acquireManagedTurnSlot: taken.acquire,
}));

vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),

  requireCsrfToken: vi.fn().mockResolvedValue(null),
}));

// Terms standing is the auth gate's own concern (auth-gate-terms.test.ts); these
// turns run for an account that accepted the current version.
vi.mock('@/lib/server/terms', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  readTermsStanding: async () => ({ kind: 'current' }),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
  return {
    ...(await importOriginal<ScanModule1>()),
    getNeonDb: () => createDatabaseAdapterFake(),
  };
});
vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/cors', async () => ({
  ...(await vi.importActual<CorsModule>('@/lib/cors')),

  handleCorsPreflightRequest: vi.fn().mockReturnValue(null),
  getCorsHeaders: vi.fn().mockReturnValue({}),
  getSecurityHeaders: vi.fn().mockReturnValue({}),
  withCorsRoute: (handler: (...args: unknown[]) => unknown) => handler,
}));

vi.mock('@shared/utils/env', async () => ({
  ...(await vi.importActual<EnvModule>('@shared/utils/env')),

  requireEnv: vi.fn((k: string) => `mock-${k}`),
}));

const mockGetClerkAuthUser = vi.fn();
vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  isAccountUnavailableError: vi.fn(() => false),
  getClerkAuthUser: (...args: unknown[]) => mockGetClerkAuthUser(...args),
  getAuthenticatedUser: vi.fn(),
}));

const mockGetSubscription = vi.fn();
vi.mock('@/lib/services/subscription-service', async (importOriginal) => ({
  ...(await importOriginal<SubscriptionServiceModule>()),
  SubscriptionService: {
    getSubscription: (...args: unknown[]) => mockGetSubscription(...args),
    allocateCreditsForPeriod: vi.fn(),
  },
}));

import { POST } from '@/app/api/llm/v1/chat/completions/route';
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');
type EnvModule = typeof import('@shared/utils/env');
type ApiAuthModule = typeof import('@/lib/api-auth');

const TURN = 'agi.chat.web.send.turn-1';

type SubscriptionServiceModule = typeof import('@/lib/services/subscription-service');

describe('a message while the plan’s place is taken', () => {
  it('is answered by what is running, and asks for the place under its own name', async () => {
    mockGetClerkAuthUser.mockResolvedValueOnce({
      userId: 'user-1',
      email: 'user@example.com',
      boundSurface: 'web',
    });
    mockGetSubscription.mockResolvedValueOnce(null);
    const slot = { admitted: false, limit: 1, active: 1, slot: null, denial: 'ceiling-reached' };
    taken.acquire.mockResolvedValue(slot);
    taken.refuse.mockResolvedValue(NextResponse.json({ error: {} }, { status: 409 }));

    const response = await POST(
      new NextRequest('http://localhost/api/llm/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-agi-surface': 'web',
          'Idempotency-Key': TURN,
          Authorization: 'Bearer valid-token',
        },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'Buy milk' }] }),
      }),
    );

    expect(response.status).toBe(409);
    expect(taken.acquire).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', turnId: expect.stringMatching(`^${TURN}#`) }),
    );
    expect(taken.refuse).toHaveBeenCalledWith(expect.any(NextRequest), expect.anything(), slot);
  });
});
