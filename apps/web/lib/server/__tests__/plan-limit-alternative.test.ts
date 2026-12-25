import { beforeEach, describe, expect, it, vi } from 'vitest';

const { buildCatalogueEntries } = vi.hoisted(() => ({ buildCatalogueEntries: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/model-catalogue', () => ({ buildCatalogueEntries }));

import { resolvePlanLimitAlternativeModel } from '../plan-limit-alternative';

function entry(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    developer: 'fixture-lab',
    admitted: true,
    availability: 'live',
    temporarilyUnavailable: false,
    requiresEnvironment: null,
    isRouter: false,
    openWeight: false,
    freePool: false,
    ...overrides,
  };
}

/**
 * Owner rule of 2026-12-01: once the proprietary share is spent, the refusal
 * offers an open model the plan includes, and nothing when it has none.
 */
describe('resolvePlanLimitAlternativeModel past the proprietary share', () => {
  beforeEach(() => buildCatalogueEntries.mockReset());

  it('offers an open model, never another proprietary one', async () => {
    buildCatalogueEntries.mockResolvedValue([
      entry('picked-proprietary'),
      entry('other-proprietary'),
      entry('everyday-closed'),
      entry('open-model', { developer: 'open-lab', openWeight: true }),
    ]);

    await expect(
      resolvePlanLimitAlternativeModel({
        planTier: 'premium',
        refusedModelId: 'picked-proprietary',
        kind: 'open_weight',
      }),
    ).resolves.toBe('open-model');
  });

  it('offers nothing when the plan has no open model it can run now', async () => {
    buildCatalogueEntries.mockResolvedValue([
      entry('picked-proprietary'),
      entry('other-proprietary'),
      entry('open-but-down', { openWeight: true, temporarilyUnavailable: true }),
    ]);

    await expect(
      resolvePlanLimitAlternativeModel({
        planTier: 'premium',
        refusedModelId: 'picked-proprietary',
        kind: 'open_weight',
      }),
    ).resolves.toBeNull();
  });
});
