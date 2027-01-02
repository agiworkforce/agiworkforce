import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { SELECTIVELY_RELEASED_CONNECTOR_IDS } from '@agiworkforce/types';

type GateModule = typeof import('@/lib/feature-flags/capability-gate');

const readKillSwitchGate = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  readKillSwitchGate,
}));

import {
  assertConnectorsReleased,
  connectorsAllowedForTurn,
  connectorsAllowedWithoutRequest,
  planIncludesConnectors,
} from '@/lib/connectors/connector-capability';

const request = new NextRequest('https://app.example.com/api/llm/v1/chat/completions');
const USER = 'user-1';

beforeEach(() => {
  vi.clearAllMocks();
  readKillSwitchGate.mockResolvedValue({ capabilityAllowed: () => true });
});

describe('selected connector eligibility', () => {
  it('requires an explicit ordinary-chat opt-in before consulting the kill switch', async () => {
    await expect(
      connectorsAllowedForTurn(request, USER, {
        subscriptionTier: 'premium',
        chatSurface: 'web',
      }),
    ).resolves.toBe(false);
    await expect(
      connectorsAllowedForTurn(request, USER, {
        subscriptionTier: 'premium',
        chatSurface: 'web',
        allowSelective: false,
      }),
    ).resolves.toBe(false);
    expect(readKillSwitchGate).not.toHaveBeenCalled();

    await expect(
      connectorsAllowedForTurn(request, USER, {
        subscriptionTier: 'premium',
        chatSurface: 'web',
        allowSelective: true,
      }),
    ).resolves.toBe(true);
    expect(readKillSwitchGate).toHaveBeenCalledTimes(1);
  });

  it('keeps generic background and custom entry points on the full-launch gate', async () => {
    await expect(
      connectorsAllowedWithoutRequest({
        userId: USER,
        organizationId: null,
        planTier: 'premium',
      }),
    ).resolves.toBe(false);
    expect(() => assertConnectorsReleased()).toThrow('Connectors are coming soon.');
    expect(readKillSwitchGate).not.toHaveBeenCalled();
  });

  it.each(SELECTIVELY_RELEASED_CONNECTOR_IDS)(
    'checks plan and the kill switch for %s admission',
    async (connectorId) => {
      await expect(
        connectorsAllowedWithoutRequest({
          userId: USER,
          organizationId: 'org-1',
          planTier: 'premium',
          surface: 'web',
          connectorId,
        }),
      ).resolves.toBe(true);
      expect(readKillSwitchGate).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER,
          workspaceId: 'org-1',
          plan: 'premium',
          surface: 'web',
        }),
      );
    },
  );

  it.each([
    'box',
    'figma',
    'huggingface',
    'paypal',
    'dir-cloudflare',
    'custom-cloudflare',
    'org-cloudflare',
    null,
  ])('refuses %j admission before reading the kill switch', async (connectorId) => {
    await expect(
      connectorsAllowedWithoutRequest({
        userId: USER,
        organizationId: null,
        planTier: 'enterprise',
        connectorId,
      }),
    ).resolves.toBe(false);
    expect(readKillSwitchGate).not.toHaveBeenCalled();
  });

  it('admits a Free account to a released connector, as a paid one (D-2026-12-07-04)', async () => {
    await expect(
      connectorsAllowedForTurn(request, USER, {
        subscriptionTier: 'free',
        chatSurface: 'web',
        allowSelective: true,
      }),
    ).resolves.toBe(true);
    await expect(
      connectorsAllowedWithoutRequest({
        userId: USER,
        organizationId: null,
        planTier: 'free',
        surface: 'web',
        connectorId: 'cloudflare',
      }),
    ).resolves.toBe(true);
    expect(readKillSwitchGate).toHaveBeenCalledWith(expect.objectContaining({ plan: 'free' }));
  });

  it.each(['slack', 'custom-cloudflare', null])(
    'still refuses a Free account %j while it is not released',
    async (connectorId) => {
      await expect(
        connectorsAllowedWithoutRequest({
          userId: USER,
          organizationId: null,
          planTier: 'free',
          connectorId,
        }),
      ).resolves.toBe(false);
      expect(readKillSwitchGate).not.toHaveBeenCalled();
    },
  );

  it.each([null, undefined, '', 'not-a-plan', 'byok', 'local-only'])(
    'refuses a plan that is absent, unrecognised or not a cloud plan (%j)',
    async (planTier) => {
      expect(planIncludesConnectors(planTier)).toBe(false);
      await expect(
        connectorsAllowedForTurn(request, USER, {
          ...(planTier === null ? {} : { subscriptionTier: planTier }),
          chatSurface: 'web',
          allowSelective: true,
        }),
      ).resolves.toBe(false);
      await expect(
        connectorsAllowedWithoutRequest({
          userId: USER,
          organizationId: null,
          planTier,
          connectorId: 'cloudflare',
        }),
      ).resolves.toBe(false);
      expect(readKillSwitchGate).not.toHaveBeenCalled();
    },
  );

  it('keeps every paid plan included', () => {
    for (const plan of ['premium', 'max', 'ultra', 'team', 'team_premium', 'enterprise']) {
      expect(planIncludesConnectors(plan), plan).toBe(true);
    }
  });

  it('fails closed when the kill switch is disabled or unreadable', async () => {
    readKillSwitchGate.mockResolvedValueOnce({ capabilityAllowed: () => false });
    await expect(
      connectorsAllowedForTurn(request, USER, {
        subscriptionTier: 'premium',
        chatSurface: 'web',
        allowSelective: true,
      }),
    ).resolves.toBe(false);
    readKillSwitchGate.mockRejectedValueOnce(new Error('gate unavailable'));
    await expect(
      connectorsAllowedWithoutRequest({
        userId: USER,
        organizationId: null,
        planTier: 'premium',
        connectorId: 'linear',
      }),
    ).resolves.toBe(false);
  });
});
