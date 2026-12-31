import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { AdsConfig } from './config';
import { AD_CLASSIFIER_CALL_REASONS, type AdDecisionReason } from './constants';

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
        where user_id = $1
          and conversation_id = $2::uuid
          and outcome = 'ad'
     )
     select (select count(*)
               from public.ad_decisions
              where user_id = $1
                and outcome = 'ad'
                and created_at > now() - interval '24 hours')::int as ads_today,
            (select count(*)
               from public.ad_decisions
              where user_id = $1
                and conversation_id = $2::uuid
                and outcome = 'ad')::int as ads_in_conversation,
            (select at from last_ad) as last_ad_at,
            (select count(*)
               from public.ad_turn_facts
              where user_id = $1
                and conversation_id = $2::uuid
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

export interface ClassifierCallState {
  /** Topic checks this person caused in the last 24 hours, the one being claimed included. */
  byPerson: number;
  /** Topic checks started anywhere in the last 24 hours, the one being claimed included. */
  onPlatform: number;
}

/**
 * How many topic checks were started in the last 24 hours, counted from the decision rows alone: a
 * row exists from the moment an answer is claimed for its check, so a check that died half way still
 * counts. The person's count runs on their own handle; the platform count reads a function that
 * returns one number and no row, because row security hides everyone else's decisions; it runs as the
 * table's owner, which bypasses row security like every other cross-account job here. Either read
 * failing, or the platform count coming back below the person's own, is the caller's to treat as the
 * cap reached.
 */
export async function readClassifierCallState(
  db: DatabaseAdapter,
  userId: string,
): Promise<ClassifierCallState> {
  const [own] = await db.query<{ calls: number | string }>(
    `select count(*)::int as calls
       from public.ad_decisions
      where user_id = $1
        and created_at > now() - interval '24 hours'
        and reason = any($2::text[])`,
    [userId, [...AD_CLASSIFIER_CALL_REASONS]],
  );
  const [platform] = await db.query<{ calls: number | string }>(
    'select public.ads_classifier_calls_last_day() as calls',
  );
  const byPerson = Number(own?.calls);
  const onPlatform = Number(platform?.calls);
  if (!Number.isFinite(byPerson) || !Number.isFinite(onPlatform)) {
    throw new Error('ads classifier call counts unreadable');
  }
  // The platform count includes the person's own rows. A smaller one means the function cannot see
  // the table (a connection that row security still applies to), so it is not a count at all, and
  // the daily limit must not fail open on it.
  if (onPlatform < byPerson) throw new Error('ads classifier platform count cannot see the rows');
  return { byPerson, onPlatform };
}

/** The first daily limit on topic checks this state has passed, or null while both hold. */
export function classifierCapReached(
  state: ClassifierCallState,
  config: Pick<AdsConfig, 'maxClassifierCallsPerUserPerDay' | 'maxClassifierCallsPerDay'>,
): Extract<AdDecisionReason, 'cap_classifier_user' | 'cap_classifier_global'> | null {
  if (state.byPerson > config.maxClassifierCallsPerUserPerDay) return 'cap_classifier_user';
  if (state.onPlatform > config.maxClassifierCallsPerDay) return 'cap_classifier_global';
  return null;
}
