import 'server-only';

import { isDeepStrictEqual } from 'node:util';

import {
  cardForStorage,
  parseInteractiveCardDelta,
  PLACES_RESULT_NOT_SAVED_TEXT,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  INTERACTIVE_CARDS_METADATA_KEY,
  ITINERARY_TOOL_NAME,
  PLACES_SEARCH_TOOL_NAME,
} from '@agiworkforce/types';
import type { AgentEventEnvelope } from '@agiworkforce/types/protocol';
import {
  SHARED_CARD_SUMMARIES_FIELD,
  SHARED_CARDS_FIELD,
  SHARED_PLACES_NOTICE,
} from '../../features/chat/lib/shared-card-fields';
import {
  agentEventForStorage,
  checkpointMessagesForStorage,
  cloudAgentOperationResultForStorage,
  PLACES_CARD_KINDS,
} from '../../lib/places/agent-run-storage';

/**
 * Reduces rows written before a store kept only place IDs, with the functions
 * that reduce a new row on its way in. A reduced row reduces to itself, so a
 * second run writes nothing.
 */
export const PLACES_SCRUB_BATCH = 100;

const PLACES_TOOLS = [PLACES_SEARCH_TOOL_NAME, ITINERARY_TOOL_NAME];

type JsonRecord = Record<string, unknown>;

interface StoredRow {
  key: string;
  stored: unknown;
  places_tool: boolean;
}

interface PlacesScrubStore {
  readonly table: string;
  readonly column: string;
  /** Selects key, stored and places_tool. $1 is the last key read, $2 the batch size, $3 names. */
  readonly select: string;
  readonly names: readonly string[];
  readonly firstKey: string;
  reduce(stored: unknown, placesTool: boolean): unknown;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function reduceCards(cards: unknown): unknown {
  if (!Array.isArray(cards)) return cards;
  return cards.flatMap((card) => {
    if (!isRecord(card) || !PLACES_CARD_KINDS.has(String(card['kind']))) return [card];
    const parsed = parseInteractiveCardDelta({ card });
    if (!parsed) return [];
    // A card this version cannot read shows only its text, which names the places.
    return parsed.recognized
      ? [cardForStorage(parsed)]
      : [
          {
            ...card,
            body: {},
            fallback: { ...parsed.fallback, text: PLACES_RESULT_NOT_SAVED_TEXT },
          },
        ];
  });
}

function reduceSharedMessage(message: unknown): unknown {
  if (!isRecord(message)) return message;
  const summaries = message[SHARED_CARD_SUMMARIES_FIELD];
  return {
    ...message,
    ...(SHARED_CARDS_FIELD in message
      ? { [SHARED_CARDS_FIELD]: reduceCards(message[SHARED_CARDS_FIELD]) }
      : {}),
    ...(Array.isArray(summaries)
      ? {
          [SHARED_CARD_SUMMARIES_FIELD]: summaries.map((summary) =>
            isRecord(summary) && PLACES_CARD_KINDS.has(String(summary['kind']))
              ? { ...summary, text: SHARED_PLACES_NOTICE }
              : summary,
          ),
        }
      : {}),
  };
}

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

export const PLACES_SCRUB_STORES = {
  messages: {
    table: 'public.web_messages',
    column: 'metadata',
    names: [],
    firstKey: ZERO_UUID,
    select: `select id::text as key, metadata as stored, false as places_tool
               from public.web_messages
              where id > $1::uuid
                and (metadata @> '{"interactiveCards":[{"kind":"places.v1"}]}'
                     or metadata @> '{"interactiveCards":[{"kind":"itinerary.v1"}]}')
                and cardinality($3::text[]) = 0
              order by id
              limit $2`,
    reduce: (stored) =>
      isRecord(stored)
        ? {
            ...stored,
            [INTERACTIVE_CARDS_METADATA_KEY]: reduceCards(stored[INTERACTIVE_CARDS_METADATA_KEY]),
          }
        : stored,
  },
  shares: {
    table: 'public.shared_sessions',
    column: 'messages',
    names: [...PLACES_CARD_KINDS],
    firstKey: ZERO_UUID,
    select: `select id::text as key, messages as stored, false as places_tool
               from public.shared_sessions
              where id > $1::uuid
                and exists (select 1 from unnest($3::text[]) as kind(name)
                             where strpos(messages::text, kind.name) > 0)
              order by id
              limit $2`,
    reduce: (stored) => (Array.isArray(stored) ? stored.map(reduceSharedMessage) : stored),
  },
  operations: {
    table: 'public.cloud_agent_execution_operations',
    column: 'result',
    names: PLACES_TOOLS,
    firstKey: ZERO_UUID,
    // The operation does not name its tool. The journal does, under the same call id.
    select: `select id::text as key, stored, places_tool
               from (select operation.id, operation.result as stored,
                            exists (select 1
                                      from public.cloud_agent_events event
                                     where event.run_id = operation.run_id
                                       and event.event_type = 'tool-execution-end'
                                       and event.envelope -> 'event' ->> 'name' = any($3::text[])
                                       and 'tool:' || (event.envelope -> 'event' ->> 'toolCallId')
                                           = operation.operation_key) as places_tool
                       from public.cloud_agent_execution_operations operation
                      where operation.id > $1::uuid
                        and operation.operation_kind = 'tool'
                        and operation.result is not null) as operation
              where places_tool
                 or stored -> 'interactiveCard' ->> 'kind' in ('places.v1', 'itinerary.v1')
              order by id
              limit $2`,
    reduce: (stored, placesTool) =>
      isRecord(stored)
        ? cloudAgentOperationResultForStorage(
            stored,
            placesTool ? PLACES_SEARCH_TOOL_NAME : undefined,
          )
        : stored,
  },
  events: {
    table: 'public.cloud_agent_events',
    column: 'envelope',
    names: PLACES_TOOLS,
    firstKey: '0',
    select: `select id::text as key, envelope as stored, true as places_tool
               from public.cloud_agent_events
              where id > $1::bigint
                and event_type = 'tool-execution-end'
                and envelope -> 'event' ->> 'name' = any($3::text[])
              order by id
              limit $2`,
    reduce: (stored) => agentEventForStorage(stored as AgentEventEnvelope),
  },
  checkpoints: {
    table: 'public.cloud_agent_approval_checkpoints',
    column: 'messages',
    names: PLACES_TOOLS,
    firstKey: ZERO_UUID,
    select: `select id::text as key, messages as stored, true as places_tool
               from public.cloud_agent_approval_checkpoints
              where id > $1::uuid
                and exists (select 1 from unnest($3::text[]) as tool(name)
                             where strpos(messages::text, tool.name) > 0)
              order by id
              limit $2`,
    reduce: (stored) => (Array.isArray(stored) ? checkpointMessagesForStorage(stored) : stored),
  },
} as const satisfies Record<string, PlacesScrubStore>;

export type PlacesScrubStoreName = keyof typeof PLACES_SCRUB_STORES;

export interface PlacesScrubOutcome {
  store: PlacesScrubStoreName;
  /** Rows that name a Places tool or card. */
  read: number;
  /** Rows that held more than a place ID, reduced when the run applies. */
  reduced: number;
  /** Rows the product wrote again in between. A second run reads them again. */
  changedMeanwhile: number;
}

async function scrubBatch(
  db: Pick<DatabaseAdapter, 'transaction'>,
  store: PlacesScrubStore,
  after: string,
  batchSize: number,
  apply: boolean,
) {
  return db.transaction(async (tx) => {
    await tx.execute("set local lock_timeout = '5s'");
    // An error instead of a silent answer when row security would hide other people's rows.
    await tx.execute('set local row_security = off');
    const rows = await tx.query<StoredRow>(store.select, [after, batchSize, store.names]);
    let reduced = 0;
    let changedMeanwhile = 0;
    for (const row of rows) {
      const next = store.reduce(row.stored, row.places_tool);
      if (isDeepStrictEqual(JSON.parse(JSON.stringify(next)), row.stored)) continue;
      if (apply) {
        const written = await tx.execute(
          `update ${store.table} set ${store.column} = $2::jsonb
            where id::text = $1 and ${store.column} = $3::jsonb`,
          [row.key, JSON.stringify(next), JSON.stringify(row.stored)],
        );
        if (written === 0) {
          changedMeanwhile += 1;
          continue;
        }
      }
      reduced += 1;
    }
    return { rows: rows.length, last: rows.at(-1)?.key ?? after, reduced, changedMeanwhile };
  });
}

export async function scrubPlacesContent(
  db: Pick<DatabaseAdapter, 'transaction' | 'execute'>,
  input: {
    apply: boolean;
    operator?: string;
    stores?: readonly PlacesScrubStoreName[];
    batchSize?: number;
  },
): Promise<PlacesScrubOutcome[]> {
  if (input.apply && !input.operator?.trim()) {
    throw new Error('Name who runs this: a rewrite of saved chats is recorded with its operator.');
  }
  const names = input.stores ?? (Object.keys(PLACES_SCRUB_STORES) as PlacesScrubStoreName[]);
  const batchSize = input.batchSize ?? PLACES_SCRUB_BATCH;
  const outcomes: PlacesScrubOutcome[] = [];
  for (const name of names) {
    const store: PlacesScrubStore = PLACES_SCRUB_STORES[name];
    const outcome: PlacesScrubOutcome = { store: name, read: 0, reduced: 0, changedMeanwhile: 0 };
    let after = store.firstKey;
    for (;;) {
      const batch = await scrubBatch(db, store, after, batchSize, input.apply);
      outcome.read += batch.rows;
      outcome.reduced += batch.reduced;
      outcome.changedMeanwhile += batch.changedMeanwhile;
      after = batch.last;
      if (batch.rows < batchSize) break;
    }
    outcomes.push(outcome);
  }
  if (input.apply) {
    await db.execute(
      `insert into public.security_audit_logs (user_id, event_type, severity, endpoint, details)
       values (null, 'retention_purge', 'warning', null, $1::jsonb)`,
      [
        JSON.stringify({
          source: 'apps/web/scripts/scrub-places-content.mjs',
          operator: input.operator,
          replacedBy: PLACES_RESULT_NOT_SAVED_TEXT,
          outcomes,
        }),
      ],
    );
  }
  return outcomes;
}
