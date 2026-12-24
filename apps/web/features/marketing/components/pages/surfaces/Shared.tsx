import type { ReactNode } from 'react';
import {
  Breadcrumb,
  Button,
  ButtonRow,
  Eyebrow,
  Prose,
  Stack,
  type BreadcrumbItem,
} from '../../system';

export interface PageCta {
  href: string;
  label: string;
  variant?: 'primary' | 'secondary';
}

export function PageHero({
  id,
  crumbs,
  eyebrow,
  title,
  lede,
  ctas,
  visual,
  children,
}: {
  id: string;
  /** The pages above this one. The page itself comes last, without an address. */
  crumbs?: readonly BreadcrumbItem[];
  eyebrow?: ReactNode;
  title: string;
  lede: ReactNode;
  ctas: readonly PageCta[];
  visual?: ReactNode;
  children?: ReactNode;
}) {
  const copy = (
    <div className="agi-ds-pagehead-copy">
      {crumbs ? <Breadcrumb items={crumbs} /> : null}
      {eyebrow ? <p className="agi-ds-pagehead-label">{eyebrow}</p> : null}
      <h1 className="agi-ds-pagehead-title" id={id}>
        {title}
      </h1>
      <div className="agi-ds-pagehead-body">
        <Prose className="agi-ds-pagehead-lede">{lede}</Prose>
        {children}
        {ctas.length > 0 ? (
          <ButtonRow>
            {ctas.map((cta) => (
              <Button href={cta.href} variant={cta.variant} key={cta.href}>
                {cta.label}
              </Button>
            ))}
          </ButtonRow>
        ) : null}
      </div>
    </div>
  );

  return (
    <section className="agi-ds-pagehead" aria-labelledby={id}>
      <div className="agi-ds-container">
        {visual ? (
          <div className="agi-ds-pagehead-split">
            {copy}
            <div className="agi-ds-pagehead-visual">{visual}</div>
          </div>
        ) : (
          copy
        )}
      </div>
    </section>
  );
}

export function FactLine({ facts }: { facts: readonly string[] }) {
  return (
    <div className="agi-lp-factline">
      <ul className="agi-ds-container agi-lp-factline-list">
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
    </div>
  );
}

export interface FactItem {
  meta?: string;
  title: string;
  body: ReactNode;
}

const EQUAL_THIRDS_ITEM_COUNT = 3;

export function FactGrid({
  items,
  layout = 'grid',
}: {
  items: readonly FactItem[];
  layout?: 'grid' | 'rows';
}) {
  const stacked = layout === 'rows';
  const spanLastItem =
    !stacked && items.length % 2 === 1 && items.length !== EQUAL_THIRDS_ITEM_COUNT;
  const lastIndex = items.length - 1;

  const cards = items.map((item, index) => (
    <div
      className={stacked ? 'agi-ds-card agi-ds-full' : 'agi-ds-card'}
      style={spanLastItem && index === lastIndex ? { gridColumn: '1 / -1' } : undefined}
      key={item.title}
    >
      {item.meta ? <Eyebrow>{item.meta}</Eyebrow> : null}
      <h3 className="agi-ds-h3">{item.title}</h3>
      <Prose size="sm">{item.body}</Prose>
    </div>
  ));

  if (stacked) {
    return <Stack className="agi-ds-full">{cards}</Stack>;
  }

  return <div className="agi-ds-grid-2">{cards}</div>;
}
