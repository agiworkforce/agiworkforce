import type { CSSProperties, ReactNode } from 'react';
import { ViewTransition } from '@/features/site/components/view-transition';
import './window.css';

/**
 * A product mock-up at full size. One window on a page may carry the site's shared name; moving to
 * another page then turns this window into that page's window instead of replacing it.
 */
export function Window({
  children,
  shared = false,
  kind = 'window',
  className,
  style,
}: {
  children: ReactNode;
  shared?: boolean;
  /** A phone keeps its own width; everything else fills the space it is given. */
  kind?: 'window' | 'phone' | 'panel';
  className?: string;
  style?: CSSProperties;
}) {
  const frame = (
    <div
      className={['s-window', className].filter(Boolean).join(' ')}
      data-kind={kind}
      style={style}
    >
      {children}
    </div>
  );
  if (!shared) return frame;
  return (
    <ViewTransition name="product-window" share="s-window" default="none">
      {frame}
    </ViewTransition>
  );
}
