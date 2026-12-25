'use client';

import Link from 'next/link';
import { useDeferredValue, useId, useState, type ReactNode } from 'react';
import styles from './page-index.module.css';

export interface IndexSection {
  readonly title: string;
  readonly links: readonly { readonly href: string; readonly label: string }[];
}

/** Every address of the site. Typing dims what does not match, so nothing moves under the reader. */
export function PageIndex({
  sections,
  children,
}: {
  sections: readonly IndexSection[];
  children: ReactNode;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const words = useDeferredValue(query).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const answers = (link: { href: string; label: string }) =>
    words.every((word) => `${link.label} ${link.href}`.toLowerCase().includes(word));
  const total = sections.reduce((sum, section) => sum + section.links.length, 0);
  const found = sections.reduce((sum, section) => sum + section.links.filter(answers).length, 0);

  return (
    <div className={`s-wrap ${styles['page']}`}>
      <div className={styles['head']}>
        <div>{children}</div>
        <div className={styles['find']}>
          <label htmlFor={id}>Mark pages by name or address</label>
          <input
            id={id}
            className="s-input"
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <p role="status" aria-live="polite">
            {words.length > 0 ? `${found} of ${total} pages` : `${total} pages`}
          </p>
        </div>
      </div>
      <div id="index" className={styles['index']} data-marking={words.length > 0 || undefined}>
        {sections.map((section) => (
          <section key={section.title} aria-label={section.title}>
            <h2>{section.title}</h2>
            <ul role="list">
              {section.links.map((link) => (
                <li key={link.href} data-match={answers(link) || undefined}>
                  <Link href={link.href} prefetch={false}>
                    <span>{link.label}</span>
                    <code>{link.href}</code>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
