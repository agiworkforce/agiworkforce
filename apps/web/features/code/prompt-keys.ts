'use client';

import { useEffect, useRef } from 'react';
import { formatShortcutKeys, type ShortcutChord } from '@agiworkforce/unified-chat';

/**
 * How long a prompt that has just appeared, or just changed under the reader's
 * hands, ignores the keys that answer it. A key pressed in that moment was
 * meant for whatever was there before.
 */
export const PROMPT_KEY_GUARD_MS = 600;

const KEY_CAPS: Readonly<Record<string, string>> = { Enter: '\u21b5', Escape: 'Esc' };

/** The keys of a chord as they are drawn on a button. */
export function keyCaps(shortcut: ShortcutChord, isMac: boolean): string {
  return formatShortcutKeys(shortcut, isMac)
    .map((key) => KEY_CAPS[key] ?? key)
    .join(isMac ? '' : ' ');
}

const NON_TEXT_INPUTS: ReadonlySet<string> = new Set([
  'button',
  'checkbox',
  'radio',
  'reset',
  'submit',
]);

const OPEN_OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** Whether keys pressed on `target` are text the reader is typing or a value they are picking. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(target.type);
  return target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

/** Whether a prompt's own keys must stay quiet for this event, wherever it came from. */
export function isForeignKey(event: KeyboardEvent): boolean {
  return (
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    document.querySelector(OPEN_OVERLAY) !== null
  );
}

function isShown(element: Element): boolean {
  if (element.closest('[hidden], [inert]')) return false;
  return typeof element.checkVisibility !== 'function' || element.checkVisibility();
}

/** Whether focus and the selection are nowhere the reader is using, so moving focus interrupts nothing. */
export function readerIsIdle(): boolean {
  const active = document.activeElement;
  if (active && active !== document.body && isShown(active)) return false;
  if (document.querySelector(OPEN_OVERLAY) !== null) return false;
  return document.getSelection()?.isCollapsed ?? true;
}

/** Answers whether the keys that answer are live. `subject` restarts the wait when it changes. */
export function usePromptKeyGuard(subject: string): () => boolean {
  const shownAt = useRef(Number.POSITIVE_INFINITY);
  useEffect(() => {
    shownAt.current = performance.now();
  }, [subject]);
  return () => performance.now() - shownAt.current >= PROMPT_KEY_GUARD_MS;
}
