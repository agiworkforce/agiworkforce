'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

const CONFIRM_MS = 1600;
const STATE_WORDS = { idle: 'Copy', copied: 'Copied', refused: 'Selected, copy it now' };

/** A command to run. The whole line is the button, and it says when it has been copied. */
export function CopyLine({ command, label }: { command: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'refused'>('idle');
  const code = useRef<HTMLElement>(null);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setState('copied');
    } catch {
      if (code.current) window.getSelection()?.selectAllChildren(code.current);
      setState('refused');
      return;
    }
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), CONFIRM_MS);
  };

  const copied = state === 'copied';
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      className="s-copyline"
      data-copied={copied || undefined}
      aria-description={label}
      onClick={copy}
    >
      <code ref={code}>
        {command.split(' ').map((word, index) => (
          <Fragment key={index}>
            {index > 0 ? ' ' : null}
            <span>{word}</span>
          </Fragment>
        ))}
      </code>{' '}
      <span className="s-copyline-state">
        <Icon aria-hidden="true" key={String(copied)} />
        <span aria-live="polite">{STATE_WORDS[state]}</span>
      </span>
    </button>
  );
}
