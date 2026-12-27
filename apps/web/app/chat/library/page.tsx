'use client';

import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { LibraryView } from '@features/library/components/LibraryView';

export default function LibraryPage() {
  return (
    <WebAppShell>
      <section
        data-design="agi"
        className="min-h-full"
        style={{
          background: 'hsl(var(--background))',
          color: 'hsl(var(--foreground))',
        }}
      >
        <LibraryView />
      </section>
    </WebAppShell>
  );
}
