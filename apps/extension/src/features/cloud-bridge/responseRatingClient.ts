import {
  FEEDBACK_PATH,
  RESPONSE_RATING_RATE_LIMITED,
  responseRatingFeedbackBody,
  responseRatingRemovePath,
  type ResponseRating,
  type ResponseRatingReason,
} from '@agiworkforce/cloud-contracts';
import { FREE_TRIAL_GATEWAY } from './freeTrialClient';
import { platformRequestHeaders } from '../../platformHeaders';
import { readCloudRefusal } from './cloudRefusal';

export interface ChromeResponseRating {
  rating: ResponseRating;
  messageId: string;
  conversationId?: string;
  reason?: ResponseRatingReason;
  comment?: string;
}

export class ResponseRatingError extends Error {
  constructor(
    message: string,
    readonly rateLimited: boolean,
  ) {
    super(message);
    this.name = 'ResponseRatingError';
  }
}

function requestHeaders(token: string, json: boolean): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    'X-Requested-With': 'XMLHttpRequest',
    ...platformRequestHeaders(),
  };
}

async function failure(response: Response, fallback: string): Promise<ResponseRatingError> {
  const refusal = await readCloudRefusal(response);
  if (refusal.kind === 'rate_limited')
    return new ResponseRatingError(RESPONSE_RATING_RATE_LIMITED, true);
  return new ResponseRatingError(fallback, false);
}

/**
 * Sends a rating of one answer. Only identifiers, the rating, an optional reason and an optional
 * comment leave the browser: the contract's body never carries the answer text.
 */
export async function submitChromeResponseRating(
  token: string,
  rating: ChromeResponseRating,
  fallbackMessage: string,
): Promise<void> {
  const body = responseRatingFeedbackBody({
    ...rating,
    surface: 'chrome',
    platform: `Chrome extension ${chrome.runtime.getManifest().version}`,
    version: chrome.runtime.getManifest().version,
    userAgent: navigator.userAgent,
  });
  const response = await fetch(`${FREE_TRIAL_GATEWAY}${FEEDBACK_PATH}`, {
    method: 'POST',
    headers: requestHeaders(token, true),
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await failure(response, fallbackMessage);
}

export async function removeChromeResponseRating(
  token: string,
  messageId: string,
  fallbackMessage: string,
): Promise<void> {
  const response = await fetch(`${FREE_TRIAL_GATEWAY}${responseRatingRemovePath(messageId)}`, {
    method: 'DELETE',
    headers: requestHeaders(token, false),
  });
  if (!response.ok) throw await failure(response, fallbackMessage);
}
