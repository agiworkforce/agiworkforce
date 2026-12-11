import type { ExperimentDefinition } from '@agiworkforce/types';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';

import { ADS_HOLDOUT_FLAG_KEY } from '../flags';
import { defaultHoldoutDeps, resolveAdsHoldoutArm, type AdsHoldoutDeps } from '../holdout';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const SUBJECT = { userId: 'user_1' } as FlagSubject;

const EXPERIMENT: ExperimentDefinition = {
  hypothesis: 'A test double.',
  owner: 'apps/web/lib/ads',
  domain: 'advertising' as ExperimentDefinition['domain'],
  policy: null,
  population: 'tests',
  exclusions: [],
  variants: ['control', 'ads'],
  assignmentKey: 'user',
  exposureEvent: 'ads_exposed',
  primaryMetric: 'retention',
  guardrails: [],
  startAt: '2026-12-01T00:00:00Z',
  endAt: '2026-12-31T00:00:00Z',
  result: 'pending',
  decision: 'pending',
};

function deps(overrides: Partial<AdsHoldoutDeps> = {}): AdsHoldoutDeps {
  return {
    definition: () => EXPERIMENT,
    variant: vi.fn(async () => 'ads'),
    ...overrides,
  };
}

describe('resolveAdsHoldoutArm', () => {
  it('puts nobody in the ads arm while no experiment is registered, which is the registry today', async () => {
    expect(defaultHoldoutDeps.definition('ads_holdout')).toBeNull();
    expect(await resolveAdsHoldoutArm(SUBJECT, NOW)).toBe('none');
  });

  it('does not even read the flag when no experiment is registered', async () => {
    const variant = vi.fn(async () => 'ads');

    expect(
      await resolveAdsHoldoutArm(SUBJECT, NOW, deps({ definition: () => null, variant })),
    ).toBe('none');
    expect(variant).not.toHaveBeenCalled();
  });

  it('serves the ads arm and the control arm as the flag assigns them', async () => {
    expect(await resolveAdsHoldoutArm(SUBJECT, NOW, deps())).toBe('ads');
    expect(await resolveAdsHoldoutArm(SUBJECT, NOW, deps({ variant: async () => 'control' }))).toBe(
      'control',
    );
  });

  it('asks the holdout flag, and only that one', async () => {
    const variant = vi.fn(async () => 'ads');

    await resolveAdsHoldoutArm(SUBJECT, NOW, deps({ variant }));

    expect(variant).toHaveBeenCalledWith(SUBJECT, ADS_HOLDOUT_FLAG_KEY, NOW);
  });

  it('reads an unknown or killed variant as the control arm', async () => {
    expect(await resolveAdsHoldoutArm(SUBJECT, NOW, deps({ variant: async () => 'off' }))).toBe(
      'control',
    );
    expect(
      await resolveAdsHoldoutArm(SUBJECT, NOW, deps({ variant: async () => 'surprise' })),
    ).toBe('control');
  });

  it('assigns nobody outside the experiment dates', async () => {
    expect(await resolveAdsHoldoutArm(SUBJECT, Date.parse('2026-11-30T00:00:00Z'), deps())).toBe(
      'none',
    );
    expect(await resolveAdsHoldoutArm(SUBJECT, Date.parse('2027-01-02T00:00:00Z'), deps())).toBe(
      'none',
    );
  });

  it('assigns nobody when the flag does not exist or cannot be read', async () => {
    expect(await resolveAdsHoldoutArm(SUBJECT, NOW, deps({ variant: async () => null }))).toBe(
      'none',
    );
    expect(
      await resolveAdsHoldoutArm(
        SUBJECT,
        NOW,
        deps({
          variant: async () => {
            throw new Error('store down');
          },
        }),
      ),
    ).toBe('none');
  });
});
