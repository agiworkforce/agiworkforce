import 'server-only';

import type { AgentComputerContinuation } from '@agiworkforce/cloud-contracts';

import { claimOwedContinuation, settleOwedContinuation } from '@/lib/e2b/agent-home-control';

import type { AgentContinuationResult } from './agent-continuation';

/**
 * Starts the turn that carries on once control of a cloud computer is back with
 * the agent, once per take-over. The claim is atomic, so a return and a close
 * that race, or a return and the lapse sweep, start one turn; control that was
 * never taken starts none. A turn that could not be started leaves the
 * continuation owed, and the next return or sweep tries again.
 */
export async function resumeWaitingRun(input: {
  userId: string;
  agentId: string;
  start: () => Promise<AgentContinuationResult>;
}): Promise<AgentComputerContinuation> {
  const claim = await claimOwedContinuation(input.userId, input.agentId);
  if (claim === 'not-owed') return 'none';
  if (claim === 'in-progress') return 'resuming';
  if (claim === 'unavailable') return 'not-started';
  let started = false;
  try {
    started = (await input.start()).started;
  } finally {
    await settleOwedContinuation(input.userId, input.agentId, started);
  }
  return started ? 'started' : 'not-started';
}
