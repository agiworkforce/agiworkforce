import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/services/managed-compute-access');

const {
  mockGetUserScopedDb,
  mockRateLimit,
  mockCsrf,
  mockE2bReady,
  mockBetaEnabled,
  mockUndo,
  mockDiscard,
  mockGetSubscription,
  mockEvaluateAccess,
} = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockRateLimit: vi.fn(),
  mockCsrf: vi.fn(),
  mockE2bReady: vi.fn(),
  mockBetaEnabled: vi.fn(),
  mockUndo: vi.fn(),
  mockDiscard: vi.fn(),
  mockGetSubscription: vi.fn(),
  mockEvaluateAccess: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: mockRateLimit }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: mockCsrf }));
vi.mock('@/lib/e2b/gate', () => ({
  e2bProvisioningReady: mockE2bReady,
  E2B_API_KEY_ENV: 'E2B_API_KEY',
  e2bExecutionEnabled: vi.fn(),
}));
vi.mock('@/lib/managed-compute-gate', () => ({
  isManagedComputePrivateBetaEnabled: mockBetaEnabled,
}));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: mockGetUserScopedDb }));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: mockGetSubscription },
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, evaluateManagedComputeAccess: mockEvaluateAccess };
});
vi.mock('@/lib/services/cloud-code-session-service', async (importOriginal) => {
  const actual = await importOriginal<CloudCodeSessionServiceModule>();
  return {
    ...actual,
    undoCloudCodeTurnFiles: mockUndo,
    discardCloudCodeSessionChanges: mockDiscard,
  };
});

import { CloudCodeValidationError } from '@/lib/services/cloud-code-session-service';
import { POST } from './route';

type CloudCodeSessionServiceModule = typeof import('@/lib/services/cloud-code-session-service');

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const TURN_ID = '22222222-2222-4222-8222-222222222222';
const context = { params: Promise.resolve({ sessionId: SESSION_ID }) };

function post(body: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000/api/code/sessions/${SESSION_ID}/changes`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRateLimit.mockResolvedValue(null);
  mockCsrf.mockResolvedValue(null);
  mockE2bReady.mockReturnValue(true);
  mockBetaEnabled.mockReturnValue(true);
  mockGetSubscription.mockResolvedValue({ plan_tier: 'premium', status: 'active' });
  mockEvaluateAccess.mockResolvedValue({ allowed: true });
  mockGetUserScopedDb.mockResolvedValue({ db: {}, userId: 'user-1', organizationId: null });
  mockUndo.mockResolvedValue({ session: { id: SESSION_ID }, restored: ['hello.py'] });
});

describe('POST /api/code/sessions/[sessionId]/changes with an undo', () => {
  it('puts a turn back through the undo and answers with the files it restored', async () => {
    const response = await POST(post({ undo: { turnId: TURN_ID, files: ['hello.py'] } }), context);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ discarded: ['hello.py'] });
    expect(mockUndo).toHaveBeenCalledWith(
      expect.anything(),
      { userId: 'user-1', organizationId: null },
      SESSION_ID,
      'premium',
      TURN_ID,
      ['hello.py'],
    );
    expect(mockDiscard).not.toHaveBeenCalled();
  });

  it('refuses an undo that is not an object or names no turn', async () => {
    expect((await POST(post({ undo: 'hello.py' }), context)).status).toBe(400);
    expect((await POST(post({ undo: { files: ['hello.py'] } }), context)).status).toBe(400);
    expect(mockUndo).not.toHaveBeenCalled();
  });

  it('answers a file that cannot be undone as a refusal, not a failure', async () => {
    mockUndo.mockRejectedValue(new CloudCodeValidationError('logo.png cannot be undone'));
    const response = await POST(post({ undo: { turnId: TURN_ID, files: ['logo.png'] } }), context);

    expect(response.status).toBe(400);
  });

  it('asks for the csrf token like a discard does', async () => {
    mockCsrf.mockResolvedValue(new Response(null, { status: 403 }));
    const response = await POST(post({ undo: { turnId: TURN_ID, files: ['a.ts'] } }), context);

    expect(response.status).toBe(403);
    expect(mockUndo).not.toHaveBeenCalled();
  });

  it('keeps a discard a discard', async () => {
    mockDiscard.mockResolvedValue({ session: { id: SESSION_ID }, discarded: ['a.ts'] });
    await POST(post({ discard: ['a.ts'] }), context);

    expect(mockDiscard).toHaveBeenCalled();
    expect(mockUndo).not.toHaveBeenCalled();
  });
});
