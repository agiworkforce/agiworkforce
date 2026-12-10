import 'server-only';

import { createHash } from 'node:crypto';

import type { ManagedCloudConversationContinuedFrom } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isContextWindowFullCode } from '@agiworkforce/types';

import type { TrimmableMessage } from './context-window';

// Every statement that names a 0464 column asks this first, so a build that
// reaches a database without the migration reads, syncs and serves turns
// exactly as before (spec plan-context-window R4).

const READY_ANSWER_TTL_MS = 5 * 60_000;
const ABSENT_ANSWER_TTL_MS = 60_000;

const CONTINUATION_SCHEMA_PROBE_SQL = `select count(*)::int as present
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'web_conversations'
   and column_name in (
     'continued_from_conversation_id',
     'continuation_summary',
     'continuation_summary_untrusted'
   )`;

let cachedAnswer: { ready: boolean; expiresAt: number } | null = null;

/** Export and erasure ask uncached: a cached "absent" just before 0464 was applied would skip rows that exist. */
export async function conversationContinuationSchemaReady(
  db: Pick<DatabaseAdapter, 'query'>,
  options: { cached?: boolean } = {},
): Promise<boolean> {
  const now = Date.now();
  if (options.cached && cachedAnswer !== null && cachedAnswer.expiresAt > now) {
    return cachedAnswer.ready;
  }
  const [row] = await db.query<{ present: number | string | null }>(CONTINUATION_SCHEMA_PROBE_SQL);
  const ready = Number(row?.present ?? 0) === 3;
  if (options.cached) {
    cachedAnswer = {
      ready,
      expiresAt: now + (ready ? READY_ANSWER_TTL_MS : ABSENT_ANSWER_TTL_MS),
    };
  }
  return ready;
}

export function resetConversationContinuationSchemaProbeForTests(): void {
  cachedAnswer = null;
}

interface ContinuationLinkRow {
  id: string;
  visible_id: string | null;
  visible_title: string | null;
}

/**
 * A chat is a continuation while it keeps its link or its summary. The link is
 * set null when the original is purged (`on delete set null`), but the summary
 * stays and still goes to the model on every turn.
 */
const CONTINUES_SQL = `(c.continued_from_conversation_id is not null or nullif(btrim(c.continuation_summary), '') is not null)`;

/**
 * `continued_from` for each conversation that has one, resolved live in one
 * owner-scoped statement: an original that is deleted, or that this reader
 * cannot see, comes back with both fields null, never with a snapshot. A
 * continuation whose original was purged keeps its summary but not its link,
 * and still counts, so the summary the model reads stays readable under its
 * header. A conversation that continues nothing, or is itself deleted (a sync
 * tombstone needs no link), is absent from the map.
 */
export async function resolveContinuedFrom(
  db: Pick<DatabaseAdapter, 'query'>,
  input: { userId: string; conversationIds: readonly string[] },
): Promise<Map<string, ManagedCloudConversationContinuedFrom>> {
  const links = new Map<string, ManagedCloudConversationContinuedFrom>();
  if (input.conversationIds.length === 0) return links;
  const rows = await db.query<ContinuationLinkRow>(
    `select c.id,
            o.id as visible_id,
            o.title as visible_title
       from web_conversations c
       left join web_conversations o
         on o.id = c.continued_from_conversation_id
        and o.user_id = $2
        and o.organization_id is not distinct from c.organization_id
        and o.deleted_at is null
      where c.id = any($1::uuid[])
        and c.user_id = $2
        and c.deleted_at is null
        and ${CONTINUES_SQL}`,
    [[...input.conversationIds], input.userId],
  );
  for (const row of rows) {
    links.set(row.id, {
      conversation_id: row.visible_id ?? null,
      title: row.visible_id ? (row.visible_title ?? null) : null,
    });
  }
  return links;
}

export interface ConversationContinuationFields {
  continued_from: ManagedCloudConversationContinuedFrom | null;
  continuation_summary: string | null;
}

/** The single-conversation read's continuation fields, in one owner-scoped statement. */
export async function readConversationContinuation(
  db: Pick<DatabaseAdapter, 'query'>,
  input: { conversationId: string; userId: string; organizationId: string | null },
): Promise<ConversationContinuationFields> {
  const [row] = await db.query<{
    continuation_summary: string | null;
    continued: boolean | null;
    visible_id: string | null;
    visible_title: string | null;
  }>(
    `select c.continuation_summary,
            ${CONTINUES_SQL} as continued,
            o.id as visible_id,
            o.title as visible_title
       from web_conversations c
       left join web_conversations o
         on o.id = c.continued_from_conversation_id
        and o.user_id = $2
        and o.organization_id is not distinct from $3
        and o.deleted_at is null
      where c.id = $1
        and c.user_id = $2
        and c.deleted_at is null
      limit 1`,
    [input.conversationId, input.userId, input.organizationId],
  );
  return {
    continued_from: row?.continued
      ? {
          conversation_id: row.visible_id ?? null,
          title: row.visible_id ? (row.visible_title ?? null) : null,
        }
      : null,
    continuation_summary: row?.continuation_summary ?? null,
  };
}

export interface ContinuationSummary {
  summary: string;
  untrusted: boolean;
}

/** Rows a continuation summary may read: the newest first, enough for the summariser's source bound. */
export const CONTINUATION_SOURCE_MESSAGE_LIMIT = 400;

export interface StoredPathMessage {
  id: string;
  parent_id: string | null;
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** `metadata.errorCode` of a stored failed reply, when it has one. */
  error_code?: string | null;
}

/**
 * Drops each turn the plan refused as full: the error reply a client stores
 * for it and the user message right before it on the path, which is its parent.
 * Neither reached a model, so a summary of them would report as said what
 * never was, and the newest one already travels as the new chat's draft.
 */
function withoutRefusedTurns(path: readonly StoredPathMessage[]): StoredPathMessage[] {
  const dropped = new Set<number>();
  path.forEach((row, index) => {
    if (row.role !== 'assistant' || !isContextWindowFullCode(row.error_code)) return;
    dropped.add(index);
    if (path[index - 1]?.role === 'user') dropped.add(index - 1);
  });
  return dropped.size === 0 ? [...path] : path.filter((_, index) => !dropped.has(index));
}

/**
 * The active path of a stored conversation, oldest first: walked up from the
 * active leaf (else the newest row) by parent ids when the conversation is
 * threaded, chronological when no row names a parent. Stored system rows are
 * replayed to clients as assistant turns, so they are summarised as such.
 * Turns refused as full are left out.
 */
export function activePathMessages(
  newestFirst: readonly StoredPathMessage[],
  activeLeafMessageId: string | null,
): TrimmableMessage[] {
  const threaded = newestFirst.some((row) => row.parent_id !== null);
  let path: StoredPathMessage[];
  if (threaded) {
    const byId = new Map(newestFirst.map((row) => [row.id, row]));
    path = [];
    const seen = new Set<string>();
    let cursor =
      (activeLeafMessageId ? byId.get(activeLeafMessageId) : undefined) ?? newestFirst[0];
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      path.push(cursor);
      cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
    }
    path.reverse();
  } else {
    path = [...newestFirst].reverse();
  }
  return withoutRefusedTurns(path)
    .filter((row) => row.content.trim().length > 0)
    .map((row) => ({
      role: row.role === 'user' ? ('user' as const) : ('assistant' as const),
      content: row.content,
    }));
}

/** What the source held when it was summarised: a resend with the same id over other content is a conflict. */
export function continuationSourceDigest(
  sourceConversationId: string,
  path: readonly StoredPathMessage[],
): string {
  const hash = createHash('sha256').update(`${sourceConversationId}\n`);
  for (const row of path) hash.update(`${row.id}\n`);
  return hash.digest('hex');
}
