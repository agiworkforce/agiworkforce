import {
  ManagedCloudChatHttpError,
  planLimitSentence,
  readPlanLimitRefusal,
} from '@agiworkforce/cloud-contracts';
import {
  ACCOUNT_UNCONFIRMED_MESSAGE,
  ApiHttpError,
  CloudCredentialUnavailableError,
} from './apiErrors';
import { withoutExternalPurchaseSteering } from './failureCopy';

const NETWORK_FAILURE = /failed to fetch|networkerror|network request failed|\bload failed\b/i;
const HTTP_STATUS_PREFIX = /^\s*HTTP\s+(\d{3})\b/;
const HTTP_STATUS_SUFFIX = /\(HTTP\s+(\d{3})\)\s*$/;

export const NETWORK_UNREACHABLE_MESSAGE =
  'Could not reach the server. Check your connection and try again.';

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const candidate =
    (error as { status?: unknown }).status ?? (error as { statusCode?: unknown }).statusCode;
  if (typeof candidate === 'number') return candidate;
  const text = error instanceof Error ? error.message : '';
  const parsed = HTTP_STATUS_PREFIX.exec(text) ?? HTTP_STATUS_SUFFIX.exec(text);
  return parsed ? Number(parsed[1]) : undefined;
}

function httpStatusMessage(status: number | undefined): string | null {
  if (status === undefined) return null;
  if (status === 401) return ACCOUNT_UNCONFIRMED_MESSAGE;
  if (status === 403) return 'You do not have access to this.';
  if (status === 404) return 'That is no longer available.';
  if (status === 408) return 'The server took too long to answer. Try again.';
  if (status === 429) return 'You are going a little fast. Wait a moment and try again.';
  if (status >= 500) return 'Something went wrong on our side. Try again shortly.';
  return null;
}

function isEnvelopeSentence(error: unknown): error is ApiHttpError {
  return (
    error instanceof ApiHttpError &&
    typeof error.code === 'string' &&
    error.code.length > 0 &&
    error.status < 500 &&
    error.message.trim().length > 0
  );
}

/**
 * The server's sentence when an allowance of the plan is used up, without its upgrade part. Null
 * for any other failure, which keeps the words of the place that shows it.
 */
export function planLimitMessage(error: unknown): string | null {
  if (error instanceof ManagedCloudChatHttpError && error.planLimit) {
    return withoutExternalPurchaseSteering(planLimitSentence(error.planLimit));
  }
  if (error instanceof ApiHttpError && error.status === 429 && readPlanLimitRefusal(error.body)) {
    return error.message;
  }
  return error instanceof Error && error.cause ? planLimitMessage(error.cause) : null;
}

export function toUserMessage(error: unknown, fallback: string): string {
  const planLimit = planLimitMessage(error);
  if (planLimit) return planLimit;
  const raw = error instanceof Error ? error.message.trim() : '';
  if (NETWORK_FAILURE.test(raw)) return NETWORK_UNREACHABLE_MESSAGE;
  if (error instanceof CloudCredentialUnavailableError) return ACCOUNT_UNCONFIRMED_MESSAGE;
  if (isEnvelopeSentence(error)) return raw;
  return httpStatusMessage(statusOf(error)) ?? fallback;
}
