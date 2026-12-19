import type { Metadata } from 'next';
import { Suspense } from 'react';

import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import SupportDesk from '@/features/support-desk/components/SupportDesk';

import { requireSupportDeskPage } from './support-page-access';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  ...appPageMetadata('Support desk'),
  description: 'Support cases, their conversations and their history.',
  robots: { index: false, follow: false },
};

export default async function SupportDeskPage() {
  const viewer = await requireSupportDeskPage('tickets.manage');
  return (
    <main id="main-content" className="flex min-h-0 w-full flex-col">
      <Suspense>
        <SupportDesk viewer={viewer} />
      </Suspense>
    </main>
  );
}
