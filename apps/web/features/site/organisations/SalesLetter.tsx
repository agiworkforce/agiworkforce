'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { Arrow } from '@/features/site/components/Action';
import { EMPTY_ANSWERS, salesLetter, type SalesAnswers } from './sales-letter';
import styles from './sales-letter.module.css';

const SUBJECT = 'Sales';
const CONFIRM_MS = 1600;

export interface LetterPart {
  title: string;
  note?: ReactNode;
}

function Choices({
  legend,
  options,
  chosen,
  onChange,
}: {
  legend: string;
  options: readonly string[];
  chosen: readonly string[];
  onChange: (next: readonly string[]) => void;
}) {
  return (
    <div className={styles['choices']} role="group" aria-label={legend}>
      {options.map((option) => (
        <label key={option}>
          <input
            type="checkbox"
            checked={chosen.includes(option)}
            onChange={(event) =>
              onChange(
                options.filter((item) =>
                  item === option ? event.target.checked : chosen.includes(item),
                ),
              )
            }
          />
          <span>{option}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * Three questions on the left, the email they make on the right. Nothing is sent from here: the
 * message opens in the visitor's own mail app, or is copied.
 */
export function SalesLetter({
  surfaces,
  controls,
  parts: [team, control, live],
}: {
  surfaces: readonly string[];
  controls: readonly string[];
  parts: readonly [LetterPart, LetterPart, LetterPart];
}) {
  const [answers, setAnswers] = useState<SalesAnswers>(EMPTY_ANSWERS);
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const timer = useRef<number | undefined>(undefined);
  const letter = salesLetter(answers);
  const change = (next: Partial<SalesAnswers>) =>
    setAnswers((current) => ({ ...current, ...next }));

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(letter);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied('no'), CONFIRM_MS);
  };

  const Icon = copied === 'yes' ? Check : Copy;

  return (
    <div className={styles['desk']}>
      <form className={styles['questions']} onSubmit={(event) => event.preventDefault()}>
        <div className={styles['part']}>
          <h3 className="s-h3">{team.title}</h3>
          <div className={styles['pair']}>
            <label className="s-field">
              <span className="s-label">Team size</span>
              <input
                className="s-input"
                inputMode="numeric"
                value={answers.size}
                onChange={(event) => change({ size: event.target.value })}
              />
            </label>
            <label className="s-field">
              <span className="s-label">Data residency requirements</span>
              <input
                className="s-input"
                value={answers.residency}
                onChange={(event) => change({ residency: event.target.value })}
              />
            </label>
          </div>
          <Choices
            legend="Surfaces"
            options={surfaces}
            chosen={answers.surfaces}
            onChange={(next) => change({ surfaces: next })}
          />
        </div>
        <div className={styles['part']}>
          <h3 className="s-h3">{control.title}</h3>
          <Choices
            legend={control.title}
            options={controls}
            chosen={answers.controls}
            onChange={(next) => change({ controls: next })}
          />
          <p className="s-small">{control.note}</p>
        </div>
        <div className={styles['part']}>
          <h3 className="s-h3">{live.title}</h3>
          <div className={styles['pair']}>
            <label className="s-field">
              <span className="s-label">Live by</span>
              <input
                className="s-input"
                value={answers.live}
                onChange={(event) => change({ live: event.target.value })}
              />
            </label>
            <label className="s-field">
              <span className="s-label">Blockers from procurement or compliance</span>
              <input
                className="s-input"
                value={answers.blockers}
                onChange={(event) => change({ blockers: event.target.value })}
              />
            </label>
          </div>
        </div>
      </form>

      <section className={styles['letter']} aria-label="Your email so far">
        <div className={styles['sheet']}>
          <dl>
            <div>
              <dt>To</dt>
              <dd>{CONTACT_EMAIL}</dd>
            </div>
            <div>
              <dt>Subject</dt>
              <dd>{SUBJECT}</dd>
            </div>
          </dl>
          <ol>
            {letter.split('\n').map((line) => {
              const at = line.indexOf(':') + 1;
              const answer = line.slice(at).trim();
              return (
                <li key={line.slice(0, at)}>
                  {line.slice(0, at)} <span data-empty={answer ? undefined : true}>{answer}</span>
                </li>
              );
            })}
          </ol>
          <div className="s-actions">
            <a className="s-btn" href={contactMailto(SUBJECT, `${letter}\n`)}>
              Open in your email app
              <Arrow />
            </a>
            <button type="button" className="s-btn" data-kind="line" onClick={copy}>
              <Icon size={16} aria-hidden="true" />
              <span aria-live="polite">
                {copied === 'yes'
                  ? 'Copied'
                  : copied === 'failed'
                    ? 'Copy was blocked'
                    : 'Copy the message'}
              </span>
            </button>
          </div>
          <p className={styles['small']}>Nothing is sent from this page.</p>
        </div>
      </section>
    </div>
  );
}
