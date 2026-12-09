import 'server-only';

import {
  PRODUCT_NAMES,
  SELF_SERVE_PAID_PLAN_TIERS,
  SELECTIVELY_RELEASED_CONNECTOR_IDS,
  connectorReleased,
  connectorsReleased,
  getBillingPlanPricing,
  type ProductKey,
} from '@agiworkforce/types';
import type { SettingsNavGroupResolved } from '@agiworkforce/ui/settings-nav';

import { WEB_SETTINGS_NAV_GROUPS } from '@/features/settings/components/web-settings-navigation';
import { caseTokens } from '@/lib/connectors/directory/display-name';
import firstPartyTargets from '@/lib/connectors/directory/sources/first-party.json';

import type { ProductFactValues, SettingsGuidance } from './chat-system-prompt-assembly';

export type { ProductFactValues };

interface FirstPartyTarget {
  readonly connectorId: string;
  readonly name: string;
}

export interface ProductFactSources {
  readonly navGroups?: readonly SettingsNavGroupResolved[];
  readonly connectors?: readonly FirstPartyTarget[];
  readonly releasedConnectorIds?: readonly string[];
  readonly isReleased?: (connectorId: string) => boolean;
  readonly allReleased?: boolean;
}

export interface ProductFactInput {
  readonly settingsGuidance: SettingsGuidance;
  /** The account may connect apps on this surface (`canUseConnectors`). */
  readonly connectorsGranted: boolean;
}

/** Agents is a feature inside the apps, not an app, so it is not listed as one. */
const APP_KEYS: readonly ProductKey[] = (Object.keys(PRODUCT_NAMES) as ProductKey[]).filter(
  (key) => key !== 'agents',
);

const CONNECTORS_NAV_KEY = 'connectors';
const CONNECTORS_FALLBACK_NAV_KEY = 'plugins';

function listed(names: readonly string[]): string {
  return names.join(', ');
}

function settingsSectionsOf(groups: readonly SettingsNavGroupResolved[]): string {
  return groups
    .map((group) => `${group.label}: ${listed(group.items.map((item) => item.label))}`)
    .join('; ');
}

function connectorsPaneOf(groups: readonly SettingsNavGroupResolved[]): string {
  const items = groups.flatMap((group) => group.items);
  const pane =
    items.find((item) => item.key === CONNECTORS_NAV_KEY) ??
    items.find((item) => item.key === CONNECTORS_FALLBACK_NAV_KEY);
  return pane ? `Settings, under ${pane.label}` : 'Settings';
}

function uniqueSorted(names: readonly string[]): string[] {
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

/**
 * What the chat may say about this product, read from the registries that
 * decide it, never written by hand: the app names, the Settings sections the
 * web app renders, which connectors can be connected now and which are coming
 * soon, and the plan names. A renamed pane, a released connector or a new plan
 * changes these values without a prompt edit; only the framing sentences are
 * versioned prompt text. Prices are left out on purpose: the pricing page
 * owns them.
 */
export function productFactValues(
  input: ProductFactInput,
  sources: ProductFactSources = {},
): ProductFactValues {
  const groups = sources.navGroups ?? WEB_SETTINGS_NAV_GROUPS;
  const targets = sources.connectors ?? (firstPartyTargets as readonly FirstPartyTarget[]);
  const isReleased = sources.isReleased ?? connectorReleased;
  const allReleased = sources.allReleased ?? connectorsReleased();
  const releasedIds = sources.releasedConnectorIds ?? SELECTIVELY_RELEASED_CONNECTOR_IDS;

  const nameOf = (id: string): string =>
    targets.find((target) => target.connectorId === id)?.name ?? caseTokens(id);
  const available = allReleased
    ? []
    : uniqueSorted(
        [...targets.map((target) => target.connectorId), ...releasedIds]
          .filter((id) => isReleased(id))
          .map(nameOf),
      );
  const comingSoon = uniqueSorted(
    targets.filter((target) => !isReleased(target.connectorId)).map((target) => target.name),
  );
  const plans = [
    ...new Set(
      ['free', ...SELF_SERVE_PAID_PLAN_TIERS].map((tier) => getBillingPlanPricing(tier).label),
    ),
  ];

  return {
    productNames: listed(APP_KEYS.map((key) => PRODUCT_NAMES[key])),
    // The phone app lays its Settings out differently, so it gets no web pane names.
    ...(input.settingsGuidance === 'mobile'
      ? {}
      : { settingsSections: settingsSectionsOf(groups) }),
    connectorsPane: connectorsPaneOf(groups),
    ...(input.connectorsGranted && (allReleased || available.length > 0)
      ? {
          connectorsAvailable: allReleased
            ? `every app listed in ${connectorsPaneOf(groups)}`
            : listed(available),
        }
      : {}),
    ...(comingSoon.length > 0 ? { connectorsComingSoon: listed(comingSoon) } : {}),
    plans: listed(plans),
  };
}
