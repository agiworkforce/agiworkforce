import {
  BILLING_PLAN_CAPABILITY_LABELS,
  billingPlanCapabilityPartOfLine,
  billingPlanCapabilityPlanLabels,
  CONNECTOR_RELEASE_STATE,
  CONNECTORS_COMING_SOON_MESSAGE,
  connectorsReleased,
  lowestSelfServePlanWith,
  REMOTE_CONTROL_RELEASE_STATE,
  remoteControlReleased,
  type BillingPlanCapability,
  type ConnectorReleaseState,
  type RemoteControlReleaseState,
  type SelfServeIndividualPlanTier,
} from '@agiworkforce/types';
import { capabilityService, NOT_AVAILABLE_LABEL } from '@/lib/served-capabilities';
import {
  isReleased,
  joinSurfaceNames,
  SURFACE_STATUS,
  type SurfaceId,
  type SurfaceStatusMap,
} from '@/lib/surface-status';

export interface ProductReleaseState {
  readonly surfaces: SurfaceStatusMap;
  readonly connectors: ConnectorReleaseState;
  readonly remoteControl: RemoteControlReleaseState;
}

export const CURRENT_RELEASE_STATE: ProductReleaseState = Object.freeze({
  surfaces: SURFACE_STATUS,
  connectors: CONNECTOR_RELEASE_STATE,
  remoteControl: REMOTE_CONTROL_RELEASE_STATE,
});

const MANAGED_CHAT_SURFACE_PHRASES = {
  web: 'the web',
  desktop: 'desktop',
  mobile: 'mobile',
  chrome: 'Chrome',
} as const satisfies Partial<Record<SurfaceId, string>>;

type ManagedChatSurface = keyof typeof MANAGED_CHAT_SURFACE_PHRASES;

export const MANAGED_CHAT_SURFACES: readonly ManagedChatSurface[] = Object.freeze(
  Object.keys(MANAGED_CHAT_SURFACE_PHRASES) as ManagedChatSurface[],
);

const DEVELOPER_SURFACE_PHRASES = {
  cli: 'the CLI',
  vscode: 'VS Code',
} as const satisfies Partial<Record<SurfaceId, string>>;

export const DEVELOPER_SURFACES = Object.freeze(
  Object.keys(DEVELOPER_SURFACE_PHRASES) as (keyof typeof DEVELOPER_SURFACE_PHRASES)[],
);

function releasedManagedChatSurfaces(release: ProductReleaseState): ManagedChatSurface[] {
  return MANAGED_CHAT_SURFACES.filter((surface) => isReleased(surface, release.surfaces));
}

export function planCapabilityReleased(
  capability: BillingPlanCapability,
  release: ProductReleaseState = CURRENT_RELEASE_STATE,
): boolean {
  switch (capability) {
    case 'managed_chat':
      return releasedManagedChatSurfaces(release).length > 0;
    case 'developer_surfaces':
      return DEVELOPER_SURFACES.some((surface) => isReleased(surface, release.surfaces));
    case 'connectors':
    case 'artifact_connectors':
      return connectorsReleased(release.connectors);
    case 'remote_control':
      return remoteControlReleased(release.remoteControl);
    default:
      return true;
  }
}

export function planCapabilityLabel(
  capability: BillingPlanCapability,
  release: ProductReleaseState = CURRENT_RELEASE_STATE,
): string {
  if (capability === 'managed_chat') {
    const phrases = releasedManagedChatSurfaces(release).map(
      (surface) => MANAGED_CHAT_SURFACE_PHRASES[surface],
    );
    return `Cloud chat on ${joinSurfaceNames(phrases)}`;
  }
  if (capability === 'developer_surfaces') {
    // Name only the developer surfaces that have shipped; the catalog label
    // promises both.
    const released = DEVELOPER_SURFACES.filter((surface) => isReleased(surface, release.surfaces));
    if (released.length > 0 && released.length < DEVELOPER_SURFACES.length) {
      return `Cloud in ${joinSurfaceNames(released.map((surface) => DEVELOPER_SURFACE_PHRASES[surface]))}`;
    }
  }
  return BILLING_PLAN_CAPABILITY_LABELS[capability];
}

/** The label on a list of what a plan includes, with a missing model said beside it. */
export function planFeatureLabel(
  capability: BillingPlanCapability,
  release: ProductReleaseState = CURRENT_RELEASE_STATE,
): string {
  const label = planCapabilityLabel(capability, release);
  const missing =
    (capability === 'image_generation' && capabilityService('image') === 'none') ||
    (capability === 'video_generation' && capabilityService('video') === 'none');
  return missing ? `${label}: ${NOT_AVAILABLE_LABEL.toLowerCase()}` : label;
}

export function connectorFeatureNote(
  release: ProductReleaseState = CURRENT_RELEASE_STATE,
): string | undefined {
  return connectorsReleased(release.connectors) ? undefined : CONNECTORS_COMING_SOON_MESSAGE;
}

export function planCapabilityEntitlementHint(capability: BillingPlanCapability): string {
  return `${planCapabilityLabel(capability)} is available on ${billingPlanCapabilityPlanLabels(capability)}.`;
}

/**
 * What the Upgrade dialog opens on when a plan leaves a capability out: the
 * cheapest plan with it, and the reason in one line.
 */
export function planCapabilityUpgradeRequest(capability: BillingPlanCapability): {
  target: SelfServeIndividualPlanTier | null;
  context: { reason: string };
} {
  return {
    target: lowestSelfServePlanWith(capability),
    context: { reason: billingPlanCapabilityPartOfLine(capability) },
  };
}
