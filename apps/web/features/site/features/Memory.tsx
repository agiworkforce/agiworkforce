import type { CSSProperties } from 'react';
import { ArrowDown, FileText } from 'lucide-react';
import { MemoryScenePreview } from '@/features/marketing/components/app-preview/ScenePreviews';
import { Reveal } from '@/features/site/components/Reveal';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { Crumbs, More, type PageAction } from './kit';
import { MemoryList, type MemoryWords } from './MemoryList';
import styles from './memory.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

interface Line {
  label: string;
  value: string;
}

/** Everything on this page is a sentence in a list, the way the product keeps what it knows. */
function Sentences({ lines, label }: { lines: readonly Line[]; label: string }) {
  return (
    <ul className={styles['sentences']} aria-label={label}>
      {lines.map((line) => (
        <li key={line.label}>
          <b>{line.label}.</b> {line.value}
        </li>
      ))}
    </ul>
  );
}

export interface Origin {
  title: string;
  body: string;
  before: string;
  file?: boolean;
  after: string;
}

export function Memory({
  ids,
  crumbs,
  title,
  lead,
  slate,
  open,
  list,
  pane,
  origins,
  recall,
  close,
}: {
  ids: Record<'hero' | 'pane' | 'origins' | 'recall' | 'close', string>;
  crumbs: readonly { label: string; href?: string }[];
  title: string;
  lead: string;
  slate: string;
  open: PageAction;
  list: {
    facts: readonly string[];
    limit: number;
    label: string;
    words: MemoryWords;
    note: string;
  };
  pane: { title: string; body: string; label: string; lines: readonly Line[] };
  origins: { title: string; body: string; items: readonly Origin[] };
  recall: {
    title: string;
    body: string;
    label: string;
    lines: readonly Line[];
    more: PageAction;
  };
  close: { body: string; second: PageAction };
}) {
  return (
    <>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          <Crumbs items={crumbs} />
          <h1 id={ids.hero} className="s-hero s-arrive">
            {title}
          </h1>
          <p className="s-lead s-arrive" style={order(1)}>
            {lead}
          </p>
          <div className="s-arrive" style={order(2)}>
            <MemoryList
              facts={list.facts}
              limit={list.limit}
              label={list.label}
              words={list.words}
            />
            <div className={styles['under']}>
              <p>{list.note}</p>
              <More href={open.href}>{open.label}</More>
            </div>
          </div>
        </div>
      </section>

      <section id="the-pane" className="s-mist s-chapter" aria-labelledby={ids.pane}>
        <div className="s-wrap">
          <div className={styles['paneHead']}>
            <h2 className="s-h1" id={ids.pane}>
              {pane.title}
            </h2>
            <p className="s-lead">{pane.body}</p>
          </div>
          <Reveal>
            <Window shared>
              <MemoryScenePreview view="facts" />
            </Window>
            <Slate>{slate}</Slate>
          </Reveal>
          <Sentences lines={pane.lines} label={pane.label} />
        </div>
      </section>

      <section id="origins" className="s-wrap s-chapter" aria-labelledby={ids.origins}>
        <div className={styles['originHead']}>
          <h2 className="s-h1" id={ids.origins}>
            {origins.title}
          </h2>
          <p className="s-copy">{origins.body}</p>
        </div>
        <ol className={styles['origins']} role="list">
          {origins.items.map((origin, index) => (
            <Reveal as="li" key={origin.title} order={index}>
              <h3 className="s-h3">{origin.title}</h3>
              <p className="s-small">{origin.body}</p>
              <div className={styles['becomes']} aria-hidden="true">
                <span className={styles['said']} data-file={origin.file || undefined}>
                  {origin.file ? <FileText /> : null}
                  {origin.before}
                </span>
                <ArrowDown />
                <span className={styles['kept']}>{origin.after}</span>
              </div>
            </Reveal>
          ))}
        </ol>
      </section>

      <section id="recall" className={`s-wrap ${styles['recall']}`} aria-labelledby={ids.recall}>
        <h2 className="s-h1" id={ids.recall}>
          {recall.title}
        </h2>
        <p className="s-lead">{recall.body}</p>
        <Sentences lines={recall.lines} label={recall.label} />
        <p className={styles['where']} id={ids.close}>
          {close.body}
        </p>
        <div className={styles['links']}>
          <More href={recall.more.href}>{recall.more.label}</More>
          <More href={close.second.href}>{close.second.label}</More>
        </div>
      </section>
    </>
  );
}
