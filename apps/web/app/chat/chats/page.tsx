import type { Metadata } from 'next';
import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { ChatsAndTasksList } from '@/features/chat/components/ChatsAndTasksList';

export const metadata: Metadata = {
  title: 'Chats and tasks',
  description: 'Every chat and task in this account.',
  robots: { index: false, follow: false },
};

export default function ChatsAndTasksPage() {
  return (
    <WebAppShell>
      <ChatsAndTasksList />
    </WebAppShell>
  );
}
