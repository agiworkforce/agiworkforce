'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import {
  currentNavGroup,
  NAV_GROUPS,
  type NavGroupDefinition,
} from '@/features/marketing/components/system/nav';
import { Arrow } from './Action';
import styles from './site-header.module.css';

const CLOSE_DELAY_MS = 160;

type Opened = { index: number; by: 'pointer' | 'press' } | null;

function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Group({
  group,
  pathname,
  onNavigate,
}: {
  group: NavGroupDefinition;
  pathname: string;
  onNavigate: () => void;
}) {
  return (
    <div className={styles['group']}>
      <ul className={styles['items']} role="list" data-count={group.items.length}>
        {group.items.map((item, order) => (
          <li key={item.href} style={{ '--s-i': order } as CSSProperties}>
            <Link
              href={item.href}
              className={styles['item']}
              aria-current={isCurrent(pathname, item.href) ? 'page' : undefined}
              onClick={onNavigate}
            >
              <span className={styles['itemName']}>{item.label}</span>
              {item.description ? (
                <span className={styles['itemNote']}>{item.description}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      {group.footer ? (
        <Link
          href={group.footer.href}
          className={styles['all']}
          aria-current={pathname === group.footer.href ? 'page' : undefined}
          onClick={onNavigate}
        >
          {group.footer.label}
          <Arrow />
        </Link>
      ) : null}
    </div>
  );
}

/** One panel serves every group, so moving along the bar slides its contents instead of reopening. */
export function SiteNav() {
  const pathname = usePathname() ?? '';
  const baseId = useId();
  const [opened, setOpened] = useState<Opened>(null);
  const [height, setHeight] = useState(0);
  const [from, setFrom] = useState<'left' | 'right' | null>(null);
  const triggers = useRef<(HTMLButtonElement | null)[]>([]);
  const groups = useRef<(HTMLDivElement | null)[]>([]);
  const closing = useRef<number | null>(null);
  const openIndex = opened?.index ?? null;

  const keepOpen = useCallback(() => {
    if (closing.current !== null) window.clearTimeout(closing.current);
    closing.current = null;
  }, []);

  const close = useCallback(() => {
    keepOpen();
    setOpened(null);
    setFrom(null);
  }, [keepOpen]);

  const closeSoon = () => {
    keepOpen();
    closing.current = window.setTimeout(close, CLOSE_DELAY_MS);
  };

  const show = (index: number, by: 'pointer' | 'press') => {
    keepOpen();
    setFrom(
      openIndex === null || openIndex === index ? null : index > openIndex ? 'right' : 'left',
    );
    setOpened({ index, by });
  };

  useEffect(() => {
    if (openIndex === null) return;
    setHeight(groups.current[openIndex]?.scrollHeight ?? 0);
    window.addEventListener('scroll', close, { passive: true });
    return () => window.removeEventListener('scroll', close);
  }, [openIndex, close]);

  const onPress = (index: number) => (event: MouseEvent<HTMLButtonElement>) => {
    const byPointer = event.detail > 0;
    if (opened?.index === index && !(byPointer && opened.by === 'pointer')) close();
    else show(index, 'press');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || openIndex === null) return;
    event.preventDefault();
    triggers.current[openIndex]?.focus();
    close();
  };

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
  };

  return (
    <nav
      className={styles['nav']}
      aria-label="Primary"
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      onFocus={keepOpen}
      onMouseLeave={closeSoon}
    >
      {NAV_GROUPS.map((group, index) => (
        <button
          key={group.label}
          ref={(node) => {
            triggers.current[index] = node;
          }}
          type="button"
          className={styles['link']}
          data-current={currentNavGroup(pathname) === group.label || undefined}
          aria-expanded={openIndex === index}
          aria-controls={`${baseId}-${index}`}
          onMouseEnter={() => show(index, opened?.by ?? 'pointer')}
          onClick={onPress(index)}
        >
          {group.label}
        </button>
      ))}
      <Link
        href="/pricing"
        className={styles['link']}
        aria-current={isCurrent(pathname, '/pricing') ? 'page' : undefined}
        onMouseEnter={closeSoon}
      >
        Pricing
      </Link>
      <div className={styles['drop']} onMouseEnter={keepOpen}>
        <div
          className={styles['panel']}
          data-open={openIndex !== null || undefined}
          style={{ '--panel-height': `${height}px` } as CSSProperties}
        >
          {NAV_GROUPS.map((group, index) => (
            <div
              key={group.label}
              id={`${baseId}-${index}`}
              ref={(node) => {
                groups.current[index] = node;
              }}
              className={styles['sheet']}
              data-from={openIndex === index ? (from ?? undefined) : undefined}
              hidden={openIndex !== index}
            >
              <Group group={group} pathname={pathname} onNavigate={close} />
            </div>
          ))}
        </div>
      </div>
    </nav>
  );
}
