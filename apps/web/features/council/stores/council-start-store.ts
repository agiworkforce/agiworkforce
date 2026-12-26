'use client';

import { create } from 'zustand';
import type { CouncilConfig } from '@agiworkforce/cloud-contracts';

/** A council that was asked for and of which the server has not said whether it began. */
export interface CouncilStart {
  /** The saved message the question hangs under. Nothing of the turn itself is saved for sure. */
  parentId: string | null;
  /** A try got no answer, so it may have begun all the same. */
  unanswered: boolean;
  /** The person pressed Stop meanwhile. It is passed on once there is a council to stop. */
  stopped: boolean;
}

/** By the message the council will write into. */
export const useCouncilStartStore = create<{ starts: Record<string, CouncilStart> }>()(() => ({
  starts: {},
}));

export function beginCouncilStart(messageId: string, parentId: string | null): void {
  useCouncilStartStore.setState(({ starts }) => ({
    starts: { ...starts, [messageId]: { parentId, unanswered: false, stopped: false } },
  }));
}

export function changeCouncilStart(
  messageId: string,
  change: Partial<Pick<CouncilStart, 'unanswered' | 'stopped'>>,
): void {
  useCouncilStartStore.setState(({ starts }) => {
    const start = starts[messageId];
    return start ? { starts: { ...starts, [messageId]: { ...start, ...change } } } : {};
  });
}

export function endCouncilStart(messageId: string): void {
  useCouncilStartStore.setState(({ starts }) => {
    const { [messageId]: _ended, ...others } = starts;
    return { starts: others };
  });
}

/** What the next message of a chat hangs under, given its last one: never a turn that may not be saved. */
export function savedParent(messageId: string | null): string | null {
  const start = messageId === null ? undefined : useCouncilStartStore.getState().starts[messageId];
  return start ? start.parentId : messageId;
}

/** A start that was given up on without an answer. Sent again under its ids, it is the same council. */
export interface UnansweredStart {
  userMessageId: string;
  assistantMessageId: string;
  objective: string;
  config: CouncilConfig | null;
}

const unansweredStarts = new Map<string, UnansweredStart>();

export function rememberUnansweredStart(conversationId: string, start: UnansweredStart): void {
  unansweredStarts.set(conversationId, start);
}

/** The start the same words repeat. Asked for once: whatever comes of it settles it. */
export function takeUnansweredStart(
  conversationId: string,
  objective: string,
  config: CouncilConfig | null,
): UnansweredStart | null {
  const start = unansweredStarts.get(conversationId);
  if (!start || start.objective !== objective || start.config !== config) return null;
  unansweredStarts.delete(conversationId);
  return start;
}

export function forgetUnansweredStarts(): void {
  unansweredStarts.clear();
}
