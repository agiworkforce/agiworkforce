import 'server-only';

import type { AdEventRequest } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { AD_HIDDEN_ADS_MAX } from './preferences';

export type AdEventOutcome = 'recorded' | 'duplicate' | 'unknown_decision';

interface EventRow {
  decisions: number;
  recorded: number;
}

/**
 * First-party only: this writes `ad_events` and the person's own hidden-ad
 * list, and nothing else. It never reaches product analytics, the browser
 * analytics client or any third party.
 *
 * One statement, so a hide is either recorded with its preference or not at
 * all. `(decision_id, type)` is unique, so a retried request records nothing
 * twice. A decision the person does not own, or that served no ad, is
 * unknown: row security hides it and the filter repeats that.
 */
export async function recordAdEvent(
  db: DatabaseAdapter,
  userId: string,
  event: AdEventRequest,
): Promise<AdEventOutcome> {
  const [row] = await db.query<EventRow>(
    `with decision as (
       select id, ad_id
         from public.ad_decisions
        where id = $1::uuid
          and user_id = $2
          and outcome = 'ad'
     ), recorded as (
       insert into public.ad_events (user_id, decision_id, type, report_reason)
       select $2, decision.id, $3::text, $4::text
         from decision
       on conflict (decision_id, type) do nothing
       returning id
     ), hidden as (
       insert into public.ad_preferences (user_id, hidden_ad_ids)
       select $2, array[decision.ad_id]
         from decision
        where $3::text = 'hide'
          and decision.ad_id is not null
       on conflict (user_id) do update
         set hidden_ad_ids = (
           select coalesce(array_agg(kept.id order by kept.ord), '{}'::text[])
             from (
               select entry.id, entry.ord
                 from unnest(
                        array_append(
                          array_remove(ad_preferences.hidden_ad_ids, excluded.hidden_ad_ids[1]),
                          excluded.hidden_ad_ids[1]
                        )
                      ) with ordinality as entry(id, ord)
                order by entry.ord desc
                limit ${AD_HIDDEN_ADS_MAX}
             ) kept
         )
       returning 1
     )
     select (select count(*) from decision)::int as decisions,
            (select count(*) from recorded)::int as recorded,
            (select count(*) from hidden)::int as hidden`,
    [event.decisionId, userId, event.type, event.type === 'report' ? (event.reason ?? null) : null],
  );
  if (!row || row.decisions === 0) return 'unknown_decision';
  return row.recorded === 0 ? 'duplicate' : 'recorded';
}
