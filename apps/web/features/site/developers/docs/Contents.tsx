'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './docs.module.css';

export interface DocsPart {
  id: string;
  title: string;
}

/** The parts of the document, with the one being read marked. */
export function Contents({ parts }: { parts: readonly DocsPart[] }) {
  const [current, setCurrent] = useState(parts[0]?.id);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setCurrent(entry.target.id);
      },
      { rootMargin: '-20% 0px -70% 0px' },
    );
    for (const part of parts) {
      const node = document.getElementById(part.id);
      if (node) observer.observe(node);
    }
    return () => observer.disconnect();
  }, [parts]);

  /* On a narrow screen the parts are one row that scrolls sideways, so the current one is brought in. */
  useEffect(() => {
    const row = list.current;
    const link = row?.querySelector<HTMLElement>('[aria-current]');
    if (!row || !link || row.scrollWidth <= row.clientWidth) return;
    row.scrollTo({ left: link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2 });
  }, [current]);

  return (
    <nav className={styles['contents']} aria-label="On this page">
      <ul role="list" ref={list}>
        {parts.map((part) => (
          <li key={part.id}>
            <a href={`#${part.id}`} aria-current={part.id === current ? 'location' : undefined}>
              {part.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
