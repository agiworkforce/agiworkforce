import type { Metadata } from 'next';
import { Suspense } from 'react';

import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import ImprovementConsole from '@/features/improvement/components/ImprovementConsole';

import { requireImprovementPage } from './improvement-page-access';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  ...appPageMetadata('Product improvement'),
  description: 'What people report, the problems behind it and the work that fixes them.',
  robots: { index: false, follow: false },
};

export default async function ImprovementPage() {
  const viewer = await requireImprovementPage();
  return (
    <main id="main-content" className="flex min-h-0 w-full flex-col">
      <Suspense>
        <ImprovementConsole viewer={viewer} />
      </Suspense>
    </main>
  );
}
