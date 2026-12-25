'use client';

import { startTransition, useEffect, useRef, useState, ViewTransition } from 'react';
import styles from './artifacts.module.css';

export interface VersionRule {
  id: 'new' | 'same' | 'browse' | 'restore' | 'edit';
  label: string;
  body: string;
  action?: string;
}

interface Sheet {
  key: number;
  lines: readonly string[];
}

const sameText = (a: Sheet, b: Sheet) => a.lines.join('\n') === b.lines.join('\n');

/**
 * The version rules, running. A sheet is added when the text differs from the latest one and at no
 * other time, which is what the panel in the app does.
 */
export function VersionDesk({
  title,
  drafts,
  rules,
  labels,
}: {
  title: string;
  /** Line sets the example steps through; each one differs from the one before. */
  drafts: readonly (readonly string[])[];
  rules: readonly VersionRule[];
  labels: { group: string; previous: string; next: string; unchanged: string; added: string };
}) {
  const [sheets, setSheets] = useState<readonly Sheet[]>(() =>
    drafts.slice(0, 3).map((lines, key) => ({ key, lines })),
  );
  const [at, setAt] = useState(2);
  const [said, setSaid] = useState('');
  const row = useRef<HTMLDivElement>(null);
  const latest = sheets[sheets.length - 1]!;
  const shown = sheets[at] ?? latest;

  useEffect(() => {
    const node = row.current;
    const sheet = node?.children[at];
    if (!node || !(sheet instanceof HTMLElement) || !node.scrollTo) return;
    node.scrollTo({
      left: sheet.offsetLeft - (node.clientWidth - sheet.clientWidth) / 2,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [at]);

  const save = (lines: readonly string[]) => {
    const next: Sheet = { key: sheets.length, lines };
    if (sameText(next, latest)) {
      setSaid(labels.unchanged);
      return;
    }
    startTransition(() => {
      setSheets([...sheets, next]);
      setAt(sheets.length);
      setSaid(`${labels.added} v${sheets.length + 1}`);
    });
  };

  const show = (index: number) =>
    startTransition(() => {
      setAt(index);
      setSaid('');
    });

  const act = (id: VersionRule['id']) => {
    if (id === 'new') save(drafts[sheets.length % drafts.length] ?? latest.lines);
    if (id === 'same') save(latest.lines);
    if (id === 'restore') save(shown.lines);
  };

  const full = sheets.length >= 6;
  return (
    <div className={styles['desk']}>
      <div ref={row} className={styles['sheets']} role="group" aria-label={labels.group}>
        {sheets.map((sheet, index) => (
          <ViewTransition key={sheet.key}>
            <button
              type="button"
              className={styles['sheet']}
              aria-pressed={index === at}
              onClick={() => show(index)}
            >
              <span className={styles['sheetName']}>
                v{index + 1}
                <i>/{sheets.length}</i>
              </span>
              <b>{title}</b>
              {sheet.lines.map((line) => (
                <span key={line} className={styles['line']}>
                  {line}
                </span>
              ))}
            </button>
          </ViewTransition>
        ))}
      </div>
      <p className={styles['said']} aria-live="polite">
        {said}
      </p>
      <ul className={styles['rules']} aria-label="How artifact versions behave">
        {rules.map((rule) => (
          <li key={rule.id}>
            <h3 className="s-h3">{rule.label}</h3>
            <p className="s-small">{rule.body}</p>
            {rule.id === 'browse' ? (
              <span className="s-actions">
                <button
                  type="button"
                  className="s-btn"
                  data-kind="line"
                  data-size="small"
                  disabled={at === 0}
                  onClick={() => show(at - 1)}
                >
                  {labels.previous}
                </button>
                <button
                  type="button"
                  className="s-btn"
                  data-kind="line"
                  data-size="small"
                  disabled={at === sheets.length - 1}
                  onClick={() => show(at + 1)}
                >
                  {labels.next}
                </button>
              </span>
            ) : rule.action ? (
              <button
                type="button"
                className="s-btn"
                data-kind="line"
                data-size="small"
                disabled={
                  (full && rule.id !== 'same') || (rule.id === 'restore' && sameText(shown, latest))
                }
                onClick={() => act(rule.id)}
              >
                {rule.action}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
