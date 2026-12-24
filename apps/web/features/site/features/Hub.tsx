import type { CSSProperties, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Action } from '@/features/site/components/Action';
import { Box } from '@/features/site/components/Box';
import { Reveal } from '@/features/site/components/Reveal';
import {
  AgentFilePiece,
  AppsPiece,
  ChatPiece,
  DocumentPiece,
  FactsPiece,
  FilmPiece,
  PermissionsPiece,
  PicturePiece,
  PluginPiece,
  ProjectPiece,
  ReportPiece,
  SkillsPiece,
  VoicePiece,
} from './Boxes';
import { StartDeck, type Starter } from './StartDeck';
import { More, type PageAction } from './Kit';
import styles from './hub.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export interface HubEntry {
  id: string;
  name: string;
  body: string;
  href: string;
}

const PIECES: Record<string, ReactNode> = {
  'feature-ai-chat': <ChatPiece />,
  'feature-artifacts': <DocumentPiece />,
  'feature-projects': <ProjectPiece />,
  'feature-memory': <FactsPiece />,
  'feature-deep-research': <ReportPiece />,
  'feature-agents': <AgentFilePiece />,
  images: <PicturePiece />,
  video: <FilmPiece />,
  voice: <VoicePiece />,
  tools: <PermissionsPiece />,
  plugins: <PluginPiece />,
  integrations: <AppsPiece />,
};

function Group({
  entries,
  className,
  joined = false,
  skills,
}: {
  entries: readonly HubEntry[];
  className?: string;
  joined?: boolean;
  skills?: readonly string[];
}) {
  return (
    <div className={`s-boxes ${className ?? ''}`} data-joined={joined || undefined}>
      {entries.map((entry, index) => {
        const box = (
          <Box name={entry.name} href={entry.href} words={entry.body}>
            {entry.id === 'skills' && skills ? <SkillsPiece skills={skills} /> : PIECES[entry.id]}
          </Box>
        );
        return joined ? (
          <div key={entry.id} id={entry.id} className={styles['cell']}>
            {box}
          </div>
        ) : (
          <Reveal key={entry.id} id={entry.id} order={index % 2} className={styles['cell']}>
            {box}
          </Reveal>
        );
      })}
    </div>
  );
}

export function Hub({
  ids,
  title,
  lead,
  actions,
  start,
  loop,
  media,
  extend,
  close,
}: {
  ids: Record<'hero' | 'loop' | 'media' | 'extend' | 'close', string>;
  /** The words of the heading, the first of them set large. */
  title: readonly [string, string];
  lead: string;
  actions: readonly [PageAction, PageAction];
  start: { label: string; field: string; starters: readonly Starter[] };
  loop: { title: string; body: string; entries: readonly HubEntry[] };
  media: { title: string; entries: readonly HubEntry[] };
  extend: { title: string; entries: readonly HubEntry[]; skills: readonly string[] };
  close: {
    title: string;
    label: string;
    ways: readonly {
      title: string;
      body: string;
      points: readonly string[];
      action: PageAction;
    }[];
  };
}) {
  return (
    <>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          <div className={styles['heroHead']}>
            <h1 id={ids.hero} className={`s-hero ${styles['title']}`}>
              {title.map((line, index) => (
                <span key={line} className="s-arrive-line" style={order(index)}>
                  {line}{' '}
                </span>
              ))}
            </h1>
            <div className="s-arrive" style={order(1)}>
              <p className="s-lead">{lead}</p>
              <div className="s-actions">
                <Action href={actions[0].href} arrow>
                  {actions[0].label}
                </Action>
                <Action href={actions[1].href} kind="line">
                  {actions[1].label}
                </Action>
              </div>
            </div>
          </div>
          <div className="s-arrive" style={order(2)}>
            <StartDeck starters={start.starters} label={start.label} field={start.field} />
          </div>
        </div>
      </section>

      <section id="loop" className={`s-mist ${styles['loop']}`} aria-labelledby={ids.loop}>
        <div className="s-wrap">
          <div className={styles['head']}>
            <h2 className="s-h1" id={ids.loop}>
              {loop.title}
            </h2>
            <p className="s-copy">{loop.body}</p>
          </div>
          <Group entries={loop.entries} className={styles['loopBoxes']} />
        </div>
      </section>

      <section id="media" className={`s-mist ${styles['media']}`} aria-labelledby={ids.media}>
        <div className="s-wrap">
          <h2 className="s-h1" id={ids.media}>
            {media.title}
          </h2>
          <Group entries={media.entries} className={styles['mediaBoxes']} />
        </div>
      </section>

      <section id="extend" className="s-wrap s-chapter" aria-labelledby={ids.extend}>
        <h2 className={`s-h1 ${styles['extendTitle']}`} id={ids.extend}>
          {extend.title}
        </h2>
        <Group
          entries={extend.entries}
          className={styles['extendBoxes']}
          joined
          skills={extend.skills}
        />
      </section>

      <section id="close" className={`s-wrap ${styles['close']}`} aria-labelledby={ids.close}>
        <h2 className="s-h1" id={ids.close}>
          {close.title}
        </h2>
        <div role="group" aria-label={close.label} className={styles['ways']}>
          {close.ways.map((way) => (
            <div key={way.title}>
              <h3 className="s-h2">{way.title}</h3>
              <p>{way.body}</p>
              <ul role="list">
                {way.points.map((point) => (
                  <li key={point}>
                    <Check aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
              <More href={way.action.href}>{way.action.label}</More>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
