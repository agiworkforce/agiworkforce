'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, CornerDownLeft, Search } from 'lucide-react';
import { CHAT_ROOT_HREF } from '@/features/marketing/components/system/nav';
import type { FoundPage } from './find-pages';
import styles from './site-find.module.css';

type Finder = (query: string) => readonly FoundPage[];

const askHref = (question: string) =>
  `${CHAT_ROOT_HREF}?starterPrompt=${encodeURIComponent(question)}`;

/** One box for the whole site: type to go to a page, or send what was typed to a chat. */
export function SiteFind() {
  const router = useRouter();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [find, setFind] = useState<Finder | null>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const asked = query.trim();
  const pages = find ? find(query) : [];
  const options = [
    ...pages.map((page) => ({ href: page.path, page })),
    ...(asked ? [{ href: askHref(asked), page: null }] : []),
  ];
  const current = Math.min(active, Math.max(0, options.length - 1));

  const open = () => {
    void import('./find-pages').then((module) => setFind(() => module.findPages));
    setQuery('');
    setActive(0);
    dialog.current?.showModal();
  };

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      if (dialog.current?.open) dialog.current.close();
      else open();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = (href: string) => {
    dialog.current?.close();
    router.push(href);
  };

  const onInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (options.length) setActive((current + step + options.length) % options.length);
      return;
    }
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      const option = options[current];
      if (option) {
        event.preventDefault();
        go(option.href);
      }
    }
  };

  return (
    <>
      <button type="button" className={styles.trigger} onClick={open} aria-haspopup="dialog">
        <Search aria-hidden="true" />
        <span className={styles.triggerWord}>Search</span>
        <kbd aria-hidden="true">⌘K</kbd>
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="Search this site"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className={styles.sheet}>
          <label className={styles.field}>
            <Search aria-hidden="true" />
            <input
              autoFocus
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={`${id}-list`}
              aria-activedescendant={options.length ? `${id}-${current}` : undefined}
              aria-autocomplete="list"
              aria-label="Find a page or ask a question"
              placeholder="Find a page or ask a question"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="go"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onInputKey}
            />
            <button type="button" className={styles.close} onClick={() => dialog.current?.close()}>
              Esc<span className="sr-only">, close search</span>
            </button>
          </label>
          <ul id={`${id}-list`} className={styles.list} role="listbox" aria-label="Results">
            {options.map((option, index) => (
              <li
                key={option.href}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === current}
                className={styles.option}
                data-ask={option.page ? undefined : ''}
                ref={(node) => {
                  if (node && index === current) node.scrollIntoView({ block: 'nearest' });
                }}
                onPointerMove={() => setActive(index)}
                onClick={() => go(option.href)}
              >
                {option.page ? (
                  <>
                    <span className={styles.label}>{option.page.label}</span>
                    <span className={styles.summary}>{option.page.summary}</span>
                    <span className={styles.section}>{option.page.section}</span>
                  </>
                ) : (
                  <>
                    <span className={styles.label}>Ask in chat</span>
                    <span className={styles.summary}>{asked}</span>
                    <ArrowUpRight className={styles.go} aria-hidden="true" />
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className={styles.hint} aria-hidden="true">
            <CornerDownLeft /> opens the highlighted line
          </p>
        </div>
      </dialog>
    </>
  );
}
