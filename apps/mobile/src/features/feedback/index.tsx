import { useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { FeedbackForm, type RefusedAnswer } from './FeedbackForm';
import { useFeedbackOwnerId } from './draft';
import { resolveReturnTo } from './returnPath';

export { screenshotFromAsset } from './FeedbackAttachments';
export { feedbackMailtoUrl } from './report';

export default function FeedbackScreen() {
  const params = useLocalSearchParams<{
    returnTo?: string | string[];
    appeal?: string;
    conversationId?: string;
    messageId?: string;
    finishReason?: string;
  }>();
  const conversationId = typeof params.conversationId === 'string' ? params.conversationId : null;
  const appeal = useMemo<RefusedAnswer | null>(
    () =>
      params.appeal === 'safety_refusal' && typeof params.messageId === 'string'
        ? {
            messageId: params.messageId,
            ...(conversationId ? { conversationId } : {}),
            ...(typeof params.finishReason === 'string'
              ? { finishReason: params.finishReason }
              : {}),
          }
        : null,
    [conversationId, params.appeal, params.finishReason, params.messageId],
  );
  const ownerId = useFeedbackOwnerId();

  // A picture and a choice belong to one account and one report, so either changing starts the
  // form again. The words are read back from the draft of whoever is signed in.
  return (
    <FeedbackForm
      key={`${ownerId ?? ''}:${appeal?.messageId ?? ''}`}
      ownerId={ownerId}
      returnTo={resolveReturnTo(
        Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo,
      )}
      appeal={appeal}
      openedFromConversationId={conversationId}
    />
  );
}
