import { z } from 'zod';

export const BILLING_RESYNC_PATH = '/api/billing/resync';

/** What POST /api/billing/resync found in Stripe for the caller's own account, and did about it. */
export const BillingResyncResponseSchema = z.object({
  kind: z.enum(['applied', 'already_in_sync', 'refused']),
  /** Why nothing was applied; null when the plan is on. */
  code: z.string().nullable(),
  message: z.string().min(1),
});

export type BillingResyncResponse = z.infer<typeof BillingResyncResponseSchema>;
