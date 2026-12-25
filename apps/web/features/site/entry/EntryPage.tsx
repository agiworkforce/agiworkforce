import type { ReactNode } from 'react';
import { ViewTransition } from '@/features/site/components/view-transition';
import { Header } from '@shared/components/layout/Header';
import { SiteFooter } from '@/features/site/components/SiteFooter';
import { Squares } from '@/features/site/components/Squares';
import '@/features/site/styles/tokens.css';
import '@/features/site/styles/base.css';
import '@/features/site/styles/motion.css';
import styles from './entry.module.css';

/**
 * A page that holds one thing: a card or a statement on squared paper, as tall as the screen, with
 * the short bar over it and the legal line under it. Safe to render from a client component.
 */
export function EntryPage({
  children,
  framed = true,
}: {
  children: ReactNode;
  /** Off in an app window, which brings its own bar and has no use for the legal line. */
  framed?: boolean;
}) {
  return (
    <div data-site="page" className={styles['page']}>
      <Squares className="s-ground" />
      {framed ? <Header minimal /> : null}
      <ViewTransition enter="s-page" exit="s-page" default="none">
        <main id="main-content" className={styles['main']}>
          {children}
        </main>
      </ViewTransition>
      {framed ? <SiteFooter condensed /> : null}
    </div>
  );
}

/** One white card in the middle of the page, for a page that only has a sentence or two to say. */
export function EntryCard({
  children,
  labelledBy,
  live = false,
}: {
  children: ReactNode;
  labelledBy?: string;
  live?: boolean;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      aria-live={live ? 'polite' : undefined}
      className={`${styles['card']} s-arrive`}
    >
      {children}
    </section>
  );
}
