'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type SyntheticEvent,
} from 'react';
import { ToolApprovalCard, type ToolApprovalCardProps } from './ToolApprovalCard';

/** A press that was already on its way when the question appeared answers nothing. */
export const APPROVAL_SETTLE_MS = 400;
export const DOCKED_APPROVAL_SELECTOR = '[data-docked-approval]';

const ANSWER_KEYS = new Set(['Enter', ' ']);

let leftWithFocus = false;

/** Whether the question that just went away held the keyboard, asked once. */
export function takeDockedApprovalFocus(): boolean {
  const held = leftWithFocus;
  leftWithFocus = false;
  return held;
}

const LINE_PX = 40;

/** Where a reading key moves the change, or null for a key that does something else. */
function scrolledTo(event: KeyboardEvent, change: HTMLElement): number | null {
  const page = Math.max(LINE_PX, change.clientHeight - LINE_PX);
  switch (event.key) {
    case 'ArrowDown':
      return change.scrollTop + LINE_PX;
    case 'ArrowUp':
      return change.scrollTop - LINE_PX;
    case 'PageDown':
      return change.scrollTop + page;
    case 'PageUp':
      return change.scrollTop - page;
    case 'Home':
      return 0;
    case 'End':
      return change.scrollHeight;
    case ' ': {
      const onText = event.target === change || event.target === event.currentTarget;
      return onText ? change.scrollTop + (event.shiftKey ? -page : page) : null;
    }
    default:
      return null;
  }
}

function refuse(event: SyntheticEvent) {
  event.preventDefault();
  event.stopPropagation();
}

/** The question AGI waits on, drawn where the message box is. */
export function DockedApproval(props: ToolApprovalCardProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [shownAt] = useState(() => Date.now());

  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body) rootRef.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    const root = rootRef.current;
    return () => {
      leftWithFocus = root?.contains(document.activeElement) ?? false;
    };
  }, []);

  const settling = () => Date.now() - shownAt < APPROVAL_SETTLE_MS;

  return (
    <div
      ref={rootRef}
      data-docked-approval=""
      role="group"
      aria-label={props.question ?? `${props.label}?`}
      tabIndex={-1}
      className="relative z-[var(--z-control)] focus-visible:outline-hidden"
      onClickCapture={(event: MouseEvent) => {
        if (settling()) refuse(event);
      }}
      onKeyDownCapture={(event: KeyboardEvent) => {
        const onAnswer = event.target !== event.currentTarget && ANSWER_KEYS.has(event.key);
        if (onAnswer && (event.repeat || settling())) refuse(event);
      }}
      onKeyDown={(event: KeyboardEvent) => {
        const change = rootRef.current?.querySelector<HTMLElement>('[data-approval-change]');
        if (!change || event.ctrlKey || event.metaKey || event.altKey) return;
        if (!rootRef.current?.contains(event.target as Node)) return;
        const top = scrolledTo(event, change);
        if (top === null) return;
        refuse(event);
        change.scrollTop = top;
      }}
    >
      <ToolApprovalCard {...props} />
    </div>
  );
}
