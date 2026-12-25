import { z } from 'zod';

/**
 * The refund request a customer files and the refund action the operator
 * console takes: one wire shape for the routes that accept them and the
 * screens that send them.
 */

export const REFUND_REQUEST_REASONS = [
  'accidental_purchase',
  'not_as_expected',
  'technical_problem',
  'duplicate_charge',
  'unrecognized_charge',
  'statutory_withdrawal',
  'other',
] as const;
export type RefundRequestReason = (typeof REFUND_REQUEST_REASONS)[number];

export const OPERATOR_REFUND_STRIPE_REASONS = [
  'requested_by_customer',
  'duplicate',
  'fraudulent',
] as const;
export type OperatorRefundStripeReason = (typeof OPERATOR_REFUND_STRIPE_REASONS)[number];

/** A Stripe charge or payment id, the only charges a customer files against. */
const PaymentIdSchema = z
  .string()
  .trim()
  .regex(/^(ch|py)_[A-Za-z0-9]{8,}$/, 'chargeId is not a payment id');

export const RefundRequestBodySchema = z
  .object({
    chargeId: PaymentIdSchema,
    reason: z.enum(REFUND_REQUEST_REASONS),
    details: z.string().trim().max(2_000).optional(),
  })
  .strict();
export type RefundRequestBody = z.infer<typeof RefundRequestBodySchema>;

/** What holds bought credits: a warned or disputed charge, or a purchase past the first limit. */
const CreditHoldReferenceSchema = z
  .string()
  .trim()
  .regex(/^((ch|py)_[A-Za-z0-9]{8,}|limit:(cs|pi)_[A-Za-z0-9_]{4,})$/, 'not a credit hold');

const OperatorNoteSchema = z.string().trim().min(1).max(1_000);
const StatutoryOverrideSchema = OperatorNoteSchema.nullable().default(null);

export const OperatorRefundActionSchema = z.discriminatedUnion('action', [
  // Clears the fraud warning on one credit purchase after a person checked it.
  // No money moves.
  z
    .object({
      action: z.literal('release_credit_hold'),
      userId: z.string().trim().min(1).max(200),
      chargeId: CreditHoldReferenceSchema,
      note: OperatorNoteSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal('refund'),
      chargeId: PaymentIdSchema,
      amountCents: z.number().int().positive().nullable(),
      note: OperatorNoteSchema,
      stripeReason: z.enum(OPERATOR_REFUND_STRIPE_REASONS),
      requestId: z.string().uuid().nullable(),
      endPlan: z.boolean(),
      statutoryOverride: StatutoryOverrideSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal('store_refund'),
      requestId: z.string().uuid(),
      amountCents: z.number().int().positive().nullable(),
      note: OperatorNoteSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal('decline'),
      requestId: z.string().uuid(),
      note: OperatorNoteSchema,
      statutoryOverride: StatutoryOverrideSchema,
    })
    .strict(),
]);
export type OperatorRefundAction = z.infer<typeof OperatorRefundActionSchema>;
