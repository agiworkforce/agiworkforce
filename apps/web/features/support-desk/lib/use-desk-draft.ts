'use client';

import { useCallback, useEffect, useState } from 'react';

import { newClientId } from './desk-api';

/**
 * An unsent reply or note, kept per case and per composer in this tab's session
 * storage so a refresh, a poll or switching cases does not lose it, and dropped
 * when the tab closes. The client id is created with the draft and kept until the
 * send succeeds, so a send retried after a lost response is the same message.
 */

export type DraftMode = 'reply' | 'note';

interface StoredDraft {
  text: string;
  clientId: string;
  /** A send with this id was attempted; editing the text afterwards makes a new message. */
  attempted?: boolean;
}

// Under `agi.` so the account cleanup, which sweeps app-owned keys from this tab's
// storage on sign-out and on a change of account, removes a draft the next person
// to sign in here must not be shown.
const PREFIX = 'agi.support-desk.draft.';

function storageKey(ticketId: string, mode: DraftMode): string {
  return `${PREFIX}${ticketId}:${mode}`;
}

function read(ticketId: string, mode: DraftMode): StoredDraft | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(ticketId, mode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraft>;
    if (typeof parsed.text === 'string' && typeof parsed.clientId === 'string') {
      return { text: parsed.text, clientId: parsed.clientId, attempted: parsed.attempted === true };
    }
  } catch {
    // An unreadable entry is no draft.
  }
  return null;
}

function write(ticketId: string, mode: DraftMode, draft: StoredDraft | null): void {
  try {
    if (draft && draft.text.length > 0) {
      window.sessionStorage.setItem(storageKey(ticketId, mode), JSON.stringify(draft));
    } else {
      window.sessionStorage.removeItem(storageKey(ticketId, mode));
    }
  } catch {
    // Storage full or blocked: the draft lives in memory only.
  }
}

export function hasStoredDraft(ticketId: string): boolean {
  return read(ticketId, 'reply') !== null || read(ticketId, 'note') !== null;
}

export function useDeskDraft(ticketId: string, mode: DraftMode) {
  const [draft, setDraft] = useState<StoredDraft>(() => ({ text: '', clientId: newClientId() }));

  useEffect(() => {
    setDraft(read(ticketId, mode) ?? { text: '', clientId: newClientId() });
  }, [ticketId, mode]);

  const setText = useCallback(
    (text: string) => {
      setDraft((current) => {
        const next =
          current.attempted && text !== current.text
            ? { text, clientId: newClientId() }
            : { text, clientId: current.clientId, attempted: current.attempted };
        write(ticketId, mode, next);
        return next;
      });
    },
    [ticketId, mode],
  );

  /** Before a send: the id is now bound to this text on the server, if it arrived. */
  const markAttempted = useCallback(() => {
    setDraft((current) => {
      const next = { ...current, attempted: true };
      write(ticketId, mode, next);
      return next;
    });
  }, [ticketId, mode]);

  /** After a send the server confirmed: the next draft is a new message. */
  const clear = useCallback(() => {
    write(ticketId, mode, null);
    setDraft({ text: '', clientId: newClientId() });
  }, [ticketId, mode]);

  return { text: draft.text, clientId: draft.clientId, setText, clear, markAttempted };
}
