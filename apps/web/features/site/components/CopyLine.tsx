'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

const CONFIRM_MS = 1600;

/** A command to run. The whole line is the button, and it says when it has been copied. */
export function CopyLine({ command, label }: { command: string; label?: string }) {
  const [copied, setCopied] = useState(false);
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
    } catch {
      return;
    }
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), CONFIRM_MS);
  };

  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      className="s-copyline"
      data-copied={copied || undefined}
      aria-label={`${label ?? 'Copy command'}: ${command}`}
      onClick={copy}
    >
      <code>
        {command.split(' ').map((word, index) => (
          <Fragment key={index}>
            {index > 0 ? ' ' : null}
            <span>{word}</span>
          </Fragment>
        ))}
      </code>
      <span className="s-copyline-state">
        <Icon aria-hidden="true" key={String(copied)} />
        <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
      </span>
    </button>
  );
}
