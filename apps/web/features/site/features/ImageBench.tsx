'use client';

import { startTransition, useId, useState, ViewTransition } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { BoatPicture, type BoatScene } from './BoatPicture';
import { Ask } from './kit';
import styles from './images.module.css';

/** A style is a phrase added to the prompt. Pick one and the prompt below has it, ready to send. */
export function StylePrompt({
  subject,
  styles: presets,
  label,
  field,
}: {
  subject: string;
  styles: readonly { id: string; label: string; phrase: string }[];
  label: string;
  field: string;
}) {
  const id = useId();
  const [picked, setPicked] = useState(presets[0]?.id);
  const preset = presets.find((entry) => entry.id === picked);
  return (
    <div className={styles['prompt']}>
      <fieldset>
        <legend className="sr-only">{label}</legend>
        {presets.map((entry) => (
          <label key={entry.id} className="s-chip">
            <input
              type="radio"
              name={id}
              checked={entry.id === picked}
              onChange={() => setPicked(entry.id)}
            />
            {entry.label}
          </label>
        ))}
      </fieldset>
      <Ask
        id={`${id}-prompt`}
        label={field}
        value={`/image ${subject}${preset ? `, ${preset.phrase}` : ''}`}
      />
    </div>
  );
}

export interface ReviseWay {
  id: 'describe' | 'area' | 'shape' | 'variation' | 'versions' | 'keep';
  label: string;
  body: string;
  action?: string;
}

interface Version extends BoatScene {
  key: number;
  from: ReviseWay['id'] | 'first';
}

const FIRST: Version = { key: 0, from: 'first', ratio: [3, 2] };
const WIDE = [16, 9] as const;
const TALL = [3, 4] as const;

/** Each way of changing a picture, applied to a drawn example. Every change is kept as a version. */
export function ImageBench({
  ways,
  title,
  list,
  words,
}: {
  ways: readonly ReviseWay[];
  title: string;
  list: string;
  words: { previous: string; next: string };
}) {
  const [versions, setVersions] = useState<readonly Version[]>([FIRST]);
  const [at, setAt] = useState(0);
  const shown = versions[at] ?? FIRST;

  const change = (id: ReviseWay['id']) => {
    const next: Record<string, BoatScene> = {
      describe: { ...shown, birds: !shown.birds },
      area: { ...shown, moon: !shown.moon },
      shape: { ...shown, ratio: shown.ratio === WIDE ? TALL : WIDE },
      variation: { ...shown, dusk: !shown.dusk },
    };
    const scene = next[id];
    if (!scene) return;
    startTransition(() => {
      setVersions([...versions, { ...scene, key: versions.length, from: id }]);
      setAt(versions.length);
    });
  };

  return (
    <div className={styles['bench']}>
      <div className={styles['easel']}>
        <ViewTransition name="revised-picture">
          <figure key={shown.key} className={styles['canvas']} data-from={shown.from}>
            <BoatPicture scene={shown} title={title} />
            <span className={styles['mask']} aria-hidden="true" />
          </figure>
        </ViewTransition>
        <div className={styles['stepper']}>
          <button
            type="button"
            aria-label={words.previous}
            disabled={at === 0}
            onClick={() => startTransition(() => setAt(at - 1))}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <span className="s-num" aria-live="polite">
            {at + 1} / {versions.length}
          </span>
          <button
            type="button"
            aria-label={words.next}
            disabled={at === versions.length - 1}
            onClick={() => startTransition(() => setAt(at + 1))}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      </div>
      <ul className={styles['ways']} aria-label={list}>
        {ways.map((way) => (
          <li key={way.id}>
            {way.action ? (
              <button
                type="button"
                className="s-btn"
                data-kind="line"
                disabled={versions.length >= 12}
                onClick={() => change(way.id)}
              >
                {way.action}
              </button>
            ) : null}
            <h3 className="s-h3">{way.label}</h3>
            <p className="s-small">{way.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
