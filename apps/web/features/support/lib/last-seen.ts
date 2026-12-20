/**
 * The highest seq the customer has had on screen, per conversation. The server
 * keeps no read marker, so this device remembers it; another device simply
 * shows the conversation as having news until it is opened there.
 */
const STORAGE_KEY = 'agi.support.last-seen.v1';
const MAX_ENTRIES = 50;

type SeenMap = Record<string, number>;

function read(): SeenMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const map: SeenMap = {};
    for (const [id, seq] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof seq === 'number' && Number.isInteger(seq) && seq >= 0) map[id] = seq;
    }
    return map;
  } catch {
    return {};
  }
}

export function lastSeenSeq(conversationId: string): number {
  return read()[conversationId] ?? 0;
}

export function markConversationSeen(conversationId: string, seq: number): void {
  const map = read();
  if ((map[conversationId] ?? 0) >= seq) return;
  map[conversationId] = seq;
  const ids = Object.keys(map);
  if (ids.length > MAX_ENTRIES) {
    for (const id of ids.slice(0, ids.length - MAX_ENTRIES)) delete map[id];
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Storage blocked: unread markers fall back to "has news".
  }
}

export function hasUnseenActivity(conversationId: string, lastSeq: number): boolean {
  return lastSeq > lastSeenSeq(conversationId);
}
