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

export const RENAMED_STORE_PRODUCT_KEYS: Readonly<Record<string, string>> = Object.freeze({
  subscription_pro_monthly: 'subscription_premium_monthly',
  subscription_max_15x_monthly: 'subscription_ultra_monthly',
});

export function currentPlanKey(value: string): string {
  return Object.prototype.hasOwnProperty.call(RENAMED_PLAN_KEYS, value)
    ? RENAMED_PLAN_KEYS[value]!
    : value;
}

export function currentStoreProductKey(value: string): string {
  return Object.prototype.hasOwnProperty.call(RENAMED_STORE_PRODUCT_KEYS, value)
    ? RENAMED_STORE_PRODUCT_KEYS[value]!
    : value;
}
