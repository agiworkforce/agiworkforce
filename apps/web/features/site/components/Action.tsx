import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';

/** Two arrows in one slot: on hover the first leaves and its twin arrives. */
export function Arrow() {
  return (
    <span className="s-arrow" aria-hidden="true">
      <ArrowRight strokeWidth={2} />
      <ArrowRight strokeWidth={2} />
    </span>
  );
}

export function Action({
  href,
  kind = 'solid',
  size = 'regular',
  arrow = false,
  children,
}: {
  href: string;
  kind?: 'solid' | 'dark' | 'line' | 'text';
  size?: 'regular' | 'small';
  arrow?: boolean;
  children: ReactNode;
}) {
  return (
    <Link href={href} className="s-btn" data-kind={kind} data-size={size}>
      {children}
      {arrow ? <Arrow /> : null}
    </Link>
  );
}
