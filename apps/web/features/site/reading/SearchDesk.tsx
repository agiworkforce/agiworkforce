import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import styles from './search-desk.module.css';

export interface FoundItem {
  href: string;
  title: string;
  section: string;
  snippet: ReactNode;
}

/** One field, what it is doing, and what it found: the same desk for the help centre and the docs. */
export function SearchDesk({
  id,
  statusId,
  label,
  placeholder,
  value,
  onChange,
  status,
  statusClassName,
  items,
}: {
  id: string;
  statusId: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  status: ReactNode;
  statusClassName?: string;
  items: readonly FoundItem[];
}) {
  return (
    <div className={styles['desk']}>
      <div className={styles['field']}>
        <Search aria-hidden="true" />
        <label className="sr-only" htmlFor={id}>
          {label}
        </label>
        <input
          id={id}
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-describedby={statusId}
        />
      </div>

      {/* One live region for every outcome, so a screen reader hears the result count change
          rather than only seeing the list appear. */}
      <div
        id={statusId}
        role="status"
        aria-live="polite"
        className={[styles['status'], statusClassName].filter(Boolean).join(' ')}
      >
        {status}
      </div>

      {items.length > 0 ? (
        <ul className={styles['found']} role="list">
          {items.map((item) => (
            <li key={`${item.href} ${item.title}`}>
              <span className={styles['section']}>{item.section}</span>
              <h2>
                <PageLink href={item.href} className={styles['title']} data-result="">
                  {item.title}
                </PageLink>
              </h2>
              <p>{item.snippet}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
