import {
  BILLING_PLAN_PRICING,
  PRIVACY_MODE_DISPLAY,
  managedUsageComparisonLabel,
  managedUsageComparisonLines,
  modelsCatalogJson,
} from '@agiworkforce/types';
import {
  CLI_AVAILABILITY_NOTE,
  RELEASED_SURFACES,
  SURFACE_IDS,
  SURFACE_STATUS,
  isReleased,
  joinSurfaceNames,
} from './surface-status';

export {
  AVAILABLE_NOW_LABEL,
  CLI_AVAILABILITY_NOTE,
  COMING_SOON_LABEL,
  NOTIFY_CTA,
  RELEASED_SURFACES,
  SURFACE_NAMES,
  SURFACE_PLATFORMS,
  SURFACE_STATUS,
  UNRELEASED_SURFACES,
  isReleased,
  surfaceAvailabilitySummary,
  surfaceCta,
} from './surface-status';

export const LAUNCH = {
  publicLabel: 'Release date to be announced',
  shortLabel: 'To be announced',
  ctaLabel: 'Get launch access',
} as const;

export const POSITIONING = {
  wedge: 'Try chat on the web. Cloud, open by default.',
  routeBoundary: [
    'Website users can use Cloud. On the Free plan, AGI chooses the default model and you may pick another model the plan includes, within a usage allowance. Paid plans start from the pricing page, which offers the upgrade waitlist or takes an access code if upgrades are not open to your account yet.',
    `The CLI supports local models and your own key. ${CLI_AVAILABILITY_NOTE}`.trimEnd(),
    `Your own key in VS Code is ${SURFACE_STATUS.vscode.toLowerCase()}.`,
    'Cloud is open by default, not invite-only.',
  ]
    .filter(Boolean)
    .join(' '),
  cloudInvite:
    'Cloud is open by default. More models and features come with a paid subscription that starts from the pricing page; if paid upgrades are not open to your account yet, you can join the upgrade waitlist there or enter an access code.',
} as const;

const BYOK_SURFACE_IDS = ['cli', 'vscode'] as const;
const BYOK_SURFACE_NAMES = { cli: 'the CLI', vscode: 'VS Code' } as const;

function sentence(names: readonly string[], one: string, many: string): string {
  if (names.length === 0) return '';
  const joined = joinSurfaceNames(names);
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)} ${names.length > 1 ? many : one}.`;
}

const shippedByokSurfaces = BYOK_SURFACE_IDS.filter((surface) => isReleased(surface)).map(
  (surface) => BYOK_SURFACE_NAMES[surface],
);
const pendingByokSurfaces = BYOK_SURFACE_IDS.filter((surface) => !isReleased(surface)).map(
  (surface) => BYOK_SURFACE_NAMES[surface],
);

export const BYOK_SURFACES = {
  label: 'CLI and VS Code',
  compact: 'CLI · VS Code',
  availability: [
    sentence(shippedByokSurfaces, 'has a published release', 'have published releases'),
    sentence(pendingByokSurfaces, 'is coming soon', 'are coming soon'),
  ]
    .filter(Boolean)
    .join(' '),
  exclusion: 'Web, Mobile, Desktop and Chrome do not accept provider keys.',
} as const;

export const LOCAL_RUNTIME_LABEL_SUFFIX = /\s+\(Local\)$/;
export const CLI_LOCAL_RUNTIME_IDS = ['ollama', 'lmstudio'] as const;
const cliLocalRuntimeNames = Object.freeze(
  CLI_LOCAL_RUNTIME_IDS.map((id) =>
    modelsCatalogJson.providers[id].label.replace(LOCAL_RUNTIME_LABEL_SUFFIX, ''),
  ),
);

export const CLI_LOCAL_RUNTIMES = {
  names: cliLocalRuntimeNames,
  label: cliLocalRuntimeNames.join(' and '),
  compact: cliLocalRuntimeNames.join(' · '),
} as const;

export type PricingTabId = 'individual' | 'team' | 'api';

export interface PlanFeatureRow {
  planId: string;
  label: string;
  price: string;
  billingInterval: string;
  usageCapacity: string;
  bestFor: string;
  ctaLabel: string;
  ctaHref: string;
  waitlist?: boolean;
  contactSales?: boolean;
  highlighted?: boolean;
}

export const MARKETING_FEATURE_MATRIX: Record<PricingTabId, PlanFeatureRow[]> = {
  individual: [
    {
      planId: 'local-only',
      label: 'Local',
      price: 'Free',
      billingInterval: 'Forever',
      usageCapacity: 'Set by your device',
      bestFor: 'Offline, privacy-first use',
      ctaLabel: 'Install',
      ctaHref: '/download',
    },
    {
      planId: 'byok',
      label: PRIVACY_MODE_DISPLAY.byok.label,
      price: 'Free',
      billingInterval: 'Forever',
      usageCapacity: 'Your own API quotas',
      bestFor: 'Power users with provider accounts',
      ctaLabel: 'Install',
      ctaHref: '/download',
    },
  ],
  team: [
    {
      planId: 'premium',
      label: BILLING_PLAN_PRICING.premium.label,
      price: `$${BILLING_PLAN_PRICING.premium.monthlyPriceUsd}/mo`,
      billingInterval: 'Monthly only',
      usageCapacity: managedUsageComparisonLines('premium').join(' · '),
      bestFor: 'Professionals and small teams',
      ctaLabel: 'Get started',
      ctaHref: '/pricing',
      highlighted: true,
    },
    {
      planId: 'max',
      label: BILLING_PLAN_PRICING.max.label,
      price: `$${BILLING_PLAN_PRICING.max.monthlyPriceUsd}/mo`,
      billingInterval: 'Monthly only',
      usageCapacity:
        managedUsageComparisonLabel('max', 'premium', BILLING_PLAN_PRICING.premium.label) ?? '',
      bestFor: 'Intensive multi-agent workloads',
      ctaLabel: 'Get started',
      ctaHref: '/pricing',
    },
    {
      planId: 'ultra',
      label: BILLING_PLAN_PRICING.ultra.label,
      price: `$${BILLING_PLAN_PRICING.ultra.monthlyPriceUsd}/mo`,
      billingInterval: 'Monthly only',
      usageCapacity:
        managedUsageComparisonLabel('ultra', 'premium', BILLING_PLAN_PRICING.premium.label) ?? '',
      bestFor: 'The most intensive individual workflows and video generation',
      ctaLabel: 'Get started',
      ctaHref: '/pricing',
    },
    {
      planId: 'team',
      label: BILLING_PLAN_PRICING.team.label,
      price: `$${BILLING_PLAN_PRICING.team.monthlyPriceUsd}/seat/mo`,
      billingInterval: 'Self-serve monthly; annual only where checkout offers it',
      usageCapacity: managedUsageComparisonLines('team').join(' · '),
      bestFor: 'Collaborative teams needing shared context',
      ctaLabel: 'Get started',
      ctaHref: '/pricing#pricing-team-title',
      waitlist: false,
    },
  ],
  api: [
    {
      planId: 'enterprise',
      label: 'Enterprise',
      price: 'Custom',
      billingInterval: 'Annual contract',
      usageCapacity: 'Cloud usage set by your contract',
      bestFor: 'Organizations needing SSO, audit, and data retention',
      ctaLabel: 'Contact sales',
      ctaHref: '/contact-sales',
      contactSales: true,
    },
  ],
};

const CATALOG_MODEL_COUNT = Object.keys(modelsCatalogJson.models).length;
const CATALOG_PROVIDER_COUNT = Object.keys(modelsCatalogJson.providers).length;

export const CATALOG_AS_OF = modelsCatalogJson.lastUpdated;

const HUNDRED = 100;
const TEN = 10;

export const MARKETING = {
  providers: {
    count: CATALOG_PROVIDER_COUNT,
    display: `${CATALOG_PROVIDER_COUNT}`,
    label: 'AI Providers',
  },
  models: { count: CATALOG_MODEL_COUNT, display: `${CATALOG_MODEL_COUNT}`, label: 'Models' },
  // The platforms a person can use today. `count` is every surface the product is built for, two
  // of which read Coming soon, so it is never the number shown (WEB-POSITIONING-OVERCLAIMS-01).
  surfaces: {
    count: SURFACE_IDS.length,
    display: `${RELEASED_SURFACES.length}`,
    label: 'Platforms available now',
  },
  tagline: 'Pick the model your plan includes.',
} as const;

export function approximateCount(count: number): string {
  if (count >= HUNDRED) return `${Math.floor(count / HUNDRED) * HUNDRED}+`;
  if (count >= TEN) return `${Math.floor(count / TEN) * TEN}+`;
  return String(count);
}
