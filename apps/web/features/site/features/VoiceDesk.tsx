'use client';

import { useState } from 'react';
import { AudioLines, Captions, Mic, MicOff, Pause, Play, Plus, X } from 'lucide-react';
import { Wave } from './Wave';
import styles from './voice.module.css';

export type VoiceControl =
  'start' | 'speak' | 'type' | 'mute' | 'captions' | 'pause' | 'approve' | 'end';

export interface VoiceWords {
  start: string;
  field: string;
  empty: string;
  mute: string;
  unmute: string;
  captions: string;
  pause: string;
  resume: string;
  menu: string;
  end: string;
  live: string;
  muted: string;
  paused: string;
  ended: string;
}

/** The voice bar, working in miniature. No microphone is opened and nothing is sent. */
export function VoiceDesk({
  lines,
  controls,
  list,
  label,
  words,
}: {
  lines: readonly { speaker: string; text: string }[];
  controls: readonly { id: VoiceControl; label: string; value: string }[];
  list: string;
  label: string;
  words: VoiceWords;
}) {
  const [live, setLive] = useState(true);
  const [muted, setMuted] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [paused, setPaused] = useState(false);
  const [typed, setTyped] = useState<readonly string[]>([]);
  const state = !live ? 'ended' : paused ? 'paused' : muted ? 'muted' : 'live';

  const start = () => {
    setLive(true);
    setMuted(false);
    setPaused(false);
    setCaptions(true);
    setTyped([]);
  };
  const end = () => setLive(false);

  return (
    <div className={styles['desk']}>
      <div
        className={styles['stage']}
        role="group"
        aria-label={label}
        data-state={state}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && live) end();
        }}
      >
        <Wave count={132} className={styles['wave']} />
        <span className={styles['orb']} aria-hidden="true">
          <i />
        </span>
        <div className={styles['captions']} data-hidden={!captions || !live || undefined}>
          {lines.map((line) => (
            <p key={line.speaker}>
              <span>{line.speaker}</span>
              {line.text}
            </p>
          ))}
          {typed.map((text, index) => (
            <p key={index}>
              <span>{lines[0]?.speaker}</span>
              {text}
            </p>
          ))}
        </div>
        <p className={styles['state']} aria-live="polite">
          {words[state]}
        </p>
        {live ? (
          <form
            className={styles['bar']}
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const text = String(new FormData(form).get('voice-text') ?? '').trim();
              if (!text) return;
              setTyped([...typed.slice(-1), text]);
              form.reset();
            }}
          >
            <details className={styles['menu']} name="voice-menu">
              <summary aria-label={words.menu}>
                <Plus aria-hidden="true" />
              </summary>
              <div>
                <button
                  type="button"
                  aria-pressed={captions}
                  onClick={() => setCaptions(!captions)}
                >
                  <Captions aria-hidden="true" />
                  {words.captions}
                </button>
                <button type="button" onClick={() => setPaused(!paused)}>
                  {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                  {paused ? words.resume : words.pause}
                </button>
              </div>
            </details>
            <input
              name="voice-text"
              aria-label={words.field}
              placeholder={words.field}
              maxLength={160}
              autoComplete="off"
              onKeyDown={(event) => {
                if (event.key !== ' ' || event.currentTarget.value) return;
                event.preventDefault();
                setMuted(!muted);
              }}
            />
            <button
              type="button"
              aria-label={muted ? words.unmute : words.mute}
              aria-pressed={muted}
              onClick={() => setMuted(!muted)}
            >
              {muted ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
            </button>
            <button type="button" data-ink="" aria-label={words.end} onClick={end}>
              <X aria-hidden="true" />
            </button>
          </form>
        ) : (
          <div className={styles['bar']}>
            <span>{words.empty}</span>
            <button type="button" data-ink="" aria-label={words.start} onClick={start}>
              <AudioLines aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <ul className={styles['controls']} aria-label={list}>
        {controls.map((control) => (
          <li
            key={control.id}
            data-on={
              (control.id === 'mute' && state === 'muted') ||
              (control.id === 'pause' && state === 'paused') ||
              (control.id === 'end' && state === 'ended') ||
              (control.id === 'type' && typed.length > 0) ||
              undefined
            }
          >
            <h3 className="s-h3">{control.label}</h3>
            <p className="s-small">{control.value}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
