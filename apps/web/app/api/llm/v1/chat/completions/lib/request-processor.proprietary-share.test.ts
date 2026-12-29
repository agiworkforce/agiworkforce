import { modelRegistry } from '@agiworkforce/model-registry';
import { resolveAutoRoute, type RoutingTaskType } from '@agiworkforce/routing';
import { getMinimumRequiredTier, getModelMetadataById, isFlagshipModel } from '@agiworkforce/types';
import { describe, expect, it, vi } from 'vitest';
import type { ModelAccessPolicy } from '@/lib/services/model-policy-evaluator';

type LoggerModule = typeof import('@/lib/logger');

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), debug: vi.fn(), warn: vi.fn() },
}));

import { withProprietaryShareSpent } from './request-processor';
import { buildWebCloudAutoRoutingRequest } from '@/lib/server/managed-cloud-routing/routing-request';

const TASKS = Object.keys(modelRegistry.policies.auto.tasks) as RoutingTaskType[];
const PAID_TIERS = ['premium', 'max', 'ultra', 'team'] as const;

type Developer = ModelAccessPolicy['blockedProviders'][number];
const policyBlocking = (provider: Developer): ModelAccessPolicy => ({
  allowedProviders: [],
  blockedProviders: [provider],
  allowedModels: [],
  blockedModels: [],
});
const priceOf = (modelKey: string): number => {
  const { inputCost, outputCost } = getModelMetadataById(modelKey)!;
  return (inputCost ?? Infinity) + (outputCost ?? Infinity);
};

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

  it.each(PAID_TIERS)(
    'on %s still answers when the workspace blocks the developer of the first everyday model',
    (tier) => {
      const answerOf = (blocked: Developer | null, taskType: RoutingTaskType) =>
        resolveAutoRoute({
          ...withProprietaryShareSpent(
            true,
            buildWebCloudAutoRoutingRequest('auto', tier, taskType),
          ),
          ...(blocked ? { organizationPolicy: policyBlocking(blocked) } : {}),
        });
      for (const taskType of ['simple_chat', 'general', 'coding', 'reasoning'] as const) {
        const open = answerOf(null, taskType);
        if (open.status !== 'selected') throw new Error(`${tier} ${taskType} has no first answer`);
        const developer = getModelMetadataById(open.modelKey)!.provider;
        const answer = answerOf(developer, taskType);
        expect(answer.status, `${tier} ${taskType} without ${developer}`).toBe('selected');
        if (answer.status !== 'selected') continue;
        expect(isFlagshipModel(answer.modelKey)).toBe(false);
        // The second everyday model must cost no more than the first, or a spent share costs more.
        expect(priceOf(answer.modelKey)).toBeLessThanOrEqual(priceOf(open.modelKey));
        // And it is there as a failover before anything is blocked.
        expect(open.fallbacks.map((fallback) => fallback.modelKey)).toContain(answer.modelKey);
      }
    },
  );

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
