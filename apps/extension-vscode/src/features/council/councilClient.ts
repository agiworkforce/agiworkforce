import type * as vscode from 'vscode';
import {
  createCouncilApi,
  isCouncilLimitOutdated,
  type CouncilApi,
  type CouncilTransport,
} from '@agiworkforce/client-runtime';
import { accountRequestHeaders } from '../../platform/accountHeaders';
import {
  confirmAccountTokenRejected,
  getAccountToken,
  getCloudWebOrigin,
  reviewRejectedAccountToken,
} from '../../utils/api';
import {
  UNEXPLAINED_REFUSAL_SENTENCE,
  boundedRefusalText,
  connectionFailureMessage,
} from '../../utils/accountRefusal';
import { reportAccountStandingFromBody } from '../account-notice/accountStanding';

/** Each just past what the server gives its own route, so its answer is what arrives. */
const READ_TIMEOUT_MS = 35_000;
const WRITE_TIMEOUT_MS = 65_000;

const SIGN_IN_AGAIN = 'Your AGI Cloud session expired. Sign in again to continue.';

export class CouncilRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The start named a limit that no longer fits what it sent, so only a new estimate helps. */
    readonly limitOutdated = false,
  ) {
    super(message);
    this.name = 'CouncilRequestError';
  }
}

/** The server read the request and said no, so asking again changes nothing. */
export function isRefusal(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500;
}

async function refusalOf(response: Response): Promise<CouncilRequestError> {
  const body = (await response.json().catch(() => null)) as {
    error?: string | { message?: unknown };
  } | null;
  if (response.status === 403) reportAccountStandingFromBody(body);
  const said = typeof body?.error === 'string' ? body.error : body?.error?.message;
  const message = typeof said === 'string' ? boundedRefusalText(said) : undefined;
  return new CouncilRequestError(
    message ??
      (response.status === 403
        ? `${UNEXPLAINED_REFUSAL_SENTENCE}.`
        : `AGI Cloud could not do this (HTTP ${response.status}).`),
    response.status,
    isCouncilLimitOutdated(body),
  );
}

/** The extension's signed-in request to its account server, renewed once when it is refused. */
export function createCouncilTransport(secrets: vscode.SecretStorage): CouncilTransport {
  return async (path, { method, body, signal }) => {
    const send = (token: string): Promise<Response> => {
      const deadline = AbortSignal.timeout(method === 'GET' ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS);
      return fetch(`${getCloudWebOrigin()}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...accountRequestHeaders(token),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      });
    };

    const token = await getAccountToken(secrets);
    if (!token) throw new CouncilRequestError(SIGN_IN_AGAIN, 401);
    let response = await send(token);
    if (response.status === 401) {
      const review = await reviewRejectedAccountToken(secrets, token);
      if (review.kind === 'account-refused') throw new CouncilRequestError(review.message, 403);
      if (review.kind === 'unconfirmed') {
        throw new CouncilRequestError('AGI Cloud could not confirm your sign-in just now.', 503);
      }
      if (review.kind === 'retry') {
        response = await send(review.token);
        if (response.status === 401) await confirmAccountTokenRejected(secrets, review.token);
      }
      if (response.status === 401) throw new CouncilRequestError(SIGN_IN_AGAIN, 401);
    }
    if (!response.ok) throw await refusalOf(response);
    return response.status === 204 ? undefined : response.json();
  };
}

export function createExtensionCouncilApi(secrets: vscode.SecretStorage): CouncilApi {
  return createCouncilApi(createCouncilTransport(secrets));
}

/** Why a council request failed, as one sentence that is safe in a notification. */
export function describeCouncilFailure(error: unknown): string {
  if (error instanceof CouncilRequestError) return error.message;
  const offline = connectionFailureMessage(error);
  if (offline) return `${offline}.`;
  if (error instanceof Error && /^(?:ZodError|\w*ContractError|SyntaxError)$/u.test(error.name)) {
    return 'AGI Cloud sent an answer this version cannot read. Update the extension and try again.';
  }
  const raw = error instanceof Error ? error.message.replace(/^HTTP \d{3}:\s*/u, '') : '';
  return boundedRefusalText(raw) ?? 'AGI Cloud gave no reason.';
}
