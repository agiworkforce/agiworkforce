import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextResponse, type NextRequest } from 'next/server';
import { modelRegistry } from '@agiworkforce/model-registry';
type OriginalModule3 = typeof import('@/lib/managed-compute-gate');
type OriginalModule2 = typeof import('@/lib/services/active-workspace-service');
type OriginalModule1 = typeof import('@/lib/server/neon-db');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  modelPolicyGate: vi.fn(),
  activeOrganization: vi.fn(),
}));

vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule3>()),
  buildModelPolicyGateResponse: (...args: unknown[]) => mocks.modelPolicyGate(...args),
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule2>()),
  resolveActiveOrganizationId: (...args: unknown[]) => mocks.activeOrganization(...args),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  getNeonDb: () => ({}),
}));

import { buildManagedRouteGateResponse } from '../route-gate';
import { inMemoryPolicySource, type InMemoryPolicy } from './in-memory-policy-source';

const ROUTE_PROVIDERS: ReadonlySet<string> = new Set(
  Object.values(modelRegistry.routes).map((route) => route.provider),
);
const TRANSCRIPTION_MODEL = modelRegistry.policies.auto.slots['voice_transcription']!.modelKey;
const TARGET = { provider: 'openai', modelId: TRANSCRIPTION_MODEL };
const REQUEST = { headers: new Headers() } as unknown as NextRequest;

function source(policy: Partial<InMemoryPolicy> = {}) {
  return inMemoryPolicySource({
    availableProviderIds: ROUTE_PROVIDERS,
    deploymentRegion: 'us',
    ...policy,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.modelPolicyGate.mockResolvedValue(null);
  mocks.activeOrganization.mockResolvedValue('org-1');
});

describe('buildManagedRouteGateResponse', () => {
  it('lets an admitted call through', async () => {
    expect(await buildManagedRouteGateResponse('user-1', REQUEST, TARGET, {}, source())).toBeNull();
  });

  it('refuses a call whose model or provider an operator switched off', async () => {
    for (const switchedOff of [{ modelKeys: [TRANSCRIPTION_MODEL] }, { providers: ['openai'] }]) {
      const response = await buildManagedRouteGateResponse(
        'user-1',
        REQUEST,
        TARGET,
        {},
        source({ switchedOff }),
      );
      expect(response?.status).toBe(403);
      const body = (await response!.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('explicit_route_ineligible');
      expect(body.error.message).toMatch(/is not available for your workspace right now/);
    }
  });

  it('refuses a call the workspace requires zero retention for', async () => {
    const response = await buildManagedRouteGateResponse(
      'user-1',
      REQUEST,
      TARGET,
      {},
      source({ zeroDataRetentionRequired: true }),
    );
    expect(response?.status).toBe(403);
  });

  it('answers 503 when the switches or the workspace cannot be read', async () => {
    const unreadable = await buildManagedRouteGateResponse(
      'user-1',
      REQUEST,
      TARGET,
      {},
      source({ switchedOff: 'unverifiable' }),
    );
    expect(unreadable?.status).toBe(503);
    expect(unreadable?.headers.get('retry-after')).not.toBeNull();

    mocks.activeOrganization.mockRejectedValue(new Error('db down'));
    const unresolved = await buildManagedRouteGateResponse('user-1', REQUEST, TARGET, {}, source());
    expect(unresolved?.status).toBe(503);
  });

  it('keeps the workspace model policy refusal and its wording', async () => {
    const policyRefusal = NextResponse.json({ error: { code: 'model_blocked' } }, { status: 403 });
    mocks.modelPolicyGate.mockResolvedValue(policyRefusal);
    expect(await buildManagedRouteGateResponse('user-1', REQUEST, TARGET, {}, source())).toBe(
      policyRefusal,
    );
    expect(mocks.activeOrganization).not.toHaveBeenCalled();
  });
});
