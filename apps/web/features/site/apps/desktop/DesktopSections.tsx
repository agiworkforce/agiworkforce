import type { CSSProperties, ReactNode } from 'react';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { WaitlistTrigger } from '@/features/marketing/components/WaitlistModal';
import { Action, Arrow } from '@/features/site/components/Action';
import { Box } from '@/features/site/components/Box';
import { More } from '@/features/site/features/kit';
import { Reveal } from '@/features/site/components/Reveal';
import styles from './desktop.module.css';

interface PageLink {
  href: string;
  label: string;
}

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function DesktopHero({
  id,
  status,
  product,
  title,
  lead,
  check,
  chat,
  enterprise,
  children,
}: {
  id: string;
  status: string;
  product: string;
  title: string;
  lead: string;
  check: PageLink;
  chat: PageLink;
  enterprise: string;
  children: ReactNode;
}) {
  return (
    <section className={styles['hero']} aria-labelledby={id}>
      <div className="s-wrap">
        <div className={styles['top']}>
          <h1 className="s-hero s-arrive" id={id}>
            {title}
          </h1>
          <p className={`s-h2 s-arrive ${styles['status']}`} style={order(1)}>
            {status}. <span className="s-tone">{product}</span>
          </p>
        </div>
        <div className={`s-arrive ${styles['lead']}`} style={order(2)}>
          <p className="s-lead">{lead}</p>
          <div className="s-actions">
            <a href={check.href} className="s-btn">
              {check.label}
              <Arrow />
            </a>
            <Action href={chat.href} kind="line">
              {chat.label}
            </Action>
            <WaitlistTrigger
              label={enterprise}
              source="website"
              className={`s-btn ${styles['quiet']}`}
            />
          </div>
        </div>
        <div className="s-arrive" style={order(3)}>
          {children}
        </div>
      </div>
    </section>
  );
}

export interface WindowAdds {
  title: string;
  body: string;
  href: string;
  size: 'wide' | 'half' | 'narrow';
  piece: ReactNode;
}

export function DesktopAdds({ title, items }: { title: string; items: readonly WindowAdds[] }) {
  return (
    <section className="s-wrap s-chapter" aria-labelledby="desktop-adds">
      <h2 className="s-h1" id="desktop-adds">
        {title}
      </h2>
      <div className={styles['adds']}>
        {items.map((item) => (
          <Reveal key={item.title} className={styles[item.size]}>
            <Box name={item.title} href={item.href} words={item.body} whole>
              {item.piece}
            </Box>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

export interface Side {
  mode: string;
  title: string;
  body: string;
  points: readonly string[];
  cta: PageLink;
}

/** The account on one side, the Mac on the other, and what stands between them in the middle. */
export function DesktopSides({
  title,
  lead,
  sides,
}: {
  title: string;
  lead: string;
  sides: readonly Side[];
}) {
  return (
    <section className="s-coal s-chapter" aria-labelledby="desktop-sides">
      <div className="s-wrap">
        <h2 className={`s-h1 ${styles['sidesTitle']}`} id="desktop-sides">
          {title} <span className="s-tone">{lead}</span>
        </h2>
        <div className={styles['sides']}>
          {sides.map((side) => (
            <article key={side.mode} className={styles['side']}>
              <p className="s-chip">{side.mode}</p>
              <h3 className="s-h3">{side.title}</h3>
              <p className="s-small">{side.body}</p>
              <ul className={styles['points']}>
                {side.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <More href={side.cta.href}>{side.cta.label}</More>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/** What the app is made of, in the window a Mac uses to say so. */
export function AboutWindow({
  title,
  name,
  status,
  rows,
}: {
  title: string;
  name: string;
  status: string;
  rows: readonly { k: string; v: string }[];
}) {
  return (
    <section className="s-mist s-chapter" aria-labelledby="desktop-about">
      <div className={`s-wrap ${styles['about']}`}>
        <div className={styles['aboutWindow']}>
          <span className={styles['aboutLights']} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <div className={styles['aboutMark']}>
            <AgiMark size={112} />
            <p>
              <b>{name}</b>
              {status}
            </p>
          </div>
          <div className={styles['aboutFacts']}>
            <h2 className="s-h2" id="desktop-about">
              {title}
            </h2>
            <dl>
              {rows.map((row) => (
                <div key={row.k}>
                  <dt>{row.k}</dt>
                  <dd>{row.v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
