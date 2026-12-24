'use client';

import { createContext, useContext, useId, useMemo, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { useTablistKeyboard } from '@agiworkforce/ui';
import { CodeLine, type CodeLanguage } from '../code-tokens';
import styles from './code-panel.module.css';

export interface CodeSample {
  label: string;
  language: CodeLanguage;
  code: string;
  note?: string;
}

const COPIED_RESET_MS = 1600;

interface Choice {
  label: string | null;
  choose: (label: string) => void;
}

const ChoiceContext = createContext<Choice>({ label: null, choose: () => undefined });

/** Choosing a language in one example chooses it in every example that has it. */
export function CodeChoice({ children }: { children: ReactNode }) {
  const [label, setLabel] = useState<string | null>(null);
  const value = useMemo(() => ({ label, choose: setLabel }), [label]);
  return <ChoiceContext.Provider value={value}>{children}</ChoiceContext.Provider>;
}

export function CodePanel({ tabs, title }: { tabs: readonly CodeSample[]; title: string }) {
  const id = useId();
  const choice = useContext(ChoiceContext);
  const [own, setOwn] = useState(0);
  const [copied, setCopied] = useState(false);
  const shared = tabs.findIndex((tab) => tab.label === choice.label);
  const active = shared >= 0 ? shared : own;
  const tab = tabs[active] ?? tabs[0];
  const tabId = (index: number) => `${id}-tab-${index}`;
  const select = (index: number) => {
    setOwn(index);
    choice.choose(tabs[index]?.label ?? '');
  };
  const { onKeyDown, tabIndexFor } = useTablistKeyboard({
    count: tabs.length,
    active,
    onSelect: select,
    tabId,
  });
  if (!tab) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(tab.code);
    } catch {
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), COPIED_RESET_MS);
  };

  return (
    <figure
      className={`dark ${styles['panel']}`}
      data-code-example=""
      data-theme="dark"
      data-site="window"
      aria-label={title}
    >
      <div className={styles['bar']}>
        <div
          className={`s-seg ${styles['tabs']}`}
          role="tablist"
          aria-label={title}
          onKeyDown={onKeyDown}
        >
          {tabs.map((entry, index) => (
            <button
              key={entry.label}
              type="button"
              role="tab"
              className="s-seg-item"
              id={tabId(index)}
              aria-selected={index === active}
              aria-controls={`${id}-panel`}
              tabIndex={tabIndexFor(index)}
              onClick={() => select(index)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <button type="button" className={styles['copy']} onClick={copy}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
        <span className="sr-only" role="status" aria-live="polite">
          {copied ? 'Copied to clipboard' : ''}
        </span>
      </div>
      <pre
        id={`${id}-panel`}
        role="tabpanel"
        tabIndex={0}
        aria-labelledby={tabId(active)}
        data-language={tab.language}
      >
        {tab.code.split('\n').map((line, index) => (
          <span className={styles['line']} data-code-line="" key={index}>
            <CodeLine line={line} language={tab.language} />
          </span>
        ))}
      </pre>
      {tab.note ? <figcaption>{tab.note}</figcaption> : null}
    </figure>
  );
}
