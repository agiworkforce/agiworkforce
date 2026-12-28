import { classifyManagedQuotaErrorCode, formatUsageResetIn } from '@agiworkforce/types';

/** What a 429 says when an allowance of the plan is used up, and not the pace of the requests. */
export interface PlanLimitRefusal {
  code: string;
  /** The server's own sentence: which limit, when it opens again and what helps. */
  message: string;
  resetsAt: string | null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * Reads the body of a 429. Null means a plain rate limit, which waiting a moment clears. An
 * allowance names itself in `error.details.code`, or in `error.code` when it is a managed quota.
 */
export function readPlanLimitRefusal(body: unknown): PlanLimitRefusal | null {
  const error = record(record(body)?.['error']);
  const message = text(error?.['message']);
  if (!error || !message) return null;
  const details = record(error['details']);
  const quotaCode = text(error['code']);
  const quota = classifyManagedQuotaErrorCode(quotaCode);
  const code = text(details?.['code']) ?? (quota && quota.kind !== 'rate_limit' ? quotaCode : null);
  if (!code) return null;
  const resetsAt = [
    details?.['resetsAt'],
    details?.['resets_at'],
    error['resets_at'],
    error['reset_at'],
  ]
    .map(text)
    .find((at) => at !== null && !Number.isNaN(Date.parse(at)));
  return { code, message, resetsAt: resetsAt ?? null };
}

export function planLimitSentence(limit: PlanLimitRefusal, now?: number): string {
  const reset = formatUsageResetIn(limit.resetsAt, now);
  return reset ? `${limit.message} ${reset}.` : limit.message;
}

/** The same for a response as it came: null for any other status, and for a body that cannot be read. */
export async function planLimitOfResponse(response: Response): Promise<PlanLimitRefusal | null> {
  if (response.status !== 429) return null;
  try {
    return readPlanLimitRefusal(await response.json());
  } catch {
    return null;
  }
}
