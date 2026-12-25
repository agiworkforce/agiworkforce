'use client';

import { useId, useState } from 'react';
import { FileText, ImageIcon, ListChecks, MessageSquare, Telescope } from 'lucide-react';
import { Ask } from './Kit';
import styles from './hub.module.css';

const GLYPH = {
  chat: MessageSquare,
  research: Telescope,
  page: FileText,
  image: ImageIcon,
  task: ListChecks,
} as const;

export interface Starter {
  id: keyof typeof GLYPH;
  label: string;
  prompt: string;
}

/** Everything opens from one composer, so the page starts with it. Sending opens the chat. */
export function StartDeck({
  starters,
  label,
  field,
}: {
  starters: readonly Starter[];
  label: string;
  field: string;
}) {
  const id = useId();
  const [at, setAt] = useState(0);
  const current = starters[at] ?? starters[0];
  if (!current) return null;
  return (
    <div className={styles['start']}>
      <Ask id={`${id}-message`} label={field} value={current.prompt} />
      <fieldset className="s-seg">
        <legend className="sr-only">{label}</legend>
        {starters.map((starter, index) => {
          const Icon = GLYPH[starter.id];
          return (
            <label key={starter.id} className="s-seg-item">
              <input type="radio" name={id} checked={index === at} onChange={() => setAt(index)} />
              <Icon aria-hidden="true" strokeWidth={1.75} />
              {starter.label}
            </label>
          );
        })}
      </fieldset>
    </div>
  );
}
