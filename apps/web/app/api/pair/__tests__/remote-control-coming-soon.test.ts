import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  REMOTE_CONTROL_COMING_SOON_CODE,
  REMOTE_CONTROL_COMING_SOON_MESSAGE,
  remoteControlReleased,
} from '@agiworkforce/types';

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  featureGate: vi.fn(async () => null),
  planTier: vi.fn(async (): Promise<string> => 'premium'),
}));

vi.mock('server-only', () => ({}));
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeGateModule>()),
  buildWorkspaceFeatureGateResponse: mocks.featureGate,
}));
type CsrfModule = typeof import('@/lib/csrf');
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
type RateLimitModule = typeof import('@/lib/rate-limit');
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
type RlsDbModule = typeof import('@/lib/server/rls-db');
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: vi.fn(), execute: vi.fn() },
    userId: 'user_remote',
    organizationId: null,
  })),
}));
type WorkspaceAuditModule = typeof import('@/lib/workspace-audit');
vi.mock('@/lib/workspace-audit', async (importOriginal) => ({
  ...(await importOriginal<WorkspaceAuditModule>()),
  recordWorkspaceAuditEvent: vi.fn(async () => undefined),
}));
type ApiAuthModule = typeof import('@/lib/api-auth');
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  assertAccountActive: vi.fn(async () => undefined),
}));
type NeonDbModule = typeof import('@/lib/server/neon-db');
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({
    execute: vi.fn(async () => 0),
    query: vi.fn(async () => []),
    transaction: vi.fn(),
  }),
}));
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitledPlanTier: mocks.planTier,
}));

import { POST as initiate } from '../initiate/route';
import { POST as claim } from '../claim/route';
import { POST as standing } from '../standing/route';

const RELAY_SECRET = 'relay-secret-for-tests';

function post(path: string, body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', mocks.fetch);
  vi.stubEnv('SIGNALING_HTTP_URL', 'https://relay.example.test');
  vi.stubEnv('SIGNALING_INTERNAL_SECRET', RELAY_SECRET);
});

describe('Remote Control while it is coming soon', () => {
  it('is not released by default', () => {
    expect(remoteControlReleased()).toBe(false);
  });

  it.each([
    ['initiate', () => initiate(post('/api/pair/initiate', { initiator: 'desktop' }))],
    ['claim', () => claim(post('/api/pair/claim', { code: 'ABCDEFGHJKLM' }))],
  ])(
    'refuses %s with the stable coming soon answer and never reaches the relay',
    async (_name, call) => {
      const response = await call();

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({
        error: REMOTE_CONTROL_COMING_SOON_MESSAGE,
        code: REMOTE_CONTROL_COMING_SOON_CODE,
      });
      expect(mocks.fetch).not.toHaveBeenCalled();
      expect(mocks.planTier).not.toHaveBeenCalled();
    },
  );

  it('ends every live pairing the relay rechecks, so none outlives the release state', async () => {
    const response = await standing(
      post(
        '/api/pair/standing',
        {
          pairings: [
            { code: 'ABCDEFGHJKLM', userId: 'user_remote', deviceIds: [], workspace: null },
          ],
        },
        { authorization: `Bearer ${RELAY_SECRET}` },
      ),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: [{ code: 'ABCDEFGHJKLM', standing: 'ended' }],
    });
  });

  it('still refuses a relay recheck that does not hold the relay secret', async () => {
    const response = await standing(post('/api/pair/standing', { pairings: [] }));
    expect(response.status).toBe(401);
  });
});
