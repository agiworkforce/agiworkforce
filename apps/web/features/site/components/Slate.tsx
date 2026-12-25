import type { ReactNode } from 'react';

/** The one line under a window: what it shows, where the product stands, where the work runs. */
export function Slate({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return (
    <p className="s-slate">
      <span>{children}</span>
      {end ? <span>{end}</span> : null}
    </p>
  );
}
