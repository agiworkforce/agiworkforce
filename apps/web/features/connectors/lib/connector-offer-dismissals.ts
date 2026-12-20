'use client';

/**
 * Replies whose Connect card the person dismissed with "Not now", kept on this
 * device for thirty days and cleared on sign-out. A reply id is unique to one
 * account's chat, so the list never hides another account's card.
 */

const STORAGE_KEY = 'agi.connector-offer.dismissed';
const MAX_ENTRIES = 200;
export const CONNECTOR_OFFER_DISMISSAL_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface Dismissal {
  id: string;
  at: number;
}

function read(now: number): Dismissal[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is Dismissal =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as Dismissal).id === 'string' &&
        typeof (entry as Dismissal).at === 'number' &&
        now - (entry as Dismissal).at <= CONNECTOR_OFFER_DISMISSAL_TTL_MS &&
        (entry as Dismissal).at <= now,
    );
  } catch {
    return [];
  }
}

export function connectorOfferDismissed(messageId: string, now: number = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  return read(now).some((entry) => entry.id === messageId);
}

export function dismissConnectorOffer(messageId: string, now: number = Date.now()): void {
  try {
    const kept = read(now).filter((entry) => entry.id !== messageId);
    kept.push({ id: messageId, at: now });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(kept.slice(-MAX_ENTRIES)));
  } catch {
    // Not remembered past this page; the card is still hidden now.
  }
}

export function clearConnectorOfferDismissals(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing stored.
  }
}
