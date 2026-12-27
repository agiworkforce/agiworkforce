'use client';

import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { HealthSpaceLanding } from '@features/health/components/HealthSpaceLanding';

export default function HealthPage() {
  return (
    <WebAppShell>
      <section data-design="agi" className="min-h-full bg-background text-foreground">
        <HealthSpaceLanding />
      </section>
    </WebAppShell>
  );
}
