'use client';

import { useState } from 'react';
import { ArrowUp, CircleAlert, FileText, Plus, TextSelect, X } from 'lucide-react';
import styles from './context-chips.module.css';

const ATTACHED = [
  { id: 'file', label: 'greet.ts', icon: FileText },
  { id: 'selection', label: 'Lines 1 to 3', icon: TextSelect },
  { id: 'problems', label: '1 problem', icon: CircleAlert },
] as const;

/** The composer with what it would send. Taking a chip off takes it out of the request. */
export function ContextChips() {
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const kept = ATTACHED.filter((item) => !removed.includes(item.id));

  return (
    <div className={styles['composer']} role="group" aria-label="What goes with your question">
      <ul role="list">
        {kept.map((item) => (
          <li key={item.id} className="s-chip" data-raised="">
            <item.icon aria-hidden="true" />
            {item.label}
            <button
              type="button"
              aria-label={`Remove ${item.label}`}
              onClick={() => setRemoved((now) => [...now, item.id])}
            >
              <X aria-hidden="true" />
            </button>
          </li>
        ))}
        {kept.length === 0 ? <li className={`s-chip ${styles['none']}`}>Only your words</li> : null}
      </ul>
      <p>Why does this return a trailing comma?</p>
      <div className={styles['bar']}>
        <button type="button" disabled={removed.length === 0} onClick={() => setRemoved([])}>
          <Plus aria-hidden="true" />
          Attach again
        </button>
        <span aria-hidden="true">
          <ArrowUp />
        </span>
      </div>
    </div>
  );
}
