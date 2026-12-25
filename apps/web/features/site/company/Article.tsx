import type { ReactNode } from 'react';
import { SitePage } from '@/features/site/components/SitePage';
import { ArticleContents } from './ArticleContents';
import type { ArticlePart } from './article-parts';
import styles from './article.module.css';

/** A page for reading: one column at a book's measure, with its contents beside it. */
export function Article({
  titleId,
  title,
  category,
  summary,
  about,
  parts,
  children,
}: {
  titleId: string;
  title: string;
  category: string;
  summary: string;
  /** Who published it and when it was last true. */
  about: ReactNode;
  parts: readonly ArticlePart[];
  children: ReactNode;
}) {
  return (
    <SitePage>
      <article className={styles['article']} aria-labelledby={titleId}>
        <span className={styles['progress']} aria-hidden="true" />
        <header className={`s-wrap ${styles['head']}`}>
          <h1 className="s-hero" id={titleId}>
            {title}
          </h1>
          <p className={styles['summary']}>{summary}</p>
          <p className={styles['about']}>
            <strong>{category}.</strong> {about}
          </p>
        </header>
        <div className={`s-wrap ${styles['spread']}`}>
          {parts.length > 1 ? <ArticleContents parts={parts} /> : null}
          <div className={styles['body']}>{children}</div>
        </div>
      </article>
    </SitePage>
  );
}

/** A table that may be wider than the column; on a phone it scrolls by itself, by touch or keys. */
export function ArticleTable({ caption, children }: { caption?: string; children: ReactNode }) {
  return (
    <div className={styles['table']} role="region" aria-label={caption ?? 'Table'} tabIndex={0}>
      <table>
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        {children}
      </table>
    </div>
  );
}
