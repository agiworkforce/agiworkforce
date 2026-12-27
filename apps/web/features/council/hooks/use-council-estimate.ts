'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COUNCIL_LIMITS,
  type CouncilConfig,
  type CouncilEstimateReply,
  type CouncilSpendLimit,
} from '@agiworkforce/cloud-contracts';
import { councilTextSize } from '@agiworkforce/client-runtime';

import { councilApi, type CouncilApi } from '../lib/council-client';
import { isUsableConfig } from '../lib/council-config';

export const COUNCIL_ESTIMATE_DELAY_MS = 500;
/** The request's length changes with every key; the estimate only needs its size. */
const OBJECTIVE_STEP_CHARS = 200;

export interface CouncilEstimateState {
  reply: CouncilEstimateReply | null;
  /** Where the figures say this council stops. Null while they are for another one. */
  limit: CouncilSpendLimit | null;
  /** True while the figures shown are for an earlier configuration. */
  pending: boolean;
  failed: boolean;
  retry: () => void;
}

interface EstimateInput {
  enabled: boolean;
  /** Null for the Default Council. */
  config: CouncilConfig | null;
  objective: string;
  conversationId: string | null;
  /** The project a chat that is not saved yet belongs to. */
  projectId: string | null;
}

const inSteps = (chars: number) =>
  Math.min(
    Math.ceil(chars / OBJECTIVE_STEP_CHARS) * OBJECTIVE_STEP_CHARS,
    COUNCIL_LIMITS.maxObjectiveChars,
  );

/** The figures for a configuration, asked for once the person stops changing it. */
export function useCouncilEstimate(
  { enabled, config, objective, conversationId, projectId }: EstimateInput,
  api: CouncilApi = councilApi,
): CouncilEstimateState {
  const [answered, setAnswered] = useState<{
    reply: CouncilEstimateReply;
    config: CouncilConfig | null;
    conversationId: string | null;
    projectId: string | null;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const first = useRef(true);
  const size = useMemo(() => councilTextSize(objective), [objective]);
  const chars = inSteps(size.objectiveChars);
  const dense = inSteps(size.denseChars);

  useEffect(() => {
    if (!enabled) return undefined;
    if (config !== null && !isUsableConfig(config)) {
      setPending(false);
      return undefined;
    }
    const controller = new AbortController();
    setPending(true);
    const timer = setTimeout(
      () => {
        first.current = false;
        api
          .estimate(
            {
              ...(config ? { config } : {}),
              objectiveChars: chars,
              ...(dense > 0 ? { denseChars: dense } : {}),
              ...(conversationId ? { conversationId } : {}),
              ...(projectId ? { projectId } : {}),
            },
            controller.signal,
          )
          .then(
            (next) => {
              if (controller.signal.aborted) return;
              setAnswered({ reply: next, config, conversationId, projectId });
              setFailed(false);
              setPending(false);
            },
            () => {
              if (controller.signal.aborted) return;
              setFailed(true);
              setPending(false);
            },
          );
      },
      first.current ? 0 : COUNCIL_ESTIMATE_DELAY_MS,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, attempt, chars, config, conversationId, dense, enabled, projectId]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const current =
    answered !== null &&
    answered.config === config &&
    answered.conversationId === conversationId &&
    answered.projectId === projectId;
  return {
    reply: answered?.reply ?? null,
    limit: current ? answered.reply.estimate.suggestedLimit : null,
    pending,
    failed,
    retry,
  };
}
