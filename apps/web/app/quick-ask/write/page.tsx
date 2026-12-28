import type { Metadata } from 'next';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { QuickWritePanel } from '@/features/desktop-host';

export const metadata: Metadata = appPageMetadata('Quick Write');

export default function QuickWritePage() {
  return <QuickWritePanel />;
}
