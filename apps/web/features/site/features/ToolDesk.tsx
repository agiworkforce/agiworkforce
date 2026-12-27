'use client';

import { useId, useState } from 'react';
import { Check, Hand, MoreHorizontal, X } from 'lucide-react';
import { Piece } from './Kit';
import styles from './tools.module.css';

export interface PolicyChoice {
  id: string;
  label: string;
  hint: string;
  isDefault: boolean;
}

/** The account setting and every built-in tool it covers, from the table the server reads. */
export function PolicyWall({
  policies,
  tools,
  label,
  words,
}: {
  policies: readonly PolicyChoice[];
  tools: readonly { label: string; runsUnder: readonly string[] }[];
  label: string;
  words: { default: string; runs: string; asks: string; list: string };
}) {
  const id = useId();
  const [picked, setPicked] = useState(
    policies.find((policy) => policy.isDefault)?.id ?? policies[0]?.id ?? '',
  );
  const running = tools.filter((tool) => tool.runsUnder.includes(picked)).length;
  return (
    <div className={styles['wall']}>
      <fieldset className={`s-seg ${styles['policies']}`}>
        <legend className="sr-only">{label}</legend>
        {policies.map((policy) => (
          <label key={policy.id} className="s-seg-item">
            <input
              type="radio"
              name={id}
              checked={policy.id === picked}
              onChange={() => setPicked(policy.id)}
            />
            {policy.label}
          </label>
        ))}
      </fieldset>
      <p className={styles['hint']}>
        {policies.map((policy) => (
          <span key={policy.id} data-on={policy.id === picked || undefined}>
            {policy.hint} {policy.isDefault ? words.default : null}
          </span>
        ))}
      </p>
      <p className={styles['tally']} aria-live="polite">
        <span>
          <Check aria-hidden="true" />
          {running} {words.runs}
        </span>
        <span>
          <Hand aria-hidden="true" />
          {tools.length - running} {words.asks}
        </span>
      </p>
      <ul className={styles['names']} aria-label={words.list}>
        {tools.map((tool) => {
          const runs = tool.runsUnder.includes(picked);
          return (
            <li key={tool.label} data-runs={runs || undefined}>
              {tool.label}
              <span className="sr-only">, {runs ? words.runs : words.asks}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export type Verdict = 'allow' | 'ask' | 'deny';

export interface GateCase {
  id: string;
  label: string;
  /** The rule that settles it, and how. Both come from the gate itself. */
  stopsAt: string;
  verdict: Verdict;
}

export interface GateRule {
  id: string;
  label: string;
  body: string;
}

const VERDICT_ICON = { allow: Check, ask: Hand, deny: X } as const;

/** Send a call down the rules and see which one settles it. */
export function GateRun({
  cases,
  rules,
  label,
  list,
  words,
}: {
  cases: readonly GateCase[];
  rules: readonly GateRule[];
  label: string;
  list: string;
  words: Record<Verdict, string>;
}) {
  const id = useId();
  const [at, setAt] = useState(0);
  const call = cases[at] ?? cases[0];
  if (!call) return null;
  const stop = rules.findIndex((rule) => rule.id === call.stopsAt);
  const Icon = VERDICT_ICON[call.verdict];
  return (
    <div>
      <fieldset className={styles['calls']}>
        <legend>{label}</legend>
        {cases.map((entry, index) => (
          <label key={entry.id} className="s-chip">
            <input type="radio" name={id} checked={index === at} onChange={() => setAt(index)} />
            {entry.label}
          </label>
        ))}
      </fieldset>
      <ol className={styles['rules']} aria-label={list}>
        {rules.map((rule, index) => (
          <li
            key={rule.id}
            data-state={index < stop ? 'passed' : index === stop ? 'settled' : undefined}
          >
            <h3 className="s-h3">{rule.label}</h3>
            <p>{rule.body}</p>
            <span className={styles['verdict']} data-verdict={call.verdict} aria-live="polite">
              {index === stop ? (
                <span key={call.id}>
                  <Icon aria-hidden="true" />
                  {words[call.verdict]}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export interface CardAnswer {
  label: string;
  result: string;
}

/** One approval card. What it offers depends on what the call could do. */
export function ApprovalCard({
  label,
  question,
  reason,
  change,
  deny,
  allow,
  further,
  words,
}: {
  label: string;
  question: string;
  reason?: string;
  change: Readonly<Record<string, string>>;
  deny: CardAnswer;
  allow: CardAnswer;
  further: readonly CardAnswer[];
  words: { more: string; again: string };
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [given, setGiven] = useState<CardAnswer | null>(null);
  const give = (answer: CardAnswer) => {
    setOpen(false);
    setGiven(answer);
  };
  return (
    <Piece label={label} operable className={styles['card']}>
      <div className={styles['cardHead']}>
        <b>{question}</b>
        {reason ? <span>{reason}</span> : null}
      </div>
      <dl className={styles['change']}>
        {Object.entries(change).map(([field, value]) => (
          <div key={field}>
            <dt>{field}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className={styles['answers']}>
        <p aria-live="polite">{given?.result}</p>
        {given ? (
          <button type="button" onClick={() => setGiven(null)}>
            {words.again}
          </button>
        ) : (
          <>
            <button type="button" onClick={() => give(deny)}>
              {deny.label}
            </button>
            <button type="button" data-allow="true" onClick={() => give(allow)}>
              {allow.label}
            </button>
            <button
              type="button"
              aria-label={words.more}
              aria-expanded={open}
              aria-controls={id}
              onClick={() => setOpen(!open)}
            >
              <MoreHorizontal aria-hidden="true" />
            </button>
            <div id={id} className={styles['further']} hidden={!open}>
              {further.map((answer) => (
                <button key={answer.label} type="button" onClick={() => give(answer)}>
                  {answer.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </Piece>
  );
}
