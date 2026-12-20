/**
 * Whether the signed-in AGI account may be used at all, as the editor learned
 * it from the server.
 *
 * A locked, recovering, suspended or deleted account is refused by every
 * authenticated route. Signing in again only meets the same refusal, so the
 * editor holds the refusal here until a call proves the account usable or the
 * person signs in or out. Every place that reads such a 403 reports it to this
 * one store; the sidebar and the chat editor panel read it back.
 *
 * Nothing here imports the editor API, so the model can be tested without it.
 */

import {
  parseAccountUnavailableRefusal,
  type AccountDenialReason,
} from '@agiworkforce/cloud-contracts';

/** Where the server said the person resolves the refusal. */
export type AccountStandingRecovery =
  /** The API routes name a path on our own origin. */
  | { kind: 'path'; path: string }
  /** The device routes name an absolute URL. */
  | { kind: 'url'; url: string };

export interface AccountStanding {
  /** Null when the server named none, or one this build does not know yet. */
  reason: AccountDenialReason | null;
  /** The server's own sentence. Bounded when it is shown, not here. */
  message: string;
  recovery: AccountStandingRecovery | null;
}

/** The body of a 403 from an API or chat route, or undefined when it is some other refusal. */
export function accountStandingFromBody(body: unknown): AccountStanding | undefined {
  const refusal = parseAccountUnavailableRefusal(body);
  if (refusal === null) return undefined;
  return {
    reason: refusal.reason,
    message: refusal.message,
    recovery: refusal.recoveryPath === null ? null : { kind: 'path', path: refusal.recoveryPath },
  };
}

/**
 * A device token or refresh refusal. The reason is optional on the wire, so a
 * server that sends none leaves the unrecognised notice with the sentence and
 * the page it named.
 */
export function accountStandingFromDeviceRefusal(
  description: string,
  recoveryUrl: string | undefined,
  reason?: AccountDenialReason,
): AccountStanding {
  return {
    reason: reason ?? null,
    message: description.trim(),
    recovery: recoveryUrl === undefined ? null : { kind: 'url', url: recoveryUrl },
  };
}

function sameStanding(a: AccountStanding, b: AccountStanding): boolean {
  return (
    a.reason === b.reason &&
    a.message === b.message &&
    JSON.stringify(a.recovery) === JSON.stringify(b.recovery)
  );
}

type Listener = (standing: AccountStanding | undefined) => void;

let held: AccountStanding | undefined;
const listeners = new Set<Listener>();

function publish(): void {
  for (const listener of [...listeners]) listener(held);
}

export function currentAccountStanding(): AccountStanding | undefined {
  return held;
}

export function reportAccountStanding(standing: AccountStanding): void {
  if (held !== undefined && sameStanding(held, standing)) return;
  held = standing;
  publish();
}

export function clearAccountStanding(): void {
  if (held === undefined) return;
  held = undefined;
  publish();
}

export function onDidChangeAccountStanding(listener: Listener): { dispose(): void } {
  listeners.add(listener);
  return { dispose: () => void listeners.delete(listener) };
}

/**
 * Reads a refusal body that a parser already decoded and reports it. Returns
 * whether the body was an account refusal, so a caller can tell it from a plan
 * or policy refusal that shares the 403.
 */
export function reportAccountStandingFromBody(body: unknown): boolean {
  const standing = accountStandingFromBody(body);
  if (standing === undefined) return false;
  reportAccountStanding(standing);
  return true;
}

const STATUS_PREFIX = /^(?:\[[^\]]+\]\s*)?(?:API error \(HTTP \d{3}\))?:?\s*/u;

/**
 * A turn failure whose text still carries the server's JSON body, with or
 * without the runtime's `[provider] API error (HTTP 403):` prefix. A runtime
 * that has already reduced the body to its sentence leaves nothing to read.
 */
export function accountStandingFromFailureText(text: string): AccountStanding | undefined {
  const body = text.trim().replace(STATUS_PREFIX, '');
  if (!body.startsWith('{')) return undefined;
  try {
    return accountStandingFromBody(JSON.parse(body));
  } catch {
    return undefined;
  }
}
