import type { Metadata } from 'next';
import { ExpiredShareBanner } from '@/features/chat/components/share/ExpiredShareBanner';

export const metadata: Metadata = {
  title: 'Shared conversation unavailable',
  robots: { index: false, follow: false },
};

export default function SharedConversationNotFound() {
  return (
    <main id="main-content" data-route-state="not-found">
      <ExpiredShareBanner />
    </main>
  );
}
