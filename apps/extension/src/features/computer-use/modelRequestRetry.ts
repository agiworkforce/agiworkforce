import {
  readRetryAfterMs,
  RetryStoppedError,
  runWithRetryPolicy,
  type RetryPolicy,
} from '@agiworkforce/utils/retry-policy';
import { classifyManagedQuotaErrorCode } from '@agiworkforce/types';
import { FREE_ALLOWANCE_EXHAUSTED_CODE } from '@agiworkforce/cloud-contracts';
import { CloudAgentGatewayError } from './cloudAgentClient';

/** Waits of about 1, 2, 4, 8 and 16 seconds, or what the server asks for up to its cap. */
const MODEL_REQUEST_RETRY = {
  maxAttempts: 6,
  baseDelayMs: 1_000,
  jitter: 'equal',
  maxRetryAfterMs: 120_000,
} satisfies RetryPolicy;

// Refusals sent with a status that looks passing, though asking again soon changes nothing.
const LASTING_REFUSALS: ReadonlySet<string> = new Set([
  FREE_ALLOWANCE_EXHAUSTED_CODE,
  'provider_quota_exhausted',
  'provider_billing_exhausted',
]);

const NO_MONEY_AT_PROVIDER = 'provider_billing_exhausted';

// The model's provider failed, not the request. A refusal of the content is not one: it is never
// taken to another provider.
const PROVIDER_FAILURES: ReadonlySet<string> = new Set([
  'provider_credentials_rejected',
  NO_MONEY_AT_PROVIDER,
  'provider_quota_exhausted',
  'provider_rate_limited',
  'provider_overloaded',
  'provider_timeout',
  'provider_unreachable',
  'provider_error',
  'model_not_found',
]);

/**
 * Whether Auto may give the step to another provider's model. The code decides and not the status: a
 * failure that arrives after the answer began has the status 200. As on the web, a provider account
 * without money is left for another at most once.
 */
export function failedAtProvider(error: unknown, leftForMoney: boolean): 'money' | 'other' | null {
  if (!(error instanceof CloudAgentGatewayError) || !PROVIDER_FAILURES.has(error.code ?? ''))
    return null;
  if (error.code !== NO_MONEY_AT_PROVIDER) return 'other';
  return leftForMoney ? null : 'money';
}

function isPassingFailure(error: unknown): boolean {
  if (!(error instanceof CloudAgentGatewayError) || !error.canPass) return false;
  if (error.code && LASTING_REFUSALS.has(error.code)) return false;
  const quota = classifyManagedQuotaErrorCode(error.code);
  return quota === null || quota.kind === 'rate_limit';
}

/**
 * Asks the model again after a busy, server or connection failure. A request that failed gave no
 * action to run, so asking again never repeats one. An abort of `signal` ends the wait at once.
 */
export async function requestModelWithRetry<T>(
  request: () => Promise<T>,
  signal: AbortSignal | undefined,
  onWait: (waitMs: number) => void,
): Promise<T> {
  try {
    return await runWithRetryPolicy(request, {
      ...MODEL_REQUEST_RETRY,
      ...(signal ? { signal } : {}),
      operation: 'browser-task-model',
      classify: (error) => {
        if (!isPassingFailure(error)) return { disposition: 'terminal', reason: 'lasting' };
        const retryAfterMs = readRetryAfterMs(error);
        return {
          disposition: 'retry',
          reason: 'passing',
          ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
        };
      },
      onEvent: (event) => {
        if (event.type === 'scheduled') onWait(event.delayMs);
      },
    });
  } catch (error) {
    throw error instanceof RetryStoppedError ? error.lastError : error;
  }
}
