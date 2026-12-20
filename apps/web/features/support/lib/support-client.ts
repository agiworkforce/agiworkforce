import { inAppPath, safeLinkTarget } from '@agiworkforce/types';
import { addCsrfHeaders } from '@/lib/client/csrf';
import {
  isStepUpCancelled,
  readStepUpChallenge,
  type StepUpSend,
} from '@/features/auth/step-up-fetch';
import { collectDiagnostics } from '@/lib/support/diagnostics/collect';
import {
  SUPPORT_HISTORY_LIMIT,
  SUPPORT_MAX_HISTORY_TURN_LENGTH,
  UNAVAILABLE_PRESENCE,
  type SupportAccountContextView,
  type SupportAccountFact,
  type SupportActionOutcome,
  type SupportAvailableAction,
  type SupportHandoffView,
  type SupportPresenceView,
  type HandoffAccountContext,
  type HandoffAttemptedAction,
  type HandoffTranscriptTurn,
  type SupportHandoffClaimedView,
  type SupportHandoffMessageView,
  type SupportHandoffQueueEntryView,
  type SupportHandoffSendResult,
  type SupportHandoffThreadPage,
  type SupportProposeResult,
  type SupportReplyView,
  type SupportSurface,
  type SupportTurn,
  SUPPORT_ACCOUNT_CONTEXT_PATH,
  SUPPORT_ACTIONS_AVAILABLE_PATH,
  SUPPORT_ACTIONS_CONFIRM_PATH,
  SUPPORT_ACTIONS_PROPOSE_PATH,
  SUPPORT_AGENT_ACTIVE_PATH,
  SUPPORT_AGENT_QUEUE_PATH,
  SUPPORT_ASK_PATH,
  SUPPORT_HANDOFF_AVAILABILITY_PATH,
  SUPPORT_HANDOFF_PATH,
  supportAgentClaimPath,
  supportAgentMessagesPath,
  supportHandoffMessagesPath,
  supportHandoffPath,
} from '@agiworkforce/cloud-contracts/support';
import { makeAbstention, normalizeAnswer, normalizeCitations } from './normalize-answer';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

export interface AskSupportInput {
  message: string;
  surface: SupportSurface;
  turns: SupportTurn[];
  signal?: AbortSignal;
}

function buildHistory(turns: SupportTurn[]): { role: 'user' | 'assistant'; content: string }[] {
  const history: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const turn of turns) {
    if (turn.role === 'user') {
      history.push({ role: 'user', content: turn.text });
    } else if (turn.reply.kind === 'answer') {
      history.push({ role: 'assistant', content: turn.reply.text });
    }
  }
  return history.slice(-SUPPORT_HISTORY_LIMIT).map((turn) => ({
    role: turn.role,
    content: turn.content.slice(0, SUPPORT_MAX_HISTORY_TURN_LENGTH),
  }));
}

export async function askSupport(input: AskSupportInput): Promise<SupportReplyView> {
  let response: Response;
  try {
    const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
    const init: RequestInit = {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: input.message,
        surface: input.surface,
        history: buildHistory(input.turns),
      }),
    };
    if (input.signal) init.signal = input.signal;
    response = await fetch(SUPPORT_ASK_PATH, init);
  } catch {
    return makeAbstention('transport_error');
  }

  if (response.status === 404 || response.status === 501) {
    return makeAbstention('not_available');
  }
  if (response.status === 429) {
    return makeAbstention('transport_error', {
      text: "You've asked a lot of questions in a short time. Give it a minute, or send this to a person.",
    });
  }
  if (!response.ok) {
    return makeAbstention('transport_error');
  }

  return normalizeAnswer(await readJson(response));
}

export async function fetchPresence(signal?: AbortSignal): Promise<SupportPresenceView> {
  let response: Response;
  try {
    const init: RequestInit = { method: 'GET', headers: { Accept: 'application/json' } };
    if (signal) init.signal = signal;
    response = await fetch(SUPPORT_HANDOFF_AVAILABILITY_PATH, init);
  } catch {
    return UNAVAILABLE_PRESENCE;
  }
  if (!response.ok) return UNAVAILABLE_PRESENCE;

  const body = await readJson(response);
  if (!isRecord(body)) return UNAVAILABLE_PRESENCE;

  const fallbackRaw = isRecord(body['fallback']) ? body['fallback'] : {};
  const address = str(fallbackRaw['address']) ?? '';
  const configured = fallbackRaw['configured'] === true && address.length > 0;

  return {
    live: body['live'] === true,
    headline: str(body['headline']) ?? UNAVAILABLE_PRESENCE.headline,
    detail: str(body['detail']) ?? UNAVAILABLE_PRESENCE.detail,
    fallback: {
      address,
      expectedReply: str(fallbackRaw['expectedReply']) ?? '',
      configured,
    },
    waitTimeoutSeconds: num(body['waitTimeoutSeconds'], UNAVAILABLE_PRESENCE.waitTimeoutSeconds),
    pollIntervalMs: Math.max(
      1000,
      num(body['pollIntervalMs'], UNAVAILABLE_PRESENCE.pollIntervalMs),
    ),
  };
}

const ACCOUNT_FACT_LABELS: Readonly<Record<string, string>> = {
  plan_tier: 'Plan',
  effective_plan_tier: 'Effective plan',
  subscription_status: 'Subscription status',
  usage_percentage: 'Usage this period',
  session_usage_percentage: 'Session usage',
  weekly_usage_percentage: 'Weekly usage',
  usage_reset_at: 'Usage resets',
  has_usage_remaining: 'Usage remaining',
  active_api_key_count: 'Active API keys',
  email_verification_state: 'Email verification',
};

const PERCENTAGE_KEYS = new Set([
  'usage_percentage',
  'session_usage_percentage',
  'weekly_usage_percentage',
  'flagship_weekly_usage_percentage',
]);

function formatFactValue(key: string, value: unknown): string | null {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return PERCENTAGE_KEYS.has(key) ? `${String(Math.round(value))}%` : String(value);
  }
  return str(value);
}

export function toDisplayFacts(facts: unknown): SupportAccountFact[] {
  if (!isRecord(facts)) return [];
  const out: SupportAccountFact[] = [];
  for (const [key, label] of Object.entries(ACCOUNT_FACT_LABELS)) {
    if (!(key in facts)) continue;
    const value = formatFactValue(key, facts[key]);
    if (value === null) continue;
    out.push({ label, value });
  }
  return out;
}

export async function fetchAccountContext(
  signal?: AbortSignal,
): Promise<SupportAccountContextView> {
  let response: Response;
  try {
    const init: RequestInit = { method: 'GET', headers: { Accept: 'application/json' } };
    if (signal) init.signal = signal;
    response = await fetch(SUPPORT_ACCOUNT_CONTEXT_PATH, init);
  } catch {
    return { signedIn: false };
  }
  if (!response.ok) return { signedIn: false };

  const body = await readJson(response);
  if (!isRecord(body)) return { signedIn: false };

  const facts = toDisplayFacts(body['facts']);
  const context = isRecord(body['context']) ? body['context'] : {};
  const plan = isRecord(context['plan']) ? context['plan'] : {};
  const planLabel = str(plan['displayName']) ?? str(plan['tier']);

  return { signedIn: true, planLabel, facts };
}

export async function fetchAvailableActions(
  signal?: AbortSignal,
): Promise<SupportAvailableAction[]> {
  let response: Response;
  try {
    const init: RequestInit = { method: 'GET', headers: { Accept: 'application/json' } };
    if (signal) init.signal = signal;
    response = await fetch(SUPPORT_ACTIONS_AVAILABLE_PATH, init);
  } catch {
    return [];
  }
  if (!response.ok) return [];

  const body = await readJson(response);
  if (!isRecord(body) || !Array.isArray(body['actions'])) return [];

  const out: SupportAvailableAction[] = [];
  for (const entry of body['actions']) {
    if (!isRecord(entry)) continue;
    if (entry['available'] === false) continue;
    const id = str(entry['id']);
    const title = str(entry['title']);
    if (!id || !title) continue;
    out.push({ id, title });
  }
  return out;
}

function normalizeEffects(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const entry of raw) {
    const text = str(entry);
    if (text) out.push(text);
  }
  return out;
}

export async function proposeAction(
  actionId: string,
  surface: SupportSurface,
): Promise<SupportProposeResult> {
  let response: Response;
  try {
    const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
    response = await fetch(SUPPORT_ACTIONS_PROPOSE_PATH, {
      method: 'POST',
      headers,
      body: JSON.stringify({ actionId, surface: surface === 'app' ? 'web' : 'marketing' }),
    });
  } catch {
    return { kind: 'error', message: 'I could not reach the support service just now.' };
  }

  const body = await readJson(response);

  if (response.ok && isRecord(body)) {
    const proposalRaw = isRecord(body['proposal']) ? body['proposal'] : null;
    const token = str(body['confirmationToken']);
    const proposalId = proposalRaw ? str(proposalRaw['id']) : null;
    const resolvedActionId = proposalRaw ? str(proposalRaw['actionId']) : null;
    const summary = proposalRaw ? str(proposalRaw['summary']) : null;
    const title = proposalRaw ? str(proposalRaw['title']) : null;

    if (!proposalRaw || !token || !proposalId || !resolvedActionId || !summary || !title) {
      return { kind: 'error', message: 'I could not prepare that safely, so I stopped.' };
    }

    return {
      kind: 'proposal',
      proposal: {
        proposalId,
        actionId: resolvedActionId,
        title,
        summary,
        effects: normalizeEffects(proposalRaw['effects']),
        reversible: proposalRaw['reversible'] === true,
        expiresAt: str(proposalRaw['expiresAt']),
        confirmationToken: token,
      },
    };
  }

  const code = isRecord(body) ? str(body['code']) : null;

  if (code === 'SUPPORT_ACTION_EXCLUDED') {
    const controlRaw = isRecord(body) && isRecord(body['control']) ? body['control'] : null;
    const label = controlRaw ? str(controlRaw['label']) : null;
    const rawHref = controlRaw ? str(controlRaw['href']) : null;
    const href = rawHref ? inAppPath(rawHref) : null;
    return {
      kind: 'refused',
      refusal: {
        actionId,
        explanation:
          (isRecord(body) ? (str(body['explain']) ?? str(body['message'])) : null) ??
          'That change is permanent, so I will not make it for you.',
        control: label && href ? { label, href } : null,
      },
    };
  }

  if (response.status === 409 || code === 'SUPPORT_ACTION_UNAVAILABLE') {
    const reason = isRecord(body) ? str(body['reason']) : null;
    return { kind: 'unavailable', message: reason ?? 'That is not available on your account.' };
  }

  if (response.status === 401 || response.status === 403) {
    return { kind: 'unavailable', message: 'You need to be signed in for me to do that.' };
  }

  return { kind: 'error', message: 'I could not prepare that action.' };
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
  const send: StepUpSend = async (stepUpHeaders) =>
    fetch(SUPPORT_ACTIONS_CONFIRM_PATH, {
      method: 'POST',
      headers: {
        ...(await addCsrfHeaders({ 'Content-Type': 'application/json' })),
        ...stepUpHeaders,
      },
      body: JSON.stringify({ proposalId, confirmationToken }),
    });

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
    const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch(path, { method: 'POST', headers, body: '{}' });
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

export interface HandoffAttemptedActionWire {
  action: string;
  outcome: 'succeeded' | 'failed' | 'refused' | 'confirmation_pending';
  detail?: string;
  at: string;
}

export interface CreateHandoffInput {
  surface: SupportSurface;
  reason: 'user_requested' | 'hard_abstain' | 'low_confidence' | 'no_citation' | 'action_refused';
  summary: string;
  turns: SupportTurn[];
  attemptedActions?: HandoffAttemptedActionWire[];
  contactEmail?: string;
  pagePath?: string;
}

export function buildHandoffCitations(turns: SupportTurn[]): { title: string; url: string }[] {
  const seen = new Set<string>();
  const out: { title: string; url: string }[] = [];
  for (const turn of turns) {
    if (turn.role !== 'assistant') continue;
    for (const citation of turn.reply.citations) {
      if (seen.has(citation.url)) continue;
      seen.add(citation.url);
      out.push({ title: citation.title, url: citation.url });
      if (out.length >= 20) return out;
    }
  }
  return out;
}

export function buildAttemptedActions(
  flows: Record<string, { phase: string; actionId?: string } & Record<string, unknown>>,
): HandoffAttemptedActionWire[] {
  const at = new Date().toISOString();
  const out: HandoffAttemptedActionWire[] = [];

  for (const flow of Object.values(flows)) {
    const action = typeof flow.actionId === 'string' ? flow.actionId : 'unknown_action';

    if (flow.phase === 'done') {
      const outcome = flow['outcome'] as SupportActionOutcome | undefined;
      if (!outcome) continue;
      if (outcome.kind === 'ok') {
        out.push({
          action,
          outcome: 'succeeded',
          detail: outcome.secret
            ? 'Completed. Result withheld: it contained a credential.'
            : outcome.message,
          at,
        });
      } else {
        out.push({
          action,
          outcome: outcome.kind === 'denied' ? 'refused' : 'failed',
          detail: outcome.message,
          at,
        });
      }
      continue;
    }

    if (flow.phase === 'refused') {
      const refusal = flow['refusal'] as { explanation?: string } | undefined;
      const entry: HandoffAttemptedActionWire = { action, outcome: 'refused', at };
      if (refusal?.explanation) entry.detail = refusal.explanation;
      out.push(entry);
      continue;
    }

    if (flow.phase === 'blocked') {
      const message = flow['message'];
      const entry: HandoffAttemptedActionWire = { action, outcome: 'failed', at };
      if (typeof message === 'string') entry.detail = message;
      out.push(entry);
      continue;
    }

    out.push({
      action,
      outcome: 'confirmation_pending',
      detail: 'Offered to the user; not confirmed.',
      at,
    });
  }

  return out;
}

export function buildHandoffTranscript(
  turns: SupportTurn[],
): { role: 'user' | 'assistant'; content: string; at: string }[] {
  const at = new Date().toISOString();
  return turns.map((turn) =>
    turn.role === 'user'
      ? { role: 'user' as const, content: turn.text, at }
      : { role: 'assistant' as const, content: turn.reply.text, at },
  );
}

function handoffFailure(message: string): SupportHandoffView {
  return { kind: 'failed', message };
}

export async function createHandoff(input: CreateHandoffInput): Promise<SupportHandoffView> {
  let response: Response;
  try {
    const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
    const payload: Record<string, unknown> = {
      surface: input.surface === 'app' ? 'web-app' : 'marketing',
      reason: input.reason,
      summary: input.summary,
      transcript: buildHandoffTranscript(input.turns),
      citations: buildHandoffCitations(input.turns),
    };
    if (input.attemptedActions && input.attemptedActions.length > 0) {
      payload['attemptedActions'] = input.attemptedActions;
    }
    if (input.contactEmail) payload['contactEmail'] = input.contactEmail;
    if (input.pagePath) payload['pagePath'] = input.pagePath;
    // Collected here rather than asked for: build, environment, platform and the
    // last few failures are the four things a support reply otherwise opens by
    // asking. The server re-validates and re-redacts whatever this sends.
    // The build and the environment are deliberately left null: they are server
    // facts, and a browser that guessed at them would report the guess. The
    // route fills them from the process that served the request.
    payload['diagnostics'] = collectDiagnostics({ surface: 'web' });
    response = await fetch(SUPPORT_HANDOFF_PATH, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  } catch {
    return handoffFailure('I could not reach the support service just now.');
  }

  if (response.status === 404 || response.status === 501) {
    return handoffFailure('Handoff is unavailable right now. Please email the team directly.');
  }

  const body = await readJson(response);
  if (!response.ok || !isRecord(body)) {
    return handoffFailure('I could not pass this on. Please email the team directly.');
  }

  return normalizeHandoffCreate(body);
}

export function normalizeHandoffCreate(body: Record<string, unknown>): SupportHandoffView {
  const mode = body['mode'];
  const headline = str(body['headline']);
  const detail = str(body['detail']);

  if (mode === 'live') {
    const sessionId = str(body['sessionId']);
    const referenceId = str(body['referenceId']);
    const waitExpiresAt = str(body['waitExpiresAt']);
    if (!sessionId || !referenceId || !waitExpiresAt) {
      return handoffFailure('I could not start a chat safely, so I did not leave you waiting.');
    }
    return {
      kind: 'waiting',
      sessionId,
      referenceId,
      waitExpiresAt,
      pollIntervalMs: Math.max(1000, num(body['pollIntervalMs'], 3000)),
      headline: headline ?? 'Waiting for someone to pick up.',
      detail: detail ?? "If nobody picks up shortly, I'll email this to the support team instead.",
    };
  }

  if (mode === 'email') {
    return {
      kind: 'emailed',
      referenceId: str(body['referenceId']) ?? '',
      emailedTo: str(body['emailedTo']) ?? '',
      expectedReply: str(body['expectedReply']) ?? '',
      headline: headline ?? 'Sent to the support team.',
      detail: detail ?? 'They have the whole conversation, so you will not have to repeat it.',
    };
  }

  if (mode === 'unavailable') {
    const mailtoHref = str(body['mailtoHref']);
    return {
      kind: 'undeliverable',
      referenceId: str(body['referenceId']),
      headline: headline ?? 'I could not send this.',
      detail: detail ?? 'Email is not set up on this deployment, so nothing was sent.',
      mailtoHref: mailtoHref && mailtoHref.startsWith('mailto:') ? mailtoHref : null,
    };
  }

  return handoffFailure('I could not pass this on.');
}

export async function fetchHandoffStatus(sessionId: string): Promise<SupportHandoffView | null> {
  let response: Response;
  try {
    response = await fetch(supportHandoffPath(sessionId), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;

  const body = await readJson(response);
  if (!isRecord(body)) return null;

  const status = str(body['status']);
  const referenceId = str(body['referenceId']) ?? '';
  const headline = str(body['headline']);
  const detail = str(body['detail']);
  const pollIntervalMs = Math.max(1000, num(body['pollIntervalMs'], 3000));

  if (status === 'waiting') {
    const waitExpiresAt = str(body['waitExpiresAt']);
    if (!waitExpiresAt) {
      return handoffFailure('The chat request lost its timeout, so I stopped waiting on it.');
    }
    return {
      kind: 'waiting',
      sessionId,
      referenceId,
      waitExpiresAt,
      pollIntervalMs,
      headline: headline ?? 'Waiting for someone to pick up.',
      detail: detail ?? "If nobody picks up shortly, I'll email this to the support team.",
    };
  }

  if (status === 'connected') {
    return {
      kind: 'connected',
      sessionId,
      referenceId,
      agentDisplayName: str(body['agentDisplayName']),
      pollIntervalMs,
      headline: headline ?? 'Someone has joined.',
      detail: detail ?? 'They can see the conversation so far.',
    };
  }

  if (status === 'emailed' || status === 'timed_out_emailed') {
    return {
      kind: 'emailed',
      referenceId,
      emailedTo: str(body['emailedTo']) ?? '',
      expectedReply: str(body['expectedReply']) ?? '',
      headline: headline ?? 'Nobody picked up, so I emailed the support team.',
      detail: detail ?? 'They have the whole conversation.',
    };
  }

  if (status === 'undeliverable') {
    return {
      kind: 'undeliverable',
      referenceId,
      headline: headline ?? 'I could not send this.',
      detail: detail ?? 'Nothing was sent.',
      mailtoHref: null,
    };
  }

  if (status === 'closed' || status === 'cancelled') {
    return {
      kind: 'closed',
      referenceId,
      headline: headline ?? 'This conversation is closed.',
      detail: detail ?? '',
    };
  }

  return null;
}

export const SUPPORT_MAX_MESSAGE_LENGTH = 4000;

function toMessageView(value: unknown): SupportHandoffMessageView | null {
  if (!isRecord(value)) return null;
  const author = value['author'];
  const body = str(value['body']);
  const at = str(value['at']);
  if (author !== 'user' && author !== 'agent' && author !== 'system') return null;
  if (!body || !at) return null;
  return { seq: num(value['seq'], 0), author, body, at };
}

function toThreadPage(body: unknown, after: number): SupportHandoffThreadPage | null {
  if (!isRecord(body)) return null;
  const raw = Array.isArray(body['messages']) ? body['messages'] : [];
  const messages = raw
    .map(toMessageView)
    .filter((entry): entry is SupportHandoffMessageView => entry !== null);
  return {
    status: str(body['status']) ?? 'unknown',
    messages,
    nextAfter: num(body['nextAfter'], after),
    pollIntervalMs: Math.max(1000, num(body['pollIntervalMs'], 3000)),
  };
}

async function readThread(url: string, after: number): Promise<SupportHandoffThreadPage | null> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  return toThreadPage(await readJson(response), after);
}

async function postMessage(url: string, body: string): Promise<SupportHandoffSendResult> {
  let response: Response;
  try {
    const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
    response = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ body }) });
  } catch {
    return { ok: false, message: 'That did not send. Check your connection and try again.' };
  }

  const payload = await readJson(response);
  if (!response.ok) {
    const message =
      isRecord(payload) && isRecord(payload['error'])
        ? str((payload['error'] as Record<string, unknown>)['message'])
        : null;
    return {
      ok: false,
      message: message ?? 'That did not send. Nothing was added to the conversation.',
    };
  }

  const message = isRecord(payload) ? toMessageView(payload['message']) : null;
  if (!message) {
    return { ok: false, message: 'The server accepted that but returned nothing to show.' };
  }
  return { ok: true, message };
}

function threadPath(sessionId: string, after: number): string {
  return `${supportHandoffMessagesPath(sessionId)}?after=${String(after)}`;
}

function agentThreadPath(sessionId: string, after: number): string {
  return `${supportAgentMessagesPath(sessionId)}?after=${String(after)}`;
}

export function fetchHandoffMessages(
  sessionId: string,
  after: number,
): Promise<SupportHandoffThreadPage | null> {
  return readThread(threadPath(sessionId, after), after);
}

export function sendHandoffMessage(
  sessionId: string,
  body: string,
): Promise<SupportHandoffSendResult> {
  return postMessage(supportHandoffMessagesPath(sessionId), body);
}

export function fetchAgentHandoffMessages(
  sessionId: string,
  after: number,
): Promise<SupportHandoffThreadPage | null> {
  return readThread(agentThreadPath(sessionId, after), after);
}

export function sendAgentHandoffMessage(
  sessionId: string,
  body: string,
): Promise<SupportHandoffSendResult> {
  return postMessage(supportAgentMessagesPath(sessionId), body);
}

function toQueueEntry(value: unknown): SupportHandoffQueueEntryView | null {
  if (!isRecord(value)) return null;
  const sessionId = str(value['sessionId']);
  const referenceId = str(value['referenceId']);
  if (!sessionId || !referenceId) return null;
  return {
    sessionId,
    referenceId,
    summary: str(value['summary']) ?? '',
    createdAt: str(value['createdAt']) ?? '',
    waitExpiresAt: str(value['waitExpiresAt']),
    signedIn: value['signedIn'] === true,
  };
}

export async function fetchAgentQueue(): Promise<SupportHandoffQueueEntryView[] | null> {
  let response: Response;
  try {
    response = await fetch(SUPPORT_AGENT_QUEUE_PATH, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  const body = await readJson(response);
  if (!isRecord(body) || !Array.isArray(body['queue'])) return null;
  return body['queue']
    .map(toQueueEntry)
    .filter((entry): entry is SupportHandoffQueueEntryView => entry !== null);
}

const TRANSCRIPT_ROLES: ReadonlySet<string> = new Set(['user', 'assistant', 'system']);
const ACTION_OUTCOMES: ReadonlySet<string> = new Set([
  'succeeded',
  'failed',
  'refused',
  'confirmation_pending',
]);

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function toTranscriptTurn(value: unknown): HandoffTranscriptTurn | null {
  if (!isRecord(value)) return null;
  const role = str(value['role']);
  const content = typeof value['content'] === 'string' ? value['content'] : null;
  if (!role || !TRANSCRIPT_ROLES.has(role) || !content) return null;
  return { role: role as HandoffTranscriptTurn['role'], content, at: str(value['at']) ?? '' };
}

function toAttemptedAction(value: unknown): HandoffAttemptedAction | null {
  if (!isRecord(value)) return null;
  const action = str(value['action']);
  const outcome = str(value['outcome']);
  if (!action || !outcome || !ACTION_OUTCOMES.has(outcome)) return null;
  const detail = str(value['detail']);
  return {
    action,
    outcome: outcome as HandoffAttemptedAction['outcome'],
    ...(detail ? { detail } : {}),
    at: str(value['at']) ?? '',
  };
}

function toAccountContext(value: unknown): HandoffAccountContext | null {
  if (!isRecord(value)) return null;
  const percentage = value['usagePercentage'];
  const remaining = value['hasUsageRemaining'];
  return {
    signedIn: value['signedIn'] === true,
    userId: str(value['userId']),
    planTier: str(value['planTier']),
    subscriptionStatus: str(value['subscriptionStatus']),
    currentPeriodEnd: str(value['currentPeriodEnd']),
    usagePercentage:
      typeof percentage === 'number' && Number.isFinite(percentage) ? percentage : null,
    usageResetAt: str(value['usageResetAt']),
    hasUsageRemaining: typeof remaining === 'boolean' ? remaining : null,
  };
}

function toClaimedView(
  value: unknown,
  fallbackSessionId: string | null,
): SupportHandoffClaimedView | null {
  if (!isRecord(value)) return null;
  const sessionId = str(value['sessionId']) ?? fallbackSessionId;
  if (!sessionId) return null;
  return {
    sessionId,
    referenceId: str(value['referenceId']) ?? sessionId,
    summary: str(value['summary']) ?? '',
    contactEmail: str(value['contactEmail']) ?? '',
    pollIntervalMs: Math.max(1000, num(value['pollIntervalMs'], 3000)),
    transcript: listOf(value['transcript'])
      .map(toTranscriptTurn)
      .filter((turn): turn is HandoffTranscriptTurn => turn !== null),
    attemptedActions: listOf(value['attemptedActions'])
      .map(toAttemptedAction)
      .filter((action): action is HandoffAttemptedAction => action !== null),
    citations: listOf(value['citations']).flatMap((citation) => {
      if (!isRecord(citation)) return [];
      const title = str(citation['title']);
      const url = str(citation['url']);
      return title !== null && url !== null ? [{ title, url }] : [];
    }),
    accountContext: toAccountContext(value['accountContext']),
  };
}

export type SupportHandoffClaimResult =
  { ok: true; session: SupportHandoffClaimedView } | { ok: false; message: string };

export async function claimHandoffSession(sessionId: string): Promise<SupportHandoffClaimResult> {
  let response: Response;
  try {
    const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
    response = await fetch(supportAgentClaimPath(sessionId), {
      method: 'POST',
      headers,
    });
  } catch {
    return { ok: false, message: 'Could not reach the support service.' };
  }

  const payload = await readJson(response);
  if (!response.ok || !isRecord(payload)) {
    const message =
      isRecord(payload) && isRecord(payload['error'])
        ? str((payload['error'] as Record<string, unknown>)['message'])
        : null;
    return { ok: false, message: message ?? 'Could not take that request.' };
  }

  const session = toClaimedView(payload, sessionId);
  if (!session) return { ok: false, message: 'Could not take that request.' };
  return { ok: true, session };
}

export async function fetchAgentActiveSessions(): Promise<SupportHandoffClaimedView[] | null> {
  let response: Response;
  try {
    response = await fetch(SUPPORT_AGENT_ACTIVE_PATH, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  const body = await readJson(response);
  if (!isRecord(body) || !Array.isArray(body['sessions'])) return null;
  return body['sessions']
    .map((entry) => toClaimedView(entry, null))
    .filter((entry): entry is SupportHandoffClaimedView => entry !== null);
}

/** Re-exported so tests and components share one citation normalizer. */
export { normalizeCitations };
