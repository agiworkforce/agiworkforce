import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';

/** A question and its answer. Native `details`, so it opens without a script and is found by search. */
export function Fold({
  title,
  as: Heading = 'h3',
  open = false,
  id,
  children,
}: {
  title: ReactNode;
  as?: 'h2' | 'h3' | 'h4';
  open?: boolean;
  id?: string;
  children: ReactNode;
}) {
  return (
    <details className="s-fold" open={open} id={id}>
      <summary>
        <Heading>{title}</Heading>
        <Plus aria-hidden="true" strokeWidth={1.5} />
      </summary>
      <div className="s-fold-body">{children}</div>
    </details>
  );
}
