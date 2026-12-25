import type { ReactNode } from 'react';
import { ArrowUp, ChevronDown, FileText, Globe, Mic, Palette, Plus, X } from 'lucide-react';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { Piece } from './Kit';
import styles from './ai-chat.module.css';

export type ComposerPart = 'attach' | 'dictate' | 'search' | 'model';

export interface AnatomyNote {
  part: ComposerPart;
  title: string;
  body: ReactNode;
}

const GLYPH = { attach: Plus, dictate: Mic, search: Globe } as const;

/** The composer at reading size. Pointing at a note lights the control it is about. */
export function ChatAnatomy({ notes, label }: { notes: readonly AnatomyNote[]; label: string }) {
  return (
    <div className={styles['anatomy']}>
      <Piece label={label} scale={1.25} className={styles['composer']}>
        <div className={styles['files']} data-part="attach">
          <span className={styles['file']}>
            <FileText />
            <span>
              <b>deck-v7.pdf</b>
              <i>PDF · 2.4 MB</i>
            </span>
            <X />
          </span>
          <span className={styles['shot']}>
            <svg viewBox="0 0 64 48">
              <rect width="64" height="48" fill="var(--art-photo-sky)" />
              <circle cx="46" cy="14" r="6" fill="var(--art-photo-sun)" />
              <path d="M0 48 20 22l13 15 9-9 22 20z" fill="var(--art-photo-hill)" />
              <path d="M0 48 14 34l10 14z" fill="var(--art-photo-hill-far)" />
            </svg>
          </span>
        </div>
        <p className={styles['draft']} data-part="search">
          Summarize the deck and compare it with this screenshot.
        </p>
        <div className={styles['controls']}>
          <span data-part="attach">
            <Plus />
          </span>
          <span className={styles['gap']} />
          <span className={styles['style']}>
            <Palette />
            Style
          </span>
          <span data-part="model" className={styles['chip']}>
            <AgiMark size={18} />
            Auto
            <ChevronDown />
          </span>
          <span data-part="dictate">
            <Mic />
          </span>
          <span className={styles['send']}>
            <ArrowUp />
          </span>
        </div>
      </Piece>
      <ul className={styles['notes']} role="list">
        {notes.map((note) => {
          const Icon = note.part === 'model' ? null : GLYPH[note.part];
          return (
            <li key={note.part} data-note={note.part}>
              <span className={styles['noteMark']} aria-hidden="true">
                {Icon ? <Icon strokeWidth={1.75} /> : <AgiMark size={20} />}
              </span>
              <h3 className="s-h3">{note.title}</h3>
              <p className="s-small">{note.body}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
