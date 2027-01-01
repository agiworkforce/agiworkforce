import { COUNCIL_LIMITS } from '@agiworkforce/cloud-contracts';
import { TICKET_PRIORITY_LABEL, type TicketPriority } from '@agiworkforce/cloud-contracts/support';
import { BILLING_PLAN_CAPABILITY_TIERS } from '@agiworkforce/types';

import {
  COUNCIL_AUTO_FAMILY,
  COUNCIL_FAMILY_LIST_OPTIONS,
  COUNCIL_FAMILY_SLOTS,
} from './council-families';
import {
  SERVICE_AUTOMATIC,
  SERVICE_CHAT_OPTIONS,
  SERVICE_MEDIA_KEYS,
  SERVICE_RESEARCH_SEARCH_OPTIONS,
  SERVICE_SEARCH_DEFAULT,
  SERVICE_SEARCH_KEYS,
  SERVICE_SEARCH_OPTIONS,
  serviceMediaOptions,
  type ServiceChatKey,
} from './platform-service-options';
import { roleHasCapability, type Capability, type StaffRole } from './staff-capabilities';
import { REFUND_POLICY_DEFAULTS } from '@/lib/billing/refund-requests';
import { DEFAULT_RESPONSE_TARGETS } from '@/lib/support/sla/policy';
import {
  STAFF_LIMIT_COUNT_MAX,
  STAFF_LIMIT_DEFINITIONS,
  STAFF_LIMIT_MONEY_MAX,
  TEST_ACCOUNT_OVERRIDE_DAYS_RANGE,
  type StaffLimitKey,
} from './staff-limit-definitions';

/**
 * The governed settings registry (D-2026-12-08-11): every runtime-tunable value the
 * console may change, with its type, bounds, default, who may read and change it and
 * what the audit record calls it. Design: docs/specs/ceo-dashboard/staff-roles.md.
 *
 * A setting resolves in one order: the value an operator stored, then the deployment
 * variable the definition names, then the declared default. A stored value that no
 * longer fits its definition is ignored and the next one stands.
 *
 * Staff limits are listed here from `staff-limit-definitions.ts`, which owns their
 * names and what each measures; their values stay in the `staff_limits` row, which the
 * limit checks read inside the write they guard. Every other setting is stored in
 * `platform_settings` (0472).
 */

export const SETTING_AREAS = [
  'staff_limits',
  'services',
  'routing',
  'ads',
  'privacy',
  'support',
  'billing',
  'council',
  'improvement',
  'admin',
] as const;

export type SettingArea = (typeof SETTING_AREAS)[number];

export const SETTING_AREA_LABEL: Readonly<Record<SettingArea, string>> = {
  staff_limits: 'Staff limits',
  services: 'Services',
  routing: 'Routing',
  ads: 'Ads',
  privacy: 'Privacy and retention',
  support: 'Support',
  billing: 'Billing and refunds',
  council: 'Council',
  improvement: 'Product improvement',
  admin: 'Console',
};

export const SETTING_UNITS = [
  'microusd',
  'count',
  'count_per_day',
  'days',
  'hours',
  'minutes',
  'seconds',
  'ms',
  'chars',
  'ratio',
] as const;

export type SettingUnit = (typeof SETTING_UNITS)[number];

export type SettingValue = number | boolean | string | readonly string[];

/** Where a value is kept: the registry's own table, or the staff limits row. */
export type SettingStore = 'platform_settings' | 'staff_limits';

interface SettingBase {
  /** The deployment variable's name when there is one; the column name for a staff limit. */
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly area: SettingArea;
  readonly unit: SettingUnit | null;
  /** Holding this capability (or being the CEO) lets a person change the setting. */
  readonly manageCapability: Capability;
  /** Holding this lets a person read it without changing it; a manager always reads. Null: managers only. */
  readonly viewCapability: Capability | null;
  /** Every change needs a fresh step-up proof. Kept per setting so one can be loosened by a decision. */
  readonly stepUp: true;
  /** What the audit record and the panel call a change. */
  readonly auditLabel: string;
  readonly store: SettingStore;
  /** The deployment variable read as the bootstrap value, shown beside the stored one. */
  readonly envVar?: string;
  /** What reads the value, or null while nothing does yet (a setting defined ahead of its reader). */
  readonly consumer: string | null;
  /**
   * The phrase the person types, checked by the server, for a change that cannot be
   * undone by changing it back. Null when none is needed.
   */
  readonly confirmPhrase?: (from: SettingValue, to: SettingValue) => string | null;
}

export interface IntegerSetting extends SettingBase {
  readonly type: 'integer';
  readonly min: number;
  readonly max: number;
  /** Null: the store declares it (a column default), which this file does not repeat. */
  readonly default: number | null;
}

export interface DecimalSetting extends SettingBase {
  readonly type: 'decimal';
  readonly min: number;
  readonly max: number;
  /** The most digits after the point; a value with more is refused, never rounded. */
  readonly places: number;
  readonly default: number;
}

export interface BooleanSetting extends SettingBase {
  readonly type: 'boolean';
  readonly default: boolean;
}

export interface EnumSetting extends SettingBase {
  readonly type: 'enum';
  readonly options: readonly string[];
  readonly default: string;
}

export interface StringListSetting extends SettingBase {
  readonly type: 'string_list';
  readonly maxItems: number;
  /** Each entry is 1 to this many characters of `[A-Za-z0-9_.:-]`. */
  readonly maxItemLength: number;
  /** The only entries accepted, for a list that names things the platform already defines. */
  readonly itemOptions?: readonly string[];
  readonly default: readonly string[];
}

export type SettingDefinition =
  IntegerSetting | DecimalSetting | BooleanSetting | EnumSetting | StringListSetting;

/** The audit record keeps 256 characters of an entry; a stored list must fit inside it. */
export const SETTING_AUDIT_ENTRY_LIMIT = 240;

/** A key must survive the audit record's scrubber, which hides any run of 40 or more name characters. */
export const SETTING_KEY_MAX_LENGTH = 38;

const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]{1,37}$/;
const LIST_ITEM_PATTERN = /^[A-Za-z0-9_.:-]+$/;

const STAFF_LIMIT_ROLE_VIEW: Readonly<Record<StaffRole, Capability | null>> = {
  support: null,
  finance: 'plans.read',
  operations: null,
  engineering: 'test_account.manage',
  analyst: null,
};

interface StaffLimitText {
  readonly label: string;
  readonly description: string;
}

const STAFF_LIMIT_TEXT = {
  support_grant_max_microusd: {
    label: 'Support: largest credit grant',
    description: 'The most Support may grant to one account in one action.',
  },
  support_money_total_microusd_per_day: {
    label: 'Support: daily total granted',
    description: 'The most one Support member can grant in a UTC day.',
  },
  support_usage_resets_per_day: {
    label: 'Support: usage resets a day',
    description: 'Usage resets one Support member can do in a UTC day.',
  },
  finance_grant_max_microusd: {
    label: 'Finance: largest credit grant',
    description: 'The most Finance may grant to one account in one action.',
  },
  finance_refund_max_microusd: {
    label: 'Finance: largest refund',
    description: 'The most Finance may refund in one action.',
  },
  finance_money_total_microusd_per_day: {
    label: 'Finance: daily total paid out',
    description: 'The most one Finance member can grant and refund in a UTC day.',
  },
  finance_plan_changes_per_day: {
    label: 'Finance: plan changes a day',
    description:
      'Plan, upgrade-access and promotion changes one Finance member can make in a UTC day.',
  },
  test_account_override_days: {
    label: 'Test accounts: plan override length',
    description:
      'How long a plan override on a test account lasts. Existing overrides keep their end.',
  },
} as const satisfies Record<StaffLimitKey, StaffLimitText>;

function staffLimitSetting(key: StaffLimitKey): IntegerSetting {
  const definition = STAFF_LIMIT_DEFINITIONS.find((entry) => entry.key === key);
  if (!definition) throw new Error(`${key} is not a staff limit.`);
  const { measure } = definition;
  const text = STAFF_LIMIT_TEXT[key];
  const range =
    measure === 'days_per_override'
      ? TEST_ACCOUNT_OVERRIDE_DAYS_RANGE
      : {
          min: 0,
          max: measure === 'count_per_day' ? STAFF_LIMIT_COUNT_MAX : STAFF_LIMIT_MONEY_MAX,
        };
  return {
    key,
    label: text.label,
    description: text.description,
    area: 'staff_limits',
    unit:
      measure === 'days_per_override'
        ? 'days'
        : measure === 'count_per_day'
          ? 'count_per_day'
          : 'microusd',
    type: 'integer',
    ...range,
    default: null,
    // A role's limits bound what that role can do, so only the CEO changes them; the
    // role they bound may read its own.
    manageCapability: 'staff.grant_roles',
    viewCapability: STAFF_LIMIT_ROLE_VIEW[definition.role],
    stepUp: true,
    auditLabel: 'staff limit changed',
    store: 'staff_limits',
    consumer: 'The limit checks on credit grants, refunds, usage resets and plan changes',
  };
}

const ADS_REASON =
  'Defined ahead of the ads work, which reads it through readSetting; nothing reads it until that lands.';

function adsSetting<const K extends string>(
  key: K,
  label: string,
  description: string,
  range: { min: number; max: number; default: number },
  unit: SettingUnit,
): IntegerSetting & { readonly key: K } {
  return {
    key,
    label,
    description: `${description} ${ADS_REASON}`,
    area: 'ads',
    unit,
    type: 'integer',
    ...range,
    manageCapability: 'ads.manage',
    viewCapability: null,
    stepUp: true,
    auditLabel: 'ads setting changed',
    store: 'platform_settings',
    consumer: null,
  };
}

/**
 * Where the health gate's numbers are read. A route that trails the compiled one by
 * more than these may not widen past its cohort; only the CEO applies a route, so
 * only the CEO moves the gate that stops that.
 */
const ROUTING_GATE_CONSUMER =
  'The route health gate in the routing control (route-override-admin.ts)';

function gateSetting<const K extends string>(
  key: K,
  label: string,
  description: string,
  range: { min: number; max: number; default: number },
  unit: SettingUnit,
): DecimalSetting & { readonly key: K } {
  return {
    key,
    label,
    description,
    area: 'routing',
    unit,
    type: 'decimal',
    places: 3,
    ...range,
    manageCapability: 'model_routing.apply',
    viewCapability: 'health.read',
    stepUp: true,
    auditLabel: 'route health gate changed',
    store: 'platform_settings',
    consumer: ROUTING_GATE_CONSUMER,
  };
}

const SUPPORT_HOURS_CONSUMER =
  'The support case response commitment and due times (lib/support/sla)';

function supportHoursSetting<const K extends string>(
  key: K,
  label: string,
  description: string,
  range: { min: number; max: number; default: number },
  unit: SettingUnit | null,
): IntegerSetting & { readonly key: K } {
  return {
    key,
    label,
    description,
    area: 'support',
    unit,
    type: 'integer',
    ...range,
    manageCapability: 'settings.manage_platform',
    viewCapability: 'tickets.manage',
    stepUp: true,
    auditLabel: 'support hours changed',
    store: 'platform_settings',
    consumer: SUPPORT_HOURS_CONSUMER,
  };
}

/**
 * Defaults are the SLA policy's own (DEFAULT_RESPONSE_TARGETS), which keep the
 * published response targets at /sla, so the declared default and the engine's
 * fallback cannot drift.
 */

const BUSINESS_TIME_NOTE =
  'Hours count the whole business day unless you narrow it with open and close minutes. 24 to 48 then means one to two business days.';

function supportResponseSettings<const P extends TicketPriority>(priority: P) {
  const label = TICKET_PRIORITY_LABEL[priority];
  const defaults = DEFAULT_RESPONSE_TARGETS[priority];
  // withCategoryFloor in lib/support/handoff/priority.ts puts every accessibility case here.
  const accessibility =
    priority === 'urgent'
      ? ' Accessibility barrier reports always take this target, because /accessibility promises a reported barrier is treated as a top priority.'
      : '';
  return [
    supportHoursSetting(
      `support_response_min_hours_${priority}`,
      `${label}: reply promised from`,
      `The start of the reply window promised to a customer whose case is ${priority} priority, in business hours after the case opens.${accessibility} ${BUSINESS_TIME_NOTE}`,
      { min: 1, max: 720, default: defaults.minHours },
      'hours',
    ),
    supportHoursSetting(
      `support_response_max_hours_${priority}`,
      `${label}: reply due within`,
      `When a reply to a ${priority} priority case is due, in business hours after the case opens or the customer last wrote. A case past it shows as overdue.${accessibility} ${BUSINESS_TIME_NOTE}`,
      { min: 1, max: 720, default: defaults.maxHours },
      'hours',
    ),
  ] as const;
}

/** Every IANA zone this runtime knows, UTC first, so the setting can name the support team's zone. */
const SUPPORT_TIME_ZONES: readonly string[] = [
  ...new Set(['UTC', ...Intl.supportedValuesOf('timeZone')]),
];

const REFUND_POLICY_PUBLISHED =
  'Changing it changes the published refund policy at /refund-policy, which states this value and is dated the day of the change.';
export const REFUND_POLICY_CONFIRM_PHRASE = 'change the refund policy';

function refundSetting<const K extends string>(
  key: K,
  label: string,
  description: string,
  range: { min: number; max: number; default: number },
  unit: SettingUnit,
  auditLabel: string,
): IntegerSetting & { readonly key: K } {
  return {
    key,
    label,
    description: `${description} ${REFUND_POLICY_PUBLISHED}`,
    area: 'billing',
    unit,
    type: 'integer',
    ...range,
    manageCapability: 'settings.manage_platform',
    viewCapability: 'billing.refund_read',
    stepUp: true,
    auditLabel,
    store: 'platform_settings',
    consumer: 'Refund assessment (billing-refund-service.ts) and the refund policy page',
    // Any change, either way, changes a published policy, so the CEO types that consequence.
    confirmPhrase: () => REFUND_POLICY_CONFIRM_PHRASE,
  };
}

const COUNCIL_CONSUMER = 'Every new council, before it starts (lib/council/settings.ts)';

const COUNCIL_SETTING = {
  area: 'council',
  manageCapability: 'settings.manage_platform',
  viewCapability: 'health.read',
  stepUp: true,
  auditLabel: 'council setting changed',
  store: 'platform_settings',
  consumer: COUNCIL_CONSUMER,
} as const;

const COUNCIL_FAMILY_OPTIONS: readonly string[] = [COUNCIL_AUTO_FAMILY, ...COUNCIL_FAMILY_SLOTS];

const COUNCIL_FAMILY_ENTRY_NOTE =
  'Each entry is provider:family. Leave empty to let the council choose, one family per maker.';

function councilNumber<const K extends string>(
  key: K,
  label: string,
  description: string,
  range: { min: number; max: number; default: number },
  unit: SettingUnit,
): IntegerSetting & { readonly key: K } {
  return { ...COUNCIL_SETTING, key, label, description, unit, type: 'integer', ...range };
}

function councilFamily<const K extends string>(
  key: K,
  label: string,
  description: string,
): EnumSetting & { readonly key: K } {
  return {
    ...COUNCIL_SETTING,
    key,
    label,
    description: `${description} ${COUNCIL_AUTO_FAMILY} lets the council choose.`,
    unit: null,
    type: 'enum',
    options: COUNCIL_FAMILY_OPTIONS,
    default: COUNCIL_AUTO_FAMILY,
  };
}

function councilFamilies<const K extends string>(
  key: K,
  label: string,
  description: string,
  maxItems: number,
): StringListSetting & { readonly key: K } {
  return {
    ...COUNCIL_SETTING,
    key,
    label,
    description: `${description} ${COUNCIL_FAMILY_ENTRY_NOTE}`,
    unit: null,
    type: 'string_list',
    maxItems,
    maxItemLength: 40,
    itemOptions: COUNCIL_FAMILY_LIST_OPTIONS,
    default: [],
  };
}

const SERVICE_SETTING = {
  area: 'services',
  unit: null,
  type: 'enum',
  manageCapability: 'model_routing.apply',
  viewCapability: 'model_routing.read',
  stepUp: true,
  auditLabel: 'service changed',
  store: 'platform_settings',
} as const;

function chatService<const K extends ServiceChatKey>(
  key: K,
  label: string,
  description: string,
): EnumSetting & { readonly key: K } {
  return {
    ...SERVICE_SETTING,
    key,
    label,
    description,
    options: SERVICE_CHAT_OPTIONS,
    default: SERVICE_AUTOMATIC,
    consumer: 'Auto on the paid plans, before each answer (lib/server/platform-services.ts)',
  };
}

export const SUPPORT_ANONYMOUS_MODEL_SHARE_KEY = 'support_anonymous_model_share_percent';
export const SUPPORT_SECOND_TRY_KEY = 'support_assistant_second_try';
export const SUPPORT_SIGNED_OUT_RETENTION_KEY = 'AGI_SUPPORT_HANDOFF_RETENTION_DAYS';
export const SUPPORT_SIGNED_OUT_CASE_RETENTION_KEY = 'support_signed_out_case_retention_days';

export const PRODUCT_ANALYTICS_RETENTION_KEY = 'AGI_PRODUCT_ANALYTICS_RETENTION_DAYS';
export const STAFF_IDENTITY_CACHE_KEY = 'staff_identity_cache_seconds';
export const TEST_ACCOUNT_LIST_LIMIT_KEY = 'test_account_list_limit';
export const STAFF_ROLES_LIST_LIMIT_KEY = 'staff_roles_list_limit';

export const IMPROVEMENT_AUTONOMY_KEY = 'improvement_autonomy';
export const IMPROVEMENT_AUTO_MERGE_KEY = 'improvement_auto_merge_risk';
export const IMPROVEMENT_AUTO_DEPLOY_KEY = 'improvement_auto_deploy_risk';
export const IMPROVEMENT_LINK_CONFIDENCE_KEY = 'improvement_link_confidence';
export const IMPROVEMENT_TASK_BUDGET_KEY = 'improvement_task_microusd';
export const IMPROVEMENT_TASK_ATTEMPTS_KEY = 'improvement_task_attempts';
export const IMPROVEMENT_OPEN_TASKS_KEY = 'improvement_open_tasks';
export const IMPROVEMENT_MONITOR_HOURS_KEY = 'improvement_monitor_hours';
export const IMPROVEMENT_NOTIFY_REPORTERS_KEY = 'improvement_notify_reporters';

type ImprovementSettingText = Pick<SettingBase, 'key' | 'label' | 'description' | 'consumer'>;

/** Every improvement setting is the CEO's to change; Engineering reads them to know its limits. */
const IMPROVEMENT_SETTING = {
  area: 'improvement',
  manageCapability: 'improvement.configure',
  viewCapability: 'improvement.engineer',
  stepUp: true,
  store: 'platform_settings',
} as const;

const STORED_SETTINGS = [
  {
    ...SERVICE_SETTING,
    key: SERVICE_SEARCH_KEYS.chat,
    label: 'Web search in chat',
    description: 'How a search is bought when a chat needs the web.',
    options: SERVICE_SEARCH_OPTIONS,
    default: SERVICE_SEARCH_DEFAULT,
    consumer: 'The web search tool of a chat turn (lib/web-search)',
  } as const satisfies EnumSetting,
  {
    ...SERVICE_SETTING,
    key: SERVICE_SEARCH_KEYS.research,
    label: 'Web search in Deep Research',
    description: 'How the searches of a research run are bought.',
    options: SERVICE_RESEARCH_SEARCH_OPTIONS,
    default: SERVICE_SEARCH_DEFAULT,
    consumer: 'The web search tool of a research run (lib/web-search)',
  } as const satisfies EnumSetting,
  chatService(
    'service_chat_everyday',
    'Everyday answers',
    'The model Auto tries first for normal questions and writing.',
  ),
  chatService(
    'service_chat_hard',
    'Hard questions',
    'The model Auto tries first when a question needs reasoning.',
  ),
  chatService('service_chat_coding', 'Coding', 'The model Auto tries first for code.'),
  chatService(
    'service_chat_agents',
    'Tasks with many steps',
    'The model Auto tries first for work it does step by step.',
  ),
  chatService(
    'service_chat_files',
    'Pictures and long files',
    'The model Auto tries first to read a picture or a long file.',
  ),
  chatService(
    'service_chat_research',
    'Research answers',
    'The model Auto tries first when an answer is built from the web.',
  ),
  {
    ...SERVICE_SETTING,
    key: SERVICE_MEDIA_KEYS.image,
    label: 'Making pictures',
    description: 'The model used when a person has not chosen one.',
    options: serviceMediaOptions('image'),
    default: SERVICE_AUTOMATIC,
    consumer: 'Picture requests without a chosen model (api/media/image)',
  } as const satisfies EnumSetting,
  {
    ...SERVICE_SETTING,
    key: SERVICE_MEDIA_KEYS.video,
    label: 'Making videos',
    description: 'The model used when a person has not chosen one.',
    options: serviceMediaOptions('video'),
    default: SERVICE_AUTOMATIC,
    consumer: 'Video requests without a chosen model (api/media/video)',
  } as const satisfies EnumSetting,
  {
    ...SERVICE_SETTING,
    key: SERVICE_MEDIA_KEYS.transcription,
    label: 'Speech to text',
    description: 'The model that writes down what a person says.',
    options: serviceMediaOptions('transcription'),
    default: SERVICE_AUTOMATIC,
    consumer: 'Dictation and voice notes (api/llm/v1/audio/transcriptions)',
  } as const satisfies EnumSetting,
  gateSetting(
    'route_health_max_success_rate_drop',
    'Route health gate: success rate drop',
    'How far, as a fraction of requests, a route may trail the compiled route on successful requests before it may not widen past its cohort (0.02 is two points).',
    { min: 0, max: 0.2, default: 0.02 },
    'ratio',
  ),
  gateSetting(
    'route_health_max_error_rate_rise',
    'Route health gate: error rate rise',
    'How far, as a fraction of requests, a route may exceed the compiled route on server errors and on timeouts before it may not widen past its cohort.',
    { min: 0, max: 0.2, default: 0.02 },
    'ratio',
  ),
  gateSetting(
    'route_health_max_ttft_p95_ratio',
    'Route health gate: first token time',
    'How many times the compiled route’s slowest first token times a route may take before it may not widen past its cohort (1.25 is a quarter slower).',
    { min: 1, max: 3, default: 1.25 },
    'ratio',
  ),
  {
    key: PRODUCT_ANALYTICS_RETENTION_KEY,
    label: 'Product analytics retention',
    description:
      'Days raw analytics events are kept. Daily totals stay. Shortening deletes events for good, so it asks for a typed phrase.',
    area: 'privacy',
    unit: 'days',
    type: 'integer',
    min: 1,
    max: 3650,
    default: 180,
    manageCapability: 'settings.manage_platform',
    viewCapability: null,
    stepUp: true,
    auditLabel: 'analytics retention changed',
    store: 'platform_settings',
    envVar: PRODUCT_ANALYTICS_RETENTION_KEY,
    consumer: 'The nightly product metrics roll-up (cron roll-up-product-metrics)',
    confirmPhrase: (from, to) =>
      typeof from === 'number' && typeof to === 'number' && to < from
        ? 'delete older analytics'
        : null,
  } as const satisfies IntegerSetting,
  {
    key: STAFF_IDENTITY_CACHE_KEY,
    label: 'Staff access check cache',
    description:
      "Seconds a staff member's verified email and two-factor state are reused before checking again. Revoking a role works at once. You can only shorten this.",
    area: 'admin',
    unit: 'seconds',
    type: 'integer',
    min: 0,
    max: 60,
    default: 60,
    manageCapability: 'staff.grant_roles',
    viewCapability: null,
    stepUp: true,
    auditLabel: 'staff access cache changed',
    store: 'platform_settings',
    consumer: 'The staff access check (staff-access.ts)',
  } as const satisfies IntegerSetting,
  {
    key: TEST_ACCOUNT_LIST_LIMIT_KEY,
    label: 'Test accounts listed',
    description: 'How many test accounts the console lists at most, newest first.',
    area: 'admin',
    unit: 'count',
    type: 'integer',
    min: 25,
    max: 500,
    default: 200,
    manageCapability: 'test_account.manage',
    viewCapability: null,
    stepUp: true,
    auditLabel: 'test account list size changed',
    store: 'platform_settings',
    consumer: 'The test account list (test-accounts-admin.ts)',
  } as const satisfies IntegerSetting,
  {
    key: STAFF_ROLES_LIST_LIMIT_KEY,
    label: 'Staff roles listed',
    description: 'The most role grants shown in the staff access panel.',
    area: 'admin',
    unit: 'count',
    type: 'integer',
    min: 25,
    max: 500,
    default: 200,
    manageCapability: 'staff.grant_roles',
    viewCapability: null,
    stepUp: true,
    auditLabel: 'staff role list size changed',
    store: 'platform_settings',
    consumer: 'The staff access panel list (staff-roles-admin.ts)',
  } as const satisfies IntegerSetting,
  adsSetting(
    'ADS_MAX_PER_DAY',
    'Ads per person per day',
    'The most ads one person may be shown in any rolling 24 hours. Zero shows none.',
    { min: 0, max: 50, default: 3 },
    'count',
  ),
  adsSetting(
    'ADS_MAX_PER_CONVERSATION',
    'Ads per conversation',
    'The most ads one conversation may carry. Zero shows none.',
    { min: 0, max: 20, default: 2 },
    'count',
  ),
  adsSetting(
    'ADS_MIN_ANSWERS_BETWEEN',
    'Answers between ads',
    'How many answers must follow an ad in a conversation before the next one.',
    { min: 0, max: 200, default: 5 },
    'count',
  ),
  adsSetting(
    'ADS_CLASSIFIER_INPUT_CHARS',
    'Ad topic check: characters read',
    'The characters of the question and of the answer the topic check reads.',
    { min: 200, max: 8000, default: 3000 },
    'chars',
  ),
  adsSetting(
    'ADS_CLASSIFIER_MAX_PER_USER_PER_DAY',
    'Ad topic checks per person per day',
    'The topic checks, one model call each, one person may cause in any rolling 24 hours. Zero stops the check for everyone.',
    { min: 0, max: 500, default: 25 },
    'count',
  ),
  adsSetting(
    'ADS_CLASSIFIER_MAX_PER_DAY',
    'Ad topic checks per day, all people',
    'The topic checks the whole platform may start in any rolling 24 hours. Zero stops them all.',
    { min: 0, max: 1_000_000, default: 10_000 },
    'count',
  ),
  {
    key: 'support_time_zone',
    label: 'Support time zone',
    description: "The support team's time zone for business days, hours and holidays.",
    area: 'support',
    unit: null,
    type: 'enum',
    options: SUPPORT_TIME_ZONES,
    default: 'America/Chicago',
    manageCapability: 'settings.manage_platform',
    viewCapability: 'tickets.manage',
    stepUp: true,
    auditLabel: 'support hours changed',
    store: 'platform_settings',
    consumer: SUPPORT_HOURS_CONSUMER,
  } as const satisfies EnumSetting,
  {
    key: 'support_business_days',
    label: 'Support business days',
    description: "The support team's working days: sun, mon, tue, wed, thu, fri, sat.",
    area: 'support',
    unit: null,
    type: 'string_list',
    maxItems: 7,
    maxItemLength: 3,
    default: ['mon', 'tue', 'wed', 'thu', 'fri'],
    manageCapability: 'settings.manage_platform',
    viewCapability: 'tickets.manage',
    stepUp: true,
    auditLabel: 'support hours changed',
    store: 'platform_settings',
    consumer: SUPPORT_HOURS_CONSUMER,
  } as const satisfies StringListSetting,
  supportHoursSetting(
    'support_business_open_minute',
    'Support day opens',
    'Minutes after local midnight the working window opens.',
    { min: 0, max: 1439, default: 0 },
    null,
  ),
  supportHoursSetting(
    'support_business_close_minute',
    'Support day closes',
    'Minutes after local midnight the working window closes; 1440 is midnight.',
    { min: 1, max: 1440, default: 1440 },
    null,
  ),
  {
    key: 'support_holidays',
    label: 'Support holidays',
    description:
      "Days off for the support team, as YYYY-MM-DD. They don't count toward reply deadlines.",
    area: 'support',
    unit: null,
    type: 'string_list',
    maxItems: 100,
    maxItemLength: 10,
    default: [],
    manageCapability: 'settings.manage_platform',
    viewCapability: 'tickets.manage',
    stepUp: true,
    auditLabel: 'support hours changed',
    store: 'platform_settings',
    consumer: SUPPORT_HOURS_CONSUMER,
  } as const satisfies StringListSetting,
  ...supportResponseSettings('urgent'),
  ...supportResponseSettings('high'),
  ...supportResponseSettings('normal'),
  ...supportResponseSettings('low'),
  {
    key: SUPPORT_SIGNED_OUT_RETENTION_KEY,
    label: 'Signed-out support chats kept',
    description:
      'Days a signed-out support conversation without a case is kept after its last message. Shortening deletes conversations for good, so it asks for a typed phrase.',
    area: 'privacy',
    unit: 'days',
    type: 'integer',
    min: 1,
    max: 3650,
    default: 90,
    manageCapability: 'settings.manage_platform',
    viewCapability: null,
    stepUp: true,
    auditLabel: 'support chat retention changed',
    store: 'platform_settings',
    envVar: SUPPORT_SIGNED_OUT_RETENTION_KEY,
    consumer: 'The support retention sweep (cron expire-support-handoffs)',
    confirmPhrase: (from, to) =>
      typeof from === 'number' && typeof to === 'number' && to < from
        ? 'delete older support chats'
        : null,
  } as const satisfies IntegerSetting,
  {
    key: SUPPORT_SIGNED_OUT_CASE_RETENTION_KEY,
    label: 'Closed signed-out cases kept',
    description:
      'Days a signed-out support case is kept after it closes. Shortening deletes cases for good, so it asks for a typed phrase.',
    area: 'privacy',
    unit: 'days',
    type: 'integer',
    min: 30,
    max: 3650,
    default: 365,
    manageCapability: 'settings.manage_platform',
    viewCapability: 'tickets.manage',
    stepUp: true,
    auditLabel: 'support case retention changed',
    store: 'platform_settings',
    consumer: 'The support retention sweep (cron expire-support-handoffs)',
    confirmPhrase: (from, to) =>
      typeof from === 'number' && typeof to === 'number' && to < from
        ? 'delete older support cases'
        : null,
  } as const satisfies IntegerSetting,
  {
    key: SUPPORT_ANONYMOUS_MODEL_SHARE_KEY,
    label: 'Signed-out share of support answers',
    description:
      'The share of the daily support-assistant limit signed-out visitors can use, in percent. Zero turns it off for them.',
    area: 'support',
    unit: null,
    type: 'integer',
    min: 0,
    max: 100,
    default: 30,
    manageCapability: 'settings.manage_platform',
    viewCapability: 'tickets.manage',
    stepUp: true,
    auditLabel: 'support assistant share changed',
    store: 'platform_settings',
    consumer: 'The support model-call gate (lib/support/conversation/model-call-gate.ts)',
  } as const satisfies IntegerSetting,
  {
    key: SUPPORT_SECOND_TRY_KEY,
    label: 'Second try by the support assistant',
    description:
      'What the support assistant does when its first try fails. off: offers a person. route: tries the same model through another route. route_and_model: also tries a stronger model. Each try is a paid call.',
    area: 'support',
    unit: null,
    type: 'enum',
    options: ['off', 'route', 'route_and_model'],
    default: 'route_and_model',
    manageCapability: 'settings.manage_platform',
    viewCapability: 'tickets.manage',
    stepUp: true,
    auditLabel: 'support assistant second try changed',
    store: 'platform_settings',
    consumer: 'The support model call (lib/support/agent/answer/model-route.ts)',
  } as const satisfies EnumSetting,
  refundSetting(
    'REFUND_UNUSED_WINDOW_DAYS',
    'Refund window for unused purchases',
    'How many days after a payment an unused plan or top-up is refunded automatically. Zero turns automatic discretionary refunds off. The 14-day EU, EEA and UK withdrawal right is law and is not changed by this.',
    { min: 0, max: 30, default: REFUND_POLICY_DEFAULTS.unusedWindowDays },
    'days',
    'refund window changed',
  ),
  refundSetting(
    'REFUND_DISCRETIONARY_PER_ACCOUNT',
    'Discretionary refunds per account',
    'How many unused-purchase refunds one account may receive automatically over its lifetime; later ones go to Finance for review. Statutory withdrawals and billing errors are not counted.',
    { min: 0, max: 10, default: REFUND_POLICY_DEFAULTS.discretionaryPerAccount },
    'count',
    'discretionary refund count changed',
  ),
  refundSetting(
    'REFUND_AUTO_CEILING_MICROUSD',
    'Automatic refund ceiling',
    'A refund above this amount waits for Finance review instead of settling automatically. Zero means no ceiling, which is today’s behaviour. When set, a refund in a currency other than USD always goes to review.',
    { min: 0, max: 1_000_000_000, default: REFUND_POLICY_DEFAULTS.autoCeilingMicrousd },
    'microusd',
    'automatic refund ceiling changed',
  ),
  {
    ...COUNCIL_SETTING,
    key: 'council_plans',
    label: 'Plans with Council',
    description:
      'Paid plans that can start a council. Leave empty to stop new councils on every plan.',
    unit: null,
    type: 'string_list',
    maxItems: BILLING_PLAN_CAPABILITY_TIERS.council.length,
    maxItemLength: 20,
    itemOptions: BILLING_PLAN_CAPABILITY_TIERS.council,
    default: BILLING_PLAN_CAPABILITY_TIERS.council,
  } as const satisfies StringListSetting,
  councilFamily(
    'council_architect_family',
    'Council architect',
    'The model family that plans a default council.',
  ),
  councilFamily(
    'council_adjudicator_family',
    'Council adjudicator',
    'The model family that weighs the answers of a default council and writes the final one.',
  ),
  councilFamilies(
    'council_responder_families',
    'Council responders',
    'The model families that answer on their own in a default council.',
    COUNCIL_LIMITS.maxResponders,
  ),
  councilFamilies(
    'council_reviewer_families',
    'Council reviewers',
    'The model families that criticise the answers of a default council.',
    COUNCIL_LIMITS.maxReviewers,
  ),
  councilNumber(
    'council_default_responders',
    'Council: responders by default',
    'How many models answer on their own in a default council.',
    { min: COUNCIL_LIMITS.minResponders, max: COUNCIL_LIMITS.maxResponders, default: 3 },
    'count',
  ),
  councilNumber(
    'council_default_reviewers',
    'Council: reviewers by default',
    'How many models criticise the answers in a default council.',
    { min: 1, max: COUNCIL_LIMITS.maxReviewers, default: 2 },
    'count',
  ),
  councilNumber(
    'council_default_review_rounds',
    'Council: revision rounds by default',
    'How many times answers with a major objection may be revised in a default council. Zero goes from the review straight to the decision.',
    { min: 0, max: COUNCIL_LIMITS.maxReviewRounds, default: 1 },
    'count',
  ),
  councilNumber(
    'council_max_agents',
    'Council: most agents',
    'The most agents one council may have, the ones added while it works included.',
    { min: 4, max: COUNCIL_LIMITS.maxAgents, default: 16 },
    'count',
  ),
  councilNumber(
    'council_max_review_rounds',
    'Council: most revision rounds',
    'The most revision rounds a person may ask for in a council they set up.',
    { min: 0, max: COUNCIL_LIMITS.maxReviewRounds, default: 3 },
    'count',
  ),
  councilNumber(
    'council_max_parallel',
    'Council: agents at once',
    'How many agents of one council may work at the same time.',
    { min: 1, max: COUNCIL_LIMITS.maxParallel, default: 4 },
    'count',
  ),
  councilNumber(
    'council_max_minutes',
    'Council: longest run',
    'How long one council may work before it decides with what it has.',
    { min: COUNCIL_LIMITS.minMinutes, max: COUNCIL_LIMITS.maxMinutes, default: 120 },
    'minutes',
  ),
  councilNumber(
    'council_call_timeout_seconds',
    'Council: longest model call',
    'How long one model call in a council may take before it counts as failed.',
    { min: 60, max: 600, default: 420 },
    'seconds',
  ),
  councilNumber(
    'council_call_attempts',
    'Council: tries per model call',
    'How many times one model call in a council is tried before its agent counts as lost.',
    { min: 1, max: 4, default: 3 },
    'count',
  ),
  councilNumber(
    'council_run_ceiling_microusd',
    'Council: most one council may use',
    'The most one council may use of the plan or credits that pay for it, whatever limit the person sets. Lowering it applies to councils started after the change.',
    { min: 100_000, max: 200_000_000, default: 20_000_000 },
    'microusd',
  ),
  councilNumber(
    'council_reuse_minutes',
    'Council: reuse of an identical plan',
    'How long a finished plan may be used again when the same person asks exactly the same thing. Zero never reuses one.',
    { min: 0, max: 1440, default: 60 },
    'minutes',
  ),
  {
    ...COUNCIL_SETTING,
    key: 'council_replace_adjudicator',
    label: 'Council: replace a failing adjudicator',
    description:
      'Lets another model write the final decision when the chosen one keeps failing. Off ends the council without one.',
    unit: null,
    type: 'boolean',
    default: true,
  } as const satisfies BooleanSetting,
  {
    ...IMPROVEMENT_SETTING,
    key: IMPROVEMENT_AUTONOMY_KEY,
    label: 'How far agents go on their own',
    description:
      'What happens to a new problem by itself. triage: sort and group reports. investigate: also find the cause. fix: also open a pull request.',
    unit: null,
    type: 'enum',
    options: ['triage', 'investigate', 'fix'],
    default: 'triage',
    auditLabel: 'agent autonomy changed',
    consumer: 'The improvement engine’s task planner (lib/improvement/tasks)',
  } as const satisfies EnumSetting & ImprovementSettingText,
  {
    ...IMPROVEMENT_SETTING,
    key: IMPROVEMENT_AUTO_MERGE_KEY,
    label: 'Highest risk merged without approval',
    description:
      'The riskiest change that can merge without approval once every check passes. none: a person approves every merge. High-risk changes always need the CEO.',
    unit: null,
    type: 'enum',
    options: ['none', 'low', 'medium'],
    default: 'none',
    auditLabel: 'automatic merge limit changed',
    consumer: 'The improvement engine’s merge policy (lib/improvement/delivery)',
  } as const satisfies EnumSetting & ImprovementSettingText,
  {
    ...IMPROVEMENT_SETTING,
    key: IMPROVEMENT_AUTO_DEPLOY_KEY,
    label: 'Highest risk deployed without approval',
    description:
      'The riskiest change that can go live without approval. none: the CEO approves every deployment. Needs a runner with a deploy command.',
    unit: null,
    type: 'enum',
    options: ['none', 'low'],
    default: 'none',
    auditLabel: 'automatic deploy limit changed',
    consumer: 'The improvement engine’s deployment policy (lib/improvement/delivery)',
  } as const satisfies EnumSetting & ImprovementSettingText,
  {
    ...IMPROVEMENT_SETTING,
    key: IMPROVEMENT_LINK_CONFIDENCE_KEY,
    label: 'Certainty needed to group reports',
    description:
      'How sure the analyst must be, from 0 to 1, before a report joins an existing problem. Below it, the report starts its own.',
    unit: 'ratio',
    type: 'decimal',
    min: 0.5,
    max: 0.99,
    places: 2,
    default: 0.8,
    auditLabel: 'report grouping threshold changed',
    consumer: 'The feedback analyst (lib/improvement/intake)',
  } as const satisfies DecimalSetting & ImprovementSettingText,
  {
    ...IMPROVEMENT_SETTING,
    key: IMPROVEMENT_TASK_BUDGET_KEY,
    label: 'Most one engineering task may spend',
    description: 'The model spend at which a task stops. What it learned is kept.',
    unit: 'microusd',
    type: 'integer',
    min: 100_000,
    max: 50_000_000,
    default: 5_000_000,
    auditLabel: 'task budget changed',
    consumer: 'The improvement engine’s task queue (lib/improvement/tasks)',
  } as const satisfies IntegerSetting & ImprovementSettingText,
  {
    ...IMPROVEMENT_SETTING,
    key: IMPROVEMENT_TASK_ATTEMPTS_KEY,
    label: 'Attempts at one problem',
    description: 'How often agents try the same work on a problem before it waits for a person.',
    unit: 'count',
    type: 'integer',
    min: 1,
    max: 5,
    default: 2,
    auditLabel: 'task attempts changed',
    consumer: 'The improvement engine’s task queue (lib/improvement/tasks)',
  } as const satisfies IntegerSetting & ImprovementSettingText,
  {
    ...IMPROVEMENT_SETTING,
    key: IMPROVEMENT_OPEN_TASKS_KEY,
    label: 'Engineering tasks at once',
    description: 'Tasks all runners can work on at the same time.',
    unit: 'count',
    type: 'integer',
    min: 1,
    max: 10,
    default: 2,
    auditLabel: 'parallel task limit changed',
    consumer: 'The improvement engine’s task queue (lib/improvement/tasks)',
  } as const satisfies IntegerSetting & ImprovementSettingText,
  {
    ...IMPROVEMENT_SETTING,
    key: IMPROVEMENT_MONITOR_HOURS_KEY,
    label: 'Watch time after a release',
    description: 'Hours a released fix is watched before the problem counts as resolved.',
    unit: 'hours',
    type: 'integer',
    min: 1,
    max: 336,
    default: 72,
    auditLabel: 'watch time changed',
    consumer: 'The improvement engine’s release watch (lib/improvement/delivery)',
  } as const satisfies IntegerSetting & ImprovementSettingText,
  {
    ...IMPROVEMENT_SETTING,
    key: IMPROVEMENT_NOTIFY_REPORTERS_KEY,
    label: 'Tell people when their problem is fixed',
    description:
      'Tells people who reported a problem when the fix is live. When off, only support sees it.',
    unit: null,
    type: 'boolean',
    default: false,
    auditLabel: 'reporter notices changed',
    consumer: 'The improvement engine’s reporter notices (lib/improvement/notices)',
  } as const satisfies BooleanSetting & ImprovementSettingText,
] as const satisfies readonly SettingDefinition[];

export const SETTING_DEFINITIONS: readonly SettingDefinition[] = [
  ...STAFF_LIMIT_DEFINITIONS.map((definition) => staffLimitSetting(definition.key)),
  ...STORED_SETTINGS,
];

const BY_KEY: ReadonlyMap<string, SettingDefinition> = new Map(
  SETTING_DEFINITIONS.map((definition) => [definition.key, definition]),
);

export type StoredSettingKey = (typeof STORED_SETTINGS)[number]['key'];

/** Every key a server consumer may name; a limit key is a `StaffLimitKey`. */
export type SettingKey = StoredSettingKey | StaffLimitKey;

export function isSettingKey(value: unknown): value is SettingKey {
  return typeof value === 'string' && BY_KEY.has(value);
}

export function settingDefinition(key: string): SettingDefinition | null {
  return BY_KEY.get(key) ?? null;
}

export function isValidSettingKeyShape(key: string): boolean {
  return KEY_PATTERN.test(key) && key.length <= SETTING_KEY_MAX_LENGTH;
}

interface ValueForType {
  integer: number;
  decimal: number;
  boolean: boolean;
  enum: string;
  string_list: readonly string[];
}

type ValueOfDefinition<D extends { readonly type: SettingDefinition['type'] }> = D extends {
  readonly type: 'enum';
  readonly options: readonly (infer Option)[];
}
  ? Option
  : ValueForType[D['type']];

/**
 * The type a consumer reads for a key, so `readSetting('ADS_MAX_PER_DAY')` is a number and
 * a choice is one of the options its definition names.
 */
export type SettingValueOf<K extends SettingKey> = K extends StoredSettingKey
  ? ValueOfDefinition<Extract<(typeof STORED_SETTINGS)[number], { key: K }>>
  : number;

/** Who may do what with one setting. The CEO may do everything. */
export type SettingActor = { kind: 'platform_admin' } | { kind: 'staff'; role: StaffRole };

function actorHolds(actor: SettingActor, capability: Capability): boolean {
  return actor.kind === 'platform_admin' || roleHasCapability(actor.role, capability);
}

export function actorMayChangeSetting(actor: SettingActor, definition: SettingDefinition): boolean {
  return actorHolds(actor, definition.manageCapability);
}

export function actorMayReadSetting(actor: SettingActor, definition: SettingDefinition): boolean {
  return (
    actorMayChangeSetting(actor, definition) ||
    (definition.viewCapability !== null && actorHolds(actor, definition.viewCapability))
  );
}

export type SettingValidation = { ok: true; value: SettingValue } | { ok: false; message: string };

function refuse(message: string): SettingValidation {
  return { ok: false, message };
}

function unitWords(definition: SettingDefinition): string {
  switch (definition.unit) {
    case 'days':
      return ' days';
    case 'minutes':
      return ' minutes';
    case 'seconds':
      return ' seconds';
    case 'chars':
      return ' characters';
    case 'microusd':
      return ' micro-dollars';
    default:
      return '';
  }
}

/**
 * The one check every write and every read makes. A value outside the definition's
 * type or bounds is refused with a sentence that names the bounds; nothing is rounded,
 * clamped or coerced, so what is stored is exactly what the operator confirmed.
 */
export function validateSettingValue(
  definition: SettingDefinition,
  input: unknown,
): SettingValidation {
  switch (definition.type) {
    case 'integer': {
      if (typeof input !== 'number' || !Number.isSafeInteger(input)) {
        return refuse(`${definition.label} must be a whole number.`);
      }
      if (input < definition.min || input > definition.max) {
        return refuse(
          `${definition.label} must be from ${definition.min} to ${definition.max}${unitWords(definition)}.`,
        );
      }
      return { ok: true, value: input };
    }
    case 'decimal': {
      if (typeof input !== 'number' || !Number.isFinite(input)) {
        return refuse(`${definition.label} must be a number.`);
      }
      if (input < definition.min || input > definition.max) {
        return refuse(`${definition.label} must be from ${definition.min} to ${definition.max}.`);
      }
      const scaled = input * 10 ** definition.places;
      if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
        return refuse(`${definition.label} may have at most ${definition.places} decimal places.`);
      }
      return { ok: true, value: input };
    }
    case 'boolean':
      return typeof input === 'boolean'
        ? { ok: true, value: input }
        : refuse(`${definition.label} must be true or false.`);
    case 'enum':
      return typeof input === 'string' && definition.options.includes(input)
        ? { ok: true, value: input }
        : refuse(`${definition.label} must be one of ${definition.options.join(', ')}.`);
    case 'string_list': {
      if (!Array.isArray(input) || input.length > definition.maxItems) {
        return refuse(
          `${definition.label} must be a list of at most ${definition.maxItems} entries.`,
        );
      }
      const seen = new Set<string>();
      for (const entry of input) {
        if (
          typeof entry !== 'string' ||
          entry.length < 1 ||
          entry.length > definition.maxItemLength ||
          !LIST_ITEM_PATTERN.test(entry)
        ) {
          return refuse(
            `${definition.label} entries must be 1 to ${definition.maxItemLength} letters, digits or _ . : -.`,
          );
        }
        if (definition.itemOptions && !definition.itemOptions.includes(entry)) {
          return refuse(
            `${definition.label} does not know ${entry}. Use ${definition.itemOptions.join(', ')}.`,
          );
        }
        if (seen.has(entry)) return refuse(`${definition.label} lists ${entry} twice.`);
        seen.add(entry);
      }
      if (encodeSettingValue(input as string[]).length > SETTING_AUDIT_ENTRY_LIMIT) {
        return refuse(`${definition.label} is too long to record in the audit log.`);
      }
      return { ok: true, value: [...(input as string[])] };
    }
  }
}

/** The text form an audit entry and a proof binding use, so the two cannot disagree. */
export function encodeSettingValue(value: SettingValue): string {
  return JSON.stringify(value);
}

/** The text of a value in a form a person reads. */
const UNIT_WORDS: Partial<
  Record<NonNullable<SettingDefinition['unit']>, readonly [one: string, many: string]>
> = {
  count_per_day: ['a day', 'a day'],
  days: ['day', 'days'],
  minutes: ['minute', 'minutes'],
  seconds: ['second', 'seconds'],
  chars: ['character', 'characters'],
};

const settingNumber = (value: number): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: 20 });

/** The range a setting allows, its unit said once, as in "1 to 3,650 days". */
export function describeSettingRange(
  definition: SettingDefinition,
  min: number,
  max: number,
): string {
  const from =
    definition.unit === 'microusd' ? describeSettingValue(definition, min) : settingNumber(min);
  return `${from} to ${describeSettingValue(definition, max)}`;
}

export function describeSettingValue(definition: SettingDefinition, value: SettingValue): string {
  if (Array.isArray(value)) return value.length === 0 ? 'none' : value.join(', ');
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (typeof value === 'number' && definition.unit === 'microusd') {
    return `$${(value / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }
  if (typeof value === 'number') {
    const words = definition.unit ? UNIT_WORDS[definition.unit] : undefined;
    return words ? `${settingNumber(value)} ${words[value === 1 ? 0 : 1]}` : settingNumber(value);
  }
  return String(value);
}

const MICROUSD_PER_DOLLAR = 1_000_000;

/** What a value looks like in the box a person edits: money in dollars, a list as comma-separated entries. */
export function settingToInputText(definition: SettingDefinition, value: SettingValue): string {
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'number' && definition.unit === 'microusd') {
    return String(value / MICROUSD_PER_DOLLAR);
  }
  return String(value);
}

/**
 * The value a box's text stands for, before it is validated: text that is not a number
 * becomes NaN, which the definition refuses, so nothing typed is guessed at.
 */
export function parseSettingInput(definition: SettingDefinition, text: string): unknown {
  const trimmed = text.trim();
  switch (definition.type) {
    case 'integer':
    case 'decimal': {
      if (trimmed === '') return Number.NaN;
      const typed = Number(trimmed);
      return definition.unit === 'microusd' ? Math.round(typed * MICROUSD_PER_DOLLAR) : typed;
    }
    case 'boolean':
      return trimmed === 'true' ? true : trimmed === 'false' ? false : null;
    case 'enum':
      return trimmed;
    case 'string_list':
      return trimmed === '' ? [] : trimmed.split(',').map((entry) => entry.trim());
  }
}
