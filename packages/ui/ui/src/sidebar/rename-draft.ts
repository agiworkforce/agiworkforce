import { useSyncExternalStore } from 'react';
import { isImeComposingKey } from '../lib/ime-composition';

/**
 * The first press of a double-click already opens the chat, and a surface may answer that with a
 * page of its own. The list of the old page is gone then and the new one is not there yet, while
 * the second press and the letters still come. So the name being written never leaves a field: an
 * unseen one takes it over from the old row and hands it to the new one.
 */
const WAIT_MS = 30_000;

const DRAWER_SELECTOR = '[role="dialog"]';

interface Rename {
  sessionId: string;
  field: HTMLInputElement;
  save: (name: string) => void;
  end?: () => void;
}

interface RenameStart {
  sessionId: string;
  title: string;
  label: string;
  maxLength: number | undefined;
  save: (name: string) => void;
}

/** A name in the unseen field, which holds the keyboard until a row takes it or `finish` saves it. */
export interface WaitingRename {
  sessionId: string;
  finish: () => void;
}

export interface CarriedRename {
  value: string;
  start: number;
  end: number;
}

let current: Rename | null = null;
let forgetFirstPress: (() => void) | null = null;
const rows = new Map<string, () => void>();
let waiting: WaitingRename | null = null;
const lists = new Set<() => void>();

function setWaiting(next: WaitingRename | null): void {
  waiting = next;
  for (const tellList of lists) tellList();
}

export function waitingRename(): WaitingRename | null {
  return waiting;
}

function subscribeList(tellList: () => void): () => void {
  lists.add(tellList);
  return () => {
    lists.delete(tellList);
  };
}

export function useWaitingRename(): WaitingRename | null {
  return useSyncExternalStore(subscribeList, waitingRename, () => null);
}

function release(): void {
  const end = current?.end;
  current = null;
  end?.();
}

function written(field: HTMLInputElement): CarriedRename {
  const { value, selectionStart, selectionEnd } = field;
  return { value, start: selectionStart ?? value.length, end: selectionEnd ?? value.length };
}

export function carriedRename(sessionId: string): CarriedRename | null {
  return current?.sessionId === sessionId ? written(current.field) : null;
}

export function holdRename(
  sessionId: string,
  field: HTMLInputElement,
  save: (name: string) => void,
): void {
  release();
  current = { sessionId, field, save };
}

export function holdsRename(field: HTMLInputElement): boolean {
  return current?.field === field;
}

export function dropRename(sessionId: string): void {
  if (current?.sessionId === sessionId) release();
}

function waitForRow(
  { sessionId, label, maxLength, save }: Omit<RenameStart, 'title'>,
  { value, start, end }: CarriedRename,
): void {
  release();
  const field = document.createElement('input');
  field.setAttribute('aria-label', label);
  if (maxLength !== undefined) field.maxLength = maxLength;
  field.value = value;
  Object.assign(field.style, {
    position: 'fixed',
    insetBlockStart: '0',
    insetInlineStart: '0',
    inlineSize: '1px',
    blockSize: '1px',
    padding: '0',
    border: '0',
    opacity: '0',
    pointerEvents: 'none',
  });

  const finish = () => {
    const name = field.value;
    release();
    save(name);
  };
  let timer = setTimeout(finish, WAIT_MS);
  const listeners = new AbortController();
  const { signal } = listeners;
  field.addEventListener(
    'input',
    () => {
      clearTimeout(timer);
      timer = setTimeout(finish, WAIT_MS);
    },
    { signal },
  );
  field.addEventListener(
    'keydown',
    (event) => {
      if (isImeComposingKey(event)) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        finish();
      }
      if (event.key === 'Escape') {
        event.stopPropagation();
        release();
      }
    },
    { signal },
  );
  field.addEventListener(
    'blur',
    () => {
      // Another window in front takes the keyboard too, and gives it back.
      if (document.activeElement !== field) finish();
    },
    { signal },
  );

  current = {
    sessionId,
    field,
    save,
    end: () => {
      clearTimeout(timer);
      listeners.abort();
      field.remove();
      setWaiting(null);
    },
  };
  document.body.append(field);
  field.focus({ preventScroll: true });
  field.setSelectionRange(start, end);
  setWaiting({ sessionId, finish });
}

/** The row is taken off the page with the name still being written. */
export function leaveRename(field: HTMLInputElement): void {
  if (!current || !holdsRename(field)) return;
  const { sessionId, save } = current;
  if (field.closest(DRAWER_SELECTOR)) {
    // A drawer closes over the chat it opened: the keyboard belongs to that chat.
    const timer = setTimeout(release, WAIT_MS);
    current.end = () => clearTimeout(timer);
    return;
  }
  waitForRow(
    {
      sessionId,
      label: field.getAttribute('aria-label') ?? '',
      maxLength: field.maxLength < 0 ? undefined : field.maxLength,
      save,
    },
    written(field),
  );
}

export function offerRename(sessionId: string, start: () => void): () => void {
  rows.set(sessionId, start);
  return () => {
    if (rows.get(sessionId) === start) rows.delete(sessionId);
  };
}

/** The second press belongs to the chat of the first one, whatever stands under it by then. */
export function expectSecondPress(row: Element, rename: RenameStart): void {
  forgetFirstPress?.();
  if (row.closest(DRAWER_SELECTOR)) return;
  const listeners = new AbortController();
  const forget = () => {
    listeners.abort();
    forgetFirstPress = null;
  };
  forgetFirstPress = forget;
  const onPress = (event: MouseEvent) => {
    const onRow = row.isConnected && event.target instanceof Node && row.contains(event.target);
    if (onRow || event.detail !== 2) {
      forget();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type !== 'dblclick') return;
    forget();
    const start = rows.get(rename.sessionId);
    if (start) start();
    else waitForRow(rename, { value: rename.title, start: 0, end: rename.title.length });
  };
  const options = { capture: true, signal: listeners.signal };
  window.addEventListener('click', onPress, options);
  window.addEventListener('dblclick', onPress, options);
}
