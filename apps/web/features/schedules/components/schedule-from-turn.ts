'use client';

import { createContext, useContext } from 'react';
import { SCHEDULES_PATH } from '../lib/schedule-links';

export { SCHEDULES_PATH } from '../lib/schedule-links';
export const SCHEDULE_DRAFT_QUERY_PARAM = 'draft';

const SCHEDULE_DRAFT_KEY_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/** Under agi:, so signing out clears it with the rest of the app's storage. */
function scheduleDraftStorageKey(key: string): string {
  return `agi:schedule-draft:${key}`;
}

export interface ScheduleFromTurn {
  schedule: (assistantMessageId: string) => void;
}

const ScheduleFromTurnContext = createContext<ScheduleFromTurn | null>(null);

export const ScheduleFromTurnProvider = ScheduleFromTurnContext.Provider;

export function useScheduleFromTurn(): ScheduleFromTurn | null {
  return useContext(ScheduleFromTurnContext);
}

/**
 * Hands a prompt to the schedules page and returns the address to open it at.
 * The prompt stays in this tab's session storage; the address carries only an
 * opaque key, so the prompt never reaches history, logs or a referrer
 * (WEB-SCHEDULE-PROMPT-IN-URL-01). Without storage the page opens empty.
 */
export function scheduleFromPromptHref(prompt: string): string {
  const key = crypto.randomUUID();
  try {
    window.sessionStorage.setItem(scheduleDraftStorageKey(key), prompt);
  } catch {
    return SCHEDULES_PATH;
  }
  const params = new URLSearchParams({ [SCHEDULE_DRAFT_QUERY_PARAM]: key });
  return `${SCHEDULES_PATH}?${params.toString()}`;
}

/**
 * Reads the handed-over prompt and removes it from storage in the same step, so
 * it never outlives the page that took it, whether or not a form is seeded. The
 * key comes from the address, so one this app could not have made reads nothing.
 */
export function takeScheduleDraftPrompt(key: string | null): string | null {
  if (!key || !SCHEDULE_DRAFT_KEY_PATTERN.test(key) || typeof window === 'undefined') return null;
  const storageKey = scheduleDraftStorageKey(key);
  try {
    const prompt = window.sessionStorage.getItem(storageKey);
    window.sessionStorage.removeItem(storageKey);
    return prompt;
  } catch {
    return null;
  }
}

export function promptBeforeReply(
  messages: ReadonlyArray<{ id: string; role: string; content: string }>,
  assistantMessageId: string,
): string | null {
  const index = messages.findIndex((message) => message.id === assistantMessageId);
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const message = messages[cursor]!;
    if (message.role === 'user') return message.content.trim() || null;
  }
  return null;
}
