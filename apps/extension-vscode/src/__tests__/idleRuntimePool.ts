import type { TurnLease } from '../integrations/localRuntimePool';

export function idleRuntimePool() {
  return {
    restartIsWaiting: () => false,
    runningReplies: () => 0,
    startingTurn: async (): Promise<TurnLease> => ({
      started: () => undefined,
      done: () => undefined,
    }),
  };
}
