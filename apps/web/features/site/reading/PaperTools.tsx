'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Link2, Printer } from 'lucide-react';
import styles from './paper.module.css';

const CONFIRM_MS = 1600;

/** What a reader does with a document besides reading it: keep it, or send the place they are at. */
export function PaperTools() {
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
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      return;
    }
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), CONFIRM_MS);
  };

  const Mark = copied ? Check : Link2;
  return (
    <div className={styles['tools']}>
      <button type="button" onClick={() => window.print()}>
        <Printer aria-hidden="true" />
        Print
      </button>
      <button type="button" onClick={copy}>
        <Mark aria-hidden="true" />
        <span aria-live="polite">{copied ? 'Copied' : 'Copy link'}</span>
      </button>
    </div>
  );
}
