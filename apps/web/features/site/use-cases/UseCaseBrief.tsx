import type { CSSProperties, ReactNode } from 'react';
import { Action } from '@/features/site/components/Action';
import { Box } from '@/features/site/components/Box';
import { CopyLine } from '@/features/site/components/CopyLine';
import { Reveal } from '@/features/site/components/Reveal';
import { Window } from '@/features/site/components/Window';
import { Ask, Crumbs, More } from '@/features/site/features/kit';
import { EVIDENCE } from './evidence';
import styles from './brief.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

/** How the page opens. Each job starts from the thing its people start from. */
export type BriefOpening = 'terminal' | 'question' | 'runbook' | 'project';

export interface BriefStart {
  kind: 'ask' | 'command';
  label: string;
  value: string;
}

interface Cta {
  href: string;
  label: string;
  variant?: 'primary' | 'secondary';
}

function Ctas({ items }: { items: readonly Cta[] }) {
  return (
    <div className="s-actions">
      {items.map((cta) => (
        <Action
          key={cta.href}
          href={cta.href}
          kind={cta.variant === 'secondary' ? 'line' : 'solid'}
        >
          {cta.label}
        </Action>
      ))}
    </div>
  );
}

export function UseCaseBrief({
  slug,
  ids,
  crumbs,
  opening,
  audience,
  title,
  lede,
  ctas,
  start,
  window: product,
  facts,
  ledger,
  close,
}: {
  slug: string;
  ids: Record<'hero' | 'facts' | 'ledger' | 'close', string>;
  crumbs: readonly { label: string; href?: string }[];
  opening: BriefOpening;
  audience: string;
  title: string;
  lede: string;
  ctas: readonly Cta[];
  start: BriefStart;
  window: ReactNode;
  facts: { title: string; items: readonly { title: string; body: ReactNode }[] };
  ledger: { title: string; rows: readonly { label: ReactNode; value: ReactNode }[] };
  close: { title: string; body: string; ctas: readonly Cta[] };
}) {
  const begin =
    start.kind === 'ask' ? (
      <Ask id="use-case-start" label={start.label} value={start.value} />
    ) : (
      <CopyLine command={start.value} label={start.label} />
    );
  const heading = (
    <div className={styles['heading']}>
      <p className={`s-arrive ${styles['audience']}`}>{audience}</p>
      <h1 id={ids.hero} className="s-hero s-arrive" style={order(1)}>
        {title}
      </h1>
    </div>
  );
  const words = (
    <div className={`s-arrive ${styles['words']}`} style={order(2)}>
      <p className="s-lead">{lede}</p>
      <Ctas items={ctas} />
    </div>
  );
  const stage = (
    <div className={`s-arrive ${styles['stage']}`} style={order(3)}>
      <Window shared>{product}</Window>
    </div>
  );
  return (
    <div className={styles['brief']} data-opening={opening}>
      <section
        className={`${styles['hero']} ${opening === 'terminal' ? 's-coal' : ''}`}
        aria-labelledby={ids.hero}
      >
        <div className="s-wrap">
          <Crumbs items={crumbs} />
          <div className={styles['opening']}>
            {heading}
            <div className={`s-arrive ${styles['begin']}`} style={order(2)}>
              {begin}
            </div>
            {words}
            {stage}
          </div>
        </div>
      </section>

      <section id="usecase-facts" className="s-mist s-chapter" aria-labelledby={ids.facts}>
        <div className="s-wrap">
          <h2 className={`s-h1 ${styles['factsTitle']}`} id={ids.facts}>
            {facts.title}
          </h2>
          <div className={`s-boxes ${styles['facts']}`}>
            {facts.items.map((fact, index) => (
              <Reveal key={fact.title} order={index} className={styles['fact']}>
                <Box name={fact.title} words={fact.body}>
                  {EVIDENCE[slug]?.[index]}
                </Box>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section
        id="usecase-ledger"
        className={`s-wrap s-chapter ${styles['ledger']}`}
        aria-labelledby={ids.ledger}
      >
        <h2 className="s-h1" id={ids.ledger}>
          {ledger.title}
        </h2>
        <dl>
          {ledger.rows.map((row, index) => (
            <div key={index}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        <div className={styles['next']}>
          <h2 className="s-h3" id={ids.close}>
            {close.title}
          </h2>
          <p>{close.body}</p>
          <div>
            {close.ctas.map((cta) => (
              <More key={cta.href} href={cta.href}>
                {cta.label}
              </More>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
