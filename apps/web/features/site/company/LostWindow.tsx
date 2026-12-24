'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Boxes,
  CircleHelp,
  CreditCard,
  Home,
  Mail,
  Sparkles,
} from 'lucide-react';
import { useHomeHref } from '@/features/desktop-host/hooks/use-home-href';
import { CHAT_ROOT_HREF } from '@/features/marketing/components/system/nav';
import type { FoundPage } from '@/features/site/components/find-pages';
import styles from './lost-window.module.css';

type Finder = (query: string) => readonly FoundPage[];

const QUESTION = 'starterPrompt';
const RESULTS_SHOWN = 5;
const GUESSES_SHOWN = 3;
const SHORTEST_WORD = 3;
const COMMON_WORDS = new Set(['page', 'pages', 'html', 'index', 'www', 'the', 'and', 'for']);

const PLACES = [
  { href: '/features', label: 'Features', Icon: Sparkles },
  { href: '/ai-models', label: 'AI models', Icon: Boxes },
  { href: '/pricing', label: 'Pricing', Icon: CreditCard },
  { href: '/docs', label: 'Docs', Icon: BookOpen },
  { href: '/help', label: 'Help', Icon: CircleHelp },
  { href: '/contact', label: 'Contact us', Icon: Mail },
] as const;

const never = () => () => undefined;
const wantedPath = () => window.location.pathname;
const unknownPath = () => '';

const askHref = (question: string) =>
  `${CHAT_ROOT_HREF}?${QUESTION}=${encodeURIComponent(question)}`;

/** Pages that share a word with the address that led nowhere. */
function closestPages(find: Finder, path: string): readonly FoundPage[] {
  const words = path
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= SHORTEST_WORD && !COMMON_WORDS.has(word));
  const named = words.flatMap((word) =>
    find(word).filter((page) => `${page.label} ${page.path}`.toLowerCase().includes(word)),
  );
  const found = new Map(named.map((page) => [page.path, page]));
  return [...found.values()].slice(0, GUESSES_SHOWN);
}

/**
 * The app as it looks before a chat begins, standing in for a page that is not there. Its composer
 * works: what is typed finds a page of the site, or opens a chat.
 */
export function LostWindow({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  const homeHref = useHomeHref();
  const way = useRef<HTMLAnchorElement>(null);
  const path = useSyncExternalStore(never, wantedPath, unknownPath);
  const [find, setFind] = useState<Finder | null>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    let wanted = true;
    void import('@/features/site/components/find-pages').then((module) => {
      if (wanted) setFind(() => module.findPages);
    });
    return () => {
      wanted = false;
    };
  }, []);

  const asked = query.trim();
  const guesses = find && !asked ? closestPages(find, path) : [];
  const options = asked
    ? [
        ...(find ? find(query).slice(0, RESULTS_SHOWN) : []).map((page) => ({
          href: page.path,
          page,
        })),
        { href: askHref(asked), page: null },
      ]
    : [];
  const current = Math.min(active, Math.max(0, options.length - 1));

  const go = (index: number) => {
    flushSync(() => setActive(index));
    way.current?.click();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current + step + options.length) % options.length);
      return;
    }
    if (event.key === 'Enter' && !event.nativeEvent.isComposing && options.length) {
      event.preventDefault();
      go(current);
    }
  };

  return (
    <section className={`s-wrap ${styles['stage']}`} aria-labelledby={`${id}-title`}>
      <div className={`s-arrive ${styles['window']}`}>
        <div className={styles['bar']} aria-hidden="true">
          <span className={styles['lights']}>
            <i />
            <i />
            <i />
          </span>
          <span className={styles['address']}>agiworkforce.com{path}</span>
        </div>
        <div className={styles['main']}>
          <h1 className="s-hero" id={`${id}-title`}>
            {title}
          </h1>
          <p className={styles['words']}>{children}</p>
          <form action={CHAT_ROOT_HREF} method="get" className={styles['composer']}>
            <input
              name={QUESTION}
              type="text"
              role="combobox"
              aria-label="Find a page or ask a question"
              aria-expanded={options.length > 0}
              aria-controls={`${id}-list`}
              aria-activedescendant={options.length ? `${id}-${current}` : undefined}
              aria-autocomplete="list"
              placeholder="Find a page or ask a question"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="go"
              required
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
            />
            <button type="submit" aria-label="Ask in chat">
              <ArrowUp aria-hidden="true" />
            </button>
          </form>
          <div className={styles['below']}>
            <ul
              id={`${id}-list`}
              role="listbox"
              aria-label="Results"
              className={styles['results']}
              hidden={!options.length}
            >
              {options.map((option, index) => (
                <li
                  key={option.href}
                  id={`${id}-${index}`}
                  role="option"
                  aria-selected={index === current}
                  onPointerMove={() => setActive(index)}
                  onClick={() => go(index)}
                >
                  <strong>{option.page?.label ?? 'Ask in chat'}</strong>
                  <span>{option.page?.summary ?? asked}</span>
                  {option.page ? null : <ArrowUpRight aria-hidden="true" />}
                </li>
              ))}
            </ul>
            {guesses.length ? (
              <div className={styles['guesses']}>
                <p>Closest to that address</p>
                <ul role="list">
                  {guesses.map((page) => (
                    <li key={page.path}>
                      <Link href={page.path} className="s-chip" data-raised="">
                        {page.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <Link
            ref={way}
            href={options[current]?.href ?? homeHref}
            prefetch={false}
            hidden
            tabIndex={-1}
          >
            {options[current]?.page?.label ?? 'Ask in chat'}
          </Link>
        </div>
        <nav className={styles['side']} aria-label="Useful pages">
          <ul role="list">
            <li>
              <Link href={homeHref}>
                <Home aria-hidden="true" />
                Go to the home page
              </Link>
            </li>
            {PLACES.map(({ href, label, Icon }) => (
              <li key={href}>
                <Link href={href}>
                  <Icon aria-hidden="true" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}
