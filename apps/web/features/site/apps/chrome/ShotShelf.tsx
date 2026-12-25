'use client';

import Image, { type StaticImageData } from 'next/image';
import { useEffect, useRef, useState } from 'react';
import styles from './shot-shelf.module.css';

export interface Shot {
  meta: string;
  title: string;
  body: string;
  image: { src: StaticImageData; alt: string };
}

/**
 * The extension's own screens, large, side by side on one shelf. The shelf is an ordinary
 * scrolling row, and the names above it go to a screen and follow along.
 */
export function ShotShelf({ label, shots }: { label: string; shots: readonly Shot[] }) {
  const shelf = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const row = shelf.current;
    if (!row || typeof IntersectionObserver === 'undefined') return;
    const slides = [...row.children];
    const observer = new IntersectionObserver(
      (entries) => {
        const middle = entries.find((entry) => entry.isIntersecting);
        if (middle) setActive(slides.indexOf(middle.target));
      },
      { root: row, rootMargin: '0px -55% 0px -35%' },
    );
    slides.forEach((slide) => observer.observe(slide));
    return () => observer.disconnect();
  }, []);

  const go = (index: number) => {
    const row = shelf.current;
    const slide = row?.children[index] as HTMLElement | undefined;
    if (!row || !slide) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const first = row.children[0] as HTMLElement;
    row.scrollTo({
      left: slide.offsetLeft - first.offsetLeft,
      behavior: still ? 'auto' : 'smooth',
    });
  };

  return (
    <div>
      <div className="s-wrap">
        <div className="s-seg" role="group" aria-label={label}>
          {shots.map((shot, index) => (
            <button
              key={shot.meta}
              type="button"
              className="s-seg-item"
              aria-pressed={index === active}
              onClick={() => go(index)}
            >
              {shot.meta}
            </button>
          ))}
        </div>
      </div>
      <ul ref={shelf} className={styles['shelf']} tabIndex={0} aria-label={label}>
        {shots.map((shot, index) => (
          <li key={shot.title} data-on={index === active || undefined}>
            <figure>
              <Image
                src={shot.image.src}
                alt={shot.image.alt}
                sizes="(max-width: 699px) 270vw, (max-width: 1200px) 86vw, 1000px"
              />
            </figure>
            <div>
              <h3 className="s-h3">{shot.title}</h3>
              <p className="s-small">{shot.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
