import type { Metadata } from 'next';

import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { ModelsPage } from '@/features/models';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';

export const metadata: Metadata = {
  ...appPageMetadata('Models'),
  description: 'Every model your plan can reach, with its capabilities and context.',
  robots: { index: false, follow: false },
};

export default function ModelsRoute() {
  return (
    <WebAppShell>
      <ModelsPage />
    </WebAppShell>
  );
}
