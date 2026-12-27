'use client';

import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { FinanceDashboard } from '@features/finance/components/FinanceDashboard';

export default function FinancePage() {
  return (
    <WebAppShell>
      <section data-design="agi" className="min-h-full bg-background text-foreground">
        <FinanceDashboard />
      </section>
    </WebAppShell>
  );
}
