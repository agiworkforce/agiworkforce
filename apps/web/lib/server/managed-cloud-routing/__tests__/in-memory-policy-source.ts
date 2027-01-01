import type { InferenceSwitchedOff } from '@/lib/feature-flags/inference-kill-switches';
import type { RouteAccessPolicy } from '@/lib/services/model-policy-evaluator';
import type { ManagedCloudPolicySource } from '../policy-source';

export interface InMemoryPolicy {
  trainingOptOut?: boolean;
  conversationKeepsOutOfTraining?: boolean;
  zeroDataRetentionRequired?: boolean | Error;
  workspaceModelPolicy?: RouteAccessPolicy | null | Error;
  workspaceRegion?: string | null | Error;
  usOnly?: boolean;
  conversationModel?: string | null;
  /** Partial lists are filled with nothing; `'unverifiable'` is a store that cannot answer. */
  switchedOff?: Partial<InferenceSwitchedOff> | 'unverifiable';
  deploymentRegion?: string | null;
  availableProviderIds: ReadonlySet<string>;
  unfundedProviderIds?: ReadonlySet<string>;
  zeroDataRetentionProviders?: ReadonlySet<string>;
  /** What the founder's console puts first for Auto. */
  chosenSlots?: readonly string[];
}

function answer<T>(value: T | Error): Promise<T> {
  return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
}

export function inMemoryPolicySource(policy: InMemoryPolicy): ManagedCloudPolicySource {
  return {
    trainingOptOut: () => answer(policy.trainingOptOut ?? false),
    conversationKeepsOutOfTraining: (account) =>
      answer(account.conversationId ? (policy.conversationKeepsOutOfTraining ?? false) : false),
    zeroDataRetentionRequired: () => answer(policy.zeroDataRetentionRequired ?? false),
    workspaceModelPolicy: (account) =>
      account.organizationId ? answer(policy.workspaceModelPolicy ?? null) : answer(null),
    workspaceRegion: (account) =>
      account.organizationId ? answer(policy.workspaceRegion ?? null) : answer(null),
    usOnly: () => answer(policy.usOnly ?? false),
    conversationModel: (account) =>
      Promise.resolve(account.conversationId ? (policy.conversationModel ?? null) : null),
    killSwitches: () =>
      Promise.resolve(
        policy.switchedOff === 'unverifiable'
          ? { status: 'unverifiable' as const }
          : {
              status: 'read' as const,
              switchedOff: {
                modelKeys: policy.switchedOff?.modelKeys ?? [],
                providers: policy.switchedOff?.providers ?? [],
                routeIds: policy.switchedOff?.routeIds ?? [],
              },
            },
      ),
    deploymentRegion: () => policy.deploymentRegion ?? null,
    availableProviderIds: () => policy.availableProviderIds,
    unfundedProviderIds: (providerIds) =>
      Promise.resolve(
        new Set(providerIds.filter((id) => policy.unfundedProviderIds?.has(id) === true)),
      ),
    zeroDataRetentionProviders: () => policy.zeroDataRetentionProviders ?? new Set(),
    chosenSlotsForAuto: async () => policy.chosenSlots,
  };
}
