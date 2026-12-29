import 'server-only';

import { isDeepStrictEqual } from 'node:util';

import { GOOGLE_CONNECTOR_IDS, isGoogleApiUrl } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { directoryServerId } from '@/lib/connectors/mcp-directory-targets';
import { clearMcpBackgroundTaskContent } from '@/lib/connectors/mcp-background-tasks';
import {
  mcpAuthorizationContext,
  purgeMcpResponseCachePartitions,
} from '@/lib/connectors/mcp-runtime-cache';
import { logger } from '@/lib/logger';
import { parseQualifiedToolName } from '@/lib/mcp-tool-executor';
import { getNeonDb } from '@/lib/server/neon-db';
import { legalHoldPredicate } from '@/lib/services/legal-hold-gate';

/**
 * Takes back what a Google connector returned once a person disconnects it. Google's Workspace
 * AI Tools Addendum, clause 2(d), forbids keeping data obtained through an access tool after the
 * tool is disconnected (CONNECTOR-GOOGLE-DATA-KEPT-AFTER-DISCONNECT-01).
 *
 * Only what the server returned goes: tool results in chats, run logs, operations and approval
 * checkpoints, app views, background task results and the mail a trigger carried. The person's
 * messages, the answers, and the arguments of a call, which hold a draft the person may have
 * edited, are theirs and stay until they delete the chat. Copies that expire within a day (trimmed
 * results, cached responses) and an unanswered routine approval are left to their own expiry.
 */
export const CONNECTOR_RESULT_REMOVED_TEXT = 'Removed when this connector was disconnected.';

const ROW_BATCH = 50;
const LOG_BATCH = 500;
const ZERO_UUID = '00000000-0000-0000-0000-000000000000';
const INLINE_BUDGET_MS = 5_000;
const SWEEP_BUDGET_MS = 200_000;
const SWEEP_CONNECTIONS = 500;
/** A turn that was running at the disconnect can still save its result. */
const SETTLED_AFTER_MINUTES = 60;

const TRIGGER_SOURCE_OF_CONNECTOR: Readonly<Record<string, string>> = {
  gmail: 'gmail',
  'google-calendar': 'google_calendar',
};

const KEPT_TOOL_KEYS: ReadonlySet<string> = new Set([
  'id',
  'name',
  'status',
  'durationMs',
  'args',
  'parameters',
  'rawArgs',
  'parallelGroup',
  'connectorId',
  'requiresApproval',
  'approved',
  'toolCallId',
  'approvalReview',
  'approvalRequest',
  'statusPhrase',
]);
const REMOVED_ACTIVITY_KEYS: ReadonlySet<string> = new Set([
  'output',
  'error',
  'sources',
  'files',
  'inputRequest',
]);

type JsonRecord = Record<string, unknown>;
type ResultsDb = Pick<DatabaseAdapter, 'query' | 'execute' | 'transaction'>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function calledOn(serverIds: ReadonlySet<string>, name: unknown): boolean {
  if (typeof name !== 'string') return false;
  const parsed = parseQualifiedToolName(name);
  return parsed !== null && serverIds.has(parsed.serverId);
}

function toolWithoutResult(tool: JsonRecord): JsonRecord {
  const kept = Object.fromEntries(Object.entries(tool).filter(([key]) => KEPT_TOOL_KEYS.has(key)));
  const ran = tool['status'] === 'completed' || tool['status'] === 'failed';
  return ran ? { ...kept, result: CONNECTOR_RESULT_REMOVED_TEXT } : kept;
}

/** A stored message's metadata without what these servers returned. */
export function messageMetadataWithoutResults(
  metadata: JsonRecord,
  serverIds: ReadonlySet<string>,
): JsonRecord {
  const next: JsonRecord = { ...metadata };
  if (Array.isArray(metadata['tools'])) {
    next['tools'] = metadata['tools'].map((tool: unknown) =>
      isRecord(tool) &&
      (calledOn(serverIds, tool['name']) || serverIds.has(String(tool['connectorId'])))
        ? toolWithoutResult(tool)
        : tool,
    );
  }
  const activity = metadata['agentActivity'];
  if (isRecord(activity) && Array.isArray(activity['entries'])) {
    next['agentActivity'] = {
      ...activity,
      entries: activity['entries'].map((entry: unknown) =>
        isRecord(entry) && calledOn(serverIds, entry['name'])
          ? Object.fromEntries(
              Object.entries(entry).filter(([key]) => !REMOVED_ACTIVITY_KEYS.has(key)),
            )
          : entry,
      ),
    };
  }
  return next;
}

/** A checkpoint's transcript without what these servers returned. */
export function checkpointMessagesWithoutResults(
  messages: readonly unknown[],
  serverIds: ReadonlySet<string>,
): unknown[] {
  const callIds = new Set<string>();
  for (const message of messages) {
    if (!isRecord(message) || !Array.isArray(message['tool_calls'])) continue;
    for (const call of message['tool_calls']) {
      if (!isRecord(call) || typeof call['id'] !== 'string') continue;
      const fn = call['function'];
      if (isRecord(fn) && calledOn(serverIds, fn['name'])) callIds.add(call['id']);
    }
  }
  return messages.map((message) => {
    if (!isRecord(message) || message['role'] !== 'tool') return message;
    if (!callIds.has(String(message['tool_call_id']))) return message;
    const { __retainedToolResultReference: _reference, ...kept } = message;
    return { ...kept, content: CONNECTOR_RESULT_REMOVED_TEXT };
  });
}

interface StoredRow {
  id: string;
  stored: unknown;
  held: boolean;
}

interface Progress {
  /** Rows a legal hold keeps, which stay due until it is released. */
  held: number;
  /** False when time ran out or a row was written again in between. */
  complete: boolean;
}

interface Scope {
  db: ResultsDb;
  userId: string;
  serverIds: ReadonlySet<string>;
  toolPrefixes: string[];
  deadlineAt: number;
}

async function rewriteRows(
  scope: Scope,
  select: { sql: string; params: unknown[] },
  update: { sql: string; params: unknown[] },
  reduce: (stored: unknown) => unknown,
): Promise<Progress> {
  const progress: Progress = { held: 0, complete: true };
  let after = ZERO_UUID;
  for (;;) {
    if (Date.now() > scope.deadlineAt) return { ...progress, complete: false };
    const rows = await scope.db.query<StoredRow>(select.sql, [
      scope.userId,
      after,
      ROW_BATCH,
      ...select.params,
    ]);
    const changes = rows.flatMap((row) => {
      const next = reduce(row.stored);
      return isDeepStrictEqual(next, row.stored) ? [] : [{ ...row, next }];
    });
    progress.held += changes.filter((change) => change.held).length;
    const free = changes.filter((change) => !change.held);
    if (free.length > 0) {
      const written = await scope.db.execute(update.sql, [
        scope.userId,
        JSON.stringify(free.map(({ id, stored, next }) => ({ id, stored, next }))),
        ...update.params,
      ]);
      if (written < free.length) progress.complete = false;
    }
    if (rows.length < ROW_BATCH) return progress;
    after = rows.at(-1)!.id;
  }
}

function rewriteMessages(scope: Scope): Promise<Progress> {
  const hold = legalHoldPredicate('message', { alias: 'm', nextParamIndex: 5 });
  const heldNow = legalHoldPredicate('message', { alias: 'm', nextParamIndex: 3 });
  return rewriteRows(
    scope,
    {
      sql: `select m.id::text as id, m.metadata as stored, ${hold.sql} as held
              from public.web_messages m
              join public.web_conversations c on c.id = m.conversation_id
             where c.user_id = $1
               and m.id > $2::uuid
               and (m.metadata ? 'tools' or m.metadata ? 'agentActivity')
               and (c.google_user_data_at is not null
                    or exists (select 1 from unnest($4::text[]) as tool(prefix)
                                where strpos(m.metadata::text, tool.prefix) > 0))
             order by m.id
             limit $3`,
      params: [scope.toolPrefixes, ...hold.params],
    },
    {
      sql: `update public.web_messages m
        set metadata = change.next
       from jsonb_to_recordset($2::jsonb) as change(id uuid, stored jsonb, next jsonb),
            public.web_conversations c
      where m.id = change.id
        and m.metadata = change.stored
        and c.id = m.conversation_id
        and c.user_id = $1
        and not ${heldNow.sql}`,
      params: heldNow.params,
    },
    (stored) =>
      isRecord(stored) ? messageMetadataWithoutResults(stored, scope.serverIds) : stored,
  );
}

function rewriteCheckpoints(scope: Scope): Promise<Progress> {
  const hold = legalHoldPredicate('work_run', { alias: 'r', nextParamIndex: 5 });
  const heldNow = legalHoldPredicate('work_run', { alias: 'r', nextParamIndex: 3 });
  return rewriteRows(
    scope,
    {
      sql: `select k.id::text as id, k.messages as stored, ${hold.sql} as held
              from public.cloud_agent_approval_checkpoints k
              join public.cloud_agent_runs r on r.id = k.run_id
             where k.user_id = $1
               and k.id > $2::uuid
               and exists (select 1 from unnest($4::text[]) as tool(prefix)
                            where strpos(k.messages::text, tool.prefix) > 0)
             order by k.id
             limit $3`,
      params: [scope.toolPrefixes, ...hold.params],
    },
    {
      sql: `update public.cloud_agent_approval_checkpoints k
        set messages = change.next
       from jsonb_to_recordset($2::jsonb) as change(id uuid, stored jsonb, next jsonb),
            public.cloud_agent_runs r
      where k.id = change.id
        and k.user_id = $1
        and k.messages = change.stored
        and r.id = k.run_id
        and not ${heldNow.sql}`,
      params: heldNow.params,
    },
    (stored) =>
      Array.isArray(stored) ? checkpointMessagesWithoutResults(stored, scope.serverIds) : stored,
  );
}

async function clearRunLogs(scope: Scope): Promise<Progress> {
  const hold = legalHoldPredicate('work_run', { alias: 'r', nextParamIndex: 4 });
  const params = [scope.userId, scope.toolPrefixes, CONNECTOR_RESULT_REMOVED_TEXT, ...hold.params];
  // The operation does not name its tool; the journal does, under the same call id. A running
  // attempt is its worker's to write, so the daily pass takes its result.
  const operations = `from public.cloud_agent_execution_operations o
             join public.cloud_agent_runs r on r.id = o.run_id
            where o.user_id = $1
              and r.user_id = $1
              and o.operation_kind = 'tool'
              and o.status <> 'running'
              and o.result is not null
              and o.result ->> 'content' is distinct from $3
              and exists (
                select 1
                  from public.cloud_agent_events e
                 where e.run_id = o.run_id
                   and e.event_type = 'tool-execution-end'
                   and 'tool:' || (e.envelope #>> '{event,toolCallId}') = o.operation_key
                   and exists (select 1 from unnest($2::text[]) as tool(prefix)
                                where starts_with(e.envelope #>> '{event,name}', tool.prefix)))`;
  const events = `from public.cloud_agent_runs r
             join public.cloud_agent_events e on e.run_id = r.id
            where r.user_id = $1
              and e.event_type = 'tool-execution-end'
              and exists (select 1 from unnest($2::text[]) as tool(prefix)
                           where starts_with(e.envelope #>> '{event,name}', tool.prefix))
              and e.envelope #> '{event,output}' is distinct from to_jsonb($3::text)`;
  const clearOperations = () =>
    scope.db.transaction(async (tx) => {
      const rows = await tx.query<{ id: string }>(
        `select step.id
           from public.cloud_agent_execution_operations step
          where step.id in (select o.id ${operations} and not ${hold.sql} limit ${LOG_BATCH})
            and step.status <> 'running'
            for update skip locked`,
        params,
      );
      if (rows.length === 0) return 0;
      return tx.execute(
        `update public.cloud_agent_execution_operations
            set result = jsonb_build_object(
                  'content', $3::text, 'isError', coalesce(result -> 'isError', 'false'))
          where user_id = $1 and id = any($2::uuid[])`,
        [scope.userId, rows.map((row) => row.id), CONNECTOR_RESULT_REMOVED_TEXT],
      );
    });
  const clearEvents = () =>
    scope.db.execute(
      `update public.cloud_agent_events
          set envelope = jsonb_set(envelope, '{event,output}', to_jsonb($3::text))
        where user_id = $1
          and id in (select e.id ${events} and not ${hold.sql} limit ${LOG_BATCH})`,
      params,
    );
  const progress: Progress = { held: 0, complete: true };
  for (const [due, clear] of [
    [operations, clearOperations],
    [events, clearEvents],
  ] as const) {
    do {
      if (Date.now() > scope.deadlineAt) return { ...progress, complete: false };
    } while ((await clear()) === LOG_BATCH);
    const [left] = await scope.db.query<{ held: number; open: number }>(
      `select count(*) filter (where ${hold.sql})::int as held,
              count(*) filter (where not ${hold.sql})::int as open
         ${due}`,
      params,
    );
    progress.held += left?.held ?? 0;
    if ((left?.open ?? 0) > 0) progress.complete = false;
  }
  return progress;
}

async function clearCarriedMail(scope: Scope, connectorId: string): Promise<void> {
  const source = TRIGGER_SOURCE_OF_CONNECTOR[connectorId];
  if (!source) return;
  // A waiting or running job still needs its event; the daily pass finds it finished.
  await scope.db.execute(
    `update public.background_jobs
        set payload = jsonb_set(payload, '{event,data}', '{}'::jsonb)
      where user_id = $1
        and kind = 'event-triggers.fire'
        and status in ('succeeded', 'dead', 'cancelled')
        and payload #>> '{event,source}' = $2
        and payload #> '{event,data}' is distinct from '{}'::jsonb`,
    [scope.userId, source],
  );
}

interface EndedConnection {
  user_id: string;
  connector_id: string;
  account_keys: string[];
  settled: boolean;
}

async function removeResults(
  db: DatabaseAdapter,
  ended: EndedConnection,
  deadlineAt: number,
): Promise<Progress> {
  const { user_id: userId, connector_id: connectorId } = ended;
  const serverIds = new Set([connectorId, directoryServerId(connectorId)]);
  const scope: Scope = {
    db,
    userId,
    serverIds,
    toolPrefixes: [...serverIds].map((id) => `mcp__${id}__`),
    deadlineAt,
  };
  await db.execute(
    `delete from public.mcp_app_payloads where user_id = $1 and connector_id = any($2::text[])`,
    [userId, [...serverIds]],
  );
  for (const id of serverIds) await clearMcpBackgroundTaskContent(db, userId, { connectorId: id });
  await purgeMcpResponseCachePartitions(
    ended.account_keys.map((key) =>
      mcpAuthorizationContext.userOauthConnector(userId, connectorId, key),
    ),
  );
  await clearCarriedMail(scope, connectorId);
  const progress = [
    await rewriteMessages(scope),
    await clearRunLogs(scope),
    await rewriteCheckpoints(scope),
  ];
  return {
    held: progress.reduce((sum, part) => sum + part.held, 0),
    complete: progress.every((part) => part.complete),
  };
}

async function endedGoogleConnections(
  db: DatabaseAdapter,
  only: { userId: string; connectorId: string } | null,
): Promise<EndedConnection[]> {
  const rows = await db.query<EndedConnection & { mcp_urls: (string | null)[] }>(
    `select ended.user_id, ended.connector_id,
            array_agg(ended.account_key) as account_keys,
            array_agg(ended.mcp_url) as mcp_urls,
            max(ended.revoked_at) < now() - make_interval(mins => $1) as settled
       from public.connector_oauth_grants ended
      where ended.revoked_at is not null
        and ended.results_erased_at is null
        and (ended.connector_id = any($2::text[])
             or ended.mcp_url ~* '^https://([^/]+[.])?(googleapis|google|youtube)[.]com[.]?([:/]|$)')
        and ($3::text is null or ended.user_id = $3)
        and ($4::text is null or ended.connector_id = $4)
        and not exists (
          select 1 from public.connector_oauth_grants live
           where live.user_id = ended.user_id
             and live.connector_id = ended.connector_id
             and live.revoked_at is null)
      group by ended.user_id, ended.connector_id
      order by max(ended.revoked_at) desc
      limit $5`,
    [
      SETTLED_AFTER_MINUTES,
      [...GOOGLE_CONNECTOR_IDS],
      only?.userId ?? null,
      only?.connectorId ?? null,
      SWEEP_CONNECTIONS,
    ],
  );
  const known: ReadonlySet<string> = new Set(GOOGLE_CONNECTOR_IDS);
  return rows.filter(
    (row) =>
      known.has(row.connector_id) ||
      row.mcp_urls.some((url) => url !== null && isGoogleApiUrl(url)),
  );
}

export type ConnectorResultsRemoval = 'removed' | 'pending';

/**
 * Removes what a connector returned as part of its disconnect, within a few seconds. Null when it
 * is not a Google connector or another account of it is still connected. `pending` leaves the rest
 * to {@link sweepDisconnectedGoogleResults}; the disconnect itself never fails over it.
 */
export async function removeDisconnectedGoogleResults(
  userId: string,
  connectorId: string,
): Promise<ConnectorResultsRemoval | null> {
  const db = getNeonDb();
  try {
    const [ended] = await endedGoogleConnections(db, { userId, connectorId });
    if (!ended) return null;
    const { held, complete } = await removeResults(db, ended, Date.now() + INLINE_BUDGET_MS);
    return complete && held === 0 ? 'removed' : 'pending';
  } catch (error) {
    logger.error(
      { connectorId, error: error instanceof Error ? error.name : 'unknown' },
      '[connector-results] removal at disconnect failed; the daily pass repeats it',
    );
    return (GOOGLE_CONNECTOR_IDS as readonly string[]).includes(connectorId) ? 'pending' : null;
  }
}

export interface DisconnectedResultsSweep {
  connections: number;
  finished: number;
  failed: number;
}

/** The daily pass: every ended Google connection until nothing it returned is left. */
export async function sweepDisconnectedGoogleResults(
  db: DatabaseAdapter,
  budgetMs = SWEEP_BUDGET_MS,
): Promise<DisconnectedResultsSweep> {
  const deadlineAt = Date.now() + budgetMs;
  const sweep: DisconnectedResultsSweep = { connections: 0, finished: 0, failed: 0 };
  for (const ended of await endedGoogleConnections(db, null)) {
    if (Date.now() > deadlineAt) break;
    sweep.connections += 1;
    try {
      const { held, complete } = await removeResults(db, ended, deadlineAt);
      if (!complete || held > 0 || !ended.settled) continue;
      await db.execute(
        `update public.connector_oauth_grants
            set results_erased_at = now(), account_label = null
          where user_id = $1 and connector_id = $2
            and revoked_at < now() - make_interval(mins => $3)
            and results_erased_at is null`,
        [ended.user_id, ended.connector_id, SETTLED_AFTER_MINUTES],
      );
      sweep.finished += 1;
    } catch (error) {
      sweep.failed += 1;
      logger.error(
        { connectorId: ended.connector_id, error: error instanceof Error ? error.name : 'unknown' },
        '[connector-results] an ended Google connection could not be cleaned; tried again tomorrow',
      );
    }
  }
  return sweep;
}

/**
 * What the person is told after the disconnect. The web app names the removal before the click, so
 * there only an unfinished one is worth a notice; the other surfaces get it said here.
 */
export function connectorResultsNotice(
  label: string,
  removal: ConnectorResultsRemoval | undefined,
  toldBefore: boolean,
): string | null {
  if (removal === undefined) return null;
  if (removal === 'pending') return `What ${label} sent is still being removed from your chats.`;
  return toldBefore
    ? null
    : `What ${label} sent was removed from your chats. Your messages and the answers stay.`;
}
