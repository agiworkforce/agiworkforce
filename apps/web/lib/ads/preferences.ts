import 'server-only';

import { AdTopicSchema, type AdTopic } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

export interface AdPreferences {
  hiddenAdIds: readonly string[];
  hiddenTopics: readonly AdTopic[];
}

interface PreferencesRow {
  hidden_ad_ids: string[] | null;
  hidden_topics: string[] | null;
}

/** The most hidden ads one person keeps, which the table's own check also enforces. */
export const AD_HIDDEN_ADS_MAX = 500;

export async function readAdPreferences(
  db: DatabaseAdapter,
  userId: string,
): Promise<AdPreferences> {
  const [row] = await db.query<PreferencesRow>(
    `select hidden_ad_ids, hidden_topics
       from public.ad_preferences
      where user_id = $1`,
    [userId],
  );
  return {
    hiddenAdIds: row?.hidden_ad_ids ?? [],
    hiddenTopics: (row?.hidden_topics ?? []).flatMap((topic) => {
      const parsed = AdTopicSchema.safeParse(topic);
      return parsed.success ? [parsed.data] : [];
    }),
  };
}

export type AdPreferenceChange =
  | { action: 'unhide_ad'; adId: string }
  | { action: 'hide_topic'; topic: AdTopic }
  | { action: 'show_topic'; topic: AdTopic };

export async function updateAdPreferences(
  db: DatabaseAdapter,
  userId: string,
  change: AdPreferenceChange,
): Promise<void> {
  switch (change.action) {
    case 'unhide_ad':
      await db.query(
        `update public.ad_preferences
            set hidden_ad_ids = array_remove(hidden_ad_ids, $2::text)
          where user_id = $1`,
        [userId, change.adId],
      );
      return;
    case 'show_topic':
      await db.query(
        `update public.ad_preferences
            set hidden_topics = array_remove(hidden_topics, $2::text)
          where user_id = $1`,
        [userId, change.topic],
      );
      return;
    case 'hide_topic':
      await db.query(
        `insert into public.ad_preferences (user_id, hidden_topics)
         values ($1, array[$2::text])
         on conflict (user_id) do update
           set hidden_topics = (
             select coalesce(array_agg(distinct entry), '{}'::text[])
               from unnest(array_append(ad_preferences.hidden_topics, $2::text)) as entry
           )`,
        [userId, change.topic],
      );
      return;
  }
}
