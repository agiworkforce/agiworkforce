'use client';

import type { ReactNode } from 'react';
import { useSeen } from '@/features/site/components/useSeen';

/**
 * Lets the part inside perform once, when enough of it can be seen. The page's own styles say what
 * moves, only where scripts run and motion is welcome, so the served markup is the finished state.
 */
export function Act({
  share = 0.35,
  className,
  children,
}: {
  share?: number;
  className?: string;
  children: ReactNode;
}) {
  const [ref, seen] = useSeen<HTMLDivElement>(share);
  return (
    <div ref={ref} className={className} data-act={seen ? 'run' : 'wait'}>
      {children}
    </div>
  );
}
