/**
 * Who pays for a unit of managed usage. The database checks the same names
 * (`free_daily_usage_reservations.funding_class`, 0441, and
 * `provider_cost_events.funding_class`, 0442); keep the three lists equal.
 *
 * - `early_access`: the temporary testing allowance for the authorized cohort.
 * - `founder_promotion`: promotions AGI pays for itself (the event ceiling and
 *   the free model promotion).
 * - `provider_promotion`: free provider pools; nothing here may depend on them.
 * - `public_free`: the permanent public Free plan (provisional Free today).
 * - `paid_subscription`: paid plan allowances on the managed ledger.
 */
export const FUNDING_CLASSES = [
  'early_access',
  'founder_promotion',
  'provider_promotion',
  'public_free',
  'paid_subscription',
] as const;

export type FundingClass = (typeof FUNDING_CLASSES)[number];

/** The classes a Free reservation can carry. Paid usage never reaches that table. */
export const FREE_FUNDING_CLASSES = [
  'early_access',
  'founder_promotion',
  'provider_promotion',
  'public_free',
] as const satisfies readonly FundingClass[];

export type FreeFundingClass = (typeof FREE_FUNDING_CLASSES)[number];

const FREE_FUNDING_CLASS_SET: ReadonlySet<string> = new Set(FREE_FUNDING_CLASSES);

export function isFreeFundingClass(value: unknown): value is FreeFundingClass {
  return typeof value === 'string' && FREE_FUNDING_CLASS_SET.has(value);
}
