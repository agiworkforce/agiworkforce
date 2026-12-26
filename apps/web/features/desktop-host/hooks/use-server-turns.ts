'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';
import {
  CloudCodeApiError,
  createManagedCloudAgentRunClient,
  isCloudCodeTurnLive,
  ManagedCloudAgentRunHttpError,
} from '@agiworkforce/cloud-contracts';
import { TERMINAL_AGENT_TASK_STATES } from '@agiworkforce/types';
import {
  cancelCloudRunAndConfirm,
  CLOUD_STOP_FAILED_MESSAGE,
  CLOUD_STOP_UNCONFIRMED_MESSAGE,
} from '@/features/chat/lib/cancel-cloud-run';
import { createOwnedCloudCodeApi } from '@/features/code/services/cloud-code-api';
import {
  announceInFlightTurnSettled,
  askWhetherTurnIsRunning,
  IN_FLIGHT_TURN_RECHECK_MS,
  isRunWorking,
} from '@/lib/hooks/inFlightTurnRecovery';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { useSession } from '@/lib/identity/client';
import { createRequestAuthority, type RequestAuthority } from '@/lib/identity/request-authority';
import { useSessionSnapshot } from '@/lib/identity/useSessionSnapshot';
import { onAppCommand } from '@shared/lib/app-commands';
import {
  closeServerTurns,
  confirmServerTurnRunning,
  isUnattendedServerTurn,
  onServerTurnsChanged,
  onStopServerTurn,
  openServerTurns,
  settleServerTurn,
  unattendedServerTurns,
  type ServerTurn,
} from '@shared/lib/server-turns';
import { useChatStore } from '@shared/stores/web-chat-store';

/** A page that saw a turn end is ahead of the server, which still closes the run. */
const ENDED_TURN_CHECK_MS = 2_000;
/** How long a turn may take to appear on the server after it was sent. */
const TURN_START_GRACE_MS = 15_000;
const STOP_RECHECK_MS = 1_000;
const STOP_ATTEMPTS = 30;

type Answer = { state: 'working' | 'ended' | 'unknown'; runId?: string };

function runClient(authority: RequestAuthority) {
  return createManagedCloudAgentRunClient({
    getAuthToken: authority.getToken,
    fetchImpl: authority.fetch,
    decorateMutationHeaders: addCsrfHeaders,
  });
}

function isGone(error: unknown): boolean {
  return (
    (error instanceof ManagedCloudAgentRunHttpError || error instanceof CloudCodeApiError) &&
    error.status === 404
  );
}

async function ask(turn: ServerTurn, authority: RequestAuthority): Promise<Answer> {
  const notFound: Answer = {
    state: Date.now() - turn.since < TURN_START_GRACE_MS ? 'unknown' : 'ended',
  };
  if (turn.kind === 'code') {
    const api = createOwnedCloudCodeApi(() => authority);
    const { turns } = await api.get(turn.id);
    const latest = turn.runId ? turns.find(({ turnId }) => turnId === turn.runId) : turns.at(-1);
    if (latest && isCloudCodeTurnLive(latest, Date.now())) {
      return { state: 'working', runId: latest.turnId };
    }
    if (turn.runId) return { state: 'ended' };
    return latest && Date.parse(latest.createdAt) >= turn.since ? { state: 'ended' } : notFound;
  }
  if (turn.runId) {
    const { run } = await runClient(authority).getRun(turn.runId, { limit: 1 });
    if (isRunWorking(run)) return { state: 'working', runId: turn.runId };
    const waits = !TERMINAL_AGENT_TASK_STATES.has(run.state);
    return turn.resumed && waits ? notFound : { state: 'ended' };
  }
  const found = await askWhetherTurnIsRunning(turn.id, authority.signal, authority.fetch);
  if (!found.verified) return { state: 'unknown' };
  if (found.verdict === 'running') {
    return { state: 'working', ...(found.runId ? { runId: found.runId } : {}) };
  }
  return found.verdict === 'stalled' ? { state: 'ended' } : notFound;
}

/**
 * Looks after what our servers still do for this account and no page shows any
 * more, so that it is reported to the shell and Stop reaches it.
 */
export function useServerTurns(): void {
  const { isLoaded, isSignedIn, userId } = useSession();
  const captureSession = useSessionSnapshot();
  const account = isSignedIn ? (userId ?? null) : null;

  useEffect(() => {
    if (!isLoaded) return undefined;
    void openServerTurns(account);
    return closeServerTurns;
  }, [isLoaded, account]);

  useEffect(() => {
    if (!account) return undefined;
    const checks = new Map<string, { since: number; timer: ReturnType<typeof setTimeout> }>();
    const stopping = new Set<string>();
    let gone = false;
    const keyOf = (turn: ServerTurn): string => `${turn.kind}:${turn.id}`;
    const isMine = (turn: ServerTurn): boolean => !gone && isUnattendedServerTurn(turn);

    const withAuthority = async <Result>(
      work: (authority: RequestAuthority) => Promise<Result>,
    ): Promise<Result | null> => {
      const session = captureSession();
      if (!session) return null;
      const authority = createRequestAuthority(session);
      try {
        return await work(authority);
      } finally {
        authority.retire();
      }
    };

    const learn = async (turn: ServerTurn): Promise<Answer> => {
      try {
        return (await withAuthority((authority) => ask(turn, authority))) ?? { state: 'unknown' };
      } catch (error) {
        return { state: isGone(error) ? 'ended' : 'unknown' };
      }
    };

    const finish = (turn: ServerTurn, wasShown: boolean): void => {
      if (!isMine(turn)) return;
      settleServerTurn(turn);
      if (turn.kind !== 'chat' || !wasShown) return;
      const { stopStreaming, setLoading } = useChatStore.getState();
      stopStreaming(turn.id);
      setLoading(false, turn.id);
      announceInFlightTurnSettled(turn.id);
    };

    const check = async (turn: ServerTurn & { running: boolean }): Promise<void> => {
      const answer = await learn(turn);
      if (!isMine(turn)) return;
      if (answer.state === 'ended') {
        finish(turn, turn.running);
        return;
      }
      if (answer.state === 'working') confirmServerTurnRunning(turn, answer.runId);
      schedule(turn, IN_FLIGHT_TURN_RECHECK_MS);
    };

    const schedule = (turn: ServerTurn & { running: boolean }, delay: number): void => {
      const key = keyOf(turn);
      clearTimeout(checks.get(key)?.timer);
      const timer = setTimeout(() => {
        const current = unattendedServerTurns().find((other) => keyOf(other) === key);
        if (current) void check({ ...current });
      }, delay);
      checks.set(key, { since: turn.since, timer });
    };

    const follow = (): void => {
      const turns = new Map(unattendedServerTurns().map((turn) => [keyOf(turn), turn]));
      for (const [key, { since, timer }] of checks) {
        if (turns.get(key)?.since === since) continue;
        clearTimeout(timer);
        checks.delete(key);
      }
      for (const [key, turn] of turns) {
        if (!checks.has(key)) schedule(turn, turn.running ? 0 : ENDED_TURN_CHECK_MS);
      }
    };

    const wait = (): Promise<void> =>
      new Promise((resolve) => setTimeout(resolve, STOP_RECHECK_MS));

    const cancel = async (turn: ServerTurn): Promise<boolean> => {
      const { runId } = turn;
      if (turn.kind === 'chat') {
        if (!runId) return false;
        return (
          (await withAuthority((authority) =>
            cancelCloudRunAndConfirm(runClient(authority), runId),
          )) === true
        );
      }
      await withAuthority((authority) =>
        createOwnedCloudCodeApi(() => authority).cancelAgentTurn(turn.id, runId),
      );
      for (let attempt = 0; attempt < STOP_ATTEMPTS && isMine(turn); attempt += 1) {
        const { state } = await learn({ ...turn, since: 0 });
        if (state === 'ended') return true;
        await wait();
      }
      return false;
    };

    const stop = async (turn: ServerTurn): Promise<void> => {
      const key = `${keyOf(turn)}:${turn.since}`;
      if (stopping.has(key)) return;
      stopping.add(key);
      try {
        let named = { ...turn };
        for (
          let attempt = 0;
          attempt < STOP_ATTEMPTS && named.kind === 'chat' && !named.runId;
          attempt += 1
        ) {
          const answer = await learn(named);
          if (!isMine(named)) return;
          if (answer.state === 'ended') return finish(named, true);
          if (answer.runId) named = { ...named, runId: answer.runId };
          else await wait();
          if (!isMine(named)) return;
        }
        if (await cancel(named)) finish(named, true);
        else if (isMine(named)) toast.error(CLOUD_STOP_UNCONFIRMED_MESSAGE);
      } catch {
        const { state } = await learn(turn);
        if (state === 'ended') finish(turn, true);
        else if (isMine(turn)) toast.error(CLOUD_STOP_FAILED_MESSAGE);
      } finally {
        stopping.delete(key);
      }
    };

    follow();
    const releases = [
      onServerTurnsChanged(follow),
      onStopServerTurn((turn) => void stop(turn)),
      onAppCommand('stop-running-turns', () => {
        for (const turn of unattendedServerTurns()) void stop(turn);
      }),
    ];
    return () => {
      gone = true;
      for (const release of releases) release();
      for (const { timer } of checks.values()) clearTimeout(timer);
    };
  }, [account, captureSession]);
}
