'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, Copy, FileText, MessageSquare } from 'lucide-react';
import { Piece } from './kit';
import styles from './projects.module.css';

export interface Preset {
  id: string;
  label: string;
  summary: string;
  name: string;
  description: string;
  instructions: string;
}

const CONFIRM_MS = 1600;

/** The app's own presets, filled in as the project dialog fills them in, and open to change. */
export function PresetPicker({
  presets,
  label,
  dialog,
  words,
}: {
  presets: readonly Preset[];
  label: string;
  dialog: string;
  words: Record<
    | 'name'
    | 'nameHint'
    | 'description'
    | 'descriptionHint'
    | 'instructions'
    | 'instructionsHint'
    | 'copy'
    | 'copied',
    string
  >;
}) {
  const id = useId();
  const [picked, setPicked] = useState(presets[1]?.id ?? presets[0]?.id);
  const [copied, setCopied] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null);
  const preset = presets.find((entry) => entry.id === picked) ?? presets[0];

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!preset) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text.current?.value ?? '');
      setCopied(true);
    } catch {
      text.current?.select();
    }
  };
  const Icon = copied ? Check : Copy;

  return (
    <div className={styles['presets']}>
      <div className={styles['choice']}>
        <fieldset className="s-seg">
          <legend className="sr-only">{label}</legend>
          {presets.map((entry) => (
            <label key={entry.id} className="s-seg-item">
              <input
                type="radio"
                name={id}
                checked={entry.id === preset.id}
                onChange={() => setPicked(entry.id)}
              />
              {entry.label}
            </label>
          ))}
        </fieldset>
        <p aria-live="polite">{preset.summary}</p>
      </div>
      <Piece label={dialog} operable scale={1.1}>
        <div className={styles['dialog']} key={preset.id}>
          <div>
            <label htmlFor={`${id}-name`}>{words.name}</label>
            <input
              id={`${id}-name`}
              defaultValue={preset.name}
              placeholder={words.nameHint}
              maxLength={120}
              autoComplete="off"
            />
          </div>
          <div>
            <label htmlFor={`${id}-description`}>{words.description}</label>
            <textarea
              id={`${id}-description`}
              rows={2}
              defaultValue={preset.description}
              placeholder={words.descriptionHint}
              maxLength={400}
            />
          </div>
          <div>
            <label htmlFor={`${id}-instructions`}>{words.instructions}</label>
            <textarea
              ref={text}
              id={`${id}-instructions`}
              rows={8}
              defaultValue={preset.instructions}
              placeholder={words.instructionsHint}
              maxLength={4000}
            />
            <button type="button" onClick={copy}>
              <Icon aria-hidden="true" />
              <span aria-live="polite">{copied ? words.copied : words.copy}</span>
            </button>
          </div>
        </div>
      </Piece>
    </div>
  );
}

export interface ContextSource {
  name: string;
  /** Which of its passages each question would take, by place. */
  passages: number;
  takes: readonly (readonly number[])[];
}

/** Ask something else and different passages are taken along; the rest stay where they are. */
export function ContextStack({
  questions,
  label,
  layers,
  files,
  threads,
  project,
}: {
  questions: readonly string[];
  label: string;
  layers: readonly { label: string; value: string }[];
  files: readonly ContextSource[];
  threads: readonly ContextSource[];
  project: { name: string; instructions: string };
}) {
  const id = useId();
  const [at, setAt] = useState(0);
  const row = (source: ContextSource, kind: 'file' | 'thread') => {
    const taken = source.takes[at] ?? [];
    const Icon = kind === 'file' ? FileText : MessageSquare;
    return (
      <span
        key={source.name}
        className={styles['source']}
        data-taken={taken.length > 0 || undefined}
      >
        <Icon />
        <span>{source.name}</span>
        <span className={styles['passages']}>
          {Array.from({ length: source.passages }, (_, index) => (
            <i key={index} data-taken={taken.includes(index) || undefined} />
          ))}
        </span>
      </span>
    );
  };
  const drawing = [
    <b key="name">{project.name}</b>,
    <span key="rules">{project.instructions}</span>,
    files.map((source) => row(source, 'file')),
    threads.map((source) => row(source, 'thread')),
  ];
  const [header, instructions, fileLayer, threadLayer, boundary] = layers;
  return (
    <div className={styles['stack']}>
      <fieldset className={`s-seg ${styles['questions']}`}>
        <legend className="sr-only">{label}</legend>
        {questions.map((question, index) => (
          <label key={question} className="s-seg-item">
            <input type="radio" name={id} checked={index === at} onChange={() => setAt(index)} />
            {question}
          </label>
        ))}
      </fieldset>
      <dl className={styles['layers']}>
        {[header, instructions, fileLayer, threadLayer].map((layer, index) =>
          layer ? (
            <div key={layer.label} data-reference={index > 1 || undefined}>
              <dt>{layer.label}</dt>
              <dd>
                <span className={styles['drawn']} aria-hidden="true">
                  {drawing[index]}
                </span>
                <p>{layer.value}</p>
              </dd>
            </div>
          ) : null,
        )}
        {boundary ? (
          <div className={styles['boundary']}>
            <dt>{boundary.label}</dt>
            <dd>
              <p>{boundary.value}</p>
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
