/**
 * Where a `provider_cost_events` row keeps what paying the provider added to its
 * price: the fee on prepaid credits and the sales tax, in microusd, and the two
 * together in the whole cents `provider_cost_cents` grew by. `provider_cost_cents`
 * and `provider_estimated_cost_microusd` include them;
 * `provider_reported_cost_microusd` never does.
 */
export const PURCHASE_FEE_KEY = 'purchaseFeeMicrousd';
export const PURCHASE_TAX_KEY = 'purchaseTaxMicrousd';
export const PURCHASE_ADDED_CENTS_KEY = 'purchaseAddedCents';

/** The fee and tax of one row in microusd, 0 on a row that carries none. */
export function purchaseAddedMicrousdSql(alias: string): string {
  return `(coalesce((${alias}.metadata->>'${PURCHASE_FEE_KEY}')::bigint, 0) + coalesce((${alias}.metadata->>'${PURCHASE_TAX_KEY}')::bigint, 0))`;
}

/** What a row's usage alone cost, in cents: the figure a limit or a customer charge is compared with. */
export function usageCostCentsSql(alias: string): string {
  return `(${alias}.provider_cost_cents - coalesce((${alias}.metadata->>'${PURCHASE_ADDED_CENTS_KEY}')::integer, 0))`;
}
