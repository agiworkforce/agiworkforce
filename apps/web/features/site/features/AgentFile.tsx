'use client';

import { useEffect, useId, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import styles from './agents.module.css';

const CONFIRM_MS = 1600;
const NAME_LIMIT = 32;

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');

/** An agent file being written. Each choice changes the lines that the CLI reads. */
export function AgentFile({
  tools,
  modes,
  first,
  label,
  words,
}: {
  tools: readonly string[];
  modes: readonly string[];
  first: {
    name: string;
    description: string;
    allowed: readonly string[];
    mode: string;
    body: string;
  };
  label: string;
  words: {
    name: string;
    tools: string;
    mode: string;
    copy: string;
    copied: string;
    run: string;
  };
}) {
  const id = useId();
  const [typed, setTyped] = useState(first.name);
  const [allowed, setAllowed] = useState<readonly string[]>(first.allowed);
  const [mode, setMode] = useState(first.mode);
  const [copied, setCopied] = useState(false);
  const name = slug(typed) || first.name;
  const denied = tools.filter((tool) => !allowed.includes(tool));

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const lines: readonly (readonly [key: string, value: string])[] = [
    ['name', name],
    ['description', `"${first.description}"`],
    ['tools', `[${tools.filter((tool) => allowed.includes(tool)).join(', ')}]`],
    ['disallowedTools', `[${denied.join(', ')}]`],
    ['permissionMode', mode],
  ];
  const file = ['---', ...lines.map(([key, value]) => `${key}: ${value}`), '---', '', first.body];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${file.join('\n')}\n`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const Icon = copied ? Check : Copy;

  return (
    <div className={styles['file']} role="group" aria-label={label}>
      <div className={styles['fileBar']}>
        <code>.agiworkforce/agents/{name}.md</code>
        <button type="button" onClick={copy}>
          <Icon aria-hidden="true" />
          <span aria-live="polite">{copied ? words.copied : words.copy}</span>
        </button>
      </div>
      <pre className={styles['lines']}>
        <span>
          <i>---</i>
        </span>
        {lines.map(([key, value]) => (
          <span key={key}>
            <b>{key}</b>: <u key={value}>{value}</u>
          </span>
        ))}
        <span>
          <i>---</i>
        </span>
        <span> </span>
        {first.body.split('\n').map((line) => (
          <span key={line}>{line}</span>
        ))}
      </pre>
      <div className={styles['fileKeys']}>
        <div>
          <label htmlFor={`${id}-name`}>{words.name}</label>
          <input
            id={`${id}-name`}
            value={typed}
            maxLength={NAME_LIMIT}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        <fieldset>
          <legend>{words.tools}</legend>
          {tools.map((tool) => (
            <label key={tool} className="s-chip">
              <input
                type="checkbox"
                checked={allowed.includes(tool)}
                onChange={(event) =>
                  setAllowed(
                    event.target.checked
                      ? [...allowed, tool]
                      : allowed.filter((entry) => entry !== tool),
                  )
                }
              />
              <Check aria-hidden="true" />
              {tool}
            </label>
          ))}
        </fieldset>
        <div>
          <span id={`${id}-mode`}>{words.mode}</span>
          <fieldset className="s-seg" aria-labelledby={`${id}-mode`}>
            {modes.map((entry) => (
              <label key={entry} className="s-seg-item">
                <input
                  type="radio"
                  name={`${id}-mode`}
                  checked={entry === mode}
                  onChange={() => setMode(entry)}
                />
                {entry}
              </label>
            ))}
          </fieldset>
        </div>
      </div>
      <p className={styles['fileRun']}>
        {words.run} <code>agi --agent {name}</code>
      </p>
    </div>
  );
}
