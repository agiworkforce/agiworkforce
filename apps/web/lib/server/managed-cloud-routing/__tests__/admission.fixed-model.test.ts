import { describe, expect, it } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import { getRoutingSlotDefinition, type Provider } from '@agiworkforce/types';
import type { ModelAccessPolicy } from '@/lib/services/model-policy-evaluator';

import { admitManagedCloudRoute } from '../admission';
import { inMemoryPolicySource, type InMemoryPolicy } from './in-memory-policy-source';

/**
 * W14, W14a: image and video generation, speech, transcription, live voice,
 * embeddings and the output classifier each dispatch one model on one
 * provider. They are admitted on exactly that route under the same per-account
 * rules and operator switches a chat turn is, and refused, never swapped.
 */

const ROUTE_PROVIDERS: ReadonlySet<string> = new Set(
  Object.values(modelRegistry.routes).map((route) => route.provider),
);
const ACCOUNT = { db: null, userId: 'user-1', organizationId: 'org-1', conversationId: null };

function routeOf(modelKey: string, provider: string) {
  const entry = Object.entries(modelRegistry.routes).find(
    ([, route]) => route.modelKey === modelKey && route.provider === provider,
  );
  if (!entry) throw new Error(`the registry has no ${provider} route for ${modelKey}`);
  return { routeId: entry[0], ...entry[1] };
}

const IMAGE = routeOf(modelRegistry.policies.auto.slots['image_generation']!.modelKey, 'google');
const TRANSCRIPTION = routeOf(
  modelRegistry.policies.auto.slots['voice_transcription']!.modelKey,
  'openai',
);
const VOICE_REWRITE = routeOf(
  modelRegistry.policies.auto.slots['voice_rewrite']!.modelKey,
  getRoutingSlotDefinition('voice_rewrite').provider,
);
const EMBEDDING = routeOf(
  modelRegistry.policies.auto.slots['embedding_default']!.modelKey,
  'google',
);

function source(policy: Partial<InMemoryPolicy> = {}) {
  return inMemoryPolicySource({
    availableProviderIds: ROUTE_PROVIDERS,
    deploymentRegion: 'us',
    ...policy,
  });
}

function call(route: { modelKey: string; provider: string }) {
  return {
    kind: 'fixed_model',
    account: ACCOUNT,
    need: { modelKey: route.modelKey, provider: route.provider },
  } as const;
}

describe('a fixed-model call', () => {
  it('is admitted on exactly its own route when nothing forbids it', async () => {
    for (const route of [IMAGE, TRANSCRIPTION, VOICE_REWRITE, EMBEDDING]) {
      const admission = await admitManagedCloudRoute(call(route), source());
      expect(admission).toMatchObject({
        status: 'admitted',
        routeId: route.routeId,
        dispatchProvider: route.provider,
      });
    }
  });

  it('is refused when its model, provider or route is switched off', async () => {
    for (const switchedOff of [
      { modelKeys: [IMAGE.modelKey] },
      { providers: [IMAGE.provider] },
      { routeIds: [IMAGE.routeId] },
    ]) {
      const admission = await admitManagedCloudRoute(call(IMAGE), source({ switchedOff }));
      expect(admission).toMatchObject({ status: 'refused', reason: 'no_route' });
    }
  });

  it('is refused when the switches cannot be read', async () => {
    const admission = await admitManagedCloudRoute(
      call(TRANSCRIPTION),
      source({ switchedOff: 'unverifiable' }),
    );
    expect(admission).toMatchObject({ status: 'refused', reason: 'policy_unreadable' });
  });

  it('is refused when the workspace blocks its provider or model', async () => {
    const policies: ModelAccessPolicy[] = [
      {
        allowedProviders: [],
        blockedProviders: [TRANSCRIPTION.provider as Provider],
        allowedModels: [],
        blockedModels: [],
      },
      {
        allowedProviders: [],
        blockedProviders: [],
        allowedModels: [],
        blockedModels: [TRANSCRIPTION.modelKey],
      },
    ];
    for (const workspaceModelPolicy of policies) {
      const admission = await admitManagedCloudRoute(
        call(TRANSCRIPTION),
        source({ workspaceModelPolicy }),
      );
      expect(admission).toMatchObject({ status: 'refused', reason: 'no_route' });
    }
  });

  it('is refused when the workspace requires zero retention the route does not give', async () => {
    expect(TRANSCRIPTION.dataRetention).not.toBe('zero_retention');
    const admission = await admitManagedCloudRoute(
      call(TRANSCRIPTION),
      source({ zeroDataRetentionRequired: true }),
    );
    expect(admission).toMatchObject({ status: 'refused', reason: 'no_route' });
  });

  it('is refused when the policy cannot be read', async () => {
    const admission = await admitManagedCloudRoute(
      call(EMBEDDING),
      source({ workspaceModelPolicy: new Error('down') }),
    );
    expect(admission).toMatchObject({ status: 'refused', reason: 'policy_unreadable' });
  });

  it('is refused, never moved, when the provider has no route for the model', async () => {
    const admission = await admitManagedCloudRoute(
      {
        kind: 'fixed_model',
        account: ACCOUNT,
        need: { modelKey: TRANSCRIPTION.modelKey, provider: 'google' },
      },
      source(),
    );
    expect(admission).toMatchObject({
      status: 'refused',
      reason: 'no_route',
      code: 'explicit_route_ineligible',
    });
  });
});

describe('a utility call that prefers slots', () => {
  it('lands on the preferred slot when that slot is admitted', async () => {
    const preferred = modelRegistry.policies.auto.slots['fast_anthropic']!.modelKey;
    const open = await admitManagedCloudRoute(
      { kind: 'utility', account: ACCOUNT, need: { requiredCapabilities: ['imageInput'] } },
      source(),
    );
    expect(open).toMatchObject({ status: 'admitted' });
    expect(open.status === 'admitted' && open.route.modelKey).not.toBe(preferred);

    const admission = await admitManagedCloudRoute(
      {
        kind: 'utility',
        account: ACCOUNT,
        need: { requiredCapabilities: ['imageInput'], preferSlots: ['fast_anthropic'] },
      },
      source(),
    );
    expect(admission).toMatchObject({ status: 'admitted', route: { modelKey: preferred } });
  });
});
