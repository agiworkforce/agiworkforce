import { z } from 'zod';

export const WEB_SEARCH_ALLOWANCE_PATH = '/api/web-search/allowance';

const CountSchema = z.number().finite().nonnegative();
const WindowSchema = z.number().finite().positive();

export const WebSearchAllowanceSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.enum(['available', 'exhausted']),
    used: CountSchema,
    limit: CountSchema,
    windowDays: WindowSchema,
    /** When an exhausted count starts again: 00:00 UTC on the window's next day, week or month. */
    resetsAt: z.string().datetime().optional(),
  }),
  z.object({ status: z.literal('unknown'), limit: CountSchema, windowDays: WindowSchema }),
  z.object({ status: z.literal('paid') }),
]);
export type WebSearchAllowance = z.infer<typeof WebSearchAllowanceSchema>;
