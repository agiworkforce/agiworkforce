import type { ReactNode } from 'react';

export function CouncilSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-[var(--chat-text-primary)]">{title}</h3>
      {children}
    </section>
  );
}
