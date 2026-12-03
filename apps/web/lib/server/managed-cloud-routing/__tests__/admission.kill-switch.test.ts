import { describe, expect, it } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';

import { admitManagedCloudRoute } from '../admission';
import { inMemoryPolicySource, type InMemoryPolicy } from './in-memory-policy-source';

/**
 * W1: an operator's model, provider and route switches bind a utility call
 * (title, follow-ups, memory) and a pinned background call, not only the
 * model listing.
 */

const ROUTE_PROVIDERS: ReadonlySet<string> = new Set(
  Object.values(modelRegistry.routes).map((route) => route.provider),
);
const ACCOUNT = { db: null, userId: 'user-1', organizationId: 'org-1', conversationId: null };
const TITLE_CALL = { kind: 'utility', account: ACCOUNT } as const;

function source(policy: Partial<InMemoryPolicy> = {}) {
  return inMemoryPolicySource({
    availableProviderIds: ROUTE_PROVIDERS,
    deploymentRegion: 'us',
    ...policy,
  });
}

async function openTitleRoute() {
  const admission = await admitManagedCloudRoute(TITLE_CALL, source());
  if (admission.status !== 'admitted') throw new Error('an open title call must be admitted');
  return admission.route;
}

describe('a title-style utility call under the kill switches', () => {
  it('never lands on a switched-off model', async () => {
    const open = await openTitleRoute();

    const admission = await admitManagedCloudRoute(
      TITLE_CALL,
      source({ switchedOff: { modelKeys: [open.modelKey] } }),
    );

    if (admission.status === 'admitted') {
      expect(admission.route.modelKey).not.toBe(open.modelKey);
    } else {
      expect(admission.reason).toBe('no_route');
    }
  });

  it('never dispatches on a switched-off route or through a switched-off provider', async () => {
    const open = await openTitleRoute();

    for (const switchedOff of [{ routeIds: [open.routeId] }, { providers: [open.provider] }]) {
      const admission = await admitManagedCloudRoute(TITLE_CALL, source({ switchedOff }));
      if (admission.status === 'admitted') {
        expect(admission.route.routeId).not.toBe(open.routeId);
        if (switchedOff.providers) expect(admission.route.provider).not.toBe(open.provider);
      }
    }
  });

  it('is refused when the switches cannot be read', async () => {
    const admission = await admitManagedCloudRoute(
      TITLE_CALL,
      source({ switchedOff: 'unverifiable' }),
    );

    expect(admission).toMatchObject({ status: 'refused', reason: 'policy_unreadable' });
  });

  it('reads the switches even when the turn hands in its policy', async () => {
    const open = await openTitleRoute();
    const admission = await admitManagedCloudRoute(
      {
        kind: 'utility',
        account: ACCOUNT,
        need: {
          turnPolicy: {
            noTrainingOnly: false,
            zeroDataRetentionOnly: false,
            organizationPolicy: null,
            residencyRegion: null,
            usOnly: false,
          },
        },
      },
      source({ switchedOff: { modelKeys: [open.modelKey] } }),
    );

    if (admission.status === 'admitted') {
      expect(admission.route.modelKey).not.toBe(open.modelKey);
    }
  });
});

describe('a pinned model under the kill switches', () => {
  it('refuses the named model rather than serving it or another', async () => {
    const open = await openTitleRoute();
    const call = {
      kind: 'background',
      account: ACCOUNT,
      planTier: 'max',
      need: { selection: open.modelKey, taskType: 'simple_chat', exactSelection: true },
    } as const;
    const unswitched = await admitManagedCloudRoute(call, source());
    expect(unswitched.status, 'the fixture model must be admissible when open').toBe('admitted');

    const admission = await admitManagedCloudRoute(
      call,
      source({ switchedOff: { modelKeys: [open.modelKey] } }),
    );

    expect(admission).toMatchObject({ status: 'refused', reason: 'no_route' });
  });
});
