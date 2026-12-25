'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import styles from './use-cases.module.css';

export interface RailPanel {
  slug: string;
  crumb: string;
  title: string;
  lede: string;
  href: string;
  window: ReactNode;
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Four windows on one rail. It scrolls by hand, by key or by name; nothing moves by itself. */
export function UseCaseRail({ panels, label }: { panels: readonly RailPanel[]; label: string }) {
  const rail = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);

  useEffect(() => {
    const node = rail.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const items = [...node.children];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setAt(items.indexOf(entry.target));
        }
      },
      { root: node, rootMargin: '0px -49% 0px -49%' },
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  const go = (index: number) => {
    const node = rail.current;
    const item = node?.children[index];
    if (!node || !(item instanceof HTMLElement)) return;
    node.scrollTo({
      left: item.offsetLeft - (node.clientWidth - item.clientWidth) / 2,
      behavior: still() ? 'auto' : 'smooth',
    });
  };

  return (
    <div className={styles['railwrap']}>
      <div className={`s-wrap ${styles['railKeys']}`}>
        <div className="s-seg" role="group" aria-label={label}>
          {panels.map((panel, index) => (
            <button
              key={panel.slug}
              type="button"
              className="s-seg-item"
              aria-pressed={index === at}
              onClick={() => go(index)}
            >
              {panel.crumb}
            </button>
          ))}
        </div>
        <span className={styles['arrows']}>
          <button
            type="button"
            aria-label="Previous"
            disabled={at === 0}
            onClick={() => go(at - 1)}
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next"
            disabled={at === panels.length - 1}
            onClick={() => go(at + 1)}
          >
            <ArrowRight aria-hidden="true" />
          </button>
        </span>
      </div>
      <ul ref={rail} className={styles['rail']} role="list">
        {panels.map((panel, index) => (
          <li key={panel.slug} data-on={index === at || undefined}>
            {panel.window}
            <div>
              <h2 className="s-h2">
                <Link href={panel.href}>{panel.title}</Link>
              </h2>
              <p>{panel.lede}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
