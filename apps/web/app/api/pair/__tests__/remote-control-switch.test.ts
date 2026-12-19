import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  CLIENT_VERSION_HEADER,
  MANAGED_CLOUD_ORGANIZATION_HEADER,
} from '@agiworkforce/cloud-contracts';
import {
  billingPlanCapabilityUpgradeMessage,
  billingPlanCapabilityWireTiers,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/managed-compute-gate');
type ScanModule1 = typeof import('@/lib/csrf');
type ScanModule2 = typeof import('@/lib/rate-limit');
type ScanModule3 = typeof import('@/lib/server/rls-db');
type ScanModule4 = typeof import('@/lib/workspace-audit');
type ScanModule5 = typeof import('@/lib/observability/denials');
type ScanModule6 = typeof import('@/lib/server/data-region');
type ScanModule7 = typeof import('@/lib/feature-flags/flag-store');

const mocks = vi.hoisted(() => ({
  definitions: [] as unknown[],
  signaling: vi.fn(),
  planTier: vi.fn(async (): Promise<string> => 'premium'),
}));

vi.mock('server-only', () => ({}));
// Remote Control ships as Coming soon; these cases cover the policy, plan and switch behind it.
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<AgiTypesModule>()),
  remoteControlReleased: () => true,
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  buildWorkspaceFeatureGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: vi.fn(), execute: vi.fn() },
    userId: 'user_remote',
    organizationId: null,
  })),
}));
// Both halves come from registered devices: a claim from an unregistered phone never reaches the relay.
vi.mock('@/lib/device-steps/requesting-device', async (importOriginal) => ({
  ...(await importOriginal<RequestingDeviceModule>()),
  readRequestingDeviceId: async () => '0190a000-0000-7000-8000-0000000000bb',
}));
vi.mock('@/lib/workspace-audit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  recordWorkspaceAuditEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/observability/denials', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  recordCapabilityDenial: vi.fn(),
}));
vi.mock('@/lib/server/data-region', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  managedCloudDataRegion: () => 'us-east-1',
}));
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitledPlanTier: mocks.planTier,
}));
vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<ScanModule7>()),
  getActiveFlagDefinitions: async () => mocks.definitions,
  getSubjectOverrides: async () => [],
}));

import type { FlagDefinition, FlagDefinitionInput } from '@/lib/feature-flags/flag-definition';
import {
  SCREEN_SHARE_CAPABILITY,
  capabilityKillSwitchKey,
  killSwitchDefinition,
} from '@/lib/feature-flags/kill-switches';
import { versionDisableDefinition } from '@/lib/feature-flags/version-disable';

import { POST as initiate } from '../initiate/route';
import { POST as claim } from '../claim/route';
type RequestingDeviceModule = typeof import('@/lib/device-steps/requesting-device');

type AgiTypesModule = typeof import('@agiworkforce/types');

const SWITCHED_OFF =
  'Remote Control is temporarily switched off while we investigate a problem with it.';

function stored(input: FlagDefinitionInput): FlagDefinition {
  return {
    ...input,
    version: 1,
    archivedAt: null,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-20T00:00:00.000Z',
  };
}

function switchedOffForEveryone(): FlagDefinition {
  return stored({
    ...killSwitchDefinition(capabilityKillSwitchKey(SCREEN_SHARE_CAPABILITY), 'screen share'),
    killSwitch: true,
  });
}

function post(path: string, body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

const initiateRequest = (headers?: Record<string, string>) =>
  post('/api/pair/initiate', { initiator: 'desktop' }, headers);
const claimRequest = () => post('/api/pair/claim', { code: 'ABCD1234WXYZ' });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.planTier.mockResolvedValue('premium');
  mocks.definitions = [];
  mocks.signaling.mockImplementation(
    async () => new Response(JSON.stringify({ error: 'unused' }), { status: 502 }),
  );
  vi.stubGlobal('fetch', mocks.signaling);
  vi.stubEnv('SIGNALING_HTTP_URL', 'https://signal.example.test');
  vi.stubEnv('SIGNALING_INTERNAL_SECRET', 'signal-secret');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Remote Control pairing under the screen share switch', () => {
  it('reaches the relay for both halves of a pairing while nothing is switched off', async () => {
    await initiate(initiateRequest());
    await claim(claimRequest());

    expect(mocks.signaling).toHaveBeenCalledTimes(2);
  });

  it('refuses both halves of a pairing, and says why, once the switch is closed', async () => {
    mocks.definitions = [switchedOffForEveryone()];

    for (const response of [await initiate(initiateRequest()), await claim(claimRequest())]) {
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: SWITCHED_OFF });
    }
    expect(mocks.signaling).not.toHaveBeenCalled();
  });

  it('closes pairing only for the builds a version disable names', async () => {
    mocks.definitions = [
      stored(
        versionDisableDefinition({
          capability: 'screen_share',
          surfaces: [],
          minVersion: null,
          maxVersion: '2.4.1',
          reason: 'Paired phones on this version lose control mid-session.',
          incident: 'INC-88',
        }),
      ),
    ];

    const held = await initiate(initiateRequest({ [CLIENT_VERSION_HEADER]: '2.4.1' }));
    expect(held.status).toBe(503);
    expect((await held.json()) as { error: string }).toMatchObject({
      error: expect.stringContaining('Remote Control is switched off for this version.'),
    });
    expect(mocks.signaling).not.toHaveBeenCalled();

    await initiate(initiateRequest({ [CLIENT_VERSION_HEADER]: '2.4.2' }));
    expect(mocks.signaling).toHaveBeenCalledTimes(1);
  });
});

describe('the workspace a pairing is rechecked under', () => {
  it('records the workspace the creating request selected', async () => {
    await initiate(initiateRequest({ [MANAGED_CLOUD_ORGANIZATION_HEADER]: 'personal' }));

    const [, init] = mocks.signaling.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as { metadata: Record<string, unknown> };
    expect(body.metadata['workspaceSelector']).toBe('personal');
  });

  it('records no workspace when the request selected none', async () => {
    await initiate(initiateRequest());

    const [, init] = mocks.signaling.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as { metadata: Record<string, unknown> };
    expect(body.metadata).not.toHaveProperty('workspaceSelector');
  });
});

describe('Remote Control pairing is a paid plan feature', () => {
  it('refuses both halves of a pairing for a Free account with the upgrade path', async () => {
    mocks.planTier.mockResolvedValue('free');

    for (const response of [await initiate(initiateRequest()), await claim(claimRequest())]) {
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: billingPlanCapabilityUpgradeMessage('remote_control'),
        code: 'plan_upgrade_required',
        current_plan: 'free',
        required_plans: billingPlanCapabilityWireTiers('remote_control'),
      });
    }
    expect(billingPlanCapabilityWireTiers('remote_control')).not.toContain('free');
    expect(mocks.signaling).not.toHaveBeenCalled();
  });

  it.each(['basic', 'premium', 'ultra', 'team', 'enterprise'])(
    'reaches the relay for a %s account',
    async (plan) => {
      mocks.planTier.mockResolvedValue(plan);

      await initiate(initiateRequest());
      await claim(claimRequest());

      expect(mocks.signaling).toHaveBeenCalledTimes(2);
    },
  );

  it('refuses without an upgrade prompt when the plan cannot be read', async () => {
    mocks.planTier.mockRejectedValue(new Error('billing unreachable'));

    const response = await initiate(initiateRequest());
    expect(response.status).toBe(503);
    expect(((await response.json()) as { code?: string }).code).toBeUndefined();
    expect(mocks.signaling).not.toHaveBeenCalled();
  });
});
