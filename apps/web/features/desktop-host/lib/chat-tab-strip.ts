/**
 * Whether this window is showing the chats it has opened as tabs.
 *
 * The list is the same order Previous Tab and Next Tab walk. New Chat, Reload
 * and Settings load a whole new page, so the list is kept for the window in
 * sessionStorage, which ends with the window and is not shared with another.
 */

type ChatTabStrip = {
  visible: boolean;
  tabs: readonly string[];
  closed: readonly string[];
};

/** `agi.` matches APP_STORAGE_KEY_PATTERNS in authentication-store.ts, so signing out removes it. */
const STORAGE_KEY = 'agi.chat-tabs';
const EMPTY_STRIP: ChatTabStrip = { visible: false, tabs: [], closed: [] };

let known: ChatTabStrip | null = null;
const listeners = new Set<() => void>();

function readIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

function readStored(): ChatTabStrip {
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!stored || typeof stored !== 'object') return EMPTY_STRIP;
    const { visible, tabs, closed } = stored as Record<string, unknown>;
    return { visible: visible === true, tabs: readIds(tabs), closed: readIds(closed) };
  } catch {
    return EMPTY_STRIP;
  }
}

function change(next: ChatTabStrip): void {
  known = next;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Without storage the list still holds for as long as this page does.
  }
  for (const listener of listeners) listener();
}

export function subscribeChatTabs(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getChatTabs(): ChatTabStrip {
  known ??= readStored();
  return known;
}

export function getServerChatTabs(): ChatTabStrip {
  return EMPTY_STRIP;
}

export function setChatTabIds(tabs: readonly string[]): void {
  const strip = getChatTabs();
  if (strip.tabs.length === tabs.length && strip.tabs.every((id, index) => id === tabs[index])) {
    return;
  }
  change({ ...strip, tabs: [...tabs] });
}

export function rememberChatTab(id: string): void {
  const strip = getChatTabs();
  if (strip.tabs.includes(id)) return;
  change({ ...strip, tabs: [...strip.tabs, id] });
}

export function closeChatTab(id: string): void {
  const strip = getChatTabs();
  if (!strip.tabs.includes(id)) return;
  change({
    ...strip,
    tabs: strip.tabs.filter((tab) => tab !== id),
    closed: [...strip.closed, id],
  });
}

export function closeOtherChatTabs(activeId: string | null): void {
  const strip = getChatTabs();
  if (!activeId || !strip.tabs.includes(activeId)) return;
  const removed = strip.tabs.filter((id) => id !== activeId);
  if (removed.length === 0) return;
  change({
    ...strip,
    tabs: strip.tabs.filter((id) => id === activeId),
    closed: [...strip.closed, ...removed],
  });
}

export function closeChatTabsToTheRight(activeId: string | null): void {
  const strip = getChatTabs();
  if (!activeId) return;
  const index = strip.tabs.indexOf(activeId);
  if (index < 0) return;
  const removed = strip.tabs.slice(index + 1);
  if (removed.length === 0) return;
  change({
    ...strip,
    tabs: strip.tabs.slice(0, index + 1),
    closed: [...strip.closed, ...removed],
  });
}

/** Puts the most recently closed chat back on the list. */
export function reopenClosedChatTab(): string | null {
  const strip = getChatTabs();
  const id = strip.closed[strip.closed.length - 1];
  if (!id) return null;
  change({
    ...strip,
    closed: strip.closed.slice(0, -1),
    tabs: strip.tabs.includes(id) ? strip.tabs : [...strip.tabs, id],
    visible: true,
  });
  return id;
}

export function toggleChatTabsVisible(): void {
  const strip = getChatTabs();
  change({ ...strip, visible: !strip.visible });
}

/** The chats belong to one account and one workspace, so the list goes with either. */
export function invalidateChatTabs(): void {
  change(EMPTY_STRIP);
}
