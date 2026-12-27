import { PRODUCT_ANALYTICS_SURFACES, type ProductAnalyticsSurface } from '@agiworkforce/types';
import { z } from 'zod';

export const USAGE_WORKLOADS = ['chat', 'work', 'research', 'code', 'browser', 'council'] as const;
export type UsageWorkload = (typeof USAGE_WORKLOADS)[number];

export interface UsageAttribution {
  workload?: UsageWorkload | null;
  projectId?: string | null;
  sessionId?: string | null;
  /** The app the request came from, so cost rows and the staff overview can say which surface used what. */
  surface?: ProductAnalyticsSurface | null;
}

export { usageWorkloadLabel } from '@agiworkforce/types';

/**
 * The attribution a reservation carries across a serialized boundary (the durable
 * agent workflow input). Strict, so it must name every field of UsageAttribution.
 */
export const UsageAttributionSchema = z
  .object({
    workload: z.enum(USAGE_WORKLOADS).nullable().optional(),
    projectId: z.string().min(1).nullable().optional(),
    sessionId: z.string().min(1).nullable().optional(),
    surface: z.enum(PRODUCT_ANALYTICS_SURFACES).nullable().optional(),
  })
  .strict() satisfies z.ZodType<UsageAttribution>;

const USAGE_ATTRIBUTION_ID = /^[A-Za-z0-9_.:-]{1,200}$/u;

function attributionId(value: unknown): string | null {
  return typeof value === 'string' && USAGE_ATTRIBUTION_ID.test(value) ? value : null;
}

export function normalizeUsageAttribution(value: unknown): Required<UsageAttribution> {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const workload = source['workload'];
  return {
    workload: USAGE_WORKLOADS.includes(workload as UsageWorkload)
      ? (workload as UsageWorkload)
      : null,
    projectId: attributionId(source['projectId']),
    sessionId: attributionId(source['sessionId']),
    surface: PRODUCT_ANALYTICS_SURFACES.includes(source['surface'] as ProductAnalyticsSurface)
      ? (source['surface'] as ProductAnalyticsSurface)
      : null,
  };
}

export function resolveChatWorkload(input: {
  workMode?: string | null;
  quotaFeature?: string | null;
}): UsageWorkload {
  if (input.workMode === 'agiwork') return 'work';
  if (input.workMode === 'research') return 'research';
  if (input.quotaFeature === 'computer_use') return 'browser';
  return 'chat';
}
