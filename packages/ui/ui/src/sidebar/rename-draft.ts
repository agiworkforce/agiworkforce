import { useSyncExternalStore } from 'react';
import { isImeComposingKey } from '../lib/ime-composition';

/**
 * The first press of a double-click already opens the chat, and a surface may answer that with
 * pages of its own: the list with the row goes, and another list comes, once or more often, before,
 * between or after the second press and the letters. So the name never depends on a row. It is
 * written into an unseen field that holds the keyboard whenever no row does; a row takes it over
 * when it comes onto the page, and gives it back when it leaves.
 */
const IDLE_MS = 30_000;

const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"]';

interface NewName {
  sessionId: string;
  label: string;
  maxLength: number | undefined;
  save: (name: string) => void;
}

interface RenameStart extends NewName {
  title: string;
}

interface Written {
  value: string;
  start: number;
  end: number;
  /** Nothing is saved until the person writes: a title that changes elsewhere meanwhile stays. */
  typed: boolean;
}

interface Rename {
  sessionId: string;
  field: HTMLInputElement;
  unseen: boolean;
  typed: boolean;
  shortcut: KeyboardEvent | null;
  save: (name: string) => void;
  finish: () => void;
  stop: () => void;
}

let current: Rename | null = null;
let forgetFirstPress: (() => void) | null = null;
/** The rows on the page, a chat's newest last: a drawer shows it a second time over the list. */
const rows = new Map<string, Array<() => void>>();
const lists = new Set<() => void>();
/** The unseen field an input method is still at a word in: that word cannot move to another one. */
let composingIn: HTMLInputElement | null = null;

function waitingRename(): string | null {
  return current?.unseen && current.field !== composingIn ? current.sessionId : null;
}

function subscribeList(tellList: () => void): () => void {
  lists.add(tellList);
  return () => {
    lists.delete(tellList);
  };
}

/** The chat whose name waits for a row to go on in. */
export function useWaitingRename(): string | null {
  return useSyncExternalStore(subscribeList, waitingRename, () => null);
}

/** Still true after the rows of this pass have come onto the page. */
export function isRenameWaiting(sessionId: string): boolean {
  return waitingRename() === sessionId;
}

function offerToNewestRow(): void {
  const sessionId = waitingRename();
  const onPage = (sessionId !== null && rows.get(sessionId)) || [];
  onPage[onPage.length - 1]?.();
}

function tellLists(): void {
  for (const tellList of lists) tellList();
}

function setCurrent(next: Rename | null): void {
  const before = current;
  current = next;
  before?.stop();
  tellLists();
}

/** Folding the list takes the field with it; the keyboard goes on at the button that stays. */
function focusFoldedList(): void {
  if (document.activeElement === document.body)
    document.querySelector<HTMLElement>('[data-folded-list] button')?.focus();
}

/**
 * Only the person ends a name: with a key, a shortcut the app answers, a press elsewhere, or by
 * leaving the window. Whatever else takes the keyboard gives it back, except a dialog, which
 * returns it when it closes.
 */
function hold(
  { sessionId, save }: Pick<NewName, 'sessionId' | 'save'>,
  field: HTMLInputElement,
  { unseen, typed, close }: { unseen: boolean; typed: boolean; close: () => void },
): AbortSignal {
  const listeners = new AbortController();
  const { signal } = listeners;
  const finish = () => {
    const name = rename.typed ? field.value : null;
    setCurrent(null);
    close();
    if (name !== null) save(name);
  };
  const rename: Rename = {
    sessionId,
    field,
    unseen,
    typed,
    shortcut: null,
    save,
    finish,
    stop: () => listeners.abort(),
  };
  field.addEventListener(
    'input',
    () => {
      rename.typed = true;
    },
    { signal },
  );
  let leftByHand = false;
  window.addEventListener(
    'pointerdown',
    ({ target }) => {
      leftByHand = !(target instanceof Node && field.contains(target));
      if (leftByHand && document.activeElement !== field) finish();
    },
    { capture: true, signal },
  );
  field.addEventListener(
    'keydown',
    (event) => {
      const isShortcut = (event.ctrlKey || event.metaKey) && !event.getModifierState('AltGraph');
      leftByHand = event.key === 'Tab' || isShortcut;
      rename.shortcut = isShortcut ? event : null;
      if (!isShortcut) return;
      setTimeout(() => {
        if (event.defaultPrevented && !signal.aborted) finish();
        if (event.defaultPrevented) focusFoldedList();
      });
    },
    { signal },
  );
  field.addEventListener(
    'blur',
    () => {
      const windowLeft = document.activeElement === field;
      if (windowLeft ? !unseen : leftByHand) {
        finish();
        return;
      }
      if (windowLeft) return;
      queueMicrotask(() => {
        const taker = document.activeElement;
        if (signal.aborted || taker === field || taker?.closest(DIALOG_SELECTOR)) return;
        field.focus({ preventScroll: true });
      });
    },
    { signal },
  );
  setCurrent(rename);
  return signal;
}

function written({ field, typed }: Rename): Written {
  const { value, selectionStart, selectionEnd } = field;
  return {
    value,
    start: selectionStart ?? value.length,
    end: selectionEnd ?? value.length,
    typed,
  };
}

function waitForRow(name: NewName, { value, start, end, typed }: Written): void {
  const field = document.createElement('input');
  field.setAttribute('aria-label', name.label);
  if (name.maxLength !== undefined) field.maxLength = name.maxLength;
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
  document.body.append(field);

  const signal = hold(name, field, { unseen: true, typed, close: () => {} });
  // An unfinished word is only letters, so the timer never ends a name at one.
  const finishWhenIdle = () => {
    if (composingIn === field) timer = setTimeout(finishWhenIdle, IDLE_MS);
    else if (current?.field === field) current.finish();
  };
  let timer = setTimeout(finishWhenIdle, IDLE_MS);
  let afterWord: ReturnType<typeof setTimeout> | undefined;
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    clearTimeout(afterWord);
    if (composingIn === field) composingIn = null;
    field.remove();
  });
  field.addEventListener(
    'compositionstart',
    () => {
      clearTimeout(afterWord);
      composingIn = field;
      tellLists();
    },
    { signal },
  );
  // The key that ends a word can come after this, and so can the start of the next word.
  field.addEventListener(
    'compositionend',
    () => {
      afterWord = setTimeout(() => {
        composingIn = null;
        tellLists();
        offerToNewestRow();
      });
    },
    { signal },
  );
  field.addEventListener(
    'input',
    () => {
      clearTimeout(timer);
      timer = setTimeout(finishWhenIdle, IDLE_MS);
    },
    { signal },
  );
  field.addEventListener(
    'keydown',
    (event) => {
      if (isImeComposingKey(event)) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        current?.finish();
      }
      if (event.key === 'Escape') {
        event.stopPropagation();
        setCurrent(null);
      }
    },
    { signal },
  );
  field.focus({ preventScroll: true });
  field.setSelectionRange(start, end);
  offerToNewestRow();
}

/** The list lies over the page and closes with the press that opens a chat. */
export function isInDrawer(row: Element): boolean {
  return row.closest(DIALOG_SELECTOR) !== null;
}

/** Under a finger the drawer closes over the chat it opens, and that chat gets the keyboard. */
function onlyOpens(row: Element): boolean {
  return (
    isInDrawer(row) &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: none)').matches
  );
}

/** Every way into a name starts here, so no list that goes or comes can take the name with it. */
export function startRename({ title, ...name }: RenameStart): void {
  current?.finish();
  waitForRow(name, { value: title, start: 0, end: title.length, typed: false });
}

/** A double press on a row, whose chat may open as a page of its own. */
export function beginRename(row: Element, rename: RenameStart): void {
  if (!onlyOpens(row)) startRename(rename);
}

/** A row comes onto the page: `start` is called now or later, when a name waits for it. */
export function offerRename(sessionId: string, start: () => void): () => void {
  rows.set(sessionId, [...(rows.get(sessionId) ?? []), start]);
  if (isRenameWaiting(sessionId)) start();
  return () => {
    const others = (rows.get(sessionId) ?? []).filter((other) => other !== start);
    if (others.length > 0) rows.set(sessionId, others);
    else rows.delete(sessionId);
  };
}

/**
 * The row's own field goes on with the waiting name. As long as nothing was typed that is the title
 * the row shows, all of it selected. Null when no name waits any more.
 */
export function takeRename(
  sessionId: string,
  field: HTMLInputElement,
  { save, close }: { save: (name: string) => void; close: () => void },
): { typed: string | null } | null {
  if (!current || !isRenameWaiting(sessionId)) return null;
  const { value, start, end, typed } = written(current);
  hold({ sessionId, save }, field, { unseen: false, typed, close });
  if (typed) field.value = value;
  field.focus();
  if (typed) field.setSelectionRange(start, end);
  else field.select();
  return { typed: typed ? value : null };
}

/**
 * The row leaves the page. A name still being written in it waits for the next one. A word an input
 * method is still at stays as its letters: the browser ends it with the field.
 */
export function leaveRename(field: HTMLInputElement): void {
  if (current?.field !== field) return;
  if (current.shortcut?.defaultPrevented) {
    current.finish();
    return;
  }
  const { sessionId, save } = current;
  waitForRow(
    {
      sessionId,
      label: field.getAttribute('aria-label') ?? '',
      maxLength: field.maxLength < 0 ? undefined : field.maxLength,
      save,
    },
    written(current),
  );
}

export function dropRename(field: HTMLInputElement | null): void {
  if (field && current?.field === field) setCurrent(null);
}

/** A command that came without a key, from the menu of the desktop app, ends a name as a key does. */
export function endRename(): void {
  if (!current) return;
  const { field } = current;
  current.finish();
  field.blur();
  setTimeout(focusFoldedList);
}

/**
 * The app answers a shortcut before the name it was pressed in has ended. What takes the keyboard
 * for that answer asks this first, or it would leave the keyboard in a field that is about to go.
 */
export function endAnsweredRename(): void {
  if (current?.shortcut?.defaultPrevented) endRename();
}

/**
 * The second press belongs to the chat of the first one, whatever stands under it by then. It
 * counts when it is let go: a page that changes under a held button leaves no click behind.
 */
export function expectSecondPress(row: Element, rename: RenameStart): void {
  forgetFirstPress?.();
  if (onlyOpens(row)) return;
  const listeners = new AbortController();
  const forget = () => {
    listeners.abort();
    forgetFirstPress = null;
  };
  forgetFirstPress = forget;
  let begun = false;
  const begin = () => {
    if (begun) return;
    begun = true;
    beginRename(row, rename);
  };
  const onPress = (event: MouseEvent) => {
    if (event.detail !== 2) {
      forget();
      return;
    }
    if (event.type === 'mousedown') return;
    begin();
    if (event.type === 'mouseup') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === 'dblclick') forget();
  };
  const options = { capture: true, signal: listeners.signal };
  window.addEventListener('mousedown', onPress, options);
  window.addEventListener('mouseup', onPress, options);
  window.addEventListener('click', onPress, options);
  window.addEventListener('dblclick', onPress, options);
}
