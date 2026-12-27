import { describe, expect, it } from 'vitest';

import { ADS_FLAG_KEYS, adsFlagDefinition } from '@/lib/ads/flags';
import { GUEST_CHAT_FLAG_KEY } from '@/lib/guest-chat/config';

import { billingUpgradesOpenDefinition } from '../billing-upgrades';
import type { FlagDefinition } from '../flag-definition';
import { FeatureFlagConfigSchema, readFeatureFlagConfig } from '../flag-config';
import {
  BROWSER_CAPABILITY,
  capabilityKillSwitchKey,
  killSwitchDefinition,
} from '../kill-switches';
import { rolloutRingKey } from '../rollout-rings';
import { archivableStaleFlags, findStaleFlags } from '../stale-flags';
import { usagePromotionsDefinition } from '../usage-promotions';

const NOW = Date.parse('2026-09-17T12:00:00.000Z');
const DAY_MS = 86_400_000;
const CONFIG = FeatureFlagConfigSchema.parse({});

function daysAgo(days: number): string {
  return new Date(NOW - days * DAY_MS).toISOString();
}

function ring(id: string): string {
  return rolloutRingKey('web', 'beta', id);
}

function definition(key: string, patch: Partial<FlagDefinition> = {}): FlagDefinition {
  return {
    ...killSwitchDefinition(key, `switch for ${key}`),
    version: 1,
    archivedAt: null,
    createdAt: daysAgo(200),
    updatedAt: daysAgo(1),
    ...patch,
  };
}

describe('stale flag detection', () => {
  it('names a flag whose window has closed', () => {
    const stale = findStaleFlags(
      [definition('capability.work', { expiresAt: daysAgo(3) })],
      NOW,
      CONFIG,
    );

    expect(stale).toEqual([expect.objectContaining({ key: 'capability.work', reason: 'expired' })]);
  });

  it('names a flag that has served one answer to everyone for longer than the window', () => {
    const stale = findStaleFlags(
      [definition('composer.voice_mode', { updatedAt: daysAgo(120) })],
      NOW,
      CONFIG,
    );

    expect(stale[0]).toMatchObject({ reason: 'fully_rolled_out', ageDays: 120 });
  });

  it.each([
    billingUpgradesOpenDefinition(true),
    usagePromotionsDefinition(true),
    ...Object.values(ADS_FLAG_KEYS).map((key) => ({
      ...adsFlagDefinition(key),
      defaultVariant: 'on',
    })),
    killSwitchDefinition(GUEST_CHAT_FLAG_KEY, 'Chat without an account'),
  ])('leaves $key alone however long it has been on, since archiving it turns it off', (input) => {
    const open: FlagDefinition = {
      ...input,
      version: 4,
      archivedAt: null,
      createdAt: daysAgo(400),
      updatedAt: daysAgo(300),
    };

    expect(findStaleFlags([open], NOW, CONFIG)).toEqual([]);
  });

  it('names a kill switch nobody has revisited, and never archives it automatically', () => {
    const stale = findStaleFlags(
      [
        definition(capabilityKillSwitchKey(BROWSER_CAPABILITY), {
          killSwitch: true,
          updatedAt: daysAgo(90),
        }),
      ],
      NOW,
      CONFIG,
    );

    expect(stale[0]).toMatchObject({ reason: 'killed_and_forgotten', killSwitch: true });
    expect(archivableStaleFlags(stale, CONFIG)).toEqual([]);
  });

  it('names a key under a reserved prefix that no reader spells', () => {
    const stale = findStaleFlags(
      [
        definition('capability.browser', { updatedAt: daysAgo(90) }),
        definition('rollout.new_picker', { updatedAt: daysAgo(90) }),
      ],
      NOW,
      CONFIG,
    );

    expect(stale.map((flag) => flag.reason)).toEqual(['no_declared_reader', 'no_declared_reader']);
  });

  it('never archives an engaged kill switch whose key no reader spells', () => {
    const stale = findStaleFlags(
      [definition('capability.browser', { killSwitch: true, updatedAt: daysAgo(90) })],
      NOW,
      CONFIG,
    );

    expect(stale[0]).toMatchObject({ reason: 'no_declared_reader', killSwitch: true });
    expect(archivableStaleFlags(stale, CONFIG)).toEqual([]);
  });

  it('leaves a young flag, a targeted flag and an archived flag alone', () => {
    const stale = findStaleFlags(
      [
        definition(ring('new_picker'), { updatedAt: daysAgo(3) }),
        definition(ring('targeted'), {
          updatedAt: daysAgo(200),
          rules: [{ id: 'canary', conditions: {}, bucketBy: 'user', variant: 'on' }],
        }),
        definition(ring('gone'), { updatedAt: daysAgo(200), archivedAt: daysAgo(10) }),
      ],
      NOW,
      CONFIG,
    );

    expect(stale).toEqual([]);
  });

  it('caps one cleanup run at the configured batch size', () => {
    const definitions = Array.from({ length: 40 }, (_unused, index) =>
      definition(ring(`flag_${index}`), { updatedAt: daysAgo(200) }),
    );

    const archivable = archivableStaleFlags(findStaleFlags(definitions, NOW, CONFIG), CONFIG);

    expect(archivable).toHaveLength(CONFIG.staleCleanupBatch);
  });
});

describe('feature flag configuration schema', () => {
  it('reads the tunables from the environment', () => {
    const config = readFeatureFlagConfig({
      FEATURE_FLAG_STALE_AFTER_DAYS: '30',
      FEATURE_FLAG_STALE_CLEANUP_BATCH: '5',
      FEATURE_FLAG_DEFINITION_CACHE_TTL_MS: '1000',
    });

    expect(config).toEqual({
      staleAfterDays: 30,
      staleCleanupBatch: 5,
      definitionCacheTtlMs: 1000,
    });
  });

  it('keeps the shipped defaults when a value is missing or unusable', () => {
    expect(readFeatureFlagConfig({})).toEqual(CONFIG);
    expect(readFeatureFlagConfig({ FEATURE_FLAG_STALE_AFTER_DAYS: 'soon' })).toEqual(CONFIG);
    expect(readFeatureFlagConfig({ FEATURE_FLAG_STALE_AFTER_DAYS: '0' })).toEqual(CONFIG);
  });

  it('never archives a platform lever, since an archived lever falls back to its deployment variable', () => {
    const stale = findStaleFlags(
      [
        definition('platform.soft_deleted_purge', {
          killSwitch: false,
          defaultVariant: 'on',
          rules: [],
          updatedAt: daysAgo(400),
          createdAt: daysAgo(400),
        }),
      ],
      NOW,
      CONFIG,
    );

    expect(stale.map((flag) => flag.key)).toEqual(['platform.soft_deleted_purge']);
    expect(archivableStaleFlags(stale, CONFIG).map((flag) => flag.key)).toEqual([]);
  });
});
