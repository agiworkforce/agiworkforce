import 'server-only';

import {
  ALL_PLATFORM_CAPABILITIES,
  SELF_SERVE_PAID_PLAN_TIERS,
  SYNCED_APP_SURFACES,
  canUseBillingPlanCapability,
  connectorsReleased,
  getPlanMaxScheduledTasks,
  type PlatformCapability,
  type SyncedAppSurface,
} from '@agiworkforce/types';

import { planAdmitsCodeExecution } from '@/lib/code-execution/required-execution';
import {
  buildMeCapabilityHandshake,
  type CapabilityExclusions,
} from '@/lib/services/capability-handshake-service';

/**
 * What the product grants this account on this surface, for the chat prompt's
 * overview. It reads the same capability handshake `/api/me` serves, with the
 * same operator, account and workspace exclusions, so the model is told
 * what the app shows the user, narrowed by the chat route's code execution
 * entitlement and explicit selective-connector context.
 */
export interface ProductCapabilityFactsInput {
  readonly userId: string;
  readonly tier: string | null | undefined;
  readonly surface: string;
  readonly cloudExecutionDeploymentEnabled: boolean;
  readonly allowSelectiveConnectors?: boolean;
  readonly exclusions: CapabilityExclusions;
}

function syncedSurface(surface: string): SyncedAppSurface {
  return (SYNCED_APP_SURFACES as readonly string[]).includes(surface)
    ? (surface as SyncedAppSurface)
    : 'web';
}

export function productCapabilityFacts(
  input: ProductCapabilityFactsInput,
): readonly PlatformCapability[] {
  const document = buildMeCapabilityHandshake({
    userId: input.userId,
    tier: input.tier,
    surface: syncedSurface(input.surface),
    cloudExecutionDeploymentEnabled: input.cloudExecutionDeploymentEnabled,
    ...input.exclusions,
  });
  return document.granted.filter(
    (capability) =>
      (capability !== 'canUseCloudExecution' || planAdmitsCodeExecution(input.tier)) &&
      (capability !== 'canUseConnectors' ||
        connectorsReleased() ||
        input.allowSelectiveConnectors === true),
  );
}

export const SCHEDULES_PLAN_FEATURE = 'schedules';

export const OFFICE_FILES_PLAN_FEATURE = 'officeFiles';

export interface PlanLockedFeaturesInput extends ProductCapabilityFactsInput {
  readonly schedulesOffered: boolean;
  /** The turn's file tool makes text files only, where a paid plan makes Office files too. */
  readonly textFilesOnly?: boolean;
}

/**
 * What this account's plan leaves out that a self-serve paid plan includes on
 * the same surface, so the chat can say a request needs another plan instead
 * of staying silent or implying the feature is set up. A capability counts only
 * when the plan is the one layer that denies it; anything a surface, operator,
 * account or workspace closes, or that no plan offers yet, stays out.
 */
export function productPlanLockedFeatures(input: PlanLockedFeaturesInput): readonly string[] {
  const document = buildMeCapabilityHandshake({
    userId: input.userId,
    tier: input.tier,
    surface: syncedSurface(input.surface),
    cloudExecutionDeploymentEnabled: input.cloudExecutionDeploymentEnabled,
    ...input.exclusions,
  });
  const paidGrants = SELF_SERVE_PAID_PLAN_TIERS.map(
    (tier) => new Set(productCapabilityFacts({ ...input, tier })),
  );
  const capabilities = ALL_PLATFORM_CAPABILITIES.filter((capability) => {
    const layers = document.deniedBy[capability];
    return (
      layers?.length === 1 &&
      layers[0] === 'tier' &&
      paidGrants.some((granted) => granted.has(capability))
    );
  });
  const schedulesLocked =
    input.schedulesOffered &&
    getPlanMaxScheduledTasks(input.tier) === 0 &&
    SELF_SERVE_PAID_PLAN_TIERS.some((tier) => getPlanMaxScheduledTasks(tier) !== 0);
  return [
    ...capabilities,
    ...(schedulesLocked ? [SCHEDULES_PLAN_FEATURE] : []),
    ...(input.textFilesOnly === true ? [OFFICE_FILES_PLAN_FEATURE] : []),
  ];
}

export function productArtifactConnectors(
  tier: string | null | undefined,
  capabilities: readonly PlatformCapability[],
): boolean {
  return (
    connectorsReleased() &&
    capabilities.includes('canUseConnectors') &&
    canUseBillingPlanCapability(tier, 'artifact_connectors')
  );
}
