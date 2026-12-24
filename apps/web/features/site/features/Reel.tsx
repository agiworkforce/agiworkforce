'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { useSeen } from '@/features/site/components/useSeen';
import { Film } from './Film';
import styles from './video.module.css';

const STAGES = 6;
const SPAN = 100;
const END = STAGES * SPAN;
const REST = END - 34;
const RUN_MS = 4800;

export interface ReelStage {
  label: string;
  value: string;
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, '0')}`;

/**
 * One turn, from the prompt to the player, on one track. It runs once when it is seen and then
 * belongs to whoever drags it.
 */
export function Reel({
  stages,
  list,
  prompt,
  shape,
  estimate,
  seconds,
  words,
}: {
  stages: readonly ReelStage[];
  list: string;
  prompt: string;
  shape: readonly string[];
  estimate: string | null;
  seconds: number | null;
  words: {
    track: string;
    play: string;
    pause: string;
    creating: string;
    stop: string;
    ready: string;
  };
}) {
  const [frame, seen] = useSeen<HTMLDivElement>(0.4);
  const [at, setAt] = useState(REST);
  const [playing, setPlaying] = useState(false);
  const begun = useRef(false);

  useEffect(() => {
    if (!seen || begun.current) return;
    begun.current = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setAt(0);
    setPlaying(true);
  }, [seen]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let id = requestAnimationFrame(function step(now) {
      const passed = now - last;
      last = now;
      setAt((value) => Math.min(REST, value + (passed / RUN_MS) * REST));
      id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [playing]);

  useEffect(() => {
    if (playing && at >= REST) setPlaying(false);
  }, [playing, at]);

  const stage = Math.min(STAGES - 1, Math.floor(at / SPAN));
  const within = (at - stage * SPAN) / SPAN;
  const done = Math.round(Math.min(1, Math.max(0, (at - 3 * SPAN) / (2 * SPAN))) * 99);
  const typed = stage === 0 ? Math.ceil(prompt.length * Math.min(1, within * 1.25)) : prompt.length;
  const watching = stage === STAGES - 1;

  const toggle = () => {
    if (!playing && at >= REST) setAt(0);
    setPlaying(!playing);
  };

  const ButtonIcon = playing ? Pause : Play;
  return (
    <div className={styles['reel']}>
      <div ref={frame} className={styles['frame']} data-stage={stage}>
        <Film along={watching ? within : 0} />
        <div className={styles['setup']} aria-hidden="true">
          <p>
            {prompt.slice(0, typed)}
            <i />
          </p>
          <div>
            {shape.map((choice) => (
              <span key={choice}>{choice}</span>
            ))}
            {estimate ? <b>{estimate}</b> : null}
          </div>
        </div>
        <div className={styles['wait']} aria-hidden="true">
          <i />
          <span>{words.creating}</span>
          <b>
            <X />
            {words.stop}
          </b>
          <em>{done}%</em>
        </div>
        <span className={styles['ready']} aria-hidden="true">
          {words.ready}
          {seconds ? (
            <b>
              {clock(within * seconds)} / {clock(seconds)}
            </b>
          ) : null}
        </span>
      </div>
      <div className={styles['controls']}>
        <button type="button" onClick={toggle} aria-label={playing ? words.pause : words.play}>
          <ButtonIcon aria-hidden="true" />
        </button>
        <span className={styles['track']} style={{ '--at': at / END } as CSSProperties}>
          <input
            type="range"
            min={0}
            max={END - 1}
            step={5}
            value={Math.round(at)}
            aria-label={words.track}
            aria-valuetext={stages[stage]?.label}
            onChange={(event) => {
              begun.current = true;
              setPlaying(false);
              setAt(Number(event.target.value));
            }}
          />
        </span>
      </div>
      <ol className={styles['stages']} aria-label={list}>
        {stages.map((entry, index) => (
          <li key={entry.label} data-on={index === stage || undefined}>
            <button
              type="button"
              onClick={() => {
                begun.current = true;
                setPlaying(false);
                setAt(index * SPAN + (index === 0 ? 90 : 60));
              }}
            >
              {entry.label}
            </button>
            <p>{entry.value}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
