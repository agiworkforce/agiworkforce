import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';

export interface LinkRow {
  href: string;
  title: string;
  body: ReactNode;
  /** A date or state set in its own column. */
  meta?: string;
}

/** Links with a line of text each. The whole row answers the pointer; the title is the link. */
export function LinkRows({ rows }: { rows: readonly LinkRow[] }) {
  return (
    <ul className="agi-ds-rows" data-meta={rows.some((row) => row.meta) ? 'true' : undefined}>
      {rows.map((row) => (
        <li className="agi-ds-row" key={row.href}>
          {row.meta ? <span className="agi-ds-row-meta">{row.meta}</span> : null}
          <h3 className="agi-ds-row-title">
            <Link href={row.href}>{row.title}</Link>
          </h3>
          <p className="agi-ds-row-body">{row.body}</p>
          <ArrowRight className="agi-ds-row-arrow" aria-hidden="true" focusable="false" />
        </li>
      ))}
    </ul>
  );
}
