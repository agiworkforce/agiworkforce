import { modelRegistry } from '@agiworkforce/model-registry';
import { resolveAutoRoute, type RoutingTaskType } from '@agiworkforce/routing';
import { getMinimumRequiredTier, isFlagshipModel } from '@agiworkforce/types';
import { describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), debug: vi.fn(), warn: vi.fn() },
}));

import { withProprietaryShareSpent } from './request-processor';
import { buildWebCloudAutoRoutingRequest } from '@/lib/server/managed-cloud-routing/routing-request';

const TASKS = Object.keys(modelRegistry.policies.auto.tasks) as RoutingTaskType[];
const PAID_TIERS = ['basic', 'premium', 'max', 'ultra', 'team'] as const;

/**
 * Owner rule of 2026-12-01: once a paid plan's proprietary share is spent, Auto
 * places a turn only on an open or everyday model, so it never runs on usage
 * credits for a model nobody picked. A model picked by name is not narrowed.
 */
describe('Auto past the proprietary share', () => {
  it('lands on a proprietary model somewhere while the share is open, or this proves nothing', () => {
    const reached = PAID_TIERS.flatMap((tier) =>
      TASKS.map((taskType) =>
        resolveAutoRoute(buildWebCloudAutoRoutingRequest('auto', tier, taskType)),
      ),
    ).flatMap((decision) => (decision.status === 'selected' ? [decision.modelKey] : []));
    expect(reached.some((modelKey) => isFlagshipModel(modelKey))).toBe(true);
  });

  it.each(PAID_TIERS)('on %s reaches no proprietary model once the share is spent', (tier) => {
    for (const taskType of TASKS) {
      const decision = resolveAutoRoute(
        withProprietaryShareSpent(true, buildWebCloudAutoRoutingRequest('auto', tier, taskType)),
      );
      if (decision.status !== 'selected') continue;
      for (const modelKey of [decision.modelKey, ...decision.fallbacks.map((f) => f.modelKey)]) {
        expect(isFlagshipModel(modelKey), `${tier} ${taskType} reached ${modelKey}`).toBe(false);
      }
    }
  });

  it('still answers every paid chat task once the share is spent', () => {
    for (const tier of PAID_TIERS) {
      for (const taskType of ['simple_chat', 'general', 'coding', 'reasoning'] as const) {
        const decision = resolveAutoRoute(
          withProprietaryShareSpent(true, buildWebCloudAutoRoutingRequest('auto', tier, taskType)),
        );
        expect(decision.status, `${tier} ${taskType}`).toBe('selected');
      }
    }
  });

  it('leaves a model picked by name alone, so past the share it runs on credits or is refused', () => {
    const picked = Object.keys(modelRegistry.models).find(
      (modelKey) => isFlagshipModel(modelKey) && getMinimumRequiredTier(modelKey) === 'premium',
    );
    expect(picked).toBeTruthy();
    const request = buildWebCloudAutoRoutingRequest(picked as string, 'premium', 'general');
    expect(withProprietaryShareSpent(true, request)).toBe(request);
    expect(resolveAutoRoute(withProprietaryShareSpent(true, request))).toMatchObject({
      status: 'selected',
      modelKey: picked,
    });
  });

  it('does not narrow Auto while the share is open', () => {
    const request = buildWebCloudAutoRoutingRequest('auto', 'premium', 'coding');
    expect(withProprietaryShareSpent(false, request)).toBe(request);
  });
});
