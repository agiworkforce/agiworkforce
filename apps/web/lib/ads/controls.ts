import 'server-only';

import {
  AD_HISTORY_MAX_ITEMS,
  AdControlsResponseSchema,
  AdTopicSchema,
  type AdControlsResponse,
  type AdTopic,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { isMissingRelation } from './missing-relation';
import { readAdPreferences } from './preferences';
import { matchSignalsFor } from './signals';

interface HistoryRow {
  decision_id: string;
  shown_at: string | Date;
  ad_id: string;
  advertiser: string;
  title: string;
  topic: string;
  provider: string;
}

interface HiddenRow {
  ad_id: string;
  advertiser: string;
  title: string;
}

/**
 * What the person sees on the Ads controls page: the last 30 days of ads shown
 * with the reason, the ads they hid and the topics they turned off.
 *
 * Every row is shown from the advertiser and title copied into `ad_decisions`
 * when the ad was decided, so pausing or withdrawing a creative never removes
 * something the person was shown.
 */
export async function readAdControls(
  db: DatabaseAdapter,
  userId: string,
): Promise<AdControlsResponse> {
  // The history reads the snapshot taken when each ad was decided, never the
  // catalogue, so an ad the person was shown stays listed after it is paused.
  const history = await db.query<HistoryRow>(
    `select decision.id as decision_id,
            decision.created_at as shown_at,
            decision.ad_id,
            decision.ad_advertiser as advertiser,
            decision.ad_title as title,
            decision.topic,
            decision.provider
       from public.ad_decisions decision
      where decision.user_id = $1
        and decision.outcome = 'ad'
        and decision.topic is not null
      order by decision.created_at desc
      limit ${AD_HISTORY_MAX_ITEMS}`,
    [userId],
  );
  const preferences = await readAdPreferences(db, userId);
  // A hidden ad is named from the newest snapshot of it, for the same reason.
  const hidden = await db.query<HiddenRow>(
    `select distinct on (decision.ad_id)
            decision.ad_id,
            decision.ad_advertiser as advertiser,
            decision.ad_title as title
       from public.ad_preferences preference
      cross join unnest(preference.hidden_ad_ids) as hidden(ad_id)
       join public.ad_decisions decision
         on decision.ad_id = hidden.ad_id
        and decision.user_id = preference.user_id
        and decision.outcome = 'ad'
      where preference.user_id = $1
      order by decision.ad_id, decision.created_at desc
      limit ${AD_HISTORY_MAX_ITEMS}`,
    [userId],
  );

  return AdControlsResponseSchema.parse({
    history: history.flatMap((row) => {
      const topic = AdTopicSchema.safeParse(row.topic);
      if (!topic.success) return [];
      return [
        {
          decisionId: row.decision_id,
          shownAt: new Date(row.shown_at).toISOString(),
          ad: { id: row.ad_id, advertiser: row.advertiser, title: row.title },
          why: { topic: topic.data, signals: matchSignalsFor(row.provider) },
        },
      ];
    }),
    hiddenAds: hidden.map((row) => ({
      id: row.ad_id,
      advertiser: row.advertiser,
      title: row.title,
    })),
    hiddenTopics: [...preferences.hiddenTopics] satisfies AdTopic[],
  });
}

const PER_USER_TABLES = ['ad_turn_facts', 'ad_decisions', 'ad_events', 'ad_preferences'] as const;

/**
 * Whether the person still holds any row in the four per-user ads tables. A table that is not
 * there yet (the code shipped before migration 0469) holds nothing, so the answer is no; any other
 * error is the caller's.
 */
export async function hasAdsData(db: DatabaseAdapter, userId: string): Promise<boolean> {
  try {
    const [row] = await db.query<{ present: boolean }>(
      `select (
           exists (select 1 from public.ad_turn_facts where user_id = $1)
           or exists (select 1 from public.ad_decisions where user_id = $1)
           or exists (select 1 from public.ad_events where user_id = $1)
           or exists (select 1 from public.ad_preferences where user_id = $1)
         ) as present`,
      [userId],
    );
    return row?.present === true;
  } catch (error) {
    if (PER_USER_TABLES.some((table) => isMissingRelation(error, table))) return false;
    throw error;
  }
}

/**
 * "Delete ads data": the person's rows in all four per-user tables at once, in
 * one statement so none is left behind by a failure between them.
 */
export async function deleteAdsData(db: DatabaseAdapter, userId: string): Promise<number> {
  const [row] = await db.query<{ deleted: number }>(
    `with events as (
       delete from public.ad_events where user_id = $1 returning 1
     ), decisions as (
       delete from public.ad_decisions where user_id = $1 returning 1
     ), facts as (
       delete from public.ad_turn_facts where user_id = $1 returning 1
     ), preferences as (
       delete from public.ad_preferences where user_id = $1 returning 1
     )
     select ((select count(*) from events)
           + (select count(*) from decisions)
           + (select count(*) from facts)
           + (select count(*) from preferences))::int as deleted`,
    [userId],
  );
  return row?.deleted ?? 0;
}
