'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { Pencil, Search, Trash2 } from 'lucide-react';
import styles from './memory.module.css';

interface Fact {
  key: number;
  text: string;
}

export interface MemoryWords {
  add: string;
  addField: string;
  search: string;
  edit: string;
  save: string;
  remove: string;
  count: { one: string; many: string };
  forget: string;
  forgetAsk: { one: string; many: string };
  forgetYes: string;
  forgetNo: string;
  again: string;
  empty: string;
  none: string;
}

const counted = (words: { one: string; many: string }, count: number) =>
  (count === 1 ? words.one : words.many).replace('{n}', String(count));

/** A list to try the memory controls on. Nothing typed here is sent or kept. */
export function MemoryList({
  facts,
  limit,
  label,
  words,
}: {
  facts: readonly string[];
  limit: number;
  label: string;
  words: MemoryWords;
}) {
  const id = useId();
  const [rows, setRows] = useState<readonly Fact[]>(() =>
    facts.map((text, key) => ({ key, text })),
  );
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const nextKey = useRef(facts.length);
  const wanted = query.trim().toLowerCase();
  const shown = wanted ? rows.filter((row) => row.text.toLowerCase().includes(wanted)) : rows;

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get('fact') ?? '').trim();
    if (!text) return;
    setRows([{ key: nextKey.current++, text }, ...rows]);
    setQuery('');
    form.reset();
  };

  const rewrite = (key: number, value: string) => {
    const text = value.trim();
    setRows(
      text
        ? rows.map((row) => (row.key === key ? { key, text } : row))
        : rows.filter((row) => row.key !== key),
    );
    setEditing(null);
  };

  return (
    <div className={styles['memory']} role="group" aria-label={label}>
      <form className={styles['add']} onSubmit={add}>
        <label className="sr-only" htmlFor={`${id}-add`}>
          {words.addField}
        </label>
        <input
          id={`${id}-add`}
          name="fact"
          maxLength={limit}
          autoComplete="off"
          placeholder={words.addField}
        />
        <button type="submit" className="s-btn">
          {words.add}
        </button>
      </form>

      <ul className={styles['facts']} role="list">
        {shown.map((row) => (
          <li key={row.key}>
            {editing === row.key ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  rewrite(row.key, String(new FormData(event.currentTarget).get('text') ?? ''));
                }}
              >
                <input
                  name="text"
                  defaultValue={row.text}
                  maxLength={limit}
                  aria-label={words.edit}
                  autoFocus
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setEditing(null);
                  }}
                />
                <button type="submit" className="s-btn" data-kind="line">
                  {words.save}
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  className={styles['fact']}
                  aria-label={`${words.edit}: ${row.text}`}
                  onClick={() => setEditing(row.key)}
                >
                  <span>{row.text}</span>
                  <Pencil aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles['drop']}
                  aria-label={`${words.remove}: ${row.text}`}
                  onClick={() => setRows(rows.filter((entry) => entry.key !== row.key))}
                >
                  <Trash2 aria-hidden="true" />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {shown.length === 0 ? (
        <p className={styles['blank']}>{rows.length === 0 ? words.empty : words.none}</p>
      ) : null}

      <div className={styles['foot']}>
        <span aria-live="polite">{counted(words.count, rows.length)}</span>
        {rows.length > 0 ? (
          <>
            <span className={styles['find']}>
              <Search aria-hidden="true" />
              <input
                type="search"
                aria-label={words.search}
                placeholder={words.search}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </span>
            <button type="button" onClick={() => setAsking(true)}>
              {words.forget}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setRows(facts.map((text) => ({ key: nextKey.current++, text })))}
          >
            {words.again}
          </button>
        )}
        {asking ? (
          <span className={styles['ask']} role="alertdialog" aria-label={words.forget}>
            {counted(words.forgetAsk, rows.length)}
            <button
              type="button"
              className="s-btn"
              data-kind="dark"
              data-size="small"
              autoFocus
              onClick={() => {
                setRows([]);
                setQuery('');
                setAsking(false);
              }}
            >
              {words.forgetYes}
            </button>
            <button
              type="button"
              className="s-btn"
              data-kind="line"
              data-size="small"
              onClick={() => setAsking(false)}
            >
              {words.forgetNo}
            </button>
          </span>
        ) : null}
      </div>
    </div>
  );
}
