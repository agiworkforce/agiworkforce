import type { CSSProperties, ReactNode } from 'react';
import {
  VIDEO_SCENE_CHOICES,
  VideoWindow,
} from '@/features/marketing/components/scenes/VideoScene';
import { Action } from '@/features/site/components/Action';
import { ServiceNote } from '@/features/site/components/ServiceNote';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { More, type PageAction } from './Kit';
import { Reel, type ReelStage } from './Reel';
import styles from './video.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function VideoPage({
  ids,
  title,
  lead,
  slate,
  actions,
  turn,
  wait,
  bounds,
  close,
}: {
  ids: Record<'hero' | 'wait' | 'turn' | 'bounds' | 'close', string>;
  title: string;
  lead: string;
  slate: string;
  actions: readonly [PageAction, PageAction];
  turn: { title: string; body: string; list: string; stages: readonly ReelStage[] };
  wait: { title: string; heading: string; body: string };
  bounds: { title: string; items: readonly string[] };
  close: { title: string; body: ReactNode; action: PageAction };
}) {
  const [open, plans] = actions;
  return (
    <>
      <section className={`s-coal ${styles['hero']}`} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          <div className={styles['heroHead']}>
            <h1 id={ids.hero} className="s-hero s-arrive">
              {title}
            </h1>
            <div className="s-arrive" style={order(1)}>
              <ServiceNote capability="video" />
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
        </div>
        <div
          id="inside-a-video-turn"
          role="group"
          aria-labelledby={ids.turn}
          className="s-wrap s-wrap--full s-arrive"
          style={order(2)}
        >
          <Reel
            stages={turn.stages}
            list={turn.list}
            prompt={VIDEO_SCENE_CHOICES.prompt}
            shape={VIDEO_SCENE_CHOICES.shape}
            estimate={VIDEO_SCENE_CHOICES.estimate}
            seconds={VIDEO_SCENE_CHOICES.seconds}
            words={{
              track: 'Move through the example',
              play: 'Play the example',
              pause: 'Pause the example',
              creating: 'Creating your video',
              stop: 'Stop generating',
              ready: 'Your video is ready.',
            }}
          />
          <div className={styles['turnText']}>
            <h2 className="s-h2" id={ids.turn}>
              {turn.title}
            </h2>
            <p>{turn.body}</p>
          </div>
        </div>
      </section>

      <section className="s-wrap s-chapter" aria-labelledby={ids.wait}>
        <div className={styles['waitHead']}>
          <h2 className="s-h1" id={ids.wait}>
            {wait.title}
          </h2>
          <div>
            <h3 className="s-h3">{wait.heading}</h3>
            <p>{wait.body}</p>
          </div>
        </div>
        <div className={styles['away']}>
          <Window>
            <VideoWindow />
          </Window>
          <Window shared>
            <VideoWindow view="ready" />
          </Window>
        </div>
        <Slate>{slate}</Slate>
      </section>

      <section className={`s-wrap ${styles['foot']}`} aria-labelledby={ids.close}>
        <div>
          <h2 className="s-h2" id={ids.bounds}>
            {bounds.title}
          </h2>
          <ul aria-labelledby={ids.bounds}>
            {bounds.items.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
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
