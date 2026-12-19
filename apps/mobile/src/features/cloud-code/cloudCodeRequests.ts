import { useSyncExternalStore } from 'react';
import { createStore } from '@agiworkforce/client-runtime/state';
import {
  CLOUD_CODE_TURN_STILL_RUNNING_CODE,
  CloudCodeApiError,
} from '@agiworkforce/cloud-contracts';
import { subscribeCloudAccountEpochChange } from '@/src/features/auth/services/cloudAccountSession';

type CloudCodeRequest =
  | { kind: 'send'; goal: string; baseline: string | null }
  | { kind: 'approve' | 'reject'; approvalKey: string };

type PendingRequest = CloudCodeRequest & { controller: AbortController };
interface RefusedSend {
  goal: string;
  message: string;
}

interface CloudCodeRequests {
  pending: ReadonlyMap<string, PendingRequest>;
  refused: ReadonlyMap<string, RefusedSend>;
}

const emptyRequests: CloudCodeRequests = { pending: new Map(), refused: new Map() };
const requests = createStore(emptyRequests);

/**
 * The key a goal was first sent with, kept until the server has accepted it or
 * definitely refused it, so sending the same goal again names the same turn
 * instead of starting a second paid one.
 */
const sendKeys = new Map<string, { fingerprint: string; key: string }>();

subscribeCloudAccountEpochChange(() => {
  const active = requests.getState().pending;
  requests.setState(() => emptyRequests);
  sendKeys.clear();
  for (const request of active.values()) request.controller.abort();
});

export function useCloudCodeRequests() {
  return useSyncExternalStore(requests.subscribe, requests.getState);
}

export function isCloudCodeTurnStillRunning(error: unknown): boolean {
  return error instanceof CloudCodeApiError && error.code === CLOUD_CODE_TURN_STILL_RUNNING_CODE;
}

export function beginCloudCodeRequest(sessionId: string, input: CloudCodeRequest) {
  if (requests.getState().pending.has(sessionId)) return null;
  const request: PendingRequest = { ...input, controller: new AbortController() };
  requests.setState((current) => ({
    ...current,
    pending: new Map(current.pending).set(sessionId, request),
  }));
  return {
    request,
    signal: request.controller.signal,
    finish: (refused?: RefusedSend) => {
      requests.setState((current) => {
        if (current.pending.get(sessionId) !== request) return current;
        const pending = new Map(current.pending);
        pending.delete(sessionId);
        return {
          pending,
          refused: refused ? new Map(current.refused).set(sessionId, refused) : current.refused,
        };
      });
    },
  };
}

export function takeRefusedCloudCodeSend(sessionId: string): RefusedSend | undefined {
  const entry = requests.getState().refused.get(sessionId);
  if (entry) {
    requests.setState((current) => {
      const refused = new Map(current.refused);
      refused.delete(sessionId);
      return { ...current, refused };
    });
  }
  return entry;
}

export function cloudCodeSendFingerprint(
  goal: string,
  model: string,
  options: object = {},
): string {
  return JSON.stringify([goal.trim(), model, options]);
}

export function cloudCodeSendKey(sessionId: string, fingerprint: string, mint: () => string) {
  const held = sendKeys.get(sessionId);
  if (held?.fingerprint === fingerprint) return held.key;
  const key = mint();
  sendKeys.set(sessionId, { fingerprint, key });
  return key;
}

export function releaseCloudCodeSendKey(sessionId: string, fingerprint: string): void {
  if (sendKeys.get(sessionId)?.fingerprint === fingerprint) sendKeys.delete(sessionId);
}

/**
 * Whether a failed send may still have started its turn: the connection was
 * lost before an answer (status 0) or the server failed after accepting it.
 * A 409 is a refusal: a resend under the same key is answered with the turn it
 * started, so a conflict means this send never ran.
 */
export function cloudCodeSendMayHaveLanded(error: unknown): boolean {
  return error instanceof CloudCodeApiError && (error.status === 0 || error.status >= 500);
}

/**
 * Re-reads the session after an uncertain send and reports whether a turn for
 * this goal started after the turn that was latest when it was sent.
 */
export async function cloudCodeSendLanded(
  readTurns: () => Promise<readonly { turnId: string; goal: string }[]>,
  goal: string,
  baseline: string | null,
): Promise<boolean> {
  let turns: readonly { turnId: string; goal: string }[];
  try {
    turns = await readTurns();
  } catch {
    return false;
  }
  const start = baseline === null ? 0 : turns.findIndex((turn) => turn.turnId === baseline) + 1;
  if (baseline !== null && start === 0) return false;
  const sent = goal.trim();
  return turns.slice(start).some((turn) => turn.goal.trim() === sent);
}
