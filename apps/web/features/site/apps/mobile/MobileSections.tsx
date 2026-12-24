import type { CSSProperties, ReactNode } from 'react';
import { WaitlistTrigger } from '@/features/marketing/components/WaitlistModal';
import { Action } from '@/features/site/components/Action';
import { Box } from '@/features/site/components/Box';
import { Reveal } from '@/features/site/components/Reveal';
import { More } from '@/features/site/features/kit';
import styles from './mobile.module.css';

interface PageLink {
  href: string;
  label: string;
}

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function MobileWords({
  id,
  eyebrow,
  title,
  lead,
  notify,
  enterprise,
  note,
}: {
  id: string;
  eyebrow: string;
  title: string;
  lead: string;
  notify: PageLink;
  enterprise: string;
  note: string;
}) {
  return (
    <>
      <div className="s-arrive">
        <p className={styles['status']}>{eyebrow}</p>
        <h1 className={`s-hero ${styles['title']}`} id={id}>
          {title}
        </h1>
      </div>
      <p className="s-lead s-arrive" style={order(1)}>
        {lead}
      </p>
      <div className={`s-arrive ${styles['actions']}`} style={order(2)}>
        <Action href={notify.href} arrow>
          {notify.label}
        </Action>
        <WaitlistTrigger
          label={enterprise}
          source="website"
          className={`s-btn ${styles['quiet']}`}
        />
        <p className="s-small s-soft">{note}</p>
      </div>
    </>
  );
}

export interface PhoneMode {
  mode: string;
  title: string;
  body: string;
  points: readonly string[];
  cta: PageLink;
}

/** The phone's side above, the cloud's below, and between them the line that asks. */
export function HardLine({
  title,
  lead,
  local,
  line,
  cloud,
}: {
  title: string;
  lead: string;
  local: PhoneMode;
  line: PhoneMode;
  cloud: PhoneMode;
}) {
  return (
    <section aria-labelledby="mobile-line">
      <div className={`s-mist ${styles['above']}`}>
        <div className="s-wrap">
          <h2 className={`s-h1 ${styles['lineTitle']}`} id="mobile-line">
            {title}
          </h2>
          <p className={`s-copy ${styles['lineLead']}`}>{lead}</p>
          <Territory side={local} />
        </div>
      </div>
      <div className={`s-wrap ${styles['line']}`}>
        <div className={styles['lineCard']}>
          <div>
            <p className="s-small s-soft">{line.mode}</p>
            <h3 className="s-h2">{line.title}</h3>
            <p>{line.body}</p>
            <More href={line.cta.href}>{line.cta.label}</More>
          </div>
          <ul>
            {line.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className={`s-coal ${styles['below']}`}>
        <div className="s-wrap">
          <Territory side={cloud} />
        </div>
      </div>
    </section>
  );
}

function Territory({ side }: { side: PhoneMode }) {
  return (
    <div className={styles['territory']}>
      <p className={styles['mode']}>{side.mode}</p>
      <div className={styles['territoryWords']}>
        <h3 className="s-h3">{side.title}</h3>
        <p>{side.body}</p>
        <More href={side.cta.href}>{side.cta.label}</More>
      </div>
      <ul className={styles['points']}>
        {side.points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </div>
  );
}

export interface PhoneFeature {
  title: string;
  body: string;
  href: string;
  piece: ReactNode;
  whole?: boolean;
}

export function PhoneFeatures({ title, items }: { title: string; items: readonly PhoneFeature[] }) {
  return (
    <section className="s-wrap s-chapter" aria-labelledby="mobile-features">
      <h2 className={`s-h1 ${styles['featuresTitle']}`} id="mobile-features">
        {title}
      </h2>
      <div className={styles['features']}>
        {items.map((item, index) => (
          <Reveal key={item.title} order={index % 3}>
            <Box name={item.title} href={item.href} words={item.body} whole={item.whole}>
              {item.piece}
            </Box>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
