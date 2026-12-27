import { z } from 'zod';

import type { SameKeys } from '@/lib/schema-key-guard';

/** What a council’s workflow carries: whose council it is, never what is in it. */
export interface CouncilWorkflowInput {
  version: 1;
  runId: string;
  userId: string;
  organizationId: string | null;
  /** The right to drive the council. A resumed council gets a new one. */
  launchId: string;
}

export const CouncilWorkflowInputSchema = z
  .object({
    version: z.literal(1),
    runId: z.string().uuid(),
    userId: z.string().min(1),
    organizationId: z.string().uuid().nullable(),
    launchId: z.string().uuid(),
  })
  .strict();

const inputKeysMatch: SameKeys<
  z.infer<typeof CouncilWorkflowInputSchema>,
  CouncilWorkflowInput
> = true;
void inputKeysMatch;
