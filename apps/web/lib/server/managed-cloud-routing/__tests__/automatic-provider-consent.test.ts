import { describe, expect, it } from 'vitest';
import { isChineseHqProvider } from '@agiworkforce/compliance';
import { modelRegistry } from '@agiworkforce/model-registry';
import {
  previewAutoRoute,
  resolveAutoRoute,
  type AutoRouteDecision,
  type RoutingTaskType,
} from '@agiworkforce/routing';
import { requireProviderDefaultModel } from '@agiworkforce/types';

import { admitManagedCloudRoute } from '../admission';
import { buildWebCloudAutoRoutingRequest, explainManagedHopAdmission } from '../routing-request';
import { inMemoryPolicySource } from './in-memory-policy-source';

const PAID_TIERS = ['premium', 'max', 'ultra', 'team', 'enterprise'] as const;
const TASKS = Object.keys(modelRegistry.policies.auto.tasks) as RoutingTaskType[];
const AUTO_SELECTIONS = Object.keys(modelRegistry.policies.auto.aliases);
const NAMED_MODEL = requireProviderDefaultModel('qwen');
const ACCOUNT = { db: null, userId: 'user-1', organizationId: null, conversationId: 'c-1' };
const OPEN_ACCOUNT = {
  noTrainingOnly: false,
  zeroDataRetentionOnly: false,
  organizationPolicy: null,
  residencyRegion: null,
  usOnly: false,
};
const source = inMemoryPolicySource({
  availableProviderIds: new Set(Object.values(modelRegistry.routes).map((route) => route.provider)),
  deploymentRegion: 'us',
});

function developerOf(modelKey: string): string {
  return (
    modelRegistry.models[modelKey as keyof typeof modelRegistry.models]?.identity.provider ?? ''
  );
}

function needingOptIn(decision: AutoRouteDecision): string[] {
  if (decision.status !== 'selected') return [];
  return [decision, ...decision.fallbacks]
    .map((route) => route.modelKey)
    .filter((modelKey) => isChineseHqProvider(developerOf(modelKey)));
}

describe('a provider that is off until a person turns it on by name', () => {
  it('is what the policy alone would give a paid reasoning turn, or this proves nothing', () => {
    const { excludedProviders: _rule, ...unruled } = buildWebCloudAutoRoutingRequest(
      'auto',
      'premium',
      'reasoning',
    );
    expect(needingOptIn(resolveAutoRoute(unruled))).not.toEqual([]);
  });

  it.each(PAID_TIERS)('is never reached by Auto on %s, first or as a fallback', (tier) => {
    for (const selection of AUTO_SELECTIONS) {
      for (const taskType of TASKS) {
        const decision = resolveAutoRoute(
          buildWebCloudAutoRoutingRequest(selection, tier, taskType),
        );
        expect(needingOptIn(decision), `${selection} ${taskType}`).toEqual([]);
      }
    }
  });

  it('leaves Auto an answer for every paid chat task', () => {
    for (const tier of PAID_TIERS) {
      for (const taskType of ['simple_chat', 'general', 'coding', 'reasoning'] as const) {
        const decision = resolveAutoRoute(buildWebCloudAutoRoutingRequest('auto', tier, taskType));
        expect(decision.status, `${tier} ${taskType}`).toBe('selected');
      }
    }
  });

  it('does not keep Auto on the model a person named earlier in the chat', () => {
    const decision = resolveAutoRoute(
      buildWebCloudAutoRoutingRequest('auto', 'premium', 'reasoning', undefined, undefined, {
        currentModelKey: NAMED_MODEL,
        previousTaskType: 'reasoning',
      }),
    );
    expect(decision.status).toBe('selected');
    expect(needingOptIn(decision)).toEqual([]);
  });

  it.each([
    { kind: 'utility', account: ACCOUNT, need: { besideModel: NAMED_MODEL } },
    { kind: 'background', account: ACCOUNT, planTier: 'max', need: { taskType: 'reasoning' } },
    { kind: 'unattended', account: ACCOUNT, planTier: 'max', need: { taskType: 'reasoning' } },
    { kind: 'platform', account: ACCOUNT, planTier: 'max', need: { taskType: 'reasoning' } },
  ] as const)('is never reached by a $kind call that names no model', async (call) => {
    const admission = await admitManagedCloudRoute(call, source);
    expect(admission.status).toBe('admitted');
    if (admission.status === 'admitted') expect(needingOptIn(admission.route)).toEqual([]);
  });

  it('still serves a model the person named, previews it as admitted and lets it change route', () => {
    const request = buildWebCloudAutoRoutingRequest(NAMED_MODEL, 'premium', 'reasoning');
    const decision = resolveAutoRoute(request);
    expect(decision).toMatchObject({ status: 'selected', modelKey: NAMED_MODEL });
    expect(previewAutoRoute(request).candidates[0]).toMatchObject({
      modelKey: NAMED_MODEL,
      admitted: true,
    });
    if (decision.status !== 'selected') return;
    expect(decision.fallbacks.length).toBeGreaterThan(0);
    for (const hop of decision.fallbacks) {
      expect(hop.modelKey).toBe(NAMED_MODEL);
      expect(
        explainManagedHopAdmission({
          hop,
          policy: OPEN_ACCOUNT,
          subscriptionTier: 'premium',
          taskType: 'reasoning',
          switchedOff: { modelKeys: [], providers: [], routeIds: [] },
        }),
      ).toEqual([]);
    }
  });
});
