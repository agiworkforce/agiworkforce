'use client';

import { useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from 'react';

const RELEASE_MARGIN = '0px 0px -12% 0px';

/**
 * Brings a part in as it enters the screen. The part is only ever hidden by this effect, and only
 * while it is still below the screen, so a page without scripts shows everything.
 */
export function Reveal({
  as: Tag = 'div',
  order = 0,
  rise,
  className,
  style,
  children,
  ...rest
}: {
  as?: ElementType;
  /** Place in a stagger, counted from zero. */
  order?: number;
  rise?: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  id?: string;
}) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (node.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    node.dataset['reveal'] = 'wait';
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        node.dataset['reveal'] = 'in';
        observer.disconnect();
      },
      { rootMargin: RELEASE_MARGIN },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      delete node.dataset['reveal'];
    };
  }, []);

  return (
    <Tag
      ref={ref}
      className={className}
      style={{ '--s-i': order, ...(rise ? { '--s-rise': rise } : null), ...style } as CSSProperties}
      {...rest}
    >
      {children}
    </Tag>
  );
}
