'use client';

import Link from 'next/link';
import { useDeferredValue, useId, useState, type ReactNode } from 'react';
import { ArrowUp, NotebookText, X } from 'lucide-react';
import { CHAT_ROOT_HREF } from '@/features/marketing/components/system/nav';
import styles from './skills.module.css';

export interface PublicSkill {
  name: string;
  description: string;
}

const MENU_ROWS = 5;

const letterOf = (name: string) => name.charAt(0).toUpperCase();
const askWith = (skill: string) =>
  `${CHAT_ROOT_HREF}?starterPrompt=${encodeURIComponent(`Use the "${skill}" skill to `)}`;

function find(skills: readonly PublicSkill[], query: string): readonly PublicSkill[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return skills.filter((skill) => {
    const text = `${skill.name} ${skill.description}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** The message box with its slash menu open: a skill is found by typing, then chosen. */
function Picker({
  skills,
  query,
  onQuery,
}: {
  skills: readonly PublicSkill[];
  query: string;
  onQuery: (query: string) => void;
}) {
  const id = useId();
  const [picked, setPicked] = useState<PublicSkill | null>(null);
  const rows = skills.slice(0, MENU_ROWS);

  return (
    <div className={styles['picker']}>
      <div className={styles['menu']}>
        <p>Skills</p>
        {rows.length > 0 ? (
          <ul role="list" aria-label="Matching skills">
            {rows.map((skill) => (
              <li key={skill.name}>
                <button
                  type="button"
                  aria-pressed={picked?.name === skill.name}
                  onClick={() => setPicked(skill)}
                >
                  <NotebookText aria-hidden="true" />
                  <strong>{skill.name}</strong>
                  <span>{skill.description}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles['menuNone']}>No built-in skill matches that.</p>
        )}
      </div>
      <div className={styles['box']}>
        {picked ? (
          <p className={styles['chosen']}>
            <span className="s-chip">
              <NotebookText aria-hidden="true" />
              {picked.name}
              <button
                type="button"
                aria-label={`Remove ${picked.name}`}
                onClick={() => setPicked(null)}
              >
                <X aria-hidden="true" />
              </button>
            </span>
            <span>Say what it should work on in the chat</span>
          </p>
        ) : (
          <label className={styles['slash']} htmlFor={id}>
            <span aria-hidden="true">/</span>
            <span className="sr-only">Pick a skill</span>
            <input
              id={id}
              type="text"
              autoComplete="off"
              spellCheck={false}
              placeholder="contract"
              value={query}
              onChange={(event) => onQuery(event.target.value.replace(/^\//, ''))}
            />
          </label>
        )}
        <span className="s-chip" aria-hidden="true">
          Auto
        </span>
        {picked ? (
          <Link
            href={askWith(picked.name)}
            className={styles['send']}
            aria-label={`Open a chat with ${picked.name}`}
          >
            <ArrowUp aria-hidden="true" />
          </Link>
        ) : (
          <span className={styles['send']} aria-hidden="true">
            <ArrowUp />
          </span>
        )}
      </div>
    </div>
  );
}

/** The skills page: the words, the message box a skill is called from, and the whole index. */
export function SkillsDesk({
  skills,
  title,
  children,
}: {
  skills: readonly PublicSkill[];
  title: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const text = useDeferredValue(query).trim();
  const shown = find(skills, text);

  return (
    <>
      <section className={`s-wrap ${styles['head']}`} aria-labelledby="agi-signed-out-title">
        {children}
        <Picker skills={shown} query={query} onQuery={setQuery} />
      </section>
      <section
        id="skills-directory"
        className={`s-wrap ${styles['shelf']}`}
        aria-labelledby="agi-skills-directory-title"
      >
        {title}
        <div className={styles['find']}>
          <span aria-hidden="true">/</span>
          <label className="sr-only" htmlFor={id}>
            Find a built-in skill
          </label>
          <input
            id={id}
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="Find a skill"
            value={query}
            onChange={(event) => setQuery(event.target.value.replace(/^\//, ''))}
          />
          <span className={styles['count']} aria-live="polite">
            {text ? `${shown.length} of ${skills.length}` : `${skills.length} skills`}
          </span>
        </div>
        {shown.length > 0 ? (
          <ul className={styles['index']} role="list" aria-label="Built-in skills">
            {shown.map((skill, index) => {
              const letter = letterOf(skill.name);
              const opens = index === 0 || letterOf(shown[index - 1]?.name ?? '') !== letter;
              return (
                <li key={skill.name} data-letter={opens ? letter : undefined}>
                  <strong>{skill.name}</strong>
                  <span>{skill.description}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles['none']}>No built-in skill matches that. You can write your own.</p>
        )}
      </section>
    </>
  );
}
