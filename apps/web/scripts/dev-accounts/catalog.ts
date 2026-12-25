import type { FreeLongWindow } from './free-window';
import {
  BILLING_PLAN_PRICING,
  DEFAULT_TEAM_SEAT_TYPE,
  MIN_PURCHASABLE_SEATS,
  MIN_TOP_UP_AMOUNT_USD,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  isFreeBillingPlanTier,
  isFreeOfChargePlanTier,
  isEnterprisePlanTier,
  isPremiumPlanTier,
  teamSeatPlanTier,
  type BillingPlanTier,
} from '@agiworkforce/types';

export type DevAccountBilling = 'none' | 'manual' | 'stripe';

export interface DevAccountSpec {
  name: string;
  purpose: string;
  plan: BillingPlanTier;
  billing: DevAccountBilling;
  /** Usage credits bought as one top-up of this many dollars, with extra usage turned on. */
  extraUsageTopUpUsd?: number;
  /** How full the rolling five-hour window is left, as a percent of the plan's cap. */
  fiveHourWindowPercent?: number;
  /**
   * How full a Free account's short usage window is left, as a percent of its cap, spent through
   * the Free-trial meter itself. At 100 the next Free turn is refused at the cap.
   */
  freeWindowPercent?: number;
  /** A Free account whose week, or whose month, is used up while today's window is open. */
  freeLongWindowFull?: FreeLongWindow;
  /** Seats the owner's workspace licenses; the owner holds one of them. */
  teamSeats?: number;
  /** Whether the workspace owner holds a Premium seat, which is what Team Premium is. */
  premiumSeat?: boolean;
  /** The account whose workspace this one holds a seat in. */
  seatIn?: string;
  /** Signs in with a password too. `list` prints it. */
  password?: boolean;
  /** Needs an authenticator code after the first step. `list` prints the code of the moment. */
  secondFactor?: boolean;
  /** Suspended by staff, so it can sign in and use nothing. */
  suspended?: boolean;
}

export const DEV_ACCOUNT_EMAIL_DOMAIN = 'example.com';
export const DEV_ACCOUNT_EXTERNAL_ID_PREFIX = 'agi-dev-account:';
export const DEV_ACCOUNT_RECEIPT_PREFIX = 'agi-dev-account';

const FREE_PLAN = (Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[]).find(
  isFreeBillingPlanTier,
) as BillingPlanTier;
const NEARLY_FULL_WINDOW_PERCENT = 95;
const FULL_WINDOW_PERCENT = 100;

export function slugOfPlan(plan: BillingPlanTier): string {
  return BILLING_PLAN_PRICING[plan].label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const TOP_INDIVIDUAL_PLAN = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER[
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.length - 1
] as BillingPlanTier;
const ENTRY_METERED_PLAN = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find(
  isPremiumPlanTier,
) as BillingPlanTier;
const TEAM_PLAN = teamSeatPlanTier(DEFAULT_TEAM_SEAT_TYPE);
const TEAM_OWNER = slugOfPlan(TEAM_PLAN);
const TEAM_PREMIUM_PLAN = teamSeatPlanTier('premium');
const ENTERPRISE_PLAN = (Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[]).find(
  isEnterprisePlanTier,
) as BillingPlanTier;

const ISOLATED_LANES = ['chrome', 'vscode', 'desktop', 'cli', 'mobile'] as const;

function planAccounts(): DevAccountSpec[] {
  return [FREE_PLAN, ...SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER].map((plan) => ({
    name: slugOfPlan(plan),
    purpose: `${BILLING_PLAN_PRICING[plan].label} plan, nothing used`,
    plan,
    billing: isFreeOfChargePlanTier(plan) ? 'none' : 'manual',
  }));
}

/**
 * The support ecosystem journeys (e2e/support-harness.ts): two customers who
 * never share data, a Support-role and a Finance-role specialist (their role
 * rows and two-factor are added by the harness), and the CEO, whom the dev
 * server names in AGI_PLATFORM_ADMIN_USER_IDS. The second customer is billed by
 * a Stripe test-mode subscription so refund and cancellation run end to end.
 */
const SUPPORT_PERSONAS: readonly DevAccountSpec[] = [
  {
    name: 'support-customer-a',
    purpose: `Support journeys: a ${BILLING_PLAN_PRICING[FREE_PLAN].label} customer`,
    plan: FREE_PLAN,
    billing: 'none',
  },
  {
    name: 'support-customer-b',
    purpose: `Support journeys: a ${BILLING_PLAN_PRICING[ENTRY_METERED_PLAN].label} customer billed in Stripe test mode`,
    plan: ENTRY_METERED_PLAN,
    billing: 'stripe',
  },
  {
    name: 'support-specialist',
    purpose: 'Support journeys: holds the Support staff role (desk replies, assignment, takeover)',
    plan: FREE_PLAN,
    billing: 'none',
  },
  {
    name: 'support-finance',
    purpose: 'Support journeys: holds the Finance staff role (refund review decisions)',
    plan: FREE_PLAN,
    billing: 'none',
  },
  {
    name: 'support-ceo',
    purpose:
      'Support journeys: the CEO (platform admin), for policy settings and refunds over the limit',
    plan: FREE_PLAN,
    billing: 'none',
  },
];

export const DEV_ACCOUNTS: readonly DevAccountSpec[] = Object.freeze([
  ...planAccounts(),
  {
    name: TEAM_OWNER,
    purpose: `${BILLING_PLAN_PRICING[TEAM_PLAN].label} workspace owner, ${MIN_PURCHASABLE_SEATS} seats`,
    plan: TEAM_PLAN,
    billing: 'manual',
    teamSeats: MIN_PURCHASABLE_SEATS,
  },
  {
    name: `${TEAM_OWNER}-member`,
    purpose: `Holds the second seat in the ${TEAM_OWNER} workspace`,
    plan: TEAM_PLAN,
    billing: 'none',
    seatIn: TEAM_OWNER,
  },
  {
    name: slugOfPlan(TEAM_PREMIUM_PLAN),
    purpose: `${BILLING_PLAN_PRICING[TEAM_PREMIUM_PLAN].label}: a ${BILLING_PLAN_PRICING[TEAM_PLAN].label} workspace owner on a Premium seat, ${MIN_PURCHASABLE_SEATS} seats`,
    plan: TEAM_PLAN,
    billing: 'manual',
    teamSeats: MIN_PURCHASABLE_SEATS,
    premiumSeat: true,
  },
  {
    name: slugOfPlan(ENTERPRISE_PLAN),
    purpose: `${BILLING_PLAN_PRICING[ENTERPRISE_PLAN].label} workspace owner, ${MIN_PURCHASABLE_SEATS} seats`,
    plan: ENTERPRISE_PLAN,
    billing: 'manual',
    teamSeats: MIN_PURCHASABLE_SEATS,
  },
  {
    name: 'with-password',
    purpose: `${BILLING_PLAN_PRICING[FREE_PLAN].label}, signs in with a password or a code`,
    plan: FREE_PLAN,
    billing: 'none',
    password: true,
  },
  {
    name: 'with-second-factor',
    purpose: `${BILLING_PLAN_PRICING[FREE_PLAN].label}, signs in with a password and an authenticator code`,
    plan: FREE_PLAN,
    billing: 'none',
    password: true,
    secondFactor: true,
  },
  {
    name: 'suspended',
    purpose: `${BILLING_PLAN_PRICING[FREE_PLAN].label}, suspended by staff`,
    plan: FREE_PLAN,
    billing: 'none',
    suspended: true,
  },
  {
    name: 'extra-usage',
    purpose: `${BILLING_PLAN_PRICING[ENTRY_METERED_PLAN].label} with extra usage on and $${MIN_TOP_UP_AMOUNT_USD} of usage credits as its cap, auto-reload off`,
    plan: ENTRY_METERED_PLAN,
    billing: 'manual',
    extraUsageTopUpUsd: MIN_TOP_UP_AMOUNT_USD,
  },
  {
    name: 'window-full-extra-usage',
    purpose: `${BILLING_PLAN_PRICING[ENTRY_METERED_PLAN].label} with the five-hour window used up and extra usage on with $${MIN_TOP_UP_AMOUNT_USD} of usage credits, so the next message runs on extra usage`,
    plan: ENTRY_METERED_PLAN,
    billing: 'manual',
    extraUsageTopUpUsd: MIN_TOP_UP_AMOUNT_USD,
    fiveHourWindowPercent: FULL_WINDOW_PERCENT,
  },
  // Before free-at-cap: what these two spend is aged out of today, and its spend is not, so the
  // shared daily Free budget still has room for all three in one seed run.
  {
    name: 'free-week-full',
    purpose: `${BILLING_PLAN_PRICING[FREE_PLAN].label} with its week used up and today's window open, so the next turn meets the weekly limit`,
    plan: FREE_PLAN,
    billing: 'none',
    freeLongWindowFull: 'week',
  },
  {
    name: 'free-month-full',
    purpose: `${BILLING_PLAN_PRICING[FREE_PLAN].label} with its month used up, so the next turn meets the monthly limit`,
    plan: FREE_PLAN,
    billing: 'none',
    freeLongWindowFull: 'month',
  },
  {
    name: 'free-at-cap',
    purpose: `${BILLING_PLAN_PRICING[FREE_PLAN].label} with its usage window used up, so the next turn meets the Free cap`,
    plan: FREE_PLAN,
    billing: 'none',
    freeWindowPercent: FULL_WINDOW_PERCENT,
  },
  {
    name: 'window-nearly-full',
    purpose: `${BILLING_PLAN_PRICING[ENTRY_METERED_PLAN].label} with the five-hour window ${NEARLY_FULL_WINDOW_PERCENT}% used`,
    plan: ENTRY_METERED_PLAN,
    billing: 'manual',
    fiveHourWindowPercent: NEARLY_FULL_WINDOW_PERCENT,
  },
  {
    name: `stripe-${slugOfPlan(ENTRY_METERED_PLAN)}`,
    purpose: `${BILLING_PLAN_PRICING[ENTRY_METERED_PLAN].label} billed by a Stripe test-mode subscription`,
    plan: ENTRY_METERED_PLAN,
    billing: 'stripe',
  },
  ...ISOLATED_LANES.map((lane): DevAccountSpec => ({
    name: `lane-${lane}`,
    purpose: `The ${lane} lane's own account, ${BILLING_PLAN_PRICING[TOP_INDIVIDUAL_PLAN].label}`,
    plan: TOP_INDIVIDUAL_PLAN,
    billing: 'manual',
  })),
  ...SUPPORT_PERSONAS,
  {
    name: 'lane-credits',
    purpose: `The credits lane's own account: ${BILLING_PLAN_PRICING[ENTRY_METERED_PLAN].label} billed in Stripe test mode, so upgrades, top-ups and the portal run end to end`,
    plan: ENTRY_METERED_PLAN,
    billing: 'stripe',
  },
]);

export function findDevAccount(name: string): DevAccountSpec | undefined {
  return DEV_ACCOUNTS.find((account) => account.name === name);
}

export function devAccountEmail(name: string): string {
  return `agi-dev-${name}+clerk_test@${DEV_ACCOUNT_EMAIL_DOMAIN}`;
}

export function devAccountExternalId(name: string): string {
  return `${DEV_ACCOUNT_EXTERNAL_ID_PREFIX}${name}`;
}

/** Seat holders are seeded after the account that owns their workspace. */
export function inSeedOrder(accounts: readonly DevAccountSpec[]): DevAccountSpec[] {
  return [
    ...accounts.filter((account) => !account.seatIn),
    ...accounts.filter((account) => account.seatIn),
  ];
}

export function resolveDevAccountNames(selector: string): DevAccountSpec[] {
  if (selector === 'all') return inSeedOrder(DEV_ACCOUNTS);
  const account = findDevAccount(selector);
  if (!account) {
    throw new Error(
      `No test account is called "${selector}". Known accounts: ${DEV_ACCOUNTS.map((a) => a.name).join(', ')}.`,
    );
  }
  return [account];
}
