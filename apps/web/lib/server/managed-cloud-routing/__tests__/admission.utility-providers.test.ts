import { describe, expect, it } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';

import { admitManagedCloudRoute } from '../admission';
import { inMemoryPolicySource, type InMemoryPolicy } from './in-memory-policy-source';

const ACCOUNT = { db: null, userId: 'user-1', organizationId: null, conversationId: null };
const TITLE_CALL = { kind: 'utility', account: ACCOUNT } as const;

const ECONOMY_PROVIDERS = [
  ...new Set(
    (modelRegistry.policies.auto.tierAllowedSlots['free'] ?? []).map((slotId) => {
      const slots: Readonly<Record<string, { modelKey: string }>> =
        modelRegistry.policies.auto.slots;
      const modelKey = slots[slotId]!.modelKey;
      return Object.values(modelRegistry.routes).find((route) => route.modelKey === modelKey)!
        .provider;
    }),
  ),
];

function source(policy: Omit<InMemoryPolicy, 'deploymentRegion'>) {
  return inMemoryPolicySource({ deploymentRegion: 'us', ...policy });
}

describe('a utility call resolves across the economy tier, never one pinned provider', () => {
  it('has more than one provider to fall back across', () => {
    expect(ECONOMY_PROVIDERS.length).toBeGreaterThan(1);
  });

  it.each(ECONOMY_PROVIDERS)(
    'lands on %s when it is the only provider with a key',
    async (only) => {
      const admission = await admitManagedCloudRoute(
        TITLE_CALL,
        source({ availableProviderIds: new Set([only]) }),
      );
      expect(admission).toMatchObject({ status: 'admitted', route: { provider: only } });
    },
  );

  it('keeps the registry order when every economy provider has a funded key', async () => {
    const open = await admitManagedCloudRoute(
      TITLE_CALL,
      source({ availableProviderIds: new Set(ECONOMY_PROVIDERS) }),
    );
    expect(open).toMatchObject({ status: 'admitted', route: { provider: ECONOMY_PROVIDERS[0] } });
  });

  it('moves off a provider whose key the chat route found out of funds', async () => {
    const [first, ...rest] = ECONOMY_PROVIDERS;
    const admission = await admitManagedCloudRoute(
      TITLE_CALL,
      source({
        availableProviderIds: new Set(ECONOMY_PROVIDERS),
        unfundedProviderIds: new Set([first!]),
      }),
    );
    expect(admission.status).toBe('admitted');
    if (admission.status === 'admitted') expect(rest).toContain(admission.route.provider);
  });

  it('refuses rather than returning a route no provider can serve', async () => {
    const admission = await admitManagedCloudRoute(
      TITLE_CALL,
      source({ availableProviderIds: new Set(['no-such-provider']) }),
    );
    expect(admission).toMatchObject({ status: 'refused', reason: 'no_route' });
  });

  it('leaves a non-utility call on its own provider list', async () => {
    const [first] = ECONOMY_PROVIDERS;
    const admission = await admitManagedCloudRoute(
      {
        kind: 'background',
        account: ACCOUNT,
        planTier: 'free',
        need: { taskType: 'simple_chat' },
      },
      source({
        availableProviderIds: new Set(ECONOMY_PROVIDERS),
        unfundedProviderIds: new Set([first!]),
      }),
    );
    expect(admission).toMatchObject({ status: 'admitted', route: { provider: first } });
  });
});
