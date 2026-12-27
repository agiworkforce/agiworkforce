import { readHostApp } from '@/features/desktop-host/lib/host';
import { addCsrfHeaders, clearCsrfToken } from '@/lib/client/csrf';
import { isCsrfRejection } from '@/lib/client/csrf-rejection';
import { collectDiagnostics } from '@/lib/support/diagnostics/collect';
import { DIAGNOSTICS_EXPORT_PATH, type DiagnosticsExport } from '@/lib/support/diagnostics/export';
import {
  supportErrorReason,
  type SupportDiagnostics,
  type SupportErrorReason,
  type SupportTicket,
  type SupportTicketReply,
  type SupportTicketThread,
  SUPPORT_APPEAL_PATH,
} from '@agiworkforce/cloud-contracts/support';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

/**
 * The route's own wording wins when it has one: a closed ticket, a transition
 * the lifecycle forbids and a validation failure each say something specific
 * that a generic sentence here would throw away.
 */
function failureMessage(payload: unknown, fallback: string): string {
  if (isRecord(payload) && isRecord(payload['error'])) {
    const message = (payload['error'] as Record<string, unknown>)['message'];
    if (typeof message === 'string' && message.trim().length > 0) return message;
  }
  return fallback;
}

/** A refusal from a ticket route, with the reason the server named. */
class SupportTicketError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason: SupportErrorReason | null,
  ) {
    super(message);
    this.name = 'SupportTicketError';
  }
}

async function readAnswer(response: Response, fallback: string): Promise<Record<string, unknown>> {
  const payload = await readJson(response);
  if (!response.ok) {
    const details =
      isRecord(payload) && isRecord(payload['error']) ? payload['error']['details'] : null;
    throw new SupportTicketError(
      failureMessage(payload, fallback),
      response.status,
      supportErrorReason(details),
    );
  }
  if (!isRecord(payload)) throw new Error(fallback);
  return payload;
}

async function request(
  path: string,
  init: RequestInit,
  fallback: string,
): Promise<Record<string, unknown>> {
  return readAnswer(await fetch(path, { ...init, cache: 'no-store' }), fallback);
}

async function mutate(
  path: string,
  method: 'POST' | 'PATCH',
  body: Record<string, unknown>,
  fallback: string,
): Promise<Record<string, unknown>> {
  const send = async (): Promise<Response> =>
    fetch(path, {
      method,
      headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  let response = await send();
  if (await isCsrfRejection(response)) {
    clearCsrfToken();
    response = await send();
  }
  return readAnswer(response, fallback);
}

function asThread(payload: Record<string, unknown>): SupportTicketThread {
  return {
    ticket: payload['ticket'] as SupportTicket,
    replies: Array.isArray(payload['replies']) ? (payload['replies'] as SupportTicketReply[]) : [],
  };
}

export async function reviewSupportDiagnostics(): Promise<DiagnosticsExport> {
  const app = readHostApp();
  const payload = await mutate(
    DIAGNOSTICS_EXPORT_PATH,
    'POST',
    { diagnostics: collectDiagnostics({ surface: app.surface, appVersion: app.version }) },
    'The diagnostics could not be prepared.',
  );
  const summary = payload['summary'];
  const filename = payload['filename'];
  const diagnostics = payload['diagnostics'];
  if (typeof summary !== 'string' || typeof filename !== 'string' || !isRecord(diagnostics)) {
    throw new Error('The diagnostics could not be prepared.');
  }
  return { summary, filename, diagnostics: diagnostics as unknown as SupportDiagnostics };
}

function asAppeal(payload: Record<string, unknown>): SupportTicketThread | null {
  const appeal = payload['appeal'];
  return isRecord(appeal) && isRecord(appeal['ticket']) ? asThread(appeal) : null;
}

export async function readSuspensionAppeal(): Promise<SupportTicketThread | null> {
  const payload = await request(
    SUPPORT_APPEAL_PATH,
    { method: 'GET', headers: { Accept: 'application/json' } },
    'Your appeal could not be loaded.',
  );
  return asAppeal(payload);
}

export async function submitSuspensionAppeal(input: {
  message: string;
  email?: string;
}): Promise<SupportTicketThread | null> {
  const payload = await mutate(SUPPORT_APPEAL_PATH, 'POST', input, 'Your appeal was not sent.');
  return asAppeal(payload);
}
