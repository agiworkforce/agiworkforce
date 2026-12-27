import { z } from 'zod';

/**
 * Set by the server on the message that holds a research plan once the person cancelled that plan.
 * No client save takes it off, and the plan stored with it stays as it was cancelled.
 */
export const RESEARCH_PLAN_CANCELLED_METADATA_KEY = 'researchPlanCancelled';

export const RESEARCH_PLAN_CANCELLED_LABEL = 'Research plan cancelled';

/** `PATCH` on the message of a plan that waits for its Start. */
export const ResearchPlanDecisionPatchSchema = z
  .object({ researchPlan: z.object({ decision: z.literal('cancel') }).strict() })
  .strict();
export type ResearchPlanDecisionPatch = z.infer<typeof ResearchPlanDecisionPatchSchema>;

/** The plan as the server holds it, whoever cancelled it. */
export const ResearchPlanDecisionReplySchema = z.object({
  research: z.record(z.string(), z.unknown()),
});

/** Why a plan is not started: it was cancelled, or it was started or replaced already. */
export const RESEARCH_PLAN_CANCELLED_CODE = 'research_plan_cancelled';
export const RESEARCH_PLAN_REPLACED_CODE = 'research_plan_replaced';
