import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

const mocks = vi.hoisted(() => ({
  released: vi.fn(),
  planOpen: vi.fn(),
  capability: vi.fn(),
  gate: vi.fn(),
  compute: vi.fn(),
}));
type CouncilGateModule = typeof import('@/lib/feature-flags/council-gate');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type ManagedComputeAccessModule = typeof import('@/lib/services/managed-compute-access');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/feature-flags/council-gate', async (importOriginal) => ({
  ...(await importOriginal<CouncilGateModule>()),
  readCouncilReleased: mocks.released,
  readCouncilPlanOpen: mocks.planOpen,
}));
vi.mock('@/lib/feature-flags/capability-gate', async (actual) => ({
  ...(await actual<CapabilityGateModule>()),
  assertCapabilityAvailable: mocks.capability,
  readKillSwitchGate: mocks.gate,
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitlementBundle: vi.fn(async () => ({ plan: 'max', subscription: null })),
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeAccessModule>()),
  evaluateManagedComputeAccess: mocks.compute,
}));

import { MANAGED_COMPUTE_PRIVATE_BETA_ENV } from '@/lib/managed-compute-gate';
import { createError } from '@/lib/errors';

import { readCouncilAccess } from '../access';

const caller = { db: {} as DatabaseAdapter, userId: 'user_1', organizationId: 'org_1' };
const request = new NextRequest('http://localhost/api/council/runs');
const asked = { request, surface: 'vscode' as const, subject: () => ({}) as never };

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  mocks.released.mockResolvedValue(true);
  mocks.planOpen.mockResolvedValue(true);
  mocks.capability.mockResolvedValue(undefined);
  mocks.gate.mockResolvedValue({});
  mocks.compute.mockResolvedValue({ allowed: true });
});

describe('whether a person may have a council now', () => {
  it('stops with everything else that runs in the cloud, during a step as at a start', async () => {
    vi.stubEnv(MANAGED_COMPUTE_PRIVATE_BETA_ENV, 'off');
    for (const input of [caller, { ...caller, asked }]) {
      expect(await readCouncilAccess(input)).toMatchObject({
        allowed: false,
        reason: 'turned_off',
        code: 'public_launch_blocked',
      });
    }
  });

  it('asks the workspace about the app and the request it comes from', async () => {
    await readCouncilAccess({ ...caller, asked });
    expect(mocks.compute).toHaveBeenCalledWith(
      caller.db,
      caller.userId,
      null,
      'vscode',
      { request },
      'council',
    );
  });

  it('does not judge again, between two steps, where the person was when they started it', async () => {
    await readCouncilAccess(caller);
    expect(mocks.compute).toHaveBeenCalledWith(
      caller.db,
      caller.userId,
      null,
      'automation',
      { organizationId: 'org_1', originRules: 'skip' },
      'council',
    );
  });

  it('is closed by the switch for incidents, and passes on what is not an answer of it', async () => {
    mocks.capability.mockRejectedValue(createError.serviceUnavailable('Turned off'));
    // An answer, so no app takes it for a start that was lost and asks again.
    expect(await readCouncilAccess(caller)).toMatchObject({
      code: 'council_turned_off',
      message: 'Turned off',
      status: 403,
    });
    mocks.gate.mockRejectedValueOnce(new Error('The flag store is away'));
    expect(await readCouncilAccess(caller)).toMatchObject({ status: 503 });
    mocks.capability.mockRejectedValueOnce(new Error('The database is away'));
    await expect(readCouncilAccess(caller)).rejects.toThrow('The database is away');
  });
});
