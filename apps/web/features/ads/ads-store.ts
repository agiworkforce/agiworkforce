'use client';

import type { AdDecisionResponse } from '@agiworkforce/cloud-contracts';
import type { SponsoredCardView } from '@agiworkforce/unified-chat';
import { create } from 'zustand';

type AdDecision = Extract<AdDecisionResponse, { outcome: 'ad' }>;

/**
 * One message's ad slot. `asking` is an open request, `none` is a settled
 * answer with nothing to show (a failure, a timeout and "no ad" all land here
 * and are never retried), and `ad` is a card.
 */
export type AdSlotEntry =
  | { status: 'asking' }
  | { status: 'none' }
  | {
      status: 'ad';
      decisionId: string;
      ad: AdDecision['ad'];
      topic: AdDecision['why']['topic'];
      view: SponsoredCardView;
      impressionSent: boolean;
    };

interface AdsState {
  byMessage: Readonly<Record<string, AdSlotEntry>>;
  /** Claims the message's one decision. False when it was already asked for. */
  begin: (messageId: string) => boolean;
  settle: (messageId: string, decision: AdDecisionResponse | null) => void;
  /** An abandoned request leaves no trace, so a later finished turn is not blocked by it. */
  release: (messageId: string) => void;
  setView: (messageId: string, view: SponsoredCardView) => void;
  markImpression: (messageId: string) => void;
}

function withAd(
  entries: AdsState['byMessage'],
  messageId: string,
  change: (entry: Extract<AdSlotEntry, { status: 'ad' }>) => AdSlotEntry,
): AdsState['byMessage'] {
  const entry = entries[messageId];
  if (entry?.status !== 'ad') return entries;
  return { ...entries, [messageId]: change(entry) };
}

/**
 * Ad state lives only here: no `persist`, nothing in web storage, cookies,
 * message metadata or the chat store (README section 3). A reload forgets it.
 */
export const useAdsStore = create<AdsState>()((set, get) => ({
  byMessage: {},
  begin: (messageId) => {
    if (get().byMessage[messageId] !== undefined) return false;
    set((state) => ({ byMessage: { ...state.byMessage, [messageId]: { status: 'asking' } } }));
    return true;
  },
  settle: (messageId, decision) =>
    set((state) => {
      if (state.byMessage[messageId]?.status !== 'asking') return state;
      const entry: AdSlotEntry =
        decision?.outcome === 'ad'
          ? {
              status: 'ad',
              decisionId: decision.decisionId,
              ad: decision.ad,
              topic: decision.why.topic,
              view: 'default',
              impressionSent: false,
            }
          : { status: 'none' };
      return { byMessage: { ...state.byMessage, [messageId]: entry } };
    }),
  release: (messageId) =>
    set((state) => {
      if (state.byMessage[messageId]?.status !== 'asking') return state;
      const { [messageId]: _released, ...rest } = state.byMessage;
      return { byMessage: rest };
    }),
  setView: (messageId, view) =>
    set((state) => ({
      byMessage: withAd(state.byMessage, messageId, (entry) => ({ ...entry, view })),
    })),
  markImpression: (messageId) =>
    set((state) => ({
      byMessage: withAd(state.byMessage, messageId, (entry) => ({
        ...entry,
        impressionSent: true,
      })),
    })),
}));
