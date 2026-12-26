import Link from 'next/link';
import type { ReactNode } from 'react';

export function Action({
  href,
  kind = 'solid',
  size = 'regular',
  children,
}: {
  href: string;
  kind?: 'solid' | 'dark' | 'line' | 'text';
  size?: 'regular' | 'small';
  children: ReactNode;
}) {
  return (
    <Link href={href} className="s-btn" data-kind={kind} data-size={size}>
      {children}
    </Link>
  );
}
