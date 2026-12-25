import type { CSSProperties, ReactNode } from 'react';
import { ArrowUp, Square, X } from 'lucide-react';
import { VoiceScenePreview } from '@/features/marketing/components/scenes/VoiceScene';
import { Action } from '@/features/site/components/Action';
import { ServiceNote } from '@/features/site/components/ServiceNote';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import { Act } from './Act';
import { More, type PageAction } from './Kit';
import { VoiceDesk, type VoiceControl, type VoiceWords } from './VoiceDesk';
import { Wave } from './Wave';
import styles from './voice.module.css';

const order = (index: number) => ({ '--s-i': index }) as CSSProperties;

export function VoicePage({
  ids,
  title,
  lead,
  slate,
  actions,
  session,
  dictation,
  settings,
  close,
}: {
  ids: Record<'hero' | 'dictation' | 'session' | 'settings' | 'close', string>;
  title: string;
  lead: string;
  slate: string;
  actions: readonly [PageAction, PageAction];
  session: {
    title: string;
    body: string;
    list: string;
    label: string;
    lines: readonly { speaker: string; text: string }[];
    controls: readonly { id: VoiceControl; label: string; value: string }[];
    words: VoiceWords;
  };
  dictation: { title: string; discard: string; stop: string; send: string; settings: string };
  settings: {
    title: string;
    lines: readonly ReactNode[];
    voices: readonly { id: string; name: string; accent: string }[];
  };
  close: { title: string; body: ReactNode; action: PageAction };
}) {
  const [open, plans] = actions;
  return (
    <>
      <section className={styles['hero']} aria-labelledby={ids.hero}>
        <div className="s-wrap">
          <h1 id={ids.hero} className="s-hero s-arrive">
            {title}
          </h1>
        </div>
        <Act className={styles['voiceprint']} share={0.2}>
          <Wave count={150} seed={9} />
        </Act>
        <div className={`s-wrap s-arrive ${styles['under']}`} style={order(1)}>
          <ServiceNote capability="voice" />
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
        <div className="s-wrap s-arrive" style={order(2)}>
          <Window shared>
            <VoiceScenePreview view="session" />
          </Window>
          <Slate>{slate}</Slate>
        </div>
      </section>

      <section id="voice-mode" className="s-wrap s-chapter" aria-labelledby={ids.session}>
        <div className={styles['sessionHead']}>
          <h2 className="s-h1" id={ids.session}>
            {session.title}
          </h2>
          <p className="s-copy">{session.body}</p>
        </div>
        <VoiceDesk
          lines={session.lines}
          controls={session.controls}
          list={session.list}
          label={session.label}
          words={session.words}
        />
      </section>

      <section className="s-mist s-chapter" aria-labelledby={ids.dictation}>
        <div className="s-wrap">
          <h2 className={`s-h1 ${styles['dictationTitle']}`} id={ids.dictation}>
            {dictation.title}
          </h2>
          <Act className={styles['recorder']}>
            <div className={styles['strip']} aria-hidden="true">
              <span>
                <X />
              </span>
              <Wave count={96} seed={40} className={styles['stripWave']} />
              <span>
                <Square />
              </span>
              <span data-ink="">
                <ArrowUp />
              </span>
            </div>
            <ul className={styles['keys']} role="list">
              <li>{dictation.discard}</li>
              <li>{dictation.stop}</li>
              <li>{dictation.send}</li>
            </ul>
          </Act>
          <Window>
            <VoiceScenePreview view="dictation" />
          </Window>
          <p className={styles['where']}>{dictation.settings}</p>
        </div>
      </section>

      <section
        id="voice-settings"
        className={`s-wrap s-chapter ${styles['settings']}`}
        aria-labelledby={ids.settings}
      >
        <h2 className="s-h1" id={ids.settings}>
          {settings.title}
        </h2>
        <ul className={styles['voices']} aria-label="Voices">
          {settings.voices.map((voice) => (
            <li key={voice.id}>
              <b>{voice.name}</b>
              <span>{voice.accent}</span>
            </li>
          ))}
        </ul>
        <div className={styles['settingLines']}>
          {settings.lines.map((line, index) => (
            <p key={index}>{line}</p>
          ))}
        </div>
      </section>

      <section className={`s-wrap ${styles['close']}`} aria-labelledby={ids.close}>
        <h2 className="s-h2" id={ids.close}>
          {close.title}
        </h2>
        <p>{close.body}</p>
        <More href={close.action.href}>{close.action.label}</More>
      </section>
    </>
  );
}
