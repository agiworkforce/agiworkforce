'use client';

import { create } from 'zustand';

/** A council that was asked for and of which the server has not said whether it began. */
export interface CouncilStart {
  /** A try got no answer, so it may have begun all the same. */
  unanswered: boolean;
  /** The person pressed Stop meanwhile. It is passed on once there is a council to stop. */
  stopped: boolean;
}

/** By the message the council will write into. */
export const useCouncilStartStore = create<{ starts: Record<string, CouncilStart> }>()(() => ({
  starts: {},
}));

export function changeCouncilStart(messageId: string, change: Partial<CouncilStart>): void {
  useCouncilStartStore.setState(({ starts }) => ({
    starts: {
      ...starts,
      [messageId]: { unanswered: false, stopped: false, ...starts[messageId], ...change },
    },
  }));
}

export function endCouncilStart(messageId: string): void {
  useCouncilStartStore.setState(({ starts }) => {
    const { [messageId]: _ended, ...others } = starts;
    return { starts: others };
  });
}
