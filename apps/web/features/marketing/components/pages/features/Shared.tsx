import { PageLink } from '@shared/components/layout/EmbeddedPage';
import type { ReactNode } from 'react';
import { Eyebrow, Prose } from '../../system';

export interface LinkCardItem {
  meta?: string;
  title: string;
  body: ReactNode;
  href: string;
  external?: boolean;
}

const THREE_COLUMN_ITEM_COUNT = 3;

export function LinkGrid({ items }: { items: readonly LinkCardItem[] }) {
  const spanLastItem = items.length % 2 === 1 && items.length !== THREE_COLUMN_ITEM_COUNT;
  const lastIndex = items.length - 1;

  return (
    <div className="agi-ds-grid-2">
      {items.map((item, index) => {
        const card = (
          <>
            {item.meta ? <Eyebrow>{item.meta}</Eyebrow> : null}
            <h3 className="agi-ds-h3">
              {item.external ? (
                <a
                  href={item.href}
                  className="agi-ds-link"
                  style={{ backgroundSize: '100% 1px' }}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {item.title}
                </a>
              ) : (
                <PageLink
                  href={item.href}
                  className="agi-ds-link"
                  style={{ backgroundSize: '100% 1px' }}
                >
                  {item.title}
                </PageLink>
              )}
            </h3>
            <Prose size="sm">{item.body}</Prose>
          </>
        );

        if (spanLastItem && index === lastIndex) {
          return (
            <div className="agi-ds-card" style={{ gridColumn: '1 / -1' }} key={item.title}>
              {card}
            </div>
          );
        }

        return (
          <div className="agi-ds-card" key={item.title}>
            {card}
          </div>
        );
      })}
    </div>
  );
}
