'use client';

import { useRef, type KeyboardEvent } from 'react';
import {
  LOCAL_PLACEMENTS,
  LOCAL_PLACEMENT_HEADING,
  LOCAL_PLACEMENT_LABELS,
  type LocalPlacement,
} from '../local-code';
import styles from './CodeMessageBox.module.css';

const STEP: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** The folder itself, or a worktree of it. */
export function PlacementChoice({
  placement,
  disabled,
  onChange,
}: {
  placement: LocalPlacement;
  disabled: boolean;
  onChange: (placement: LocalPlacement) => void;
}) {
  const buttons = useRef(new Map<LocalPlacement, HTMLButtonElement>());
  const move = (event: KeyboardEvent, from: number) => {
    const step = STEP[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next =
      LOCAL_PLACEMENTS[(from + step + LOCAL_PLACEMENTS.length) % LOCAL_PLACEMENTS.length];
    if (!next) return;
    buttons.current.get(next)?.focus();
    onChange(next);
  };
  return (
    <div role="radiogroup" aria-label={LOCAL_PLACEMENT_HEADING} className={styles['segments']}>
      {LOCAL_PLACEMENTS.map((choice, index) => (
        <button
          key={choice}
          ref={(node) => {
            if (node) buttons.current.set(choice, node);
            else buttons.current.delete(choice);
          }}
          type="button"
          role="radio"
          aria-checked={choice === placement}
          tabIndex={choice === placement ? 0 : -1}
          className={styles['segment']}
          disabled={disabled}
          onClick={() => onChange(choice)}
          onKeyDown={(event) => move(event, index)}
        >
          {LOCAL_PLACEMENT_LABELS[choice]}
        </button>
      ))}
    </div>
  );
}
