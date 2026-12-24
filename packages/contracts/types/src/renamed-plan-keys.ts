/**
 * Plan keys renamed on 2026-12-12 so that each key is the name the plan is sold
 * under. These are read-only aliases for values written before the rename:
 * stored rows until migration 0474 has run, metadata on Stripe prices stamped
 * earlier, store product keys in deployment configuration and device caches.
 * Nothing writes an old key.
 */
export const RENAMED_PLAN_KEYS: Readonly<Record<string, string>> = Object.freeze({
  pro: 'premium',
  max_15x: 'ultra',
});

/**
 * Plans removed from the product, with the plan an account that still carries
 * the key now has. Basic ended on 2026-12-24 (D-2026-12-24-05) and is read as
 * Free, never as a paid plan. Read only: nothing writes or sells one.
 */
export const REMOVED_PLAN_KEYS: Readonly<Record<string, string>> = Object.freeze({
  basic: 'free',
});

export function isRemovedPlanKey(value: string): boolean {
  return Object.prototype.hasOwnProperty.call(REMOVED_PLAN_KEYS, value);
}

export const RENAMED_STORE_PRODUCT_KEYS: Readonly<Record<string, string>> = Object.freeze({
  subscription_pro_monthly: 'subscription_premium_monthly',
  subscription_max_15x_monthly: 'subscription_ultra_monthly',
});

/** The one reading of an old plan key: the plan it was renamed to, or the plan left after its removal. */
export function currentPlanKey(value: string): string {
  if (isRemovedPlanKey(value)) return REMOVED_PLAN_KEYS[value]!;
  return Object.prototype.hasOwnProperty.call(RENAMED_PLAN_KEYS, value)
    ? RENAMED_PLAN_KEYS[value]!
    : value;
}

export function currentStoreProductKey(value: string): string {
  return Object.prototype.hasOwnProperty.call(RENAMED_STORE_PRODUCT_KEYS, value)
    ? RENAMED_STORE_PRODUCT_KEYS[value]!
    : value;
}
