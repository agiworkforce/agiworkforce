'use client';

import { useEffect, useState } from 'react';
import type { ArticlePart } from './article-parts';
import styles from './article.module.css';

/** A heading counts as reached once it is in the top third of the screen or anywhere above it. */
const READ = { rootMargin: '100000px 0px -66% 0px' };

/** The sections of the article, with the one being read marked. */
export function ArticleContents({ parts }: { parts: readonly ArticlePart[] }) {
  const [current, setCurrent] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const passed = new Set<string>();
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (isIntersecting) passed.add(target.id);
        else passed.delete(target.id);
      }
      setCurrent(parts.findLast((part) => passed.has(part.id))?.id);
    }, READ);
    for (const part of parts) {
      const heading = document.getElementById(part.id);
      if (heading) observer.observe(heading);
    }
    return () => observer.disconnect();
  }, [parts]);

  return (
    <nav className={styles['contents']} aria-label="In this article">
      <ol>
        {parts.map((part) => (
          <li key={part.id}>
            <a href={`#${part.id}`} aria-current={part.id === current ? 'location' : undefined}>
              {part.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
