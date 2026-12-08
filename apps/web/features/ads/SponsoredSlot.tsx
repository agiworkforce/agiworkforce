'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ADS_CONTROLS_PAGE_PATH } from '@agiworkforce/cloud-contracts';
import {
  SponsoredCard,
  sponsoredAskDraft,
  type SponsoredReportReason,
} from '@agiworkforce/unified-chat';

import { buildNewChatHref } from '@/features/chat/lib/new-chat-entry';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useBillingStore } from '@shared/stores/web-auth-store';

import { useAdsStore, type AdSlotEntry } from './ads-store';
import {
  AD_CLIENT_BUDGET_MS,
  requestAdDecision,
  sendAdEvent,
  updateAdControls,
} from './ads-client';
import { useVisibleImpression } from './use-visible-impression';

/** The slot reads only what it needs of a message, so it assumes no message shape beyond this. */
export interface SponsoredSlotMessage {
  id: string;
  role: string;
  isStreaming?: boolean;
  error?: boolean;
  sessionId?: string;
  metadata?: unknown;
}

export interface SponsoredSlotProps {
  message: SponsoredSlotMessage;
  /** The assistant answer shown last in the thread. Only that answer may carry a card. */
  isLatestTurn: boolean;
}

const ADS_CONTROLS_HREF: typeof ADS_CONTROLS_PAGE_PATH = '/settings/ads';

function hasErrorCode(metadata: unknown): boolean {
  return (
    typeof metadata === 'object' &&
    metadata !== null &&
    typeof (metadata as { errorCode?: unknown }).errorCode === 'string'
  );
}

/**
 * One sponsored card under a freshly finished answer, when the server says so
 * and not otherwise. This outer component holds the switch and nothing else:
 * unless `ads.serving` is exactly `true` it returns before any other hook, so
 * with the switch absent no effect runs and no request is made. When the answer
 * stops being the last one shown (the next send), the inner slot unmounts: its
 * request is aborted and its card is gone.
 */
export function SponsoredSlot({ message, isLatestTurn }: SponsoredSlotProps) {
  const adsServing = useBillingStore((state) => state.featureFlags?.['ads.serving'] === true);
  if (!adsServing || message.role !== 'assistant' || !isLatestTurn) return null;
  return <LatestSlot message={message} />;
}

/** Mounted only while its answer is the last one shown, so older answers read no store at all. */
function LatestSlot({ message }: { message: SponsoredSlotMessage }) {
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const conversationId = message.sessionId ?? activeConversationId;
  // A conversation the store does not know is treated as temporary: unsure means no ad.
  const temporary = useChatStore((state) => {
    const conversation = state.conversations.find((entry) => entry.id === conversationId);
    return conversation === undefined || conversation.isTemporary === true;
  });
  const entry = useAdsStore((state) => state.byMessage[message.id]);

  // Only a message this slot watched stream, then finish, may ask: a message
  // loaded from history was never seen streaming.
  const [watchedStreaming, setWatchedStreaming] = useState(false);
  useEffect(() => {
    if (message.isStreaming) setWatchedStreaming(true);
  }, [message.isStreaming]);

  const mayAsk =
    watchedStreaming &&
    message.isStreaming !== true &&
    !temporary &&
    message.error !== true &&
    !hasErrorCode(message.metadata) &&
    conversationId !== null;
  const messageId = message.id;

  useEffect(() => {
    if (!mayAsk || conversationId === null) return;
    const store = useAdsStore.getState();
    if (!store.begin(messageId)) return;

    const controller = new AbortController();
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      controller.abort();
      useAdsStore.getState().settle(messageId, null);
    }, AD_CLIENT_BUDGET_MS);

    void requestAdDecision({ conversationId, messageId }, controller.signal).then((decision) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      useAdsStore.getState().settle(messageId, decision);
    });

    // Unmount, or the next send: stop waiting and leave no trace.
    return () => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      controller.abort();
      useAdsStore.getState().release(messageId);
    };
  }, [mayAsk, conversationId, messageId]);

  if (entry?.status !== 'ad') return null;
  return <SponsoredAd messageId={messageId} entry={entry} />;
}

function SponsoredAd({
  messageId,
  entry,
}: {
  messageId: string;
  entry: Extract<AdSlotEntry, { status: 'ad' }>;
}) {
  const router = useRouter();
  const cardRef = useRef<HTMLElement | null>(null);
  const setView = useAdsStore((state) => state.setView);
  const markImpression = useAdsStore((state) => state.markImpression);
  const { decisionId, ad, view, impressionSent } = entry;

  const recordImpression = useCallback(() => {
    markImpression(messageId);
    void sendAdEvent({ decisionId, type: 'impression' });
  }, [markImpression, messageId, decisionId]);
  useVisibleImpression(cardRef, view === 'default' && !impressionSent, recordImpression);

  return (
    <SponsoredCard
      ref={cardRef}
      ad={ad}
      view={view}
      topic={entry.topic}
      className="mt-3"
      onCta={() => void sendAdEvent({ decisionId, type: 'click' })}
      onHide={() => {
        setView(messageId, 'hidden');
        void sendAdEvent({ decisionId, type: 'hide' });
      }}
      onUndoHide={() => {
        setView(messageId, 'default');
        void updateAdControls({ action: 'unhide_ad', adId: ad.id }).catch(() => undefined);
      }}
      onOpenReport={() => setView(messageId, 'report')}
      onReport={(reason: SponsoredReportReason) => {
        setView(messageId, 'reported');
        void sendAdEvent({ decisionId, type: 'report', reason });
      }}
      onOpenWhy={() => setView(messageId, 'why')}
      onCloseView={() => setView(messageId, 'default')}
      onAsk={() => router.push(buildNewChatHref({ draft: sponsoredAskDraft(ad) }))}
      onOpenControls={() => router.push(ADS_CONTROLS_HREF)}
    />
  );
}
