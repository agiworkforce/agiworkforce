import type { ReactNode } from 'react';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { Arrow } from '@/features/site/components/Action';
import styles from './related-pages.module.css';

export function RelatedPage({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <PageLink href={href}>
        {children}
        <Arrow />
      </PageLink>
    </li>
  );
}

/** Where a reviewer goes next. Each page is a whole-width line, so the list reads as an index. */
export function RelatedPages({
  title,
  titleId,
  children,
}: {
  title: string;
  titleId: string;
  children: ReactNode;
}) {
  return (
    <section id="related" className={`s-wrap ${styles['related']}`} aria-labelledby={titleId}>
      <h2 className="s-h2" id={titleId}>
        {title}
      </h2>
      <ul role="list">{children}</ul>
    </section>
  );
}
