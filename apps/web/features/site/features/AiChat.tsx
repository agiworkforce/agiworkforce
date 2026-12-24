import type { CSSProperties, ReactNode } from 'react';
import { ComposerScenePreview } from '@/features/marketing/components/app-preview/ScenePreviews';
import { WebAppPreview } from '@/features/marketing/components/app-preview/AppPreviews';
import { Action } from '@/features/site/components/Action';
import { Box } from '@/features/site/components/Box';
import { Reveal } from '@/features/site/components/Reveal';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { Act } from './Act';
import { DocumentPiece, FactsPiece, PermissionsPiece, ProjectPiece } from './boxes';
import { ChatAnatomy, type AnatomyNote } from './ChatAnatomy';
import { Crumbs, type PageAction } from './kit';
import { SlashDeck, type SlashCommand } from './SlashDeck';
import styles from './ai-chat.module.css';

const PIECES = [
  <DocumentPiece key="artifacts" />,
  <ProjectPiece key="projects" />,
  <FactsPiece key="memory" />,
  <PermissionsPiece key="tools" />,
];
const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function AiChat({
  ids,
  crumbs,
  title,
  lead,
  slate,
  start,
  desktop,
  anatomy,
  commands,
  around,
  close,
}: {
  ids: { hero: string; moment: string; commands: string; links: string; close: string };
  crumbs: readonly { label: string; href?: string }[];
  title: string;
  lead: string;
  slate: string;
  start: PageAction;
  desktop: PageAction;
  anatomy: { title: string; label: string; notes: readonly AnatomyNote[] };
  commands: {
    title: string;
    body: string;
    label: string;
    field: string;
    send: string;
    items: readonly SlashCommand[];
  };
  around: {
    title: string;
    items: readonly { title: string; body: string; href: string }[];
  };
  close: ReactNode;
}) {
  return (
    <>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          <Crumbs items={crumbs} />
          <div className={styles['heroHead']}>
            <h1 id={ids.hero} className="s-hero s-arrive">
              {title}
            </h1>
            <div className={`s-arrive ${styles['heroSide']}`} style={order(1)}>
              <p className="s-lead">{lead}</p>
              <div className="s-actions">
                <Action href={start.href} arrow>
                  {start.label}
                </Action>
                <Action href={desktop.href} kind="line">
                  {desktop.label}
                </Action>
              </div>
            </div>
          </div>
          <div className="s-arrive" style={order(2)}>
            <Act className={styles['reply']}>
              <Window shared>
                <WebAppPreview />
              </Window>
            </Act>
            <Slate>{slate}</Slate>
          </div>
        </div>
      </section>

      <section className="s-chapter" aria-labelledby={ids.moment}>
        <div className="s-wrap">
          <Reveal as="h2" className={`s-h1 ${styles['centre']}`} id={ids.moment}>
            {anatomy.title}
          </Reveal>
          <ChatAnatomy notes={anatomy.notes} label={anatomy.label} />
        </div>
      </section>

      <section id="slash-commands" className={styles['slash']} aria-labelledby={ids.commands}>
        <div className="s-wrap">
          <div className={styles['slashHead']}>
            <h2 className="s-h1" id={ids.commands}>
              {commands.title}
            </h2>
            <p className="s-copy">{commands.body}</p>
          </div>
          <SlashDeck
            commands={commands.items}
            label={commands.label}
            field={commands.field}
            send={commands.send}
          />
          <Reveal>
            <Act className={styles['menu']}>
              <Window>
                <ComposerScenePreview />
              </Window>
            </Act>
          </Reveal>
        </div>
      </section>

      <section id="around-the-chat" className="s-mist s-chapter" aria-labelledby={ids.links}>
        <div className={`s-wrap ${styles['around']}`}>
          <h2 className="s-h1" id={ids.links}>
            {around.title}
          </h2>
          <div className={`s-boxes ${styles['boxes']}`}>
            {around.items.map((item, index) => (
              <Reveal key={item.href} order={index % 2}>
                <Box name={item.title} href={item.href} words={item.body}>
                  {PIECES[index]}
                </Box>
              </Reveal>
            ))}
          </div>
          <p className={styles['note']} id={ids.close}>
            {close}
          </p>
        </div>
      </section>
    </>
  );
}
