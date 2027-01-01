import { translateUiPlural } from '@agiworkforce/ui';
import {
  MANAGED_USAGE_BASELINES,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  canUseBillingPlanCapability,
  connectorsReleased,
  getBillingPlanPricing,
  getBillingPlanProductLimits,
  getPlanPriceUsd,
  managedUsageComparisonLabel,
  managedUsageComparisonLines,
  managedUsageMultiplier,
  normalizeBillingPlanTier,
  planIncludesAgiCode,
  PRODUCT_NAMES,
  type BillingPlanCapability,
  type BillingPlanLimit,
  type BillingPlanPricing,
  type BillingPlanProductLimits,
  type BillingPlanTier,
  type SelfServePaidPlanTier,
} from '@agiworkforce/types';
import { formatUsdAmount } from './billing-format';
import {
  CURRENT_RELEASE_STATE,
  planCapabilityLabel,
  planCapabilityReleased,
  planFeatureLabel,
  type ProductReleaseState,
} from './plan-capability-release';

export type SelectablePaidPlan = SelfServePaidPlanTier;
export const WEB_PAID_PLAN_ORDER: readonly SelectablePaidPlan[] =
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER;

export function planUsageComparisonLabel(plan: string | null | undefined): string | null {
  const tier = normalizeBillingPlanTier(plan);
  const baseline = MANAGED_USAGE_BASELINES[tier];
  return baseline
    ? managedUsageComparisonLabel(tier, baseline, getBillingPlanPricing(baseline).label)
    : null;
}

function limitLabel(
  limit: BillingPlanLimit,
  singular: string,
  plural: string,
  countKey: string,
): string {
  if (limit === 'unlimited')
    return `${plural.charAt(0).toUpperCase()}${plural.slice(1)} with no set limit`;
  if (limit === 'custom') return `Custom ${singular} limit`;
  return translateUiPlural('settings', countKey, limit, {
    one: `{{count}} ${singular}`,
    other: `{{count}} ${plural}`,
  });
}

const BYTES_PER_GIGABYTE = 1024 ** 3;

function limitValue(limit: BillingPlanLimit, format: (value: number) => string): string {
  if (limit === 'unlimited') return 'No set limit';
  if (limit === 'custom') return 'Custom';
  return format(limit);
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat(undefined).format(value);
}

function formatStorage(bytes: number): string {
  return new Intl.NumberFormat(undefined, {
    style: 'unit',
    unit: 'gigabyte',
    maximumFractionDigits: 1,
  }).format(bytes / BYTES_PER_GIGABYTE);
}

type ComparedLimitKey = keyof Pick<
  BillingPlanProductLimits,
  | 'projects'
  | 'knowledgeStorageBytes'
  | 'customMcpServers'
  | 'maxConcurrentTurns'
  | 'maxConnectorTools'
  | 'maxScheduledTasks'
>;

export const COMPARED_LIMIT_LABELS: Readonly<Record<ComparedLimitKey, string>> = {
  projects: 'Projects',
  knowledgeStorageBytes: 'File storage',
  customMcpServers: 'Custom MCP servers',
  maxConcurrentTurns: 'Chats at once',
  maxConnectorTools: 'Connector tools',
  maxScheduledTasks: 'Scheduled tasks',
};

const COMPARED_LIMITS: ReadonlyArray<{
  key: ComparedLimitKey;
  format: (value: number) => string;
  needsConnectors?: true;
}> = [
  { key: 'projects', format: formatCount },
  { key: 'knowledgeStorageBytes', format: formatStorage },
  { key: 'customMcpServers', format: formatCount, needsConnectors: true },
  { key: 'maxConcurrentTurns', format: formatCount },
  { key: 'maxConnectorTools', format: formatCount, needsConnectors: true },
  { key: 'maxScheduledTasks', format: formatCount },
];

const COMPARED_CAPABILITIES: readonly BillingPlanCapability[] = [
  'skills',
  'connectors',
  'remote_control',
  'agi_work',
  'image_generation',
  'video_generation',
  'managed_api',
  'developer_surfaces',
];

const FEATURED_CAPABILITIES: readonly BillingPlanCapability[] = [
  'skills',
  'connectors',
  'remote_control',
  'agi_work',
  'image_generation',
  'video_generation',
  'developer_surfaces',
  'team_admin',
  'enterprise_controls',
];

export interface PlanValueChange {
  label: string;
  from: string;
  to: string;
}

export interface PlanChangeSummary {
  /** The plans' usage compared as a multiple, never in credits (owner decision 2026-12-02). */
  usage: PlanValueChange[];
  limits: PlanValueChange[];
  lostCapabilities: string[];
}

export function summarizePlanChange(
  from: BillingPlanTier,
  to: BillingPlanTier,
  release: ProductReleaseState = CURRENT_RELEASE_STATE,
): PlanChangeSummary {
  const multiple = managedUsageMultiplier(from, to);
  const usage: PlanValueChange[] =
    multiple !== null && multiple > 1
      ? [
          {
            label: 'Usage',
            from: `${multiple}x ${getBillingPlanPricing(to).label}`,
            to: getBillingPlanPricing(to).label,
          },
        ]
      : [];

  const fromLimits = getBillingPlanProductLimits(from);
  const toLimits = getBillingPlanProductLimits(to);
  const limits: PlanValueChange[] =
    fromLimits && toLimits
      ? COMPARED_LIMITS.flatMap(({ key, format, needsConnectors }) => {
          if (needsConnectors && !connectorsReleased(release.connectors)) return [];
          const before = limitValue(fromLimits[key], format);
          const after = limitValue(toLimits[key], format);
          return before === after
            ? []
            : [{ label: COMPARED_LIMIT_LABELS[key], from: before, to: after }];
        })
      : [];

  return {
    usage,
    limits,
    lostCapabilities: COMPARED_CAPABILITIES.flatMap((capability) =>
      planCapabilityReleased(capability, release) &&
      canUseBillingPlanCapability(from, capability) &&
      !canUseBillingPlanCapability(to, capability)
        ? [planFeatureLabel(capability, release)]
        : [],
    ),
  };
}

export function planCodeFeatureLabel(plan: BillingPlanTier): string | null {
  return planIncludesAgiCode(plan) ? PRODUCT_NAMES.code : null;
}

/** What a plan gives only to people who write code, so a list can name it apart. */
export function planProgrammerFeatures(
  plan: BillingPlanTier,
  release: ProductReleaseState = CURRENT_RELEASE_STATE,
): string[] {
  const code = planCodeFeatureLabel(plan);
  const developerSurfaces =
    planCapabilityReleased('developer_surfaces', release) &&
    canUseBillingPlanCapability(plan, 'developer_surfaces')
      ? planFeatureLabel('developer_surfaces', release)
      : null;
  return [code, developerSurfaces].filter((feature): feature is string => feature !== null);
}

export interface BillingPlanDisplay {
  pricing: BillingPlanPricing;
  monthlyPriceUsd: number | null;
  usage: string[];
  features: string[];
}

export function getBillingPlanDisplay(
  plan: BillingPlanTier,
  release: ProductReleaseState = CURRENT_RELEASE_STATE,
): BillingPlanDisplay {
  const pricing = getBillingPlanPricing(plan);
  const monthlyPriceUsd = getPlanPriceUsd(plan, 'monthly');
  const limits = getBillingPlanProductLimits(plan);
  const features: string[] = [];
  const offered = (capability: BillingPlanCapability) =>
    planCapabilityReleased(capability, release) && canUseBillingPlanCapability(plan, capability);

  if (offered('managed_chat')) {
    features.push(planCapabilityLabel('managed_chat', release));
  }
  if (limits) {
    features.push(limitLabel(limits.projects, 'project', 'projects', 'counts.planProjects'));
    if (limits.maxScheduledTasks !== 0) {
      features.push(
        limitLabel(
          limits.maxScheduledTasks,
          'scheduled task',
          'scheduled tasks',
          'counts.planScheduledTasks',
        ),
      );
    }
    if (connectorsReleased(release.connectors)) {
      features.push(
        limitLabel(
          limits.customMcpServers,
          'custom MCP server',
          'custom MCP servers',
          'counts.planCustomMcpServers',
        ),
      );
    }
  }
  const codeFeature = planCodeFeatureLabel(plan);
  if (codeFeature) features.push(codeFeature);
  for (const capability of FEATURED_CAPABILITIES) {
    if (offered(capability)) {
      features.push(planFeatureLabel(capability, release));
    }
  }

  return {
    pricing,
    monthlyPriceUsd,
    usage: managedUsageComparisonLines(plan),
    features,
  };
}

export function formatCatalogPrice(amountUsd: number): string {
  return formatUsdAmount(amountUsd);
}
