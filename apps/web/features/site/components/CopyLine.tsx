'use client';

import { Fragment, useRef } from 'react';
import { Check, Copy } from 'lucide-react';
import { REFUSED_COPY, useCopy } from './useCopy';

const STATE_WORDS = { idle: 'Copy', copied: 'Copied', refused: REFUSED_COPY };

/** A command to run. The whole line is the button, and it says when it has been copied. */
export function CopyLine({ command, label }: { command: string; label?: string }) {
  const code = useRef<HTMLElement>(null);
  const { state, copy } = useCopy(code);
  const copied = state === 'copied';
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      className="s-copyline"
      data-copied={copied || undefined}
      aria-description={label}
      onClick={() => copy(command)}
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
