'use client';

import Link from 'next/link';
import {
  startTransition,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ViewTransition } from '@/features/site/components/view-transition';
import { Arrow } from '@/features/site/components/Action';
import { Window } from '@/features/site/components/Window';
import styles from './surface-stage.module.css';

export interface Surface {
  id: string;
  name: string;
  short: string;
  tagline: string;
  body: string;
  capabilities: readonly string[];
  platforms: string;
  status: string;
  released: boolean;
  href: string;
  shape: 'window' | 'terminal' | 'phone';
  scene: ReactNode;
}

/** One stage. Choosing an app changes the shape of the window standing on it. */
export function SurfaceStage({ surfaces, label }: { surfaces: readonly Surface[]; label: string }) {
  const id = useId();
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const choose = (index: number) => startTransition(() => setActive(index));

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const edge = { Home: 0, End: surfaces.length - 1 }[event.key];
    const next =
      edge ?? (step === undefined ? null : (active + step + surfaces.length) % surfaces.length);
    if (next === null) return;
    event.preventDefault();
    choose(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className={styles['surfaces']}>
      <div className="s-seg" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {surfaces.map((surface, index) => (
          <button
            key={surface.id}
            ref={(node) => {
              tabs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${surface.id}`}
            aria-controls={`${id}-panel-${surface.id}`}
            aria-selected={index === active}
            tabIndex={index === active ? 0 : -1}
            className="s-seg-item"
            onClick={() => choose(index)}
          >
            {surface.short}
            {surface.released ? null : <span className={styles['soon']}>{surface.status}</span>}
          </button>
        ))}
      </div>
      {surfaces.map((surface, index) => (
        <div
          key={surface.id}
          role="tabpanel"
          id={`${id}-panel-${surface.id}`}
          aria-labelledby={`${id}-tab-${surface.id}`}
          hidden={index !== active}
          className={styles['panel']}
        >
          <div className={styles['stage']} data-shape={surface.shape}>
            {index === active ? (
              <ViewTransition name="surface-window" share="surface-window" default="none">
                <div className={styles['shape']}>
                  <Window kind={surface.shape === 'phone' ? 'phone' : 'window'}>
                    {surface.scene}
                  </Window>
                </div>
              </ViewTransition>
            ) : (
              <div className={styles['shape']}>
                <Window kind={surface.shape === 'phone' ? 'phone' : 'window'}>
                  {surface.scene}
                </Window>
              </div>
            )}
          </div>
          <div className={styles['text']}>
            <div>
              <h3 className="s-h3">{surface.tagline}</h3>
              <p>{surface.body}</p>
            </div>
            <ul role="list" className={styles['capabilities']}>
              {surface.capabilities.map((capability) => (
                <li key={capability}>{capability}</li>
              ))}
            </ul>
            <div className={styles['where']}>
              <p>
                {surface.platforms}
                <br />
                {surface.status}
              </p>
              <Link href={surface.href} className={styles['more']}>
                {surface.name}
                <Arrow />
              </Link>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
