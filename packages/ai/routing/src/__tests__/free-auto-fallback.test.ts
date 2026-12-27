import { modelRegistry } from '@agiworkforce/model-registry';
import { getRoutingSlotModel } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import { resolveAutoRoute, type AutoRoutingRequest } from '../auto';
import { emptyRuntimeState, type RouteHealthSnapshot } from '../runtime-state';
import type { RoutingTaskType } from '../types';

const FREE_MODEL = getRoutingSlotModel('free_workhorse');
const FALLBACK_MODEL = getRoutingSlotModel('fast_anthropic');
const PAID_TIERS = ['premium', 'team', 'max', 'ultra', 'enterprise'] as const;
const TASK_TYPES = Object.keys(modelRegistry.policies.auto.tasks) as RoutingTaskType[];
const NOW_MS = Date.now();

const request = (
  taskType: RoutingTaskType,
  extra: Partial<AutoRoutingRequest> = {},
): AutoRoutingRequest => ({
  selection: 'auto',
  taskType,
  subscriptionTier: 'free',
  trustMode: 'managed_cloud',
  runtimeProfileId: 'web/cloud-chat',
  ...extra,
});

const down: RouteHealthSnapshot = {
  available: false,
  halfOpen: false,
  consecutiveFailures: 5,
  sampleCount: 5,
  cooldownUntilMs: NOW_MS + 60_000,
};

/** Every route of the Free model out: its developer's own and the gateway's. */
const freeModelDown = {
  runtimeState: {
    ...emptyRuntimeState(NOW_MS),
    routeHealthSnapshots: Object.fromEntries(
      Object.entries(modelRegistry.routes)
        .filter(([, route]) => route.modelKey === FREE_MODEL)
        .map(([routeId]) => [routeId, down]),
    ),
  },
};

const freeTasks = TASK_TYPES.filter(
  (taskType) => resolveAutoRoute(request(taskType)).status === 'selected',
);

const operatorOf = (routeId: string) =>
  (modelRegistry.routes as Record<string, { operator?: string | null }>)[routeId]?.operator;

describe('Free Auto when the OpenAI route is unavailable (2026-12-02 settlement of D-2026-12-01-04)', () => {
  it('covers every task Free can run', () => {
    expect(freeTasks).toEqual(
      expect.arrayContaining([
        'simple_chat',
        'general',
        'coding',
        'reasoning',
        'research',
        'agentic',
      ]),
    );
  });

  it.each(freeTasks)('serves %s from the Anthropic everyday family', (taskType) => {
    const decision = resolveAutoRoute(request(taskType, freeModelDown));
    expect(decision).toMatchObject({ status: 'selected', modelKey: FALLBACK_MODEL });
    if (decision.status !== 'selected') return;
    expect(operatorOf(decision.routeId)).toBe('anthropic');
  });

  it.each(freeTasks)('offers %s that family last, and no other model', (taskType) => {
    const decision = resolveAutoRoute(request(taskType));
    if (decision.status !== 'selected') throw new Error('expected a Free route');
    expect(decision.modelKey).toBe(FREE_MODEL);
    expect(decision.fallbacks[decision.fallbacks.length - 1]?.modelKey).toBe(FALLBACK_MODEL);
    expect(new Set(decision.fallbacks.map((route) => route.modelKey))).toEqual(
      new Set([FREE_MODEL, FALLBACK_MODEL]),
    );
  });

  it('skips the family for a prompt that would step onto its dearer price', () => {
    const threshold = modelRegistry.pricing[
      FALLBACK_MODEL as keyof typeof modelRegistry.pricing
    ] as { inputTokenPricingTiers?: { thresholdTokens: number }[] };
    const longPrompt = {
      estimatedInputTokens: (threshold.inputTokenPricingTiers?.[0]?.thresholdTokens ?? 0) + 1,
    };
    const healthy = resolveAutoRoute(request('general', longPrompt));
    const parked = resolveAutoRoute(request('general', { ...freeModelDown, ...longPrompt }));
    expect(healthy.status === 'selected' && healthy.fallbacks.map((r) => r.modelKey)).toEqual([
      FREE_MODEL,
    ]);
    expect(parked).toMatchObject({ modelKey: FREE_MODEL });
  });

  it('keeps a model the person picked on that model', () => {
    const decision = resolveAutoRoute(
      request('general', { ...freeModelDown, selection: FREE_MODEL }),
    );
    expect(decision).toMatchObject({ status: 'selected', modelKey: FREE_MODEL });
    expect(
      decision.status === 'selected' && decision.fallbacks.map((route) => route.modelKey),
    ).toEqual([FREE_MODEL]);
  });

  it.each(PAID_TIERS)('adds no such fallback to Auto on %s', (subscriptionTier) => {
    for (const taskType of TASK_TYPES) {
      const decision = resolveAutoRoute(request(taskType, { subscriptionTier }));
      if (decision.status !== 'selected') continue;
      expect(
        [decision.modelKey, ...decision.fallbacks.map((route) => route.modelKey)],
        taskType,
      ).not.toContain(FALLBACK_MODEL);
    }
  });
});
