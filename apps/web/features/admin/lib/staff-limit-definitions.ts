import type { StaffRole } from './staff-capabilities';

/**
 * What a staff role may do in one action or one day. The values live in the
 * `staff_limits` row (0470), whose column defaults are the declared defaults; this
 * file names the limits and what each one measures, and holds no number.
 */

export type StaffLimitedAction =
  'credit_grant' | 'usage_reset' | 'refund' | 'plan_change' | 'test_account_override';

/** The actions whose amounts are money, and so count against a role's daily money total. */
export const STAFF_MONEY_ACTIONS = [
  'credit_grant',
  'refund',
] as const satisfies readonly StaffLimitedAction[];

export type StaffLimitMeasure =
  /** One action's amount, in micro-dollars, may not pass it. */
  | 'microusd_per_action'
  /** The number of actions in one UTC day may not pass it. */
  | 'count_per_day'
  /** The sum of every money action's amount in one UTC day, in micro-dollars, may not pass it. */
  | 'microusd_per_day_total'
  /** The days a granted plan override on a test account lasts; a setting, not a rate. */
  | 'days_per_override';

export interface StaffLimitDefinition {
  /** The column in `staff_limits`, which is also the key in audit records. */
  readonly key: string;
  readonly role: StaffRole;
  /** `money_total` is not an action: it bounds the sum of the role's money actions. */
  readonly action: StaffLimitedAction | 'money_total';
  readonly measure: StaffLimitMeasure;
}

export const STAFF_LIMIT_DEFINITIONS = [
  {
    key: 'support_grant_max_microusd',
    role: 'support',
    action: 'credit_grant',
    measure: 'microusd_per_action',
  },
  {
    key: 'support_money_total_microusd_per_day',
    role: 'support',
    action: 'money_total',
    measure: 'microusd_per_day_total',
  },
  {
    key: 'support_usage_resets_per_day',
    role: 'support',
    action: 'usage_reset',
    measure: 'count_per_day',
  },
  {
    key: 'finance_grant_max_microusd',
    role: 'finance',
    action: 'credit_grant',
    measure: 'microusd_per_action',
  },
  {
    key: 'finance_refund_max_microusd',
    role: 'finance',
    action: 'refund',
    measure: 'microusd_per_action',
  },
  {
    key: 'finance_money_total_microusd_per_day',
    role: 'finance',
    action: 'money_total',
    measure: 'microusd_per_day_total',
  },
  {
    key: 'finance_plan_changes_per_day',
    role: 'finance',
    action: 'plan_change',
    measure: 'count_per_day',
  },
  {
    // The CEO alone sets an override; Engineering is the role whose test-account
    // work it bounds, which the capability test checks.
    key: 'test_account_override_days',
    role: 'engineering',
    action: 'test_account_override',
    measure: 'days_per_override',
  },
] as const satisfies readonly StaffLimitDefinition[];

/** The bounds the table's own check enforces on `test_account_override_days`. */
export const TEST_ACCOUNT_OVERRIDE_DAYS_RANGE = { min: 1, max: 365 } as const;

/**
 * The largest value each column holds: a count sits in a 32-bit column, an amount of
 * money in a 64-bit one that a JavaScript number reads exactly up to its safe integer.
 */
export const STAFF_LIMIT_COUNT_MAX = 2_147_483_647;
export const STAFF_LIMIT_MONEY_MAX = Number.MAX_SAFE_INTEGER;

export type StaffLimitKey = (typeof STAFF_LIMIT_DEFINITIONS)[number]['key'];

export const STAFF_LIMIT_KEYS = STAFF_LIMIT_DEFINITIONS.map((definition) => definition.key);

export function isStaffLimitKey(value: unknown): value is StaffLimitKey {
  return typeof value === 'string' && (STAFF_LIMIT_KEYS as readonly string[]).includes(value);
}

export function staffLimitMeasure(key: StaffLimitKey): StaffLimitMeasure {
  const definition = STAFF_LIMIT_DEFINITIONS.find((entry) => entry.key === key);
  // Unreachable for a typed key; a key that is not one is a defect, never a default.
  if (!definition) throw new Error(`${key} is not a staff limit.`);
  return definition.measure;
}

/** Whether a limit's value is an amount of money (shown and typed in dollars). */
export function staffLimitIsMoney(key: StaffLimitKey): boolean {
  const measure = staffLimitMeasure(key);
  return measure === 'microusd_per_action' || measure === 'microusd_per_day_total';
}

/** The limit a role has on an action, or null when the role has no authority over it. */
export function staffLimitFor(
  role: StaffRole,
  action: StaffLimitedAction,
): (typeof STAFF_LIMIT_DEFINITIONS)[number] | null {
  return (
    STAFF_LIMIT_DEFINITIONS.find(
      (definition) => definition.role === role && definition.action === action,
    ) ?? null
  );
}

/** The cap on everything a role pays out in a day, or null when the role pays out nothing. */
export function staffMoneyTotalFor(
  role: StaffRole,
): (typeof STAFF_LIMIT_DEFINITIONS)[number] | null {
  return (
    STAFF_LIMIT_DEFINITIONS.find(
      (definition) => definition.role === role && definition.action === 'money_total',
    ) ?? null
  );
}
