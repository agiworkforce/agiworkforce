import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { ArrowUp } from 'lucide-react';
import { Arrow } from '@/features/site/components/Action';
import styles from './kit.module.css';

export interface PageAction {
  href: string;
  label: string;
}

export function Crumbs({ items }: { items: readonly { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className={styles['crumbs']}>
      <ol>
        {items.map((item) => (
          <li key={item.label} aria-current={item.href ? undefined : 'page'}>
            {item.href ? <Link href={item.href}>{item.label}</Link> : item.label}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={styles['more']}>
      {children}
      <Arrow />
    </Link>
  );
}

/**
 * A part of the product lifted out of its window and set at reading size. It uses the interface's
 * own classes, whose design unit is fixed here instead of following a window's width.
 */
export function Piece({
  label,
  scale = 1,
  operable = false,
  bare = false,
  className,
  children,
}: {
  label: string;
  scale?: number;
  /** Set when the part holds controls; a part that is only drawn stays out of the reading order. */
  operable?: boolean;
  /** Leaves out the frame, for a part that brings its own. */
  bare?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <figure
      className={[styles['piece'], bare ? null : styles['face'], className]
        .filter(Boolean)
        .join(' ')}
      style={{ '--piece-scale': scale } as CSSProperties}
      aria-label={label}
    >
      <div aria-hidden={operable ? undefined : true}>{children}</div>
    </figure>
  );
}

/** The composer, working: what is typed here opens a chat with those words in it. */
export function Ask({
  id,
  label,
  value,
  send = 'Send in a chat',
}: {
  id: string;
  label: string;
  value: string;
  send?: string;
}) {
  return (
    <form action="/chat" method="get" className={styles['ask']}>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <textarea
        key={value}
        id={id}
        name="starterPrompt"
        rows={1}
        maxLength={2000}
        required
        defaultValue={value}
        style={{ '--chars': value.length } as CSSProperties}
      />
      <button type="submit" aria-label={send}>
        <ArrowUp aria-hidden="true" />
      </button>
    </form>
  );
}
