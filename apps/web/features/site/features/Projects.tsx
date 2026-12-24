import type { CSSProperties } from 'react';
import { Copy, FileText, MessageSquare, Star, Trash2 } from 'lucide-react';
import {
  PROJECT_SCENE_DRAFT,
  ProjectScenePreview,
} from '@/features/marketing/components/app-preview/ScenePreviews';
import { Action } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { Crumbs, More, type PageAction } from './kit';
import { ContextStack, PresetPicker, type ContextSource, type Preset } from './ProjectDesk';
import styles from './projects.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;
const LIFE = { star: Star, copy: Copy, delete: Trash2 } as const;

const FILES: readonly ContextSource[] = [
  { name: 'market-report.pdf', passages: 9, takes: [[2, 3, 7], [], []] },
  { name: 'deck-v7.pdf', passages: 7, takes: [[4], [0, 5, 6], [1]] },
  { name: 'speakers.csv', passages: 3, takes: [[], [], [0, 1]] },
];
const THREADS: readonly ContextSource[] = [
  { name: 'Market size notes', passages: 6, takes: [[1, 4], [], []] },
  { name: 'Deck outline', passages: 5, takes: [[], [2, 3], []] },
  { name: 'Speaker notes', passages: 5, takes: [[], [], [0, 3]] },
];

export function Projects({
  ids,
  crumbs,
  title,
  lead,
  slate,
  open,
  accumulate,
  templates,
  assembly,
  budget,
  lifecycle,
  close,
}: {
  ids: Record<
    'hero' | 'templates' | 'accumulate' | 'assembly' | 'budget' | 'lifecycle' | 'close',
    string
  >;
  crumbs: readonly { label: string; href?: string }[];
  title: string;
  lead: string;
  slate: string;
  open: PageAction;
  accumulate: { title: string; items: readonly { title: string; body: string }[] };
  templates: { title: string; body: string; presets: readonly Preset[] };
  assembly: {
    title: string;
    body: string;
    ask: string;
    questions: readonly string[];
    layers: readonly { label: string; value: string }[];
  };
  budget: { title: string; facts: readonly string[] };
  lifecycle: {
    title: string;
    items: readonly { id: keyof typeof LIFE; label: string; value: string }[];
  };
  close: { title: string; body: string; action: PageAction };
}) {
  const [rules, files, chats] = accumulate.items;
  return (
    <>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          <Crumbs items={crumbs} />
          <h1 id={ids.hero} className="s-hero s-arrive">
            {title}
          </h1>
          <div className={`s-arrive ${styles['heroRow']}`} style={order(1)}>
            <Action href={open.href} arrow>
              {open.label}
            </Action>
            <p className="s-lead">{lead}</p>
          </div>
          <div className="s-arrive" style={order(2)}>
            <Window shared>
              <ProjectScenePreview />
            </Window>
            <Slate>{slate}</Slate>
          </div>
        </div>
      </section>

      <section id="accumulate" className="s-wrap s-chapter" aria-labelledby={ids.accumulate}>
        <h2 className={`s-h1 ${styles['gatherTitle']}`} id={ids.accumulate}>
          {accumulate.title}
        </h2>
        <div className={styles['gather']}>
          {rules ? (
            <div>
              <span className={styles['thing']} data-kind="rules" aria-hidden="true">
                {PROJECT_SCENE_DRAFT.instructions}
              </span>
              <h3 className="s-h3">{rules.title}</h3>
              <p className="s-small">{rules.body}</p>
            </div>
          ) : null}
          {files ? (
            <div>
              <span className={styles['thing']} data-kind="files" aria-hidden="true">
                {FILES.map((file) => (
                  <span key={file.name}>
                    <FileText />
                    {file.name}
                  </span>
                ))}
              </span>
              <h3 className="s-h3">{files.title}</h3>
              <p className="s-small">{files.body}</p>
            </div>
          ) : null}
          {chats ? (
            <div>
              <span className={styles['thing']} data-kind="chats" aria-hidden="true">
                {THREADS.map((thread) => (
                  <span key={thread.name}>
                    <MessageSquare />
                    {thread.name}
                  </span>
                ))}
              </span>
              <h3 className="s-h3">{chats.title}</h3>
              <p className="s-small">{chats.body}</p>
            </div>
          ) : null}
        </div>
      </section>

      <section className="s-mist s-chapter" aria-labelledby={ids.templates}>
        <div className="s-wrap">
          <h2 className="s-h1" id={ids.templates}>
            {templates.title}
          </h2>
          <PresetPicker
            presets={templates.presets}
            label="Project presets"
            dialog="Project settings to try: pick a preset and change it"
            words={{
              name: 'Project name',
              nameHint: 'Name this project',
              description: 'Description',
              descriptionHint: 'What is this project for?',
              instructions: 'Instructions',
              instructionsHint: 'How the assistant should respond in this project',
              copy: 'Copy instructions',
              copied: 'Copied',
            }}
          />
          <div className={styles['presetFoot']}>
            <p className="s-small">{templates.body}</p>
            <More href={open.href}>{open.label}</More>
          </div>
        </div>
      </section>

      <section id="assembly" className="s-wrap s-chapter" aria-labelledby={ids.assembly}>
        <div className={styles['assemblyHead']}>
          <h2 className="s-h1" id={ids.assembly}>
            {assembly.title}
          </h2>
          <p className="s-copy">{assembly.body}</p>
        </div>
        <Reveal>
          <ContextStack
            label={assembly.ask}
            questions={assembly.questions}
            layers={assembly.layers}
            files={FILES}
            threads={THREADS}
            project={PROJECT_SCENE_DRAFT}
          />
        </Reveal>
        <div className={styles['budget']}>
          <h2 className="s-h3" id={ids.budget}>
            {budget.title}
          </h2>
          <ul>
            {budget.facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </div>
      </section>

      <section
        id="lifecycle"
        className={`s-wrap ${styles['life']}`}
        aria-labelledby={ids.lifecycle}
      >
        <h2 className="s-h1" id={ids.lifecycle}>
          {lifecycle.title}
        </h2>
        <ul role="list" aria-label="Project lifecycle">
          {lifecycle.items.map((item) => {
            const Icon = LIFE[item.id];
            return (
              <li key={item.id}>
                <Icon aria-hidden="true" strokeWidth={1.5} />
                <h3 className="s-h3">{item.label}</h3>
                <p>{item.value}</p>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={`s-wrap s-chapter ${styles['close']}`} aria-labelledby={ids.close}>
        <h2 className="s-h2" id={ids.close}>
          {close.title}
        </h2>
        <p className="s-copy">{close.body}</p>
        <More href={close.action.href}>{close.action.label}</More>
      </section>
    </>
  );
}
