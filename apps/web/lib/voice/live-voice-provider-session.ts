import 'server-only';

import { getOptionalEnv } from '@shared/utils/env';
import { providerApiUrl, type ManagedProviderId } from '@/lib/server/provider-endpoints';

/**
 * Ending a live voice session from the server.
 *
 * GPT-Live takes no duration or expiry on session create, and has no REST call
 * that ends a session: the browser holds the media connection, and the only
 * server-side control is the sideband WebSocket at
 * `live/sessions/{id}/attach`, which accepts `session.close` and answers with
 * `session.closed` carrying the session's final `usage.seconds`. So whenever
 * the server decides a session is over (its funded time ran out, its tab
 * closed it, another device superseded it, it went silent) it attaches and
 * closes it, rather than trusting the tab to hang up.
 * https://developers.openai.com/api/docs/guides/voice-server-controls?api=live
 * https://developers.openai.com/api/docs/guides/live-conversations
 */

const DEFAULT_END_TIMEOUT_MS = 10_000;
const RESPONSE_EVENT = 'response.event';
const SIDEBAND_EVENTS_READ = /"(?:response\.event|session\.closed|error)"/;

/** The account key live voice sessions are created with; ending one needs the same project. */
export const LIVE_VOICE_PROVIDER_KEY_ENV = {
  openai: 'OPENAI_API_KEY',
} as const satisfies Partial<Record<ManagedProviderId, string>>;

export function liveVoiceProviderApiKey(provider: ManagedProviderId): string | null {
  const names: Partial<Record<ManagedProviderId, string>> = LIVE_VOICE_PROVIDER_KEY_ENV;
  const name = names[provider];
  const value = name ? getOptionalEnv(name)?.trim() : undefined;
  return value ? value : null;
}

export type LiveSessionEnd =
  /**
   * The provider confirmed the close; `usageSeconds` is what it will bill.
   * `activeSeconds` and `standbySeconds` are its split of that time, as
   * reported (unrounded), when it reports one.
   */
  | {
      result: 'closed';
      usageSeconds: number | null;
      activeSeconds?: number | null;
      standbySeconds?: number | null;
      reason: string | null;
    }
  /** The provider has no such session: it already ended. */
  | { result: 'not_found' }
  /** The close was sent and the socket ended before the provider confirmed it. */
  | { result: 'unconfirmed' };

/** The sideband could not be reached or refused the attach; try again later. */
export class LiveSessionEndError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LiveSessionEndError';
  }
}

/** The part of a WebSocket this needs, so a test can stand in for the provider. */
export interface LiveSidebandSocket {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type LiveSidebandConnect = (
  url: string,
  headers: Record<string, string>,
) => LiveSidebandSocket;

/**
 * Node's built-in WebSocket (undici) accepts request headers through its init
 * object, which the DOM typing does not describe.
 */
const connectWithPlatformWebSocket: LiveSidebandConnect = (url, headers) => {
  const Socket = globalThis.WebSocket as unknown as new (
    url: string,
    init: { headers: Record<string, string> },
  ) => LiveSidebandSocket;
  return new Socket(url, { headers });
};

export function liveSessionSidebandUrl(
  provider: ManagedProviderId,
  providerSessionId: string,
): string {
  const httpUrl = providerApiUrl(
    provider,
    `live/sessions/${encodeURIComponent(providerSessionId)}/attach`,
  );
  return httpUrl.replace(/^http(s?):/, (_match, secure: string) => `ws${secure}:`);
}

/** The sideband also carries the call's audio both ways, which is not worth parsing. */
function readSessionEvent(data: unknown): Record<string, unknown> | null {
  return typeof data === 'string' && !SIDEBAND_EVENTS_READ.test(data) ? null : readEvent(data);
}

function readEvent(data: unknown): Record<string, unknown> | null {
  const text =
    typeof data === 'string'
      ? data
      : data instanceof ArrayBuffer
        ? new TextDecoder().decode(data)
        : ArrayBuffer.isView(data)
          ? new TextDecoder().decode(data)
          : null;
  if (text === null) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function reportedSecondsOf(event: Record<string, unknown>, field: string): number | null {
  const usage = event['usage'];
  if (!usage || typeof usage !== 'object') return null;
  const seconds = (usage as Record<string, unknown>)[field];
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/** GPT-Live's active and standby split, only the parts it reported. */
function reportedSplitOf(event: Record<string, unknown>): {
  activeSeconds?: number;
  standbySeconds?: number;
} {
  const activeSeconds = reportedSecondsOf(event, 'active_seconds');
  const standbySeconds = reportedSecondsOf(event, 'standby_seconds');
  return {
    ...(activeSeconds !== null ? { activeSeconds } : {}),
    ...(standbySeconds !== null ? { standbySeconds } : {}),
  };
}

function usageSecondsOf(event: Record<string, unknown>): number | null {
  const seconds = reportedSecondsOf(event, 'seconds');
  return seconds === null ? null : Math.ceil(seconds);
}

function errorCodeOf(event: Record<string, unknown>): string {
  const error = event['error'];
  if (error && typeof error === 'object') {
    const code = (error as Record<string, unknown>)['code'];
    if (typeof code === 'string') return code;
  }
  return '';
}

/**
 * Attaches to the session's sideband and closes it. Resolves once the provider
 * confirms with `session.closed`, says the session does not exist, or the
 * socket ends after the close went out. Rejects with `LiveSessionEndError`
 * when the close could not be delivered at all. A reply the backend is already
 * writing finishes after the close and reports what it used, so its events reach
 * `onResponseEvent` before the provider confirms.
 */
export function endProviderLiveSession(input: {
  provider: ManagedProviderId;
  providerSessionId: string;
  apiKey: string;
  timeoutMs?: number;
  onResponseEvent?: (event: unknown) => void;
  connect?: LiveSidebandConnect;
}): Promise<LiveSessionEnd> {
  const connect = input.connect ?? connectWithPlatformWebSocket;
  const timeoutMs = input.timeoutMs ?? DEFAULT_END_TIMEOUT_MS;
  return new Promise<LiveSessionEnd>((resolve, reject) => {
    let socket: LiveSidebandSocket;
    let closeSent = false;
    let finished = false;
    const finish = (outcome: LiveSessionEnd | LiveSessionEndError): void => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        socket.close();
      } catch {
        // The socket is already gone; nothing is left to release.
      }
      if (outcome instanceof LiveSessionEndError) reject(outcome);
      else resolve(outcome);
    };
    const timer = setTimeout(() => {
      finish(
        closeSent
          ? { result: 'unconfirmed' }
          : new LiveSessionEndError('The live session sideband did not open in time'),
      );
    }, timeoutMs);

    try {
      socket = connect(liveSessionSidebandUrl(input.provider, input.providerSessionId), {
        Authorization: `Bearer ${input.apiKey}`,
      });
    } catch (error) {
      clearTimeout(timer);
      reject(
        new LiveSessionEndError(
          `The live session sideband could not be opened: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
      return;
    }

    socket.onopen = () => {
      try {
        socket.send(JSON.stringify({ type: 'session.close' }));
        closeSent = true;
      } catch (error) {
        finish(
          new LiveSessionEndError(
            `The live session close could not be sent: ${error instanceof Error ? error.message : String(error)}`,
          ),
        );
      }
    };
    socket.onmessage = (message) => {
      const event = readSessionEvent(message.data);
      if (!event) return;
      if (event['type'] === RESPONSE_EVENT) {
        input.onResponseEvent?.(event['event']);
        return;
      }
      if (event['type'] === 'session.closed') {
        finish({
          result: 'closed',
          usageSeconds: usageSecondsOf(event),
          ...reportedSplitOf(event),
          reason: typeof event['reason'] === 'string' ? event['reason'] : null,
        });
        return;
      }
      if (event['type'] === 'error' && /not[_-]?found/i.test(errorCodeOf(event))) {
        finish({ result: 'not_found' });
      }
    };
    socket.onerror = () => {
      if (!closeSent) {
        finish(new LiveSessionEndError('The live session sideband refused the attach'));
      }
    };
    socket.onclose = () => {
      finish(
        closeSent
          ? { result: 'unconfirmed' }
          : new LiveSessionEndError('The live session sideband closed before the attach'),
      );
    };
  });
}

/** The delegate settings GPT-Live's session.update may change on a running session. */
export interface LiveSessionDelegationUpdate {
  model: string;
  max_output_tokens: number;
  reasoning?: { effort: string };
}

/**
 * Moves a running session's Responses delegation to another backend model
 * from the server's sideband, because the browser's data channel is not
 * allowed session.update: it would let the tab choose its own model. GPT-Live
 * answers with `session.updated` and keeps the instructions and tools it had,
 * so the next delegated turn runs on the new model (observed 2026-11-29).
 * Resolves true once the provider confirms, false when it refuses.
 */
export function updateProviderLiveSessionDelegation(input: {
  provider: ManagedProviderId;
  providerSessionId: string;
  apiKey: string;
  delegation: LiveSessionDelegationUpdate;
  timeoutMs?: number;
  connect?: LiveSidebandConnect;
}): Promise<boolean> {
  const connect = input.connect ?? connectWithPlatformWebSocket;
  const timeoutMs = input.timeoutMs ?? DEFAULT_END_TIMEOUT_MS;
  return new Promise<boolean>((resolve, reject) => {
    let socket: LiveSidebandSocket;
    let sent = false;
    let finished = false;
    const finish = (outcome: boolean | LiveSessionEndError): void => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        socket.close();
      } catch {
        // The socket is already gone; nothing is left to release.
      }
      if (outcome instanceof LiveSessionEndError) reject(outcome);
      else resolve(outcome);
    };
    const timer = setTimeout(() => {
      finish(
        new LiveSessionEndError('The live session sideband did not confirm the update in time'),
      );
    }, timeoutMs);
    try {
      socket = connect(liveSessionSidebandUrl(input.provider, input.providerSessionId), {
        Authorization: `Bearer ${input.apiKey}`,
      });
    } catch (error) {
      clearTimeout(timer);
      reject(
        new LiveSessionEndError(
          `The live session sideband could not be opened: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
      return;
    }
    socket.onopen = () => {
      try {
        socket.send(
          JSON.stringify({
            type: 'session.update',
            session: { delegation: { type: 'responses', responses: input.delegation } },
          }),
        );
        sent = true;
      } catch (error) {
        finish(
          new LiveSessionEndError(
            `The live session update could not be sent: ${error instanceof Error ? error.message : String(error)}`,
          ),
        );
      }
    };
    socket.onmessage = (message) => {
      const event = readEvent(message.data);
      if (!event) return;
      if (event['type'] === 'session.updated') finish(true);
      else if (event['type'] === 'error' && sent) finish(false);
    };
    socket.onerror = () =>
      finish(new LiveSessionEndError('The live session sideband refused the attach'));
    socket.onclose = () =>
      finish(new LiveSessionEndError('The live session sideband closed before confirming'));
  });
}

const WATCH_REATTACH_DELAY_MS = 1_000;
const WATCH_REATTACH_LIMIT = 5;

export interface LiveSessionWatch {
  /** Detaches; the session itself goes on. */
  stop(): void;
}

/**
 * Listens to a running session's delegated Responses events from the server's
 * sideband, so what the backend spends is known without asking the tab. A
 * dropped connection is attached again a bounded number of times: the provider
 * replays the last three seconds on every attach, so an event can arrive twice.
 * Detaching leaves the session running.
 */
export function watchProviderLiveSession(input: {
  provider: ManagedProviderId;
  providerSessionId: string;
  apiKey: string;
  onResponseEvent: (event: unknown) => void;
  /** The provider could not be listened to any more while the session may still run. */
  onLost: () => void;
  connect?: LiveSidebandConnect;
}): LiveSessionWatch {
  const connect = input.connect ?? connectWithPlatformWebSocket;
  let socket: LiveSidebandSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let attaches = 0;
  let stopped = false;

  const detach = (): void => {
    const current = socket;
    socket = null;
    if (!current) return;
    current.onopen = null;
    current.onmessage = null;
    current.onerror = null;
    current.onclose = null;
    try {
      current.close();
    } catch {
      // The socket is already gone; nothing is left to release.
    }
  };
  const stop = (): void => {
    stopped = true;
    if (retry) clearTimeout(retry);
    detach();
  };
  const dropped = (): void => {
    if (stopped || retry) return;
    detach();
    if (attaches > WATCH_REATTACH_LIMIT) {
      stop();
      input.onLost();
      return;
    }
    retry = setTimeout(() => {
      retry = null;
      attach();
    }, WATCH_REATTACH_DELAY_MS);
  };
  const attach = (): void => {
    attaches += 1;
    try {
      socket = connect(liveSessionSidebandUrl(input.provider, input.providerSessionId), {
        Authorization: `Bearer ${input.apiKey}`,
      });
    } catch {
      dropped();
      return;
    }
    socket.onmessage = (message) => {
      const event = readSessionEvent(message.data);
      if (!event) return;
      if (event['type'] === RESPONSE_EVENT) input.onResponseEvent(event['event']);
      else if (
        event['type'] === 'session.closed' ||
        (event['type'] === 'error' && /not[_-]?found/i.test(errorCodeOf(event)))
      ) {
        stop();
      }
    };
    socket.onerror = dropped;
    socket.onclose = dropped;
  };
  attach();
  return { stop };
}
