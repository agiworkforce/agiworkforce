import { describe, expect, it } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import { isPickOnlySlot } from '@agiworkforce/routing';

import { admitManagedCloudRoute } from '../admission';
import { inMemoryPolicySource, type InMemoryPolicy } from './in-memory-policy-source';

const ACCOUNT = { db: null, userId: 'user-1', organizationId: null, conversationId: null };
const TITLE_CALL = { kind: 'utility', account: ACCOUNT } as const;

const providerOfSlot = (slotId: string): string => {
  const slots: Readonly<Record<string, { modelKey: string }>> = modelRegistry.policies.auto.slots;
  const modelKey = slots[slotId]!.modelKey;
  return Object.values(modelRegistry.routes).find((route) => route.modelKey === modelKey)!.provider;
};

const FREE_SLOTS = modelRegistry.policies.auto.tierAllowedSlots['free'] ?? [];

// The economy tier a utility call walks is every free slot except the pick-only
// ones, which admit an explicit pick and nothing automatic.
const ECONOMY_PROVIDERS = [
  ...new Set(FREE_SLOTS.filter((slotId) => !isPickOnlySlot(slotId)).map(providerOfSlot)),
];

const PICK_ONLY_PROVIDERS = [
  ...new Set(FREE_SLOTS.filter(isPickOnlySlot).map(providerOfSlot)),
].filter((provider) => !ECONOMY_PROVIDERS.includes(provider));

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

describe('a utility call about a chat stays with the provider the person chose', () => {
  const modelOf = (provider: string): string =>
    Object.values(modelRegistry.routes).find((route) => route.provider === provider)!.modelKey;
  const everyProvider = new Set(ECONOMY_PROVIDERS);
  const last = ECONOMY_PROVIDERS.at(-1)!;
  const providerFor = async (
    policy: Omit<InMemoryPolicy, 'deploymentRegion' | 'availableProviderIds'>,
    call: Parameters<typeof admitManagedCloudRoute>[0],
  ) => {
    const admission = await admitManagedCloudRoute(
      call,
      source({ availableProviderIds: everyProvider, ...policy }),
    );
    return admission.status === 'admitted' && 'route' in admission
      ? admission.route.provider
      : null;
  };
  const chatCall = { kind: 'utility', account: { ...ACCOUNT, conversationId: 'chat-1' } } as const;

  it.each(ECONOMY_PROVIDERS)('makes the title of a chat on %s there too', async (provider) => {
    expect(await providerFor({ conversationModel: modelOf(provider) }, chatCall)).toBe(provider);
  });

  it('takes the turn model from a caller that has no chat to read', async () => {
    expect(await providerFor({}, { ...TITLE_CALL, need: { besideModel: modelOf(last) } })).toBe(
      last,
    );
  });

  it('keeps the usual order for Auto and for a provider with no small model', async () => {
    expect(await providerFor({ conversationModel: 'auto' }, chatCall)).toBe(ECONOMY_PROVIDERS[0]);
    expect(await providerFor({ conversationModel: 'no-such-model' }, chatCall)).toBe(
      ECONOMY_PROVIDERS[0],
    );
  });

  it('is a preference: a provider out of funds still hands over', async () => {
    const served = await providerFor(
      { conversationModel: modelOf(last), unfundedProviderIds: new Set([last]) },
      chatCall,
    );
    expect(served).toBe(ECONOMY_PROVIDERS[0]);
  });
});

describe('a utility call never lands on a pick-only slot', () => {
  it('has a pick-only provider on the free tier, or this proves nothing', () => {
    expect(PICK_ONLY_PROVIDERS.length).toBeGreaterThan(0);
  });

  it.each(PICK_ONLY_PROVIDERS)(
    'refuses rather than routing to %s when it is the only provider with a key',
    async (only) => {
      const admission = await admitManagedCloudRoute(
        TITLE_CALL,
        source({ availableProviderIds: new Set([only]) }),
      );
      expect(admission).toMatchObject({ status: 'refused', reason: 'no_route' });
    },
  );
});
