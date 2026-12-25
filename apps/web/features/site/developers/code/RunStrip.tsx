'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTablistKeyboard } from '@agiworkforce/ui';
import styles from './run-strip.module.css';

export interface RunFrame {
  id: string;
  name: string;
  caption: string;
  scene: ReactNode;
}

/**
 * One run in the order it happens. The strip scrolls sideways by itself; the names above it follow
 * the frame in view and also move to it.
 */
export function RunStrip({ frames, label }: { frames: readonly RunFrame[]; label: string }) {
  const id = useId();
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const tabId = (index: number) => `${id}-tab-${index}`;

  useEffect(() => {
    const node = track.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting)
            setActive(Number((entry.target as HTMLElement).dataset['index']));
        }
      },
      { root: node, rootMargin: '0px -49% 0px -49%' },
    );
    for (const frame of node.children) observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const show = (index: number) => {
    const node = track.current;
    const frame = node?.children[index] as HTMLElement | undefined;
    const first = node?.children[0] as HTMLElement | undefined;
    if (!node || !frame || !first) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollTo({
      left: frame.offsetLeft - first.offsetLeft,
      behavior: calm ? 'auto' : 'smooth',
    });
  };

  const { onKeyDown, tabIndexFor } = useTablistKeyboard({
    count: frames.length,
    active,
    onSelect: show,
    tabId,
  });

  return (
    <div className={styles['strip']}>
      <div
        className={`s-wrap ${styles['names']}`}
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
      >
        {frames.map((frame, index) => (
          <button
            key={frame.id}
            type="button"
            role="tab"
            id={tabId(index)}
            aria-controls={`${id}-frame-${index}`}
            aria-selected={index === active}
            tabIndex={tabIndexFor(index)}
            onClick={() => show(index)}
          >
            {frame.name}
          </button>
        ))}
      </div>
      <div className={styles['track']} ref={track}>
        {frames.map((frame, index) => (
          <div
            key={frame.id}
            role="tabpanel"
            id={`${id}-frame-${index}`}
            aria-labelledby={tabId(index)}
            data-index={index}
            data-on={index === active || undefined}
            className={styles['frame']}
          >
            <div className={styles['scene']}>{frame.scene}</div>
            <p>{frame.caption}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
