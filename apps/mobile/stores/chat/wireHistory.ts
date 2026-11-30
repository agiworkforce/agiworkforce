import { readPersistedInteractiveCards } from '@agiworkforce/cloud-contracts';
import { replayedReplyEffort, type Effort } from '@agiworkforce/types';

import { settledClarifyTurn } from '@/src/features/chat/utils/clarifyCard';
import type { ConversationExecutionMode } from '@/src/features/chat/utils/conversationMode';
import type { ChatMessage } from '@/types/chat';

export type WireHistoryEntry = {
  role: string;
  content:
    | string
    | Array<{
        type: string;
        text?: string;
        image_url?: { url: string };
        file?: { asset_id: string };
      }>;
  /** On an assistant reply: the effort it ran at (`replayedReplyEffort`). */
  effort?: Effort;
};

export function wireHistory(
  messages: ChatMessage[],
  executionMode: ConversationExecutionMode,
  documentContextByMessage: ReadonlyMap<string, string[]> = new Map(),
): WireHistoryEntry[] {
  return messages
    .filter((m) => !m.isStreaming)
    .flatMap((m): WireHistoryEntry[] => {
      const settled =
        m.role === 'assistant'
          ? settledClarifyTurn(m.interactiveCards ?? readPersistedInteractiveCards(m.metadata))
          : null;
      const settledTurn = settled ? [{ role: 'user', content: settled }] : [];
      const documentContext = documentContextByMessage.get(m.id);
      const turnText = documentContext
        ? [...documentContext, m.content].filter(Boolean).join('\n\n')
        : m.content;
      const replayedAttachments = m.attachments?.filter((a) =>
        executionMode === 'cloud'
          ? Boolean(a.assetId) ||
            (a.mimeType.startsWith('image/') && /^(https:|data:)/i.test(a.url))
          : a.mimeType.startsWith('image/'),
      );
      const effort = replayedReplyEffort(m.role, m.metadata?.['appliedEffort']);
      if (replayedAttachments && replayedAttachments.length > 0) {
        return [
          {
            role: m.role,
            ...effort,
            content: [
              ...(turnText ? [{ type: 'text' as const, text: turnText }] : []),
              ...replayedAttachments.map((a) =>
                a.assetId
                  ? { type: 'file' as const, file: { asset_id: a.assetId } }
                  : { type: 'image_url' as const, image_url: { url: a.url } },
              ),
            ],
          },
          ...settledTurn,
        ];
      }
      return [{ role: m.role, content: turnText, ...effort }, ...settledTurn];
    });
}
