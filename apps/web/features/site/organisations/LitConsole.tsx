'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useSeen } from '@/features/site/components/useSeen';
import styles from './console.module.css';
import list from './decisions.module.css';

export interface Decision {
  id: string;
  title: string;
  body: string;
}

/** A window and the decisions it holds. The line a reader is on marks its control in the window. */
export function LitConsole({
  window: scene,
  decisions,
  label,
  children,
}: {
  window: ReactNode;
  decisions: readonly Decision[];
  label: string;
  children: ReactNode;
}) {
  const [ref, seen] = useSeen<HTMLDivElement>(0.5);
  const [lit, setLit] = useState<string | null>(null);

  useEffect(() => {
    if (seen) setLit((current) => current ?? decisions[0]?.id ?? null);
  }, [seen, decisions]);

  return (
    <div className={list['stage']}>
      <div
        ref={ref}
        className={`${styles['console']} ${styles['lit']}`}
        data-lit={lit ?? undefined}
      >
        {scene}
      </div>
      <div className={list['under']}>
        <div className={list['words']}>{children}</div>
        <ul className={list['decisions']} role="list" aria-label={label}>
          {decisions.map((decision) => (
            <li key={decision.id}>
              <button
                type="button"
                aria-pressed={lit === decision.id}
                onClick={() => setLit(decision.id)}
                onFocus={() => setLit(decision.id)}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setLit(decision.id);
                }}
              >
                <strong>{decision.title}</strong>
                <span>{decision.body}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
