'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CouncilAgentReply, CouncilRun } from '@agiworkforce/cloud-contracts';

import { councilApi, type CouncilApi } from '../lib/council-client';

export interface CouncilAgentState {
  reply: CouncilAgentReply | null;
  error: unknown;
  retry: () => void;
}

/**
 * One agent's own conversation. It is read again only when something of that
 * agent changed, not each time the council around it did.
 */
export function useCouncilAgent(
  run: CouncilRun,
  agentId: string,
  api: CouncilApi = councilApi,
): CouncilAgentState {
  const [reply, setReply] = useState<CouncilAgentReply | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const mark = useMemo(
    () =>
      JSON.stringify([
        run.agents.find((agent) => agent.id === agentId)?.status,
        run.tasks
          .filter((task) => task.agentId === agentId)
          .map((task) => [task.id, task.status, task.outputChars, task.attempt]),
        run.messages.filter(
          (message) =>
            message.fromAgentId === agentId ||
            message.toAgentId === agentId ||
            (message.toAgentId === null && message.author !== 'council'),
        ).length,
      ]),
    [agentId, run],
  );

  useEffect(() => {
    setReply(null);
    setError(null);
  }, [agentId]);

  useEffect(() => {
    const controller = new AbortController();
    api.agent(run.id, agentId, controller.signal).then(
      (next) => {
        if (controller.signal.aborted) return;
        setReply(next);
        setError(null);
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) setError(failure);
      },
    );
    return () => controller.abort();
  }, [agentId, api, attempt, mark, run.id]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((value) => value + 1);
  }, []);
  return { reply, error, retry };
}
