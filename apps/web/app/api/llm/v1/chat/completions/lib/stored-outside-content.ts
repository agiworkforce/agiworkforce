import {
  OUTSIDE_CONTENT_METADATA_KEY,
  TOOL_INVOCATIONS_METADATA_KEY,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { replayedToolResultMayHoldOutsideContent } from './tool-metadata';

/**
 * What the conversation's saved replies record about outside content: whether
 * the server marked a turn it saved as holding it, whether any reply kept the
 * web pages it drew on (its own sources, or the evidence keys the server
 * stamps on a turn it saves), and the names of every tool a reply called or a
 * run reported as a step. The server's own keys survive a client save. Read from storage, not from the history the
 * request carries, so a turn after web work is held behind the injection gate
 * even when its history arrives without the calls or the fenced pages that
 * would otherwise show it. Every branch counts, which over-marks rather than
 * misses.
 */
export const STORED_OUTSIDE_CONTENT_SQL = `select
    coalesce(bool_or(
      m.metadata -> '${OUTSIDE_CONTENT_METADATA_KEY}' = 'true'::jsonb
      or coalesce(m.metadata -> 'searchResults', 'null'::jsonb)
        not in ('null'::jsonb, '[]'::jsonb, '{}'::jsonb)
      or coalesce(m.metadata -> '${TOOL_INVOCATIONS_METADATA_KEY}' -> 'evidenced', '[]'::jsonb)
        ?| array['searchResults', 'citations', 'research']
    ), false) as sourced,
    coalesce(
      array_agg(distinct step.name) filter (where step.name is not null),
      '{}'::text[]
    ) as tool_names
  from web_messages m
  left join lateral (
    select entry ->> 'name' as name
      from jsonb_array_elements(
        case when jsonb_typeof(m.metadata -> 'tools') = 'array'
          then m.metadata -> 'tools' else '[]'::jsonb end
      ) as entry
    union all
    select entry ->> 'name'
      from jsonb_array_elements(
        case when jsonb_typeof(m.metadata -> 'agentActivity' -> 'entries') = 'array'
          then m.metadata -> 'agentActivity' -> 'entries' else '[]'::jsonb end
      ) as entry
     where entry ->> 'kind' = 'tool'
  ) as step on true
 where m.conversation_id = $1
   and m.role = 'assistant'
   and m.deleted_at is null`;

interface StoredOutsideContentRow {
  sourced: boolean | null;
  tool_names: string[] | null;
}

export async function conversationHoldsOutsideContent(
  db: Pick<DatabaseAdapter, 'query'>,
  conversationId: string,
): Promise<boolean> {
  const [row] = await db.query<StoredOutsideContentRow>(STORED_OUTSIDE_CONTENT_SQL, [
    conversationId,
  ]);
  if (row?.sourced === true) return true;
  return (row?.tool_names ?? []).some(
    (name) => typeof name === 'string' && replayedToolResultMayHoldOutsideContent(name),
  );
}
