import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { AdsConfig } from './config';
import type { AdDecisionReason } from './constants';

export interface AdCapState {
  /** Ads shown to this person in the last 24 hours. */
  adsToday: number;
  /** Ads shown in this conversation. */
  adsInConversation: number;
  /** Answers saved in this conversation since its last ad, or null when it has had none. */
  answersSinceLastAd: number | null;
}

interface CapRow {
  ads_today: number;
  ads_in_conversation: number;
  last_ad_at: string | Date | null;
  answers_since: number;
}

/**
 * Caps are counted from the decision rows themselves, `outcome = 'ad'`: there
 * is no second counter that could drift from what was shown.
 */
export async function readAdCapState(
  db: DatabaseAdapter,
  input: { userId: string; conversationId: string },
): Promise<AdCapState> {
  const [row] = await db.query<CapRow>(
    `with last_ad as (
       select max(created_at) as at
         from public.ad_decisions
        where conversation_id = $2::uuid
          and outcome = 'ad'
     )
     select (select count(*)
               from public.ad_decisions
              where user_id = $1
                and outcome = 'ad'
                and created_at > now() - interval '24 hours')::int as ads_today,
            (select count(*)
               from public.ad_decisions
              where conversation_id = $2::uuid
                and outcome = 'ad')::int as ads_in_conversation,
            (select at from last_ad) as last_ad_at,
            (select count(*)
               from public.ad_turn_facts
              where conversation_id = $2::uuid
                and created_at > (select at from last_ad))::int as answers_since`,
    [input.userId, input.conversationId],
  );
  return {
    adsToday: row?.ads_today ?? 0,
    adsInConversation: row?.ads_in_conversation ?? 0,
    answersSinceLastAd: row?.last_ad_at ? (row.answers_since ?? 0) : null,
  };
}

/** The first cap this state has reached, or null when another ad is allowed. */
export function adCapReached(
  state: AdCapState,
  config: Pick<AdsConfig, 'maxAdsPerDay' | 'maxAdsPerConversation' | 'minAnswersBetweenAds'>,
): Extract<AdDecisionReason, 'cap_per_day' | 'cap_per_conversation' | 'cap_spacing'> | null {
  if (state.adsToday >= config.maxAdsPerDay) return 'cap_per_day';
  if (state.adsInConversation >= config.maxAdsPerConversation) return 'cap_per_conversation';
  if (state.answersSinceLastAd !== null && state.answersSinceLastAd < config.minAnswersBetweenAds) {
    return 'cap_spacing';
  }
  return null;
}
