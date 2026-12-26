import { MAX_ATTACHMENT_BYTES } from './chat';
import { MICROUSD_PER_USD } from './credits';
import { FEATURE_RATE_CARD } from './rate-card';
import { currentPlanKey, isRemovedPlanKey } from './renamed-plan-keys';

export type BillingPlanTier =
  | 'local-only'
  | 'byok'
  | 'free'
  | 'premium'
  | 'max'
  | 'ultra'
  | 'team'
  | 'team_premium'
  | 'enterprise';
export type BillingInterval = 'monthly' | 'yearly';

export const BILLING_INTERVALS = [
  'monthly',
  'yearly',
] as const satisfies readonly BillingInterval[];

export const SELF_SERVE_PAID_PLAN_TIERS = [
  'premium',
  'max',
  'ultra',
  'team',
] as const satisfies readonly BillingPlanTier[];
export type SelfServePaidPlanTier = (typeof SELF_SERVE_PAID_PLAN_TIERS)[number];

export const SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER = [
  'premium',
  'max',
  'ultra',
] as const satisfies readonly SelfServePaidPlanTier[];
export type SelfServeIndividualPlanTier = (typeof SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER)[number];

/** The lowest plan a person can buy: what a refusal names when nothing says which plan clears it. */
export const LOWEST_PAID_PLAN_TIER = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER[0];

export function isSelfServePaidPlanTier(
  value: string | null | undefined,
): value is SelfServePaidPlanTier {
  return (
    typeof value === 'string' && (SELF_SERVE_PAID_PLAN_TIERS as readonly string[]).includes(value)
  );
}

export function isSelfServeIndividualPlanTier(
  value: string | null | undefined,
): value is SelfServeIndividualPlanTier {
  return (
    typeof value === 'string' &&
    (SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER as readonly string[]).includes(value)
  );
}

export const TEAM_SEAT_TYPES = ['standard', 'premium'] as const;
export type TeamSeatType = (typeof TEAM_SEAT_TYPES)[number];

export const DEFAULT_TEAM_SEAT_TYPE: TeamSeatType = 'standard';

export const TEAM_SEAT_PLAN_TIERS = {
  standard: 'team',
  premium: 'team_premium',
} as const satisfies Record<TeamSeatType, BillingPlanTier>;
export type TeamSeatPlanTier = (typeof TEAM_SEAT_PLAN_TIERS)[TeamSeatType];
export type TeamSeatUpgradeTier = Exclude<TeamSeatPlanTier, 'team'>;

export const TEAM_SEAT_UPGRADE_TIERS = [
  'team_premium',
] as const satisfies readonly TeamSeatUpgradeTier[];

export const TEAM_SEAT_TYPE_LABELS: Readonly<Record<TeamSeatType, string>> = Object.freeze({
  standard: 'Standard',
  premium: 'Premium',
});

export function isTeamSeatType(value: unknown): value is TeamSeatType {
  return typeof value === 'string' && (TEAM_SEAT_TYPES as readonly string[]).includes(value);
}

export function normalizeTeamSeatType(value: unknown): TeamSeatType {
  return isTeamSeatType(value) ? value : DEFAULT_TEAM_SEAT_TYPE;
}

export function teamSeatPlanTier(seatType: TeamSeatType): TeamSeatPlanTier {
  return TEAM_SEAT_PLAN_TIERS[seatType];
}

export function teamSeatTypeOfPlan(plan: string | null | undefined): TeamSeatType | null {
  return TEAM_SEAT_TYPES.find((seatType) => TEAM_SEAT_PLAN_TIERS[seatType] === plan) ?? null;
}

export function isTeamSeatUpgradeTier(
  value: string | null | undefined,
): value is TeamSeatUpgradeTier {
  return (
    typeof value === 'string' && (TEAM_SEAT_UPGRADE_TIERS as readonly string[]).includes(value)
  );
}

export function subscriptionPlanTierOf(plan: BillingPlanTier): BillingPlanTier {
  return isTeamSeatUpgradeTier(plan) ? TEAM_SEAT_PLAN_TIERS[DEFAULT_TEAM_SEAT_TYPE] : plan;
}

export interface TeamSeatQuantities {
  standard: number;
  premium: number;
}

export function totalTeamSeats(quantities: TeamSeatQuantities): number {
  return quantities.standard + quantities.premium;
}

export interface TeamSeatBilling {
  interval: BillingInterval;
  currency: string;
  premiumSeatsSold: boolean;
}

export interface TeamSeatTypeSummary {
  licensedPremiumSeats: number;
  premiumSeatsAssigned: number;
  billing: TeamSeatBilling;
}

export type TeamSeatBillingEffect =
  'none' | 'uses_paid_seat' | 'charged_now' | 'restored_paid_seat' | 'reduced_at_renewal';

export interface TeamSeatTypeChange {
  seatType: TeamSeatType;
  billing: TeamSeatBillingEffect;
  premiumPaidThrough: string | null;
  seats: TeamSeatQuantities;
}

export function hasSelfServeUpgradePath(value: string | null | undefined): boolean {
  return getNextUpgradeTier(value) !== null;
}

export interface BillingPlanPricing {
  id: BillingPlanTier;
  label: string;
  monthlyPriceUsd?: number;
  yearlyPriceUsd?: number;
  perSeat?: boolean;
  contractPriced?: true;
  trialDays?: number;
}

export function isPerSeatBillingPlan(plan: string | null | undefined): boolean {
  return getBillingPlanPricing(plan).perSeat === true;
}

export const MIN_PURCHASABLE_SEATS = 2;
export const MAX_PURCHASABLE_SEATS = 999_999;

export function normalizePurchasableSeats(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;
  if (value < MIN_PURCHASABLE_SEATS || value > MAX_PURCHASABLE_SEATS) return null;
  return value;
}

export const BILLING_PLAN_PRICING = {
  'local-only': {
    id: 'local-only',
    label: 'Local Mode',
    monthlyPriceUsd: 0,
    yearlyPriceUsd: 0,
  },
  byok: {
    id: 'byok',
    label: 'Local Mode + your key',
    monthlyPriceUsd: 0,
    yearlyPriceUsd: 0,
  },
  free: {
    id: 'free',
    label: 'Free',
    monthlyPriceUsd: 0,
    yearlyPriceUsd: 0,
  },
  premium: {
    id: 'premium',
    label: 'Premium',
    monthlyPriceUsd: 20,
  },
  max: {
    id: 'max',
    label: 'Max',
    monthlyPriceUsd: 100,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    monthlyPriceUsd: 200,
  },
  team: {
    id: 'team',
    label: 'Team',
    monthlyPriceUsd: 25,
    yearlyPriceUsd: 240,
    perSeat: true,
  },
  team_premium: {
    id: 'team_premium',
    label: 'Team Premium',
    monthlyPriceUsd: 125,
    yearlyPriceUsd: 1200,
    perSeat: true,
  },
  enterprise: {
    id: 'enterprise',
    label: 'Enterprise',
    contractPriced: true,
  },
} satisfies Record<BillingPlanTier, BillingPlanPricing> &
  Record<SelfServeIndividualPlanTier, { yearlyPriceUsd?: never }>;

export type BillingSurface = 'web' | 'desktop' | 'mobile';

export const PLAN_SURFACE_VISIBILITY: Record<BillingPlanTier, readonly BillingSurface[]> = {
  'local-only': ['web', 'desktop', 'mobile'],
  byok: ['web', 'desktop', 'mobile'],
  free: ['web', 'desktop', 'mobile'],
  premium: ['web', 'desktop', 'mobile'],
  max: ['web', 'desktop', 'mobile'],
  ultra: ['web', 'desktop', 'mobile'],
  team: ['web', 'desktop', 'mobile'],
  team_premium: ['web', 'desktop', 'mobile'],
  enterprise: ['web', 'desktop', 'mobile'],
};

export function isPlanSelectableOnSurface(
  plan: string | null | undefined,
  surface: BillingSurface,
): boolean {
  return PLAN_SURFACE_VISIBILITY[normalizeBillingPlanTier(plan)].includes(surface);
}

export function isBillingPlanTier(value: string | null | undefined): value is BillingPlanTier {
  if (!value) return false;
  return Object.prototype.hasOwnProperty.call(BILLING_PLAN_PRICING, value);
}

/**
 * True for Free and for a key whose removed plan is read as Free, so a caller
 * holding a raw stored row cannot take the removed Basic plan for a paid one.
 */
export function isFreeBillingPlanTier(value: string | null | undefined): value is 'free' {
  return typeof value === 'string' && currentPlanKey(value) === 'free';
}

export function isTeamPlanTier(value: string | null | undefined): value is TeamSeatPlanTier {
  return teamSeatTypeOfPlan(value) !== null;
}

export function isPremiumPlanTier(value: string | null | undefined): value is 'premium' {
  return value === 'premium';
}

export function isMaxPlanTier(value: string | null | undefined): value is 'max' {
  return value === 'max';
}

export function isUltraPlanTier(value: string | null | undefined): value is 'ultra' {
  return value === 'ultra';
}

export function isEnterprisePlanTier(value: string | null | undefined): value is 'enterprise' {
  return value === 'enterprise';
}

export function isLocalOnlyPlanTier(value: string | null | undefined): value is 'local-only' {
  return value === 'local-only';
}

export function isByokPlanTier(value: string | null | undefined): value is 'byok' {
  return value === 'byok';
}

export function isFreeOfChargePlanTier(
  value: string | null | undefined,
): value is 'local-only' | 'byok' | 'free' {
  return isLocalOnlyPlanTier(value) || isByokPlanTier(value) || isFreeBillingPlanTier(value);
}

export type BillingPlanCapability =
  | 'managed_chat'
  | 'chat_tools'
  | 'projects'
  | 'memory_personalization'
  | 'skills'
  | 'connectors'
  | 'remote_control'
  | 'cloud_sync'
  | 'agi_work'
  | 'deep_research'
  | 'council'
  | 'image_generation'
  | 'video_generation'
  | 'managed_api'
  | 'developer_surfaces'
  | 'slack_app'
  | 'artifact_connectors'
  | 'team_admin'
  | 'enterprise_controls';

const CLOUD_CHAT_TIERS = [
  'free',
  'premium',
  'max',
  'ultra',
  'team',
  'team_premium',
  'enterprise',
] as const;
const PAID_TIERS = ['premium', 'max', 'ultra', 'team', 'team_premium', 'enterprise'] as const;

export const BILLING_PLAN_CAPABILITY_TIERS: Readonly<
  Record<BillingPlanCapability, readonly BillingPlanTier[]>
> = Object.freeze({
  managed_chat: CLOUD_CHAT_TIERS,
  chat_tools: CLOUD_CHAT_TIERS,
  projects: CLOUD_CHAT_TIERS,
  memory_personalization: CLOUD_CHAT_TIERS,
  skills: CLOUD_CHAT_TIERS,
  connectors: CLOUD_CHAT_TIERS,
  remote_control: PAID_TIERS,
  cloud_sync: CLOUD_CHAT_TIERS,
  agi_work: PAID_TIERS,
  deep_research: PAID_TIERS,
  council: PAID_TIERS,
  image_generation: PAID_TIERS,
  video_generation: ['ultra', 'enterprise'],
  managed_api: PAID_TIERS,
  developer_surfaces: PAID_TIERS,
  slack_app: PAID_TIERS,
  artifact_connectors: PAID_TIERS,
  team_admin: ['team', 'team_premium', 'enterprise'],
  enterprise_controls: ['enterprise'],
});

/**
 * The catalog plan an exact key names, or null when it names none. A removed
 * plan's key gives the plan it is read as now; no other spelling is admitted,
 * because these helpers grant what the plan includes.
 */
function catalogPlanTier(plan: string | null | undefined): BillingPlanTier | null {
  if (typeof plan !== 'string') return null;
  const key = isRemovedPlanKey(plan) ? currentPlanKey(plan) : plan;
  return isBillingPlanTier(key) ? key : null;
}

export function canUseBillingPlanCapability(
  plan: string | null | undefined,
  capability: BillingPlanCapability,
): boolean {
  const tier = catalogPlanTier(plan);
  return tier !== null && BILLING_PLAN_CAPABILITY_TIERS[capability].includes(tier);
}

/**
 * What credits bought on Free open while a balance is left (D-2026-12-24-06):
 * uses that are paid for one at a time. Never a plan's own things: AGI Code,
 * video, scheduled tasks, storage, longer context, the API.
 */
export const CREDIT_OPEN_CAPABILITIES: readonly BillingPlanCapability[] = Object.freeze([
  'deep_research',
  'image_generation',
  'agi_work',
]);

/** Credits open every model a person can pick, so a named model is checked against the widest plan. */
export const CREDIT_MODEL_TIER: BillingPlanTier = 'max';

/** Whether an account may use a capability: its plan has it, or its bought credits pay for it. */
export function canUseCapabilityWithCredits(
  plan: string | null | undefined,
  capability: BillingPlanCapability,
  creditsPay: boolean,
): boolean {
  if (canUseBillingPlanCapability(plan, capability)) return true;
  return creditsPay && isFreeBillingPlanTier(plan) && CREDIT_OPEN_CAPABILITIES.includes(capability);
}

/**
 * Plans that may run an agent on its own cloud computer. Held apart from
 * BILLING_PLAN_CAPABILITY_TIERS until launch, because that table is what plan
 * comparisons advertise; it moves there when the feature ships.
 */
export const CLOUD_COMPUTER_PLAN_TIERS: readonly BillingPlanTier[] = Object.freeze([
  'max',
  'ultra',
]);

export function canUseCloudComputer(plan: string | null | undefined): boolean {
  const tier = catalogPlanTier(plan);
  return tier !== null && CLOUD_COMPUTER_PLAN_TIERS.includes(tier);
}

export function billingPlanCapabilityWireTiers(
  capability: BillingPlanCapability,
): BillingPlanTier[] {
  return BILLING_PLAN_CAPABILITY_TIERS[capability].filter((plan) => !isTeamSeatUpgradeTier(plan));
}

export interface WirePlan {
  tier: BillingPlanTier;
  seatType: TeamSeatType | null;
}

export function wirePlanOf(plan: string | null | undefined): WirePlan {
  const tier = normalizeBillingPlanTier(plan);
  return { tier: subscriptionPlanTierOf(tier), seatType: teamSeatTypeOfPlan(tier) };
}

export function seatTypeField(seatType: TeamSeatType | null): { seat_type?: TeamSeatType } {
  return seatType === null ? {} : { seat_type: seatType };
}

export function billingPlanCapabilityPlanLabels(capability: BillingPlanCapability): string {
  const labels = billingPlanCapabilityWireTiers(capability).map(
    (plan) => getBillingPlanPricing(plan).label,
  );
  if (labels.length <= 2) return labels.join(' and ');
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
}

export const BILLING_PLAN_CAPABILITY_LABELS: Readonly<Record<BillingPlanCapability, string>> =
  Object.freeze({
    managed_chat: 'Cloud chat on web, desktop, mobile and Chrome',
    chat_tools: 'Chat tools',
    projects: 'Projects',
    memory_personalization: 'Memory and personalization',
    skills: 'Skills',
    connectors: 'Connectors',
    remote_control: 'Remote Control',
    cloud_sync: 'Sync across devices',
    agi_work: 'Multi-step tasks',
    deep_research: 'Deep Research',
    council: 'Council',
    image_generation: 'Image generation',
    video_generation: 'Video generation',
    managed_api: 'Cloud API access',
    developer_surfaces: 'Cloud in the CLI and VS Code',
    slack_app: 'Chat in Slack',
    artifact_connectors: 'Connected apps in published apps',
    team_admin: 'Team administration',
    enterprise_controls: 'SSO, SCIM and admin controls',
  });

/** The cheapest self-serve plan that includes a capability, or null when none does. */
export function lowestSelfServePlanWith(
  capability: BillingPlanCapability,
): SelfServeIndividualPlanTier | null {
  return (
    SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find((tier) =>
      canUseBillingPlanCapability(tier, capability),
    ) ?? null
  );
}

/**
 * One line naming where a capability starts, such as "Image generation is part
 * of Premium and higher plans." Said in the chat and on the Upgrade dialog when a
 * plan leaves the capability out.
 */
export function billingPlanCapabilityPartOfLine(capability: BillingPlanCapability): string {
  const label = BILLING_PLAN_CAPABILITY_LABELS[capability];
  const lowest = lowestSelfServePlanWith(capability);
  if (lowest === null) return `${label} is not available on your plan.`;
  const ladder = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.slice(
    SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.indexOf(lowest),
  );
  const everyHigherPlan = ladder.every((tier) => canUseBillingPlanCapability(tier, capability));
  const lowestLabel = BILLING_PLAN_PRICING[lowest].label;
  return everyHigherPlan && ladder.length > 1
    ? `${label} is part of ${lowestLabel} and higher plans.`
    : `${label} is part of ${billingPlanCapabilityPlanLabels(capability)}.`;
}

export function billingPlanCapabilityUpgradeMessage(capability: BillingPlanCapability): string {
  const labels = billingPlanCapabilityWireTiers(capability).map(
    (plan) => getBillingPlanPricing(plan).label,
  );
  const plans =
    labels.length <= 2
      ? labels.join(' or ')
      : `${labels.slice(0, -1).join(', ')}, or ${labels[labels.length - 1]}`;
  return `Your plan does not include ${BILLING_PLAN_CAPABILITY_LABELS[capability]}. Upgrade to ${plans} to use it.`;
}

export function billingPlanCapabilities(plan: string | null | undefined): BillingPlanCapability[] {
  return (Object.keys(BILLING_PLAN_CAPABILITY_TIERS) as BillingPlanCapability[]).filter(
    (capability) => canUseBillingPlanCapability(plan, capability),
  );
}

export function billingPlanCapabilitiesAddedOver(
  plan: string | null | undefined,
  baseline: string | null | undefined,
): BillingPlanCapability[] {
  const included = new Set(billingPlanCapabilities(baseline));
  return billingPlanCapabilities(plan).filter((capability) => !included.has(capability));
}

/**
 * What a plan includes that the baseline plan does not, in words a pricing
 * card would use: capabilities first, then the product limits that go from
 * none or capped to available. It is the benefit an upgrade prompt names when
 * the next plan's credits are not the reason to move.
 */
export function billingPlanUpgradeHighlights(
  plan: string | null | undefined,
  baseline: string | null | undefined,
): string[] {
  const highlights = billingPlanCapabilitiesAddedOver(plan, baseline).map(
    (capability) => BILLING_PLAN_CAPABILITY_LABELS[capability],
  );
  if (planIncludesAgiCode(plan) && !planIncludesAgiCode(baseline)) highlights.push('AGI Code');
  if (getPlanMaxScheduledTasks(baseline) === 0 && getPlanMaxScheduledTasks(plan) !== 0) {
    highlights.push('Scheduled tasks');
  }
  if (getPlanMaxProjects(baseline) !== null && getPlanMaxProjects(plan) === null) {
    highlights.push('Unlimited projects');
  }
  return highlights;
}

function getPlanMaxProjects(plan: string | null | undefined): number | null {
  const limits = getBillingPlanProductLimits(plan);
  return limits ? toEnforceableBillingPlanLimit(limits.projects) : 0;
}

export const USAGE_WORKLOAD_LABELS: Readonly<Record<string, string>> = Object.freeze({
  chat: 'Chat',
  work: 'Tasks',
  research: 'Deep Research',
  code: 'AGI Code',
  browser: 'Browser',
  council: 'Council',
  unknown: 'Other',
});

export function usageWorkloadLabel(key: string): string {
  return USAGE_WORKLOAD_LABELS[key] ?? key;
}

export type BillingPlanLimit = number | 'unlimited' | 'custom';

const MINUTE_MS = 60_000;

/**
 * Absolute per-user safety ceiling for live managed sandboxes.
 *
 * Plan tiers can grant fewer slots, but no plan may exceed this. Managed turns
 * can still run in parallel without a sandbox, so this bounds stateful compute
 * cost without turning the chat-concurrency dimension into the same setting.
 */
export const MAX_MANAGED_SANDBOXES_PER_USER = 20;

/** The longest continuous run the sandbox provider allows; pausing a sandbox starts the count again. */
export const MANAGED_SANDBOX_LONGEST_RUN_MS = 24 * 60 * MINUTE_MS;

export const PLATFORM_SCHEDULE_RUNS_PER_SWEEP = 50;

export const PLATFORM_EVENT_TRIGGER_RUNS_PER_HOUR = 30;

export const PLATFORM_EVENT_TRIGGER_RUNS_PER_DAY = 720;

export const FREE_DAILY_CAPS = Object.freeze({
  messageWrites: 1_000,
  conversationCreates: 100,
  egressBytes: 25 * 1024 * 1024,
  emailSends: 10,
  vectorQueries: 200,
});

const DAYS_IN_LONGEST_MONTH = 31;

export const STORAGE_COST_SHARE_OF_PRICE = 0.01;

export const DOWNLOAD_COST_SHARE_OF_PRICE = 0.03;

export const DOWNLOAD_COST_SHARE_CEILING_OF_PRICE = 0.035;

const BYTES_PER_GIB = 1024 ** 3;

function usdPerGib(feature: 'object_storage_gib_month' | 'network_egress_gib'): number | null {
  const microusd = FEATURE_RATE_CARD[feature].providerCogsMicrousd;
  return microusd === null || microusd <= 0 ? null : microusd / MICROUSD_PER_USD;
}

/**
 * Whole GiB of file storage a plan's price funds at its storage share. A
 * storage rate the rate card cannot price funds nothing.
 */
function storageCapBytes(monthlyPriceUsd: number): number {
  const rate = usdPerGib('object_storage_gib_month');
  if (rate === null) return 0;
  return Math.floor((monthlyPriceUsd * STORAGE_COST_SHARE_OF_PRICE) / rate) * BYTES_PER_GIB;
}

/** Bytes of downloads a month a plan's price funds at its download share. */
function downloadCapBytes(monthlyPriceUsd: number): number {
  const rate = usdPerGib('network_egress_gib');
  if (rate === null) return 0;
  return Math.floor(((monthlyPriceUsd * DOWNLOAD_COST_SHARE_OF_PRICE) / rate) * BYTES_PER_GIB);
}

/**
 * How large one chat may grow on a plan, counted as the assembled input of a
 * turn (system prompt, memory and reference blocks, history and the latest
 * message, not the reply). A feature limit, not usage: nothing resets.
 * `resolveChatContextBudget` (chat-context-budget.ts) applies it per model.
 */
export interface BillingPlanChatContext {
  /** A token cap, or `'model-window'` when the model's own window is the only bound. */
  maxInputTokens: number | 'model-window';
  /**
   * The cap on a model that has a long-context price step, in place of
   * `maxInputTokens`: the chat follows the step (the resolver keeps it below),
   * and this is the most it may reach. Absent, `maxInputTokens` bounds every
   * model alike.
   */
  priceStepMaxInputTokens?: number;
  /**
   * `'stay-below'` keeps input under every long-context price threshold of the
   * model; `'metered'` lets the plan's usage pay the higher rate.
   */
  longContextPricing: 'stay-below' | 'metered';
  /** `'new-chat'` refuses a full chat and offers a new one; `'compact'` summarises in place. */
  whenFull: 'new-chat' | 'compact';
  /**
   * On a `'new-chat'` plan, the share of the effective budget at which the
   * chat starts offering a new chat while it still takes messages. Absent, the
   * offer appears only when the chat is full.
   */
  offerNewChatAtShare?: number;
}

export interface BillingPlanProductLimits {
  projects: BillingPlanLimit;
  customMcpServers: BillingPlanLimit;
  knowledgeStorageBytes: BillingPlanLimit;
  monthlyDownloadBytes: BillingPlanLimit;
  maxConcurrentTurns: BillingPlanLimit;
  maxArtifactAiCallsPerApp: BillingPlanLimit;
  maxSandboxes: BillingPlanLimit;
  sandboxTtlMs: number;
  maxConnectorTools: BillingPlanLimit;
  maxScheduledTasks: BillingPlanLimit;
  codeHarnessDailyCeilingCents: BillingPlanLimit;
  maxAttachmentBytes: number;
  maxAttachmentsPerMessage: number;
  dailyAttachmentUploads: BillingPlanLimit;
  weeklyAttachmentUploads: BillingPlanLimit;
  dailyImages: BillingPlanLimit;
  weeklyImages: BillingPlanLimit;
  dailyWebSearches: BillingPlanLimit;
  weeklyWebSearches: BillingPlanLimit;
  weeklyDeepResearch: BillingPlanLimit;
  monthlyDeepResearch: BillingPlanLimit;
  maxChatFileBytes: number;
  dailyChatFileUploadBytes: number;
  maxConcurrentChatFileIntakes: number;
  chatContext: BillingPlanChatContext;
}

const ATTACHMENTS_PER_MESSAGE = 20;

const FREE_PRICE_STEP_MAX_INPUT_TOKENS = 128_000;

// E38 and D-2026-12-07-01 (docs/decisions/) and docs/specs/plan-context-window/spec.md R1.
// On a model with a long-context price step a Free chat follows the step, held
// to half of Premium's cap so Free never holds a longer chat than a paid plan;
// a model with no step keeps the flat 32,000, which is provisional until the
// spec's fixed-overhead measurement passes. From 80% of the budget the chat
// offers a new chat while it still takes messages.
const FREE_CHAT_CONTEXT: BillingPlanChatContext = {
  maxInputTokens: 32_000,
  priceStepMaxInputTokens: FREE_PRICE_STEP_MAX_INPUT_TOKENS,
  longContextPricing: 'stay-below',
  whenFull: 'new-chat',
  offerNewChatAtShare: 0.8,
};

const PREMIUM_CHAT_CONTEXT: BillingPlanChatContext = {
  maxInputTokens: 256_000,
  longContextPricing: 'stay-below',
  whenFull: 'compact',
};

const MODEL_WINDOW_CHAT_CONTEXT: BillingPlanChatContext = {
  maxInputTokens: 'model-window',
  longContextPricing: 'metered',
  whenFull: 'compact',
};

const BYTES_PER_MIB = 1024 ** 2;

const PAID_CHAT_FILE_BYTES = 500 * BYTES_PER_MIB;

const NO_LARGE_CHAT_FILES = {
  maxChatFileBytes: MAX_ATTACHMENT_BYTES,
  dailyChatFileUploadBytes: 0,
  maxConcurrentChatFileIntakes: 0,
} as const;

const PAID_LARGE_CHAT_FILES = {
  maxChatFileBytes: PAID_CHAT_FILE_BYTES,
  dailyChatFileUploadBytes: 25 * BYTES_PER_GIB,
  maxConcurrentChatFileIntakes: 5,
} as const;

type PlanFeatureCountFields = Pick<
  BillingPlanProductLimits,
  | 'dailyAttachmentUploads'
  | 'weeklyAttachmentUploads'
  | 'dailyImages'
  | 'weeklyImages'
  | 'dailyWebSearches'
  | 'weeklyWebSearches'
  | 'weeklyDeepResearch'
  | 'monthlyDeepResearch'
>;

/**
 * Plans that never reach Managed Cloud count nothing here; the capability
 * gates are what keep them off the cloud features.
 */
const UNCOUNTED_PLAN_FEATURES: PlanFeatureCountFields = {
  dailyAttachmentUploads: 'unlimited',
  weeklyAttachmentUploads: 'unlimited',
  dailyImages: 'unlimited',
  weeklyImages: 'unlimited',
  dailyWebSearches: 'unlimited',
  weeklyWebSearches: 'unlimited',
  weeklyDeepResearch: 'unlimited',
  monthlyDeepResearch: 'unlimited',
};

// Owner decision 2026-12-01: per-plan feature counts. Each count is a ceiling
// on top of the plan's usage-credit windows, which every counted use still
// spends from, so raising a count never raises what a plan can spend.
const FREE_PLAN_FEATURE_COUNTS: PlanFeatureCountFields = {
  dailyAttachmentUploads: 5,
  weeklyAttachmentUploads: 25,
  dailyImages: 0,
  weeklyImages: 0,
  dailyWebSearches: 50,
  weeklyWebSearches: 250,
  weeklyDeepResearch: 0,
  monthlyDeepResearch: 0,
};

const PREMIUM_PLAN_FEATURE_COUNTS: PlanFeatureCountFields = {
  dailyAttachmentUploads: 100,
  weeklyAttachmentUploads: 500,
  dailyImages: 40,
  weeklyImages: 200,
  dailyWebSearches: 400,
  weeklyWebSearches: 2_000,
  weeklyDeepResearch: 20,
  monthlyDeepResearch: 40,
};

const MAX_PLAN_FEATURE_COUNTS: PlanFeatureCountFields = {
  dailyAttachmentUploads: 500,
  weeklyAttachmentUploads: 2_500,
  dailyImages: 200,
  weeklyImages: 1_000,
  dailyWebSearches: 2_000,
  weeklyWebSearches: 10_000,
  weeklyDeepResearch: 100,
  monthlyDeepResearch: 200,
};

const ULTRA_PLAN_FEATURE_COUNTS: PlanFeatureCountFields = {
  dailyAttachmentUploads: 1_000,
  weeklyAttachmentUploads: 5_000,
  dailyImages: 400,
  weeklyImages: 2_000,
  dailyWebSearches: 4_000,
  weeklyWebSearches: 20_000,
  weeklyDeepResearch: 200,
  monthlyDeepResearch: 400,
};

const MAX_PLAN_PRODUCT_LIMITS: BillingPlanProductLimits = {
  projects: 'unlimited',
  knowledgeStorageBytes: 50 * BYTES_PER_GIB,
  monthlyDownloadBytes: 15 * BYTES_PER_GIB,
  customMcpServers: 'unlimited',
  maxConcurrentTurns: 20,
  maxArtifactAiCallsPerApp: 400,
  maxSandboxes: MAX_MANAGED_SANDBOXES_PER_USER,
  sandboxTtlMs: MANAGED_SANDBOX_LONGEST_RUN_MS,
  maxConnectorTools: 300,
  maxScheduledTasks: 50,
  codeHarnessDailyCeilingCents: 2500,
  maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
  maxAttachmentsPerMessage: ATTACHMENTS_PER_MESSAGE,
  ...MAX_PLAN_FEATURE_COUNTS,
  ...PAID_LARGE_CHAT_FILES,
  chatContext: MODEL_WINDOW_CHAT_CONTEXT,
};

export const BILLING_PLAN_PRODUCT_LIMITS: Readonly<
  Record<BillingPlanTier, BillingPlanProductLimits>
> = Object.freeze({
  'local-only': {
    projects: 'unlimited',
    knowledgeStorageBytes: 'unlimited',
    monthlyDownloadBytes: 'unlimited',
    customMcpServers: 'unlimited',
    maxConcurrentTurns: 'unlimited',
    maxArtifactAiCallsPerApp: 'unlimited',
    maxSandboxes: 0,
    sandboxTtlMs: 0,
    maxConnectorTools: 'unlimited',
    maxScheduledTasks: 0,
    codeHarnessDailyCeilingCents: 0,
    maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
    maxAttachmentsPerMessage: ATTACHMENTS_PER_MESSAGE,
    ...UNCOUNTED_PLAN_FEATURES,
    ...NO_LARGE_CHAT_FILES,
    chatContext: MODEL_WINDOW_CHAT_CONTEXT,
  },
  byok: {
    projects: 'unlimited',
    knowledgeStorageBytes: 'unlimited',
    monthlyDownloadBytes: 'unlimited',
    customMcpServers: 'unlimited',
    maxConcurrentTurns: 'unlimited',
    maxArtifactAiCallsPerApp: 'unlimited',
    maxSandboxes: 0,
    sandboxTtlMs: 0,
    maxConnectorTools: 'unlimited',
    maxScheduledTasks: 0,
    codeHarnessDailyCeilingCents: 0,
    maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
    maxAttachmentsPerMessage: ATTACHMENTS_PER_MESSAGE,
    ...UNCOUNTED_PLAN_FEATURES,
    ...NO_LARGE_CHAT_FILES,
    chatContext: MODEL_WINDOW_CHAT_CONTEXT,
  },
  free: {
    projects: 5,
    knowledgeStorageBytes: 500 * BYTES_PER_MIB,
    monthlyDownloadBytes: FREE_DAILY_CAPS.egressBytes * DAYS_IN_LONGEST_MONTH,
    // D-2026-12-07-04: connectors on every plan, with Free's counts below every paid plan's.
    customMcpServers: 1,
    maxConcurrentTurns: 1,
    maxArtifactAiCallsPerApp: 50,
    maxSandboxes: 2,
    sandboxTtlMs: 60 * MINUTE_MS,
    maxConnectorTools: 25,
    maxScheduledTasks: 0,
    codeHarnessDailyCeilingCents: 0,
    maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
    maxAttachmentsPerMessage: ATTACHMENTS_PER_MESSAGE,
    ...FREE_PLAN_FEATURE_COUNTS,
    ...NO_LARGE_CHAT_FILES,
    chatContext: FREE_CHAT_CONTEXT,
  },
  premium: {
    projects: 'unlimited',
    knowledgeStorageBytes: 20 * BYTES_PER_GIB,
    monthlyDownloadBytes: 3 * BYTES_PER_GIB,
    customMcpServers: 25,
    maxConcurrentTurns: 4,
    maxArtifactAiCallsPerApp: 200,
    maxSandboxes: 10,
    sandboxTtlMs: MANAGED_SANDBOX_LONGEST_RUN_MS,
    maxConnectorTools: 150,
    maxScheduledTasks: 10,
    codeHarnessDailyCeilingCents: 500,
    maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
    maxAttachmentsPerMessage: ATTACHMENTS_PER_MESSAGE,
    ...PREMIUM_PLAN_FEATURE_COUNTS,
    ...PAID_LARGE_CHAT_FILES,
    dailyChatFileUploadBytes: 10 * BYTES_PER_GIB,
    maxConcurrentChatFileIntakes: 3,
    chatContext: PREMIUM_CHAT_CONTEXT,
  },
  max: MAX_PLAN_PRODUCT_LIMITS,
  ultra: {
    projects: 'unlimited',
    knowledgeStorageBytes: 100 * BYTES_PER_GIB,
    monthlyDownloadBytes: 30 * BYTES_PER_GIB,
    customMcpServers: 'unlimited',
    maxConcurrentTurns: 40,
    maxArtifactAiCallsPerApp: 600,
    maxSandboxes: MAX_MANAGED_SANDBOXES_PER_USER,
    sandboxTtlMs: MANAGED_SANDBOX_LONGEST_RUN_MS,
    maxConnectorTools: 500,
    // The owner approved 100; one sweep runs at most PLATFORM_SCHEDULE_RUNS_PER_SWEEP
    // schedules per user, so Ultra holds at that ceiling until the sweep grows.
    maxScheduledTasks: PLATFORM_SCHEDULE_RUNS_PER_SWEEP,
    codeHarnessDailyCeilingCents: 7500,
    maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
    maxAttachmentsPerMessage: ATTACHMENTS_PER_MESSAGE,
    ...ULTRA_PLAN_FEATURE_COUNTS,
    ...PAID_LARGE_CHAT_FILES,
    dailyChatFileUploadBytes: 50 * BYTES_PER_GIB,
    chatContext: MODEL_WINDOW_CHAT_CONTEXT,
  },
  team: {
    projects: 'unlimited',
    knowledgeStorageBytes: 26843545600,
    monthlyDownloadBytes: downloadCapBytes(BILLING_PLAN_PRICING.team.monthlyPriceUsd),
    customMcpServers: 25,
    maxConcurrentTurns: 4,
    maxArtifactAiCallsPerApp: 200,
    maxSandboxes: 10,
    sandboxTtlMs: MANAGED_SANDBOX_LONGEST_RUN_MS,
    maxConnectorTools: 150,
    maxScheduledTasks: 10,
    codeHarnessDailyCeilingCents: 500,
    maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
    maxAttachmentsPerMessage: ATTACHMENTS_PER_MESSAGE,
    ...PREMIUM_PLAN_FEATURE_COUNTS,
    ...PAID_LARGE_CHAT_FILES,
    chatContext: PREMIUM_CHAT_CONTEXT,
  },
  team_premium: {
    ...MAX_PLAN_PRODUCT_LIMITS,
    knowledgeStorageBytes: storageCapBytes(BILLING_PLAN_PRICING.team_premium.monthlyPriceUsd),
    monthlyDownloadBytes: downloadCapBytes(BILLING_PLAN_PRICING.team_premium.monthlyPriceUsd),
  },
  enterprise: {
    projects: 'custom',
    knowledgeStorageBytes: 'custom',
    monthlyDownloadBytes: 'custom',
    customMcpServers: 'custom',
    maxConcurrentTurns: 'custom',
    maxArtifactAiCallsPerApp: 'custom',
    maxSandboxes: MAX_MANAGED_SANDBOXES_PER_USER,
    sandboxTtlMs: MANAGED_SANDBOX_LONGEST_RUN_MS,
    maxConnectorTools: 'custom',
    maxScheduledTasks: 'custom',
    codeHarnessDailyCeilingCents: 'custom',
    maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
    maxAttachmentsPerMessage: ATTACHMENTS_PER_MESSAGE,
    ...MAX_PLAN_FEATURE_COUNTS,
    ...PAID_LARGE_CHAT_FILES,
    dailyChatFileUploadBytes: 50 * BYTES_PER_GIB,
    chatContext: MODEL_WINDOW_CHAT_CONTEXT,
  },
});

export const SANDBOX_MINIMUM_FUNDED_RUN_MS = MINUTE_MS;

export type FreeDailyCap = keyof typeof FREE_DAILY_CAPS;

export function getFreeDailyCap(plan: string | null | undefined, cap: FreeDailyCap): number | null {
  return isFreeBillingPlanTier(plan) ? FREE_DAILY_CAPS[cap] : null;
}

export function getBillingPlanProductLimits(
  plan: string | null | undefined,
): BillingPlanProductLimits | null {
  const tier = catalogPlanTier(plan);
  return tier === null ? null : BILLING_PLAN_PRODUCT_LIMITS[tier];
}

export const MAX_PLAN_ATTACHMENT_BYTES = Math.max(
  ...Object.values(BILLING_PLAN_PRODUCT_LIMITS).map((limits) => limits.maxAttachmentBytes),
);

export const MAX_PLAN_CHAT_FILE_BYTES = Math.max(
  ...Object.values(BILLING_PLAN_PRODUCT_LIMITS).map((limits) => limits.maxChatFileBytes),
);

/** The largest single file a plan may upload; an unknown plan may upload nothing. */
export function getPlanMaxAttachmentBytes(plan: string | null | undefined): number {
  return getBillingPlanProductLimits(plan)?.maxAttachmentBytes ?? 0;
}

/** The largest chat file a plan may upload, large path included; an unknown plan may upload nothing. */
export function getPlanMaxChatFileBytes(plan: string | null | undefined): number {
  return getBillingPlanProductLimits(plan)?.maxChatFileBytes ?? 0;
}

/** Bytes of large chat files a plan may start in a UTC day; zero when it has no large path. */
export function getPlanDailyChatFileUploadBytes(plan: string | null | undefined): number {
  return getBillingPlanProductLimits(plan)?.dailyChatFileUploadBytes ?? 0;
}

/** Large chat file intakes a plan may have in flight at once; zero when it has no large path. */
export function getPlanMaxConcurrentChatFileIntakes(plan: string | null | undefined): number {
  return getBillingPlanProductLimits(plan)?.maxConcurrentChatFileIntakes ?? 0;
}

export function getPlanMaxAttachmentsPerMessage(plan: string | null | undefined): number {
  return getBillingPlanProductLimits(plan)?.maxAttachmentsPerMessage ?? 0;
}

/** Uploads a plan may start in a UTC day, or null when it is not counted. */
export function getPlanDailyAttachmentUploads(plan: string | null | undefined): number | null {
  const limits = getBillingPlanProductLimits(plan);
  if (!limits) return 0;
  return toEnforceableBillingPlanLimit(limits.dailyAttachmentUploads);
}

/** What a plan counts uses of, on top of the usage credits each use spends. */
export type PlanCountedFeature =
  'image_generation' | 'web_search' | 'file_upload' | 'deep_research';

/**
 * A fixed UTC window: a calendar day, an ISO week from Monday 00:00, or a
 * calendar month. Fixed rather than rolling so a refusal can say exactly when
 * the count starts again.
 */
export type PlanCountWindow = 'day' | 'week' | 'month';

const PLAN_COUNT_FIELDS: Readonly<
  Record<PlanCountedFeature, Partial<Record<PlanCountWindow, keyof PlanFeatureCountFields>>>
> = Object.freeze({
  image_generation: { day: 'dailyImages', week: 'weeklyImages' },
  web_search: { day: 'dailyWebSearches', week: 'weeklyWebSearches' },
  file_upload: { day: 'dailyAttachmentUploads', week: 'weeklyAttachmentUploads' },
  deep_research: { week: 'weeklyDeepResearch', month: 'monthlyDeepResearch' },
});

export interface PlanCountLimit {
  window: PlanCountWindow;
  limit: number;
}

/**
 * The windows a plan counts a feature over, shortest first. An empty list
 * means the plan does not count it; an unknown plan gets zero in every window.
 */
export function getPlanFeatureCountLimits(
  plan: string | null | undefined,
  feature: PlanCountedFeature,
): PlanCountLimit[] {
  const limits = getBillingPlanProductLimits(plan);
  return (
    Object.entries(PLAN_COUNT_FIELDS[feature]) as [PlanCountWindow, keyof PlanFeatureCountFields][]
  ).flatMap(([window, field]) => {
    const limit = limits ? toEnforceableBillingPlanLimit(limits[field]) : 0;
    return limit === null ? [] : [{ window, limit }];
  });
}

const MS_PER_DAY = 24 * 60 * MINUTE_MS;
const DAYS_PER_WEEK = 7;

export function planCountWindowStart(window: PlanCountWindow, now: Date): Date {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  if (window === 'month') return new Date(Date.UTC(year, month, 1));
  const day = Date.UTC(year, month, now.getUTCDate());
  if (window === 'day') return new Date(day);
  const daysSinceMonday = (now.getUTCDay() + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK;
  return new Date(day - daysSinceMonday * MS_PER_DAY);
}

export function planCountWindowResetsAt(window: PlanCountWindow, now: Date): Date {
  const start = planCountWindowStart(window, now);
  if (window === 'month') {
    return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  }
  return new Date(start.getTime() + (window === 'day' ? 1 : DAYS_PER_WEEK) * MS_PER_DAY);
}

export interface PlanCountRefusal extends PlanCountLimit {
  used: number;
  resetsAt: Date;
}

/**
 * The window that refuses `adding` more uses, or null when every window has
 * room. When several are full, the one that reopens last is named, because
 * nothing runs again before it does.
 */
export function exhaustedPlanCount(
  limits: readonly PlanCountLimit[],
  usedIn: (window: PlanCountWindow) => number,
  now: Date,
  adding = 1,
): PlanCountRefusal | null {
  let refusal: PlanCountRefusal | null = null;
  for (const { window, limit } of limits) {
    const used = usedIn(window);
    if (used + adding <= limit) continue;
    const resetsAt = planCountWindowResetsAt(window, now);
    if (!refusal || resetsAt > refusal.resetsAt) refusal = { window, limit, used, resetsAt };
  }
  return refusal;
}

const PLAN_COUNTED_FEATURE_NOUNS: Readonly<
  Record<PlanCountedFeature, { one: string; other: string }>
> = Object.freeze({
  image_generation: { one: 'image', other: 'images' },
  web_search: { one: 'web search', other: 'web searches' },
  file_upload: { one: 'file upload', other: 'file uploads' },
  deep_research: { one: 'Deep Research run', other: 'Deep Research runs' },
});

const PLAN_COUNT_WINDOW_WORDS: Readonly<Record<PlanCountWindow, { per: string; current: string }>> =
  Object.freeze({
    day: { per: 'a day', current: 'today’s' },
    week: { per: 'a week', current: 'this week’s' },
    month: { per: 'a month', current: 'this month’s' },
  });

const UTC_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;
const UTC_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** A window reset in words that read the same everywhere: "Monday, 8 December at 00:00 UTC". */
export function describePlanCountReset(resetsAt: Date): string {
  return `${UTC_WEEKDAYS[resetsAt.getUTCDay()]}, ${resetsAt.getUTCDate()} ${
    UTC_MONTHS[resetsAt.getUTCMonth()]
  } at 00:00 UTC`;
}

/**
 * What the person is told when a count is reached: what the plan includes,
 * that it is used, and when it starts again. Never an upgrade alone, so the
 * message is complete on a surface that cannot sell a plan.
 */
export function planCountLimitMessage(
  plan: string | null | undefined,
  feature: PlanCountedFeature,
  refusal: Pick<PlanCountRefusal, 'window' | 'limit' | 'resetsAt'>,
): string {
  const label = isBillingPlanTier(plan) ? getBillingPlanPricing(plan).label : 'Your';
  const noun = PLAN_COUNTED_FEATURE_NOUNS[feature];
  const words = PLAN_COUNT_WINDOW_WORDS[refusal.window];
  const when = describePlanCountReset(refusal.resetsAt);
  if (refusal.limit <= 0) return `${label} plans do not include ${noun.other}.`;
  return `${label} plans include ${refusal.limit} ${
    refusal.limit === 1 ? noun.one : noun.other
  } ${words.per}, and ${words.current} are used. More are available on ${when}.`;
}

export function toEnforceableBillingPlanLimit(limit: BillingPlanLimit | undefined): number | null {
  if (limit === 'unlimited' || limit === 'custom') return null;
  return typeof limit === 'number' ? limit : 0;
}

export function getPlanMaxConcurrentTurns(plan: string | null | undefined): number | null {
  return toEnforceableBillingPlanLimit(getBillingPlanProductLimits(plan)?.maxConcurrentTurns);
}

/** AI calls one app may make for one person inside the rolling five-hour window; null is unlimited. */
export function getPlanMaxArtifactAiCallsPerApp(plan: string | null | undefined): number | null {
  return toEnforceableBillingPlanLimit(getBillingPlanProductLimits(plan)?.maxArtifactAiCallsPerApp);
}

export function getPlanMaxSandboxes(plan: string | null | undefined): number {
  const configured = toEnforceableBillingPlanLimit(getBillingPlanProductLimits(plan)?.maxSandboxes);
  return configured === null
    ? MAX_MANAGED_SANDBOXES_PER_USER
    : Math.min(configured, MAX_MANAGED_SANDBOXES_PER_USER);
}

export function getPlanSandboxTtlMs(plan: string | null | undefined): number {
  return getBillingPlanProductLimits(plan)?.sandboxTtlMs ?? 0;
}

export function getPlanMaxConnectorTools(plan: string | null | undefined): number | null {
  return toEnforceableBillingPlanLimit(getBillingPlanProductLimits(plan)?.maxConnectorTools);
}

export function getPlanMaxScheduledTasks(plan: string | null | undefined): number | null {
  return toEnforceableBillingPlanLimit(getBillingPlanProductLimits(plan)?.maxScheduledTasks);
}

/**
 * A contract-priced plan declares no published ceiling, so the coding harness
 * still gets one: without it `custom` would read as unbounded and the second
 * layer would protect every tier but the largest.
 */
export const ENTERPRISE_CODE_HARNESS_DAILY_CEILING_CENTS = 25_000;

export function getPlanCodeHarnessDailyCeilingCents(plan: string | null | undefined): number {
  const limit = getBillingPlanProductLimits(plan)?.codeHarnessDailyCeilingCents;
  if (limit === undefined) return 0;
  if (limit === 'custom') return ENTERPRISE_CODE_HARNESS_DAILY_CEILING_CENTS;
  if (limit === 'unlimited') return Number.POSITIVE_INFINITY;
  return limit;
}

/**
 * A sandbox alone is not AGI Code: the chat code tool uses one too. A plan
 * includes AGI Code only when its coding agent also has a daily budget to spend.
 */
export function planIncludesAgiCode(plan: string | null | undefined): boolean {
  return getPlanMaxSandboxes(plan) > 0 && getPlanCodeHarnessDailyCeilingCents(plan) > 0;
}

export function agiCodeMinimumPlan(): SelfServeIndividualPlanTier | null {
  return SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find(planIncludesAgiCode) ?? null;
}

/** The first plan on the upgrade ladder that may keep scheduled tasks; null is unlimited, 0 is none. */
export function scheduledTasksMinimumPlan(): SelfServeIndividualPlanTier | null {
  return (
    SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find((tier) => getPlanMaxScheduledTasks(tier) !== 0) ??
    null
  );
}

export function getNextUpgradeTier(
  plan: string | null | undefined,
): SelfServeIndividualPlanTier | null {
  const current = normalizeBillingPlanTier(plan);
  const index = (SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER as readonly BillingPlanTier[]).indexOf(
    current,
  );
  if (index === -1) {
    return isTeamPlanTier(current) || current === 'enterprise'
      ? null
      : (SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER[0] ?? null);
  }
  return SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER[index + 1] ?? null;
}

export type ManagedQuotaBlockKind =
  | 'free_trial'
  | 'rolling_window'
  | 'billing_period'
  | 'rate_limit'
  /**
   * The plan simply does not include the capability, nothing was exhausted and
   * nothing resets. Distinct from every other kind here, which are all "you had
   * an allowance and used it up", so the card must not offer a reset time.
   */
  | 'plan_capability';

export interface ManagedQuotaBlockPresentation {
  kind: ManagedQuotaBlockKind;
  feature: 'token_cap' | 'model_access' | 'paid_capability' | 'rolling_capacity' | 'request_rate';
  showUpgradeCta: boolean;
  showResetTime: boolean;
  suggestStandardModel: boolean;
  clearedByCredits: boolean;
  reason: string;
}

export const BILLING_PERIOD_NOT_RENEWED_CODE = 'billing_period_not_renewed';

/**
 * A chat reached its plan's context cap on a plan whose `chatContext.whenFull`
 * is `'new-chat'`. Refused before any provider call. Deliberately not a
 * managed quota block: every client turns those into an Upgrade-only paywall,
 * and this one offers New chat first (spec plan-context-window R4).
 */
export const CONTEXT_WINDOW_FULL_CODE = 'context_window_full';

export function isContextWindowFullCode(code: string | null | undefined): boolean {
  return typeof code === 'string' && code.trim().toLowerCase() === CONTEXT_WINDOW_FULL_CODE;
}

export function getPlanChatContext(plan: string | null | undefined): BillingPlanChatContext {
  const parsed = parseBillingPlanTier(plan);
  // An unrecognised plan gets the strictest cap: the cap guards spend.
  return BILLING_PLAN_PRODUCT_LIMITS[parsed.status === 'plan' ? parsed.plan : 'free'].chatContext;
}

/**
 * Whether a self-serve plan above this one holds longer chats, so a full-chat
 * card may offer Upgrade. Team and Enterprise have no self-serve step up.
 */
export function chatContextUpgradeAvailable(plan: string | null | undefined): boolean {
  const current = largestPlanChatContextCap(getPlanChatContext(plan));
  if (current === 'model-window') return false;
  const next = getNextUpgradeTier(plan);
  if (next === null) return false;
  const ladder = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER as readonly BillingPlanTier[];
  return ladder.slice(ladder.indexOf(next)).some((tier) => {
    const cap = largestPlanChatContextCap(BILLING_PLAN_PRODUCT_LIMITS[tier].chatContext);
    return cap === 'model-window' || cap > current;
  });
}

/**
 * The most a chat on this plan may hold on any model: the flat cap, or the cap
 * on a model with a long-context price step when that is higher.
 */
export function largestPlanChatContextCap(
  chatContext: BillingPlanChatContext,
): number | 'model-window' {
  if (chatContext.maxInputTokens === 'model-window') return 'model-window';
  return Math.max(chatContext.maxInputTokens, chatContext.priceStepMaxInputTokens ?? 0);
}

/**
 * An explicitly chosen model costs more than the plan usage left this period,
 * while a lighter model still fits. The pick is never swapped for that model:
 * the refusal names it as `alternative_model` and the person chooses.
 */
export const MODEL_EXCEEDS_REMAINING_USAGE_CODE = 'model_exceeds_remaining_usage';

/**
 * The `reason` a Free refusal (`free_trial_token_budget_reached`) carries when the account's own
 * Free windows are spent. Any other reason is the Free program's (a shared daily stop, a network
 * limit, a paused feature), whose sentence the client shows as sent.
 */
export const FREE_ACCOUNT_CAP_REFUSAL_REASON = 'account_cap';

/** Bought credits were to pay and do not cover it: before a turn starts, or between two of its steps. */
export const USAGE_CREDITS_SPENT_CODE = 'usage_credits_spent';

const MANAGED_QUOTA_BLOCKS: Readonly<Record<string, ManagedQuotaBlockPresentation>> = Object.freeze(
  {
    free_trial_token_budget_reached: {
      kind: 'free_trial',
      feature: 'token_cap',
      showUpgradeCta: true,
      showResetTime: true,
      suggestStandardModel: false,
      clearedByCredits: false,
      reason:
        'You have reached the current free usage limit. Upgrade for more models and features.',
    },
    free_trial_model_only: {
      kind: 'free_trial',
      feature: 'model_access',
      showUpgradeCta: true,
      showResetTime: false,
      suggestStandardModel: true,
      clearedByCredits: false,
      reason: 'That model requires a paid plan. Choose an everyday model or upgrade.',
    },
    free_trial_feature_unavailable: {
      kind: 'free_trial',
      feature: 'paid_capability',
      showUpgradeCta: true,
      showResetTime: false,
      suggestStandardModel: false,
      clearedByCredits: false,
      reason: 'That capability requires a paid plan.',
    },
    plan_upgrade_required: {
      kind: 'plan_capability',
      feature: 'paid_capability',
      showUpgradeCta: true,
      showResetTime: false,
      suggestStandardModel: false,
      clearedByCredits: false,
      reason: 'That capability is not included in your current plan.',
    },
    rolling_five_hour_limit_reached: {
      kind: 'rolling_window',
      feature: 'rolling_capacity',
      showUpgradeCta: true,
      showResetTime: true,
      suggestStandardModel: false,
      clearedByCredits: true,
      reason:
        'You have used your rolling 5-hour capacity. It refills as earlier usage leaves the window, or upgrade for a higher limit.',
    },
    rolling_weekly_limit_reached: {
      kind: 'rolling_window',
      feature: 'rolling_capacity',
      showUpgradeCta: true,
      showResetTime: true,
      suggestStandardModel: false,
      clearedByCredits: true,
      reason:
        'You have used your rolling weekly capacity. It refills as earlier usage leaves the window, or upgrade for a higher limit.',
    },
    flagship_weekly_limit_reached: {
      kind: 'rolling_window',
      feature: 'rolling_capacity',
      showUpgradeCta: true,
      showResetTime: true,
      suggestStandardModel: true,
      clearedByCredits: true,
      reason:
        'You have used your weekly capacity for the most capable models. Choose a standard model, wait for capacity to refill, or upgrade.',
    },
    insufficient_credits: {
      kind: 'billing_period',
      feature: 'token_cap',
      showUpgradeCta: true,
      showResetTime: true,
      suggestStandardModel: false,
      clearedByCredits: true,
      reason: 'Your plan usage for this billing period is used up. Upgrade or wait for the reset.',
    },
    [USAGE_CREDITS_SPENT_CODE]: {
      kind: 'billing_period',
      feature: 'token_cap',
      showUpgradeCta: true,
      showResetTime: false,
      suggestStandardModel: true,
      clearedByCredits: true,
      reason: 'Your credits do not cover this. Buy more, or choose a model your plan includes.',
    },
    monthly_limit_exceeded: {
      kind: 'billing_period',
      feature: 'token_cap',
      showUpgradeCta: true,
      showResetTime: true,
      suggestStandardModel: false,
      clearedByCredits: true,
      reason: 'Your plan usage for this billing period is used up. Upgrade or wait for the reset.',
    },
    // A paid plan whose period ended without a renewal. Nothing was used up
    // and nothing resets on a timer, so there is neither an upgrade nor a reset
    // time; the server's recovery carries Manage billing or Contact support.
    [BILLING_PERIOD_NOT_RENEWED_CODE]: {
      kind: 'billing_period',
      feature: 'token_cap',
      showUpgradeCta: false,
      showResetTime: false,
      suggestStandardModel: false,
      clearedByCredits: false,
      reason: "Your plan's billing period ended and has not renewed yet.",
    },
    [MODEL_EXCEEDS_REMAINING_USAGE_CODE]: {
      kind: 'billing_period',
      feature: 'token_cap',
      showUpgradeCta: true,
      showResetTime: true,
      suggestStandardModel: true,
      clearedByCredits: true,
      reason:
        'Your remaining plan usage cannot cover this model. Choose a lighter model, add usage credits, or upgrade.',
    },
    monthly_credit_limit_reached: {
      kind: 'billing_period',
      feature: 'token_cap',
      showUpgradeCta: true,
      showResetTime: true,
      suggestStandardModel: false,
      clearedByCredits: false,
      reason: 'Your plan usage for this billing period is used up. Upgrade or wait for the reset.',
    },
    rate_limit_exceeded: {
      kind: 'rate_limit',
      feature: 'request_rate',
      showUpgradeCta: false,
      showResetTime: true,
      suggestStandardModel: false,
      clearedByCredits: false,
      reason: 'Too many requests in a short time. Please wait a moment and try again.',
    },
  },
);

export function classifyManagedQuotaErrorCode(
  code: string | null | undefined,
): ManagedQuotaBlockPresentation | null {
  if (typeof code !== 'string' || code.length === 0) return null;
  return MANAGED_QUOTA_BLOCKS[code.trim().toLowerCase()] ?? null;
}

/**
 * The legacy web wire's delta key for a turn a plan limit stopped between
 * steps. It travels with the partial answer instead of an error frame, so a
 * client keeps the work and shows the reason, the reset and the way out.
 */
export const USAGE_LIMIT_STOP_DELTA_KEY = 'x_usage_limit';

export interface UsageLimitStop {
  code: string;
  message: string;
  resets_at?: string;
  alternative_model?: string;
}

/** Reads a usage-limit stop frame; anything that is not a known quota code is ignored. */
export function readUsageLimitStop(value: unknown): UsageLimitStop | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const code = typeof record['code'] === 'string' ? record['code'].trim().toLowerCase() : '';
  const message = typeof record['message'] === 'string' ? record['message'].trim() : '';
  if (!classifyManagedQuotaErrorCode(code) || message.length === 0) return null;
  const resetsAt =
    typeof record['resets_at'] === 'string' && !Number.isNaN(Date.parse(record['resets_at']))
      ? new Date(record['resets_at']).toISOString()
      : undefined;
  const alternative =
    typeof record['alternative_model'] === 'string' && record['alternative_model'].trim()
      ? record['alternative_model'].trim()
      : undefined;
  return {
    code,
    message,
    ...(resetsAt ? { resets_at: resetsAt } : {}),
    ...(alternative ? { alternative_model: alternative } : {}),
  };
}

export interface ManagedQuotaResetTimes {
  usageResetAt: string | null;
  sessionResetAt: string | null;
  weeklyResetAt: string | null;
  flagshipWeeklyResetAt: string | null;
}

export function managedQuotaResetAt(
  code: string | null | undefined,
  resets: ManagedQuotaResetTimes,
): string | null {
  switch (code?.trim().toLowerCase()) {
    case 'insufficient_credits':
    case 'monthly_limit_exceeded':
    case 'monthly_credit_limit_reached':
    case MODEL_EXCEEDS_REMAINING_USAGE_CODE:
      return resets.usageResetAt;
    case 'rolling_five_hour_limit_reached':
      return resets.sessionResetAt;
    case 'rolling_weekly_limit_reached':
      return resets.weeklyResetAt;
    case 'flagship_weekly_limit_reached':
      return resets.flagshipWeeklyResetAt;
    default:
      return null;
  }
}

export type BillingPlanParse =
  | { status: 'plan'; plan: BillingPlanTier }
  | { status: 'absent' }
  | { status: 'unrecognized'; raw: string };

/**
 * The one reading of a stored or wire plan key, on every surface. Only the
 * catalog's own keys are plans, plus the keys `renamed-plan-keys.ts` reads: a
 * renamed key as the plan it became, and the removed Basic plan as Free. Nothing
 * else is folded into a plan: retired spellings (`hobby`, `pro_plus`, `max_20x`) were rewritten
 * in every stored row by migration 0442.
 */
export function parseBillingPlanTier(value: unknown): BillingPlanParse {
  if (value === null || value === undefined) return { status: 'absent' };
  if (typeof value !== 'string') return { status: 'unrecognized', raw: String(value) };
  const trimmed = value.trim();
  if (trimmed === '') return { status: 'absent' };
  const lowered = currentPlanKey(trimmed.toLowerCase());
  return isBillingPlanTier(lowered)
    ? { status: 'plan', plan: lowered }
    : { status: 'unrecognized', raw: trimmed };
}

export const BILLING_PLAN_UNRECOGNIZED_CODE = 'billing_plan_unrecognized';

/** What the account holder is told, on every surface, when their plan key is unrecognised. */
export const BILLING_PLAN_UNRECOGNIZED_MESSAGE =
  'Your plan was not recognised. Contact support and we will fix it.';

/**
 * A plan key no catalog entry names. It is never read as Free: a paying
 * customer whose row carries it would lose what they pay for, and it is never
 * read as any paid plan, which could grant what they do not.
 */
export class UnrecognizedBillingPlanError extends Error {
  readonly code = BILLING_PLAN_UNRECOGNIZED_CODE;
  readonly raw: string;

  constructor(raw: string) {
    super(`The plan key "${raw}" is not in the billing catalog.`);
    this.name = 'UnrecognizedBillingPlanError';
    this.raw = raw;
  }
}

export function isUnrecognizedBillingPlanError(
  error: unknown,
): error is UnrecognizedBillingPlanError {
  return (
    error instanceof UnrecognizedBillingPlanError ||
    (typeof error === 'object' &&
      error !== null &&
      (error as { code?: unknown }).code === BILLING_PLAN_UNRECOGNIZED_CODE)
  );
}

/**
 * A plan key from a source the reader trusts: a stored row, the server's own
 * reply, a resolved entitlement. No plan is Free; a key the catalog does not
 * name throws, so the caller refuses loudly instead of guessing.
 */
export function requireBillingPlanTier(value: unknown): BillingPlanTier {
  const parsed = parseBillingPlanTier(value);
  if (parsed.status === 'plan') return parsed.plan;
  if (parsed.status === 'absent') return 'free';
  throw new UnrecognizedBillingPlanError(parsed.raw);
}

/**
 * A plan key from input nothing is granted on, such as a pricing page query
 * or a selector: the catalog's own key, otherwise Free. Never use it to decide
 * what an account may do; use {@link requireBillingPlanTier}.
 */
export function normalizeBillingPlanTier(value: string | null | undefined): BillingPlanTier {
  const parsed = parseBillingPlanTier(value);
  return parsed.status === 'plan' ? parsed.plan : 'free';
}

export function getBillingPlanPricing(plan: string | null | undefined): BillingPlanPricing {
  return BILLING_PLAN_PRICING[normalizeBillingPlanTier(plan)];
}

export function getPlanTrialDays(plan: string | null | undefined): number | null {
  const trialDays = getBillingPlanPricing(plan).trialDays;
  return typeof trialDays === 'number' && Number.isInteger(trialDays) && trialDays > 0
    ? trialDays
    : null;
}

export function isContractPricedPlan(plan: string | null | undefined): boolean {
  return getBillingPlanPricing(plan).contractPriced === true;
}

export function getPlanPriceUsd(
  plan: string | null | undefined,
  interval: BillingInterval = 'monthly',
): number | null {
  const pricing = getBillingPlanPricing(plan);
  const amount = interval === 'yearly' ? pricing.yearlyPriceUsd : pricing.monthlyPriceUsd;
  return typeof amount === 'number' ? amount : null;
}

export function getPlanPriceCents(
  plan: string | null | undefined,
  interval: BillingInterval = 'monthly',
): number | null {
  const usd = getPlanPriceUsd(plan, interval);
  return usd === null ? null : Math.round(usd * 100);
}

export function billingIntervalsForPlan(plan: string | null | undefined): BillingInterval[] {
  return BILLING_INTERVALS.filter((interval) => getPlanPriceUsd(plan, interval) !== null);
}

export function planOffersBillingInterval(
  plan: string | null | undefined,
  interval: BillingInterval,
): boolean {
  return getPlanPriceUsd(plan, interval) !== null;
}

export type PublishedPricePlanTier = Exclude<BillingPlanTier, 'enterprise'>;

export function getPublishedMonthlyPriceUsd(plan: PublishedPricePlanTier): number {
  return BILLING_PLAN_PRICING[plan].monthlyPriceUsd;
}

export function getPublishedPlanPriceUsd(
  plan: PublishedPricePlanTier,
  interval: BillingInterval,
): number | null {
  return interval === 'monthly'
    ? getPublishedMonthlyPriceUsd(plan)
    : getPlanPriceUsd(plan, interval);
}

export function getPublishedMonthlyPriceCents(plan: PublishedPricePlanTier): number {
  return Math.round(getPublishedMonthlyPriceUsd(plan) * 100);
}

export function getPublishedPlanPriceCents(
  plan: PublishedPricePlanTier,
  interval: BillingInterval,
): number | null {
  const usd = getPublishedPlanPriceUsd(plan, interval);
  return usd === null ? null : Math.round(usd * 100);
}

export function getPublishedPlanPricePerMonthUsd(
  plan: PublishedPricePlanTier,
  interval: BillingInterval,
): number | null {
  const cents = getPublishedPlanPriceCents(plan, interval);
  if (cents === null) return null;
  return interval === 'yearly' ? Math.round(cents / 12) / 100 : cents / 100;
}

/**
 * Every published price is a USD base price, net of tax. Stripe Tax adds the
 * tax a jurisdiction requires at checkout, and Stripe Adaptive Pricing or the
 * app store presents the local currency; neither the amount nor the tax is
 * computed here, and no second currency is sold.
 */
export const BILLING_BASE_CURRENCY = 'usd' as const;

export type PriceTaxBehavior = 'inclusive' | 'exclusive';

export const BILLING_BASE_PRICE_TAX_BEHAVIOR: PriceTaxBehavior = 'exclusive';
