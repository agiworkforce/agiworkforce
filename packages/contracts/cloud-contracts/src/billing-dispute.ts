import { z } from 'zod';

export const BILLING_DISPUTE_PATH = '/api/billing/dispute';

/** The caller's most recent open card dispute, as GET /api/billing/dispute answers it. */
export const OpenDisputeSchema = z.object({
  amountCents: z.number().int().nonnegative(),
  currency: z.string().min(3),
  reason: z.string().nullable(),
  openedAt: z.string().min(1),
});

export const OpenDisputeResponseSchema = z.object({
  dispute: OpenDisputeSchema.nullable(),
});

export type OpenDispute = z.infer<typeof OpenDisputeSchema>;
export type OpenDisputeResponse = z.infer<typeof OpenDisputeResponseSchema>;
