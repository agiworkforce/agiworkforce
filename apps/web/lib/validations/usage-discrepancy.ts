import { z } from 'zod';
import { MAX_TICKET_MESSAGE_CHARS } from '@agiworkforce/cloud-contracts/support';

/** Half of a support message, so the usage record the server attaches always fits beside it. */
export const DISCREPANCY_MESSAGE_MAX_CHARS = MAX_TICKET_MESSAGE_CHARS / 2;
export const DISCREPANCY_REFERENCE_MAX_CHARS = 200;

const PERIOD_REFUSED = 'The period of this report could not be read. Choose the period again.';
const MESSAGE_MISSING = 'Describe what looks wrong so support knows what to check.';

export const UsageDiscrepancyNoteSchema = z.object({
  requestId: z
    .string()
    .trim()
    .uuid(
      'That request ID is not complete. Copy the whole value from the request_id column of the CSV.',
    )
    .optional(),
  reference: z
    .string()
    .trim()
    .min(1, 'Leave out the invoice or charge reference, or write one.')
    .max(
      DISCREPANCY_REFERENCE_MAX_CHARS,
      `The invoice or charge reference can have at most ${DISCREPANCY_REFERENCE_MAX_CHARS} characters.`,
    )
    .optional(),
  message: z
    .string(MESSAGE_MISSING)
    .trim()
    .min(1, MESSAGE_MISSING)
    .max(
      DISCREPANCY_MESSAGE_MAX_CHARS,
      `The description of what looks wrong can have at most ${DISCREPANCY_MESSAGE_MAX_CHARS.toLocaleString('en-US')} characters.`,
    ),
});

export const UsageDiscrepancyReportSchema = UsageDiscrepancyNoteSchema.extend({
  from: z.string(PERIOD_REFUSED).datetime({ offset: true, message: PERIOD_REFUSED }),
  to: z.string(PERIOD_REFUSED).datetime({ offset: true, message: PERIOD_REFUSED }),
});

export type UsageDiscrepancyField = keyof z.infer<typeof UsageDiscrepancyNoteSchema>;

export function discrepancyRefusalOf(error: z.ZodError): {
  field: UsageDiscrepancyField | null;
  message: string;
} {
  const issue = error.issues[0];
  const field = String(issue?.path[0] ?? '');
  return {
    field: field in UsageDiscrepancyNoteSchema.shape ? (field as UsageDiscrepancyField) : null,
    message: issue?.message ?? MESSAGE_MISSING,
  };
}
