import { z } from 'zod';

export const LOCALIZED_PRICING_PATH = '/api/pricing/localized';

export const localizedPriceEntrySchema = z.object({
  amountMinor: z.number().int().nonnegative(),
  currency: z.string().regex(/^[a-z]{3}$/i),
  localized: z.boolean(),
  taxIncluded: z.boolean().optional(),
  checkoutReady: z.boolean(),
});

export type LocalizedPriceEntry = z.infer<typeof localizedPriceEntrySchema>;

const localizedPlanPricesSchema = z.object({
  monthly: localizedPriceEntrySchema.optional(),
  yearly: localizedPriceEntrySchema.optional(),
});

export const localizedPricingCatalogSchema = z.object({
  country: z.string().min(2).max(2),
  requestedCurrency: z.string().regex(/^[a-z]{3}$/i),
  /** Whether the server takes a checkout now. Absent reads as closed. */
  checkoutOpen: z.boolean().optional(),
  plans: z.object({
    premium: localizedPlanPricesSchema,
    max: localizedPlanPricesSchema,
    ultra: localizedPlanPricesSchema,
    team: localizedPlanPricesSchema,
    team_premium: localizedPlanPricesSchema.optional(),
  }),
});

export type LocalizedPricingCatalog = z.infer<typeof localizedPricingCatalogSchema>;
export type LocalizedPlanPrices = LocalizedPricingCatalog['plans'];
export type LocalizedPricedPlan = keyof LocalizedPlanPrices;
