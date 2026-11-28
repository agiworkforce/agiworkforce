import type { Metadata } from 'next';
import { WebChatRoot } from '@/features/chat/components/WebChatRoot';
import { requireConversationPageId } from '@/lib/server/conversation-route-id';
import { conversationMetadata } from '@/lib/server/conversation-title';

interface Props {
  params: Promise<{ sessionId: string }>;
}

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return conversationMetadata(params);
}

export default async function QuickAskConversationPage({ params }: Props) {
  await requireConversationPageId(params);
  return <WebChatRoot compact />;
}
