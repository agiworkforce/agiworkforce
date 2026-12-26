'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  COUNCIL_LIMITS,
  type CouncilConfig,
  type CouncilEstimateReply,
} from '@agiworkforce/cloud-contracts';

import { councilApi, type CouncilApi } from '../lib/council-client';
import { isUsableConfig } from '../lib/council-config';

export const COUNCIL_ESTIMATE_DELAY_MS = 500;
/** The request's length changes with every key; the estimate only needs its size. */
const OBJECTIVE_STEP_CHARS = 200;

export interface CouncilEstimateState {
  reply: CouncilEstimateReply | null;
  /** True while the figures shown are for an earlier configuration. */
  pending: boolean;
  failed: boolean;
  retry: () => void;
}

interface EstimateInput {
  enabled: boolean;
  /** Null for the Default Council. */
  config: CouncilConfig | null;
  objectiveChars: number;
  conversationId: string | null;
}

/** The figures for a configuration, asked for once the person stops changing it. */
export function useCouncilEstimate(
  { enabled, config, objectiveChars, conversationId }: EstimateInput,
  api: CouncilApi = councilApi,
): CouncilEstimateState {
  const [reply, setReply] = useState<CouncilEstimateReply | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const first = useRef(true);
  const chars = Math.min(
    Math.ceil(objectiveChars / OBJECTIVE_STEP_CHARS) * OBJECTIVE_STEP_CHARS,
    COUNCIL_LIMITS.maxObjectiveChars,
  );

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
              ...(conversationId ? { conversationId } : {}),
            },
            controller.signal,
          )
          .then(
            (next) => {
              if (controller.signal.aborted) return;
              setReply(next);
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
  }, [api, attempt, chars, config, conversationId, enabled]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { reply, pending, failed, retry };
}
