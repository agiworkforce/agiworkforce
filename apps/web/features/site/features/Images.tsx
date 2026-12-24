import type { CSSProperties, ReactNode } from 'react';
import { ImageScene } from '@/features/marketing/components/scenes/ImageScene';
import { Action } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { BoatPicture } from './BoatPicture';
import { ImageBench, StylePrompt, type ReviseWay } from './ImageBench';
import { Crumbs, More, type PageAction } from './kit';
import styles from './images.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function Images({
  ids,
  crumbs,
  title,
  lead,
  slate,
  actions,
  picture,
  create,
  bounds,
  revise,
  close,
}: {
  ids: Record<'hero' | 'create' | 'bounds' | 'revise' | 'close', string>;
  crumbs: readonly { label: string; href?: string }[];
  title: string;
  lead: string;
  slate: string;
  actions: readonly [PageAction, PageAction];
  picture: string;
  create: {
    title: string;
    body: string;
    list: string;
    ways: readonly { label: string; body: ReactNode }[];
    subject: string;
    styles: readonly { id: string; label: string; phrase: string }[];
    stylesLabel: string;
    field: string;
  };
  bounds: { title: string; body: ReactNode };
  revise: { title: string; body: string; list: string; ways: readonly ReviseWay[] };
  close: { title: string; body: ReactNode; action: PageAction };
}) {
  const [open, plans] = actions;
  return (
    <>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          <Crumbs items={crumbs} />
        </div>
        <figure className={`s-wrap s-wrap--full ${styles['hung']}`}>
          <BoatPicture scene={{ ratio: [28, 10] }} title={picture} />
        </figure>
        <div className={`s-wrap ${styles['placard']}`}>
          <h1 id={ids.hero} className="s-hero s-arrive">
            {title}
          </h1>
          <div className="s-arrive" style={order(1)}>
            <p className="s-lead">{lead}</p>
            <div className="s-actions">
              <Action href={open.href} arrow>
                {open.label}
              </Action>
              <Action href={plans.href} kind="line">
                {plans.label}
              </Action>
            </div>
          </div>
        </div>
      </section>

      <section id="revise" className="s-mist s-chapter" aria-labelledby={ids.revise}>
        <div className="s-wrap">
          <div className={styles['reviseHead']}>
            <h2 className="s-h1" id={ids.revise}>
              {revise.title}
            </h2>
            <p className="s-copy">{revise.body}</p>
          </div>
          <ImageBench
            ways={revise.ways}
            title={picture}
            list={revise.list}
            words={{ previous: 'Previous version', next: 'Next version' }}
          />
        </div>
      </section>

      <section id="create" className="s-wrap s-chapter" aria-labelledby={ids.create}>
        <div className={styles['createHead']}>
          <h2 className="s-h1" id={ids.create}>
            {create.title}
          </h2>
          <p className="s-lead">{create.body}</p>
          <StylePrompt
            subject={create.subject}
            styles={create.styles}
            label={create.stylesLabel}
            field={create.field}
          />
        </div>
        <Reveal>
          <Window shared>
            <ImageScene />
          </Window>
          <Slate>{slate}</Slate>
        </Reveal>
        <ul className={styles['ledger']} aria-label={create.list}>
          {create.ways.map((way) => (
            <li key={way.label}>
              <h3 className="s-h3">{way.label}</h3>
              <p>{way.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={`s-wrap ${styles['foot']}`} aria-labelledby={ids.close}>
        <div>
          <h2 className="s-h2" id={ids.bounds}>
            {bounds.title}
          </h2>
          <p>{bounds.body}</p>
        </div>
        <div>
          <h2 className="s-h2" id={ids.close}>
            {close.title}
          </h2>
          <p>{close.body}</p>
          <More href={close.action.href}>{close.action.label}</More>
        </div>
      </section>
    </>
  );
}
