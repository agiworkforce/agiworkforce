import { addCsrfHeaders } from '@/lib/client/csrf';
import { sendForSession } from '@/lib/identity/session-fetch';
import {
  isStepUpCancelled,
  readStepUpChallenge,
  type StepUpSend,
} from '@/features/auth/step-up-fetch';
import {
  SUPPORT_ACCOUNT_CONTEXT_PATH,
  SUPPORT_ACTIONS_CONFIRM_PATH,
  type SupportActionOutcome,
} from '@agiworkforce/cloud-contracts/support';
import { safeLinkTarget } from '@agiworkforce/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function isUnauthorized(response: Response): boolean {
  return response.status === 401;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

/**
 * Whether the visitor is signed in, as the support account endpoint answers it.
 * Only its refusal of a caller without a live session means signed out; null says that it
 * could not answer.
 */
export async function fetchSupportSignedIn(signal?: AbortSignal): Promise<boolean | null> {
  try {
    const init: RequestInit = {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    };
    if (signal) init.signal = signal;
    const { response, settled } = await sendForSession(
      () => fetch(SUPPORT_ACCOUNT_CONTEXT_PATH, init),
      isUnauthorized,
    );
    if (isUnauthorized(response)) return settled ? false : null;
    return response.ok && isRecord(await readJson(response)) ? true : null;
  } catch {
    return null;
  }
}

export type SupportStepUpRunner = (
  send: StepUpSend,
  resourceId: string | null,
) => Promise<Response>;

export async function confirmAction(
  proposalId: string,
  confirmationToken: string,
  withStepUp: SupportStepUpRunner | null,
): Promise<SupportActionOutcome> {
  const send: StepUpSend = async (stepUpHeaders) => {
    const { response } = await sendForSession(
      async () =>
        fetch(SUPPORT_ACTIONS_CONFIRM_PATH, {
          method: 'POST',
          headers: {
            ...(await addCsrfHeaders({ 'Content-Type': 'application/json' })),
            ...stepUpHeaders,
          },
          body: JSON.stringify({ proposalId, confirmationToken }),
        }),
      isUnauthorized,
    );
    return response;
  };

  let response: Response;
  try {
    response = withStepUp ? await withStepUp(send, proposalId) : await send({});
  } catch (error) {
    if (isStepUpCancelled(error)) {
      return { kind: 'denied', message: 'Nothing ran, because the confirmation was closed.' };
    }
    return { kind: 'failed', message: 'I could not reach the support service, so nothing ran.' };
  }

  if (await readStepUpChallenge(response)) {
    return {
      kind: 'denied',
      message:
        'This change needs you to confirm it is you, which only the signed-in app can ask for. Ask me again from inside the app.',
    };
  }

  const body = await readJson(response);

  if (response.status === 410) {
    return {
      kind: 'denied',
      message:
        'That confirmation expired or was already used. Ask me again and I will set up a new one.',
    };
  }
  if (response.status === 429) {
    return {
      kind: 'denied',
      message: 'That has been done too many times recently. Try again later.',
    };
  }
  if (!response.ok || !isRecord(body)) {
    const message = isRecord(body) ? str(body['message']) : null;
    return { kind: 'failed', message: message ?? 'That did not go through, so nothing changed.' };
  }

  const result = isRecord(body['result']) ? body['result'] : null;
  const message = (result ? str(result['message']) : null) ?? str(body['message']) ?? 'Done.';

  if (result && result['kind'] === 'handoff') {
    const request = isRecord(result['request']) ? result['request'] : null;
    const path = request ? str(request['path']) : null;
    const method = request ? str(request['method']) : null;
    if (path && path.startsWith('/api/') && !path.startsWith('//')) {
      if (method === 'GET') {
        return { kind: 'ok', message, followUp: { mode: 'link', label: 'Open it', href: path } };
      }
      if (method === 'POST') {
        return { kind: 'ok', message, followUp: { mode: 'post', label: 'Open it', path } };
      }
    }
    return { kind: 'ok', message, followUp: null };
  }

  if (result && result['kind'] === 'secret_once') {
    const fullKey = str(result['fullKey']);
    if (fullKey) {
      return {
        kind: 'ok',
        message,
        followUp: null,
        secret: { label: 'Your new API key, copy it now, it is not shown again', value: fullKey },
      };
    }
  }

  return { kind: 'ok', message, followUp: null };
}

export async function runPostFollowUp(path: string): Promise<{ url: string } | { error: string }> {
  if (!path.startsWith('/api/') || path.startsWith('//')) {
    return { error: 'That link was not valid, so I did not follow it.' };
  }
  try {
    const { response } = await sendForSession(async () => {
      const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
      return fetch(path, { method: 'POST', headers, body: '{}' });
    }, isUnauthorized);
    const body = await readJson(response);
    if (!response.ok || !isRecord(body))
      return { error: 'That did not open. Try it from Settings.' };
    const rawUrl = str(body['url']);
    const url = rawUrl ? safeLinkTarget(rawUrl) : null;
    if (!url) return { error: 'That did not open. Try it from Settings.' };
    return { url };
  } catch {
    return { error: 'That did not open. Try it from Settings.' };
  }
}
