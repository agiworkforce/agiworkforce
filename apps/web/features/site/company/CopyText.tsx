'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { Check, Copy } from 'lucide-react';

const CONFIRM_MS = 1600;

/** Takes a passage as it is printed on the page, so what is pasted is what was read. */
export function CopyText({
  label,
  text,
  from,
  quiet = false,
}: {
  /** What is being copied, for people who hear the button rather than see where it stands. */
  label: string;
  text?: string;
  /** Copies the part of this element that is showing, in place of a fixed text. */
  from?: RefObject<HTMLElement | null>;
  quiet?: boolean;
}) {
  const [state, setState] = useState<'ready' | 'copied' | 'blocked'>('ready');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    const words = text ?? from?.current?.innerText ?? '';
    try {
      await navigator.clipboard.writeText(words.trim());
      setState('copied');
    } catch {
      setState('blocked');
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('ready'), CONFIRM_MS);
  };

  const Icon = state === 'copied' ? Check : Copy;
  const word = state === 'copied' ? 'Copied' : state === 'blocked' ? 'Blocked' : 'Copy';
  return (
    <button
      type="button"
      className="s-btn"
      data-kind={quiet ? 'text' : 'line'}
      data-size="small"
      onClick={copy}
    >
      <Icon size={15} aria-hidden="true" />
      <span aria-live="polite">{word}</span>
      <span className="sr-only"> {label}</span>
    </button>
  );
}
