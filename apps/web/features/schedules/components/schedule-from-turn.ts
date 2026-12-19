'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { SCHEDULES_PATH } from '../lib/schedule-links';

export { SCHEDULES_PATH } from '../lib/schedule-links';
/**
 * The query carries an opaque draft id, never the prompt: a URL lands in history,
 * logs and referrers, and a prompt can hold anything the person typed. The text
 * waits in this tab's sessionStorage until the schedules page reads it.
 */
export const SCHEDULE_DRAFT_QUERY_PARAM = 'fromDraft';
const SCHEDULE_DRAFT_STORAGE_PREFIX = 'agi.schedule-draft.';
const DRAFT_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

function sessionStore(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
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
 * Where to open the schedules page with `prompt` filled in. When this tab cannot
 * keep the draft, the page opens empty rather than carrying the text in the URL.
 */
export function scheduleFromPromptHref(prompt: string): string {
  const store = sessionStore();
  if (!store) return SCHEDULES_PATH;
  const id = crypto.randomUUID();
  try {
    store.setItem(`${SCHEDULE_DRAFT_STORAGE_PREFIX}${id}`, prompt);
  } catch {
    return SCHEDULES_PATH;
  }
  return `${SCHEDULES_PATH}?${SCHEDULE_DRAFT_QUERY_PARAM}=${encodeURIComponent(id)}`;
}

export function readScheduleDraft(id: string | null): string | null {
  if (!id || !DRAFT_ID_PATTERN.test(id)) return null;
  return sessionStore()?.getItem(`${SCHEDULE_DRAFT_STORAGE_PREFIX}${id}`) ?? null;
}

/** The handed-over prompt, read once and then cleared from the tab. */
export function useScheduleDraft(id: string | null): string | null {
  const [draft] = useState(() => readScheduleDraft(id));
  useEffect(() => {
    if (!id || !DRAFT_ID_PATTERN.test(id)) return;
    try {
      sessionStore()?.removeItem(`${SCHEDULE_DRAFT_STORAGE_PREFIX}${id}`);
    } catch {
      // The draft is already in state; a storage that refuses removal only keeps it longer.
    }
  }, [id]);
  return draft;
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
