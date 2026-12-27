import type { Capability } from '@/features/admin/lib/staff-capabilities';

import type { FounderAccount } from './founder-accounts';
import type { FounderKpis } from './founder-kpis';
import type { OperatorCostWindow, OperatorCosts } from './operator-cost-metrics';
import type {
  CogsSummary,
  OrganizationSpendSummary,
  TaskEconomics,
} from '@/lib/services/cogs-ledger-service';
import type { OperatorOverview } from './operator-metrics';

/**
 * What each operator view returns to a role. The route lets a role into a view
 * with the broadest capability that view needs and these functions narrow the
 * answer to the narrower capabilities the role holds, so a field the role may
 * not read is never in the response. Every filter is an allowlist: a field added
 * to a service later is withheld from staff until it is placed here.
 *
 * The CEO holds every capability, so the CEO's answer carries every field a list names.
 * Account lookups return the whole record to a role with the full lookup; the cost lists
 * above are lists of fields to include for every role, the CEO's too.
 */
export type Holds = (capability: Capability) => boolean;

const holdsAny = (holds: Holds, capabilities: readonly Capability[]): boolean =>
  capabilities.some((capability) => holds(capability));

export type FilteredOverview = Partial<OperatorOverview>;

export function filterOverview(overview: OperatorOverview, holds: Holds): FilteredOverview {
  const everything = holds('overview.all');
  const filtered: FilteredOverview = {};
  if (everything) {
    filtered.users = overview.users;
    filtered.beta = overview.beta;
    filtered.growth = overview.growth;
  }
  if (holdsAny(holds, ['overview.all', 'overview.money'])) {
    filtered.subscriptions = overview.subscriptions;
  }
  if (holdsAny(holds, ['overview.all', 'overview.support'])) {
    filtered.feedback = overview.feedback;
  }
  return filtered;
}

export type FilteredKpis = Pick<FounderKpis, 'windowDays' | 'generatedAt'> &
  Partial<Omit<FounderKpis, 'windowDays' | 'generatedAt'>>;

export function filterKpis(kpis: FounderKpis, holds: Holds): FilteredKpis {
  const filtered: FilteredKpis = { windowDays: kpis.windowDays, generatedAt: kpis.generatedAt };
  if (holds('overview.all')) {
    filtered.signups = kpis.signups;
    filtered.activeAccounts = kpis.activeAccounts;
    filtered.waitlist = kpis.waitlist;
  }
  if (holdsAny(holds, ['overview.all', 'overview.money'])) {
    filtered.paying = kpis.paying;
    filtered.money = kpis.money;
  }
  if (holdsAny(holds, ['overview.all', 'overview.health', 'overview.routing'])) {
    filtered.toolErrors = kpis.toolErrors;
  }
  if (holdsAny(holds, ['overview.all', 'overview.support'])) {
    filtered.queues = kpis.queues;
  }
  return filtered;
}

/**
 * Every list below names the fields a role may read, never the fields to remove, so
 * a field the cost services add later reaches no one until it is placed here. The
 * `Missing` checks fail the type check when a service field is in no list at all,
 * which keeps "withheld by default" from being "forgotten".
 */
const PROVIDER_COST_KEYS = [
  'providerCostCents',
  'absorbedProviderCostCents',
  'cacheReadUnits',
  'cacheWriteUnits',
  'compactionSavedUnits',
  'cacheSavingsCents',
  'cacheWritePremiumCents',
] as const satisfies readonly (keyof CogsSummary)[];

/** What only a role that reads economics sees on top of provider cost: what was billed, kept, refunded and taxed. */
const REVENUE_COGS_KEYS = [
  'billedCents',
  'stripeFeeCents',
  'refundCents',
  'chargebackCents',
  'chargebackReserveCents',
  'discountCents',
  'supportAdjustmentCents',
  'taxCents',
  'grossMarginCents',
  'storeCommissionCents',
  'uncollectedCents',
] as const satisfies readonly (keyof CogsSummary)[];

const TASK_KEYS = [
  'deliveredTasks',
  'deliveredTaskCostCents',
  'costPerDeliveredTaskCents',
  'repeatedTasks',
  'repeatCostCents',
  'undeliveredEvents',
  'undeliveredCostCents',
  'unattributedCostCents',
  'stoppedTasks',
  'stoppedCostCents',
] as const satisfies readonly (keyof TaskEconomics)[];

const WINDOW_KEYS = [
  'days',
  'from',
  'to',
  'activeAccounts',
  'costPerActiveAccountCents',
  'costWithNoAccountCents',
] as const satisfies readonly (keyof OperatorCostWindow)[];

const PROVIDER_COST_ORGANIZATION_KEYS = [
  'organizationId',
  'organizationName',
  'providerCostCents',
  'membersWithSpend',
] as const satisfies readonly (keyof OrganizationSpendSummary)[];

/** What only a role that reads economics sees on top: the ceiling, what was settled and held, and who drove it. */
const REVENUE_ORGANIZATION_KEYS = [
  'billingState',
  'ceilingSource',
  'ceilingMicrousd',
  'settledMicrousd',
  'heldMicrousd',
  'usedPct',
  'highestAlertPct',
  'topMembers',
] as const satisfies readonly (keyof OrganizationSpendSummary)[];

type Unplaced<T, Lists extends readonly (readonly (keyof T)[])[]> = Exclude<
  keyof T,
  Lists[number][number]
>;
const everyCogsFieldIsPlaced: [
  Unplaced<CogsSummary, [typeof PROVIDER_COST_KEYS, typeof REVENUE_COGS_KEYS]>,
] extends [never]
  ? true
  : never = true;
const everyTaskFieldIsPlaced: [Unplaced<TaskEconomics, [typeof TASK_KEYS]>] extends [never]
  ? true
  : never = true;
const everyWindowFieldIsPlaced: [
  Unplaced<OperatorCostWindow, [typeof WINDOW_KEYS, readonly ['cogs', 'tasks']]>,
] extends [never]
  ? true
  : never = true;
const everyOrganizationFieldIsPlaced: [
  Unplaced<
    OrganizationSpendSummary,
    [typeof PROVIDER_COST_ORGANIZATION_KEYS, typeof REVENUE_ORGANIZATION_KEYS]
  >,
] extends [never]
  ? true
  : never = true;
void [
  everyCogsFieldIsPlaced,
  everyTaskFieldIsPlaced,
  everyWindowFieldIsPlaced,
  everyOrganizationFieldIsPlaced,
];

type CostWindow = OperatorCosts['windows'][number];
type CostOrganization = OperatorCosts['organizations'][number];

export interface ProviderCostWindow extends Omit<CostWindow, 'cogs'> {
  cogs: Partial<CostWindow['cogs']>;
}

export interface FilteredCosts {
  windows: Array<CostWindow | ProviderCostWindow>;
  organizations: Array<CostOrganization | Partial<CostOrganization>>;
}

function pick<T extends object, K extends keyof T>(source: T, keys: readonly K[]): Pick<T, K> {
  const picked = {} as Pick<T, K>;
  for (const key of keys) picked[key] = source[key];
  return picked;
}

/**
 * Provider cost, without revenue or margin, for a role that does not read
 * economics: what we paid and the units behind it, none of what was billed,
 * refunded, taxed or kept. A role that reads economics also gets the revenue fields.
 * Each response is built field by field from the lists above.
 */
export function filterCosts(costs: OperatorCosts, holds: Holds): FilteredCosts {
  const revenue = holds('economics.read');
  return {
    windows: costs.windows.map((window) => ({
      ...pick(window, WINDOW_KEYS),
      cogs: pick(
        window.cogs,
        revenue ? [...PROVIDER_COST_KEYS, ...REVENUE_COGS_KEYS] : PROVIDER_COST_KEYS,
      ),
      tasks: pick(window.tasks, TASK_KEYS),
    })),
    organizations: costs.organizations.map((organization) =>
      pick(
        organization,
        revenue
          ? [...PROVIDER_COST_ORGANIZATION_KEYS, ...REVENUE_ORGANIZATION_KEYS]
          : PROVIDER_COST_ORGANIZATION_KEYS,
      ),
    ),
  };
}

const BILLING_ACCOUNT_KEYS = [
  'id',
  'email',
  'plan',
  'planTier',
  'subscriptionStatus',
  'creditsAllocated',
  'creditsUsed',
  'periodEnd',
  'bankedResets',
  'resets',
  'ledger',
  'upgradeAccessOverride',
] as const satisfies readonly (keyof FounderAccount)[];

export type BillingAccount = Pick<FounderAccount, (typeof BILLING_ACCOUNT_KEYS)[number]>;
export type FilteredAccount = BillingAccount &
  Partial<Omit<FounderAccount, (typeof BILLING_ACCOUNT_KEYS)[number]>>;

/**
 * Plan, billing and usage for a role that looks accounts up for billing; the
 * profile, sign-up date, account state, feedback and ticket counts and
 * workspace memberships only for a role that holds the full lookup. The workspace behind a
 * seat is a membership too, so its name stays out.
 */
export function filterAccount(account: FounderAccount, holds: Holds): FilteredAccount {
  if (holds('account.lookup_full')) return account;
  const { plan } = account;
  return {
    ...pick(account, BILLING_ACCOUNT_KEYS),
    plan: plan?.seat ? { ...plan, seat: { workspaceName: null } } : plan,
  };
}
