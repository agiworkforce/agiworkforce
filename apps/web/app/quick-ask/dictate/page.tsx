import type { Metadata } from 'next';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { DictationBar } from '@/features/desktop-host';

export const metadata: Metadata = appPageMetadata('Dictation');

export default function DictatePage() {
  return <DictationBar />;
}
