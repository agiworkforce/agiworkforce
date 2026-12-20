import 'server-only';

import {
  PRODUCT_NAMES,
  SELF_SERVE_PAID_PLAN_TIERS,
  SELECTIVELY_RELEASED_CONNECTOR_IDS,
  connectorsReleased,
  getBillingPlanPricing,
  type ProductKey,
} from '@agiworkforce/types';
import type { SettingsNavGroupResolved } from '@agiworkforce/ui/settings-nav';

import {
  WEB_SETTINGS_NAV_GROUPS,
  webSettingsEntryHeldLabels,
} from '@/features/settings/components/web-settings-navigation';
import { caseTokens } from '@/lib/connectors/directory/display-name';
import firstPartyTargets from '@/lib/connectors/directory/sources/first-party.json';
import { getAvailableConnectorIds } from '@/lib/connectors/available-connectors';
import {
  SURFACE_STATUS,
  isReleased,
  type SurfaceId,
  type SurfaceStatusMap,
} from '@/lib/surface-status';

import type {
  ProductConnectorAccess,
  ProductFactValues,
  SettingsGuidance,
} from './chat-system-prompt-assembly';

export type { ProductConnectorAccess, ProductFactValues };

interface FirstPartyTarget {
  readonly connectorId: string;
  readonly name: string;
}

export interface ProductFactSources {
  readonly navGroups?: readonly SettingsNavGroupResolved[];
  /** What each entry of `navGroups` holds inside its pane; nothing, unless the caller says. */
  readonly heldLabels?: (entryKey: string) => readonly string[];
  readonly connectors?: readonly FirstPartyTarget[];
  readonly releasedConnectorIds?: readonly string[];
  readonly isReleased?: (connectorId: string) => boolean;
  readonly allReleased?: boolean;
  readonly surfaceStatus?: SurfaceStatusMap;
}

export interface ProductFactInput {
  readonly settingsGuidance: SettingsGuidance;
  /**
   * Whether this account may connect apps on this turn, as far as the caller
   * knows: `unknown` when it passed no capability set (a schedule, a Slack
   * reply), so no line claims what the account can or cannot connect.
   */
  readonly connectorAccess: ProductConnectorAccess;
  /**
   * The connectors this account could connect on this turn, from
   * `connectableConnectorIdsForUser`: the workspace allow and block list, an unconfirmed
   * email and the kill switch. A connector the deployment offers but the account may not
   * connect is then neither connectable nor coming soon. Absent, the deployment's offer is used.
   */
  readonly connectableConnectorIds?: ReadonlySet<string>;
}

/** Each app is the product name of one surface the release registry tracks. */
const SURFACE_PRODUCT: Readonly<Record<SurfaceId, ProductKey>> = {
  web: 'chat',
  desktop: 'desktop',
  cli: 'cli',
  mobile: 'mobile',
  vscode: 'code',
  chrome: 'extension',
};

const CONNECTORS_NAV_KEY = 'connectors';
const CONNECTORS_FALLBACK_NAV_KEY = 'plugins';
/**
 * Settings panes for the product's own add-ons inside other products, such as
 * the Slack app. They share a name with a connector that may be coming soon,
 * so the facts name them apart.
 */
const ADD_ON_NAV_KEYS: readonly string[] = ['slack'];

function listed(names: readonly string[]): string {
  return names.join(', ');
}

type HeldLabelsOf = (entryKey: string) => readonly string[];

/**
 * The Settings list as the person sees it, and beside each entry the sections its pane holds,
 * so a section that is no longer an entry of its own (Security, Connectors) is still sent to
 * the right place.
 */
function settingsSectionsOf(
  groups: readonly SettingsNavGroupResolved[],
  heldLabelsOf: HeldLabelsOf,
): string {
  return groups
    .map((group) => {
      const entries = group.items.map((item) => {
        const held = heldLabelsOf(item.key);
        return held.length > 0 ? `${item.label} (holds ${listed(held)})` : item.label;
      });
      return `${group.label}: ${listed(entries)}`;
    })
    .join('; ');
}

const NOTHING_HELD: HeldLabelsOf = () => [];

function connectorsPaneOf(groups: readonly SettingsNavGroupResolved[]): string {
  const items = groups.flatMap((group) => group.items);
  const pane =
    items.find((item) => item.key === CONNECTORS_NAV_KEY) ??
    items.find((item) => item.key === CONNECTORS_FALLBACK_NAV_KEY);
  return pane ? `Settings, under ${pane.label}` : 'Settings';
}

function addOnsOf(groups: readonly SettingsNavGroupResolved[]): string {
  return listed(
    groups
      .flatMap((group) => group.items)
      .filter((item) => ADD_ON_NAV_KEYS.includes(item.key))
      .map((item) => item.label),
  );
}

function offeredConnector(): (connectorId: string) => boolean {
  const offered = new Set(getAvailableConnectorIds());
  return (connectorId) => offered.has(connectorId);
}

function uniqueSorted(names: readonly string[]): string[] {
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

/**
 * What the chat may say about this product, read from the registries that
 * decide it, never written by hand: the apps released now and coming soon
 * (`surface-status.ts`), the Settings sections the web app renders, which
 * connectors can be connected now and which are coming soon, and the plan
 * names. A connector counts as connectable only where this deployment can
 * connect it: one released in the registry whose provider app is not set up
 * here still reads as coming soon. A renamed pane, a released connector or app, or a new plan changes
 * these values without a prompt edit; only the framing sentences are
 * versioned prompt text. Prices are left out on purpose: the pricing page owns
 * them, and the phone gets no plan line at all (store rules).
 */
export function productFactValues(
  input: ProductFactInput,
  sources: ProductFactSources = {},
): ProductFactValues {
  const groups = sources.navGroups ?? WEB_SETTINGS_NAV_GROUPS;
  const heldLabelsOf =
    sources.heldLabels ?? (sources.navGroups ? NOTHING_HELD : webSettingsEntryHeldLabels);
  const targets = sources.connectors ?? (firstPartyTargets as readonly FirstPartyTarget[]);
  const isConnectorReleased = sources.isReleased ?? offeredConnector();
  const allReleased = sources.allReleased ?? connectorsReleased();
  const releasedIds = sources.releasedConnectorIds ?? SELECTIVELY_RELEASED_CONNECTOR_IDS;
  const surfaceStatus = sources.surfaceStatus ?? SURFACE_STATUS;

  const nameOf = (id: string): string =>
    targets.find((target) => target.connectorId === id)?.name ?? caseTokens(id);
  const accountAllows = (id: string): boolean =>
    input.connectableConnectorIds === undefined || input.connectableConnectorIds.has(id);
  const connectable =
    allReleased && input.connectableConnectorIds === undefined
      ? []
      : uniqueSorted(
          [
            ...targets.map((target) => target.connectorId),
            ...releasedIds,
            ...(allReleased ? [...(input.connectableConnectorIds ?? [])] : []),
          ]
            .filter((id) => (allReleased || isConnectorReleased(id)) && accountAllows(id))
            .map(nameOf),
        );
  const comingSoon = uniqueSorted(
    targets
      .filter((target) => !isConnectorReleased(target.connectorId))
      .map((target) => target.name),
  );
  const surfaces = Object.keys(SURFACE_PRODUCT) as SurfaceId[];
  const appsNow = surfaces
    .filter((surface) => isReleased(surface, surfaceStatus))
    .map((surface) => PRODUCT_NAMES[SURFACE_PRODUCT[surface]]);
  const appsComingSoon = surfaces
    .filter((surface) => !isReleased(surface, surfaceStatus))
    .map((surface) => PRODUCT_NAMES[SURFACE_PRODUCT[surface]]);
  const addOns = addOnsOf(groups);
  const plans = [
    ...new Set(
      ['free', ...SELF_SERVE_PAID_PLAN_TIERS].map((tier) => getBillingPlanPricing(tier).label),
    ),
  ];
  const connectableLine =
    allReleased && input.connectableConnectorIds === undefined
      ? `every app listed in ${connectorsPaneOf(groups)}`
      : connectable.length > 0
        ? listed(connectable)
        : undefined;

  return {
    productNames: listed(appsNow),
    ...(appsComingSoon.length > 0 ? { productsComingSoon: listed(appsComingSoon) } : {}),
    // The phone app lays its Settings out differently, so it gets no web pane names.
    ...(input.settingsGuidance === 'mobile'
      ? {}
      : { settingsSections: settingsSectionsOf(groups, heldLabelsOf) }),
    connectorsPane: connectorsPaneOf(groups),
    connectorAccess: !connectableLine ? 'unavailable' : input.connectorAccess,
    ...(connectableLine ? { connectorsConnectable: connectableLine } : {}),
    ...(comingSoon.length > 0 ? { connectorsComingSoon: listed(comingSoon) } : {}),
    connectorNames: uniqueSorted([...connectable, ...comingSoon]),
    ...(addOns.length > 0 ? { productAddOns: addOns } : {}),
    // The phone points to no plan, upgrade, price or purchase.
    ...(input.settingsGuidance === 'mobile' ? {} : { plans: listed(plans) }),
  };
}
