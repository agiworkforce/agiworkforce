import 'server-only';

import { GOOGLE_CONNECTOR_IDS, isGoogleApiUrl } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { directoryServerId } from '@/lib/connectors/mcp-directory-targets';
import { clearMcpBackgroundTaskContent } from '@/lib/connectors/mcp-background-tasks';
import {
  mcpAuthorizationContext,
  purgeMcpResponseCachePartitions,
} from '@/lib/connectors/mcp-runtime-cache';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { legalHoldPredicate } from '@/lib/services/legal-hold-gate';

/**
 * Takes back what a Google connector returned once a person disconnects it. Google's Workspace
 * AI Tools Addendum, clause 2(d), forbids keeping data obtained through an access tool after the
 * tool is disconnected (CONNECTOR-GOOGLE-DATA-KEPT-AFTER-DISCONNECT-01).
 *
 * Only what the server returned goes: tool results in chats, run logs, operations and approval
 * checkpoints, app views, background task results, the mail a trigger carried and the summary a
 * long chat keeps of its older part. The person's
 * messages, the answers, and the arguments of a call, which hold a draft the person may have
 * edited, are theirs and stay until they delete the chat. Copies that expire within a day (trimmed
 * results, cached responses) and an unanswered routine approval are left to their own expiry.
 */
export const CONNECTOR_RESULT_REMOVED_TEXT = 'Removed when this connector was disconnected.';

/** Chats or runs of one person looked at in one statement. */
const PARENT_PAGE = 200;
/** Rows one statement rewrites. */
const WRITE_BATCH = 500;
const ZERO_UUID = '00000000-0000-0000-0000-000000000000';
const INLINE_BUDGET_MS = 5_000;
const SWEEP_BUDGET_MS = 200_000;
/** One very large account may not use up the pass the others wait for. */
const CONNECTION_BUDGET_MS = 60_000;
/** High enough that connections a legal hold keeps due cannot crowd out the others. */
const SWEEP_CONNECTIONS = 10_000;
/** A turn that was running at the disconnect can still save its result. */
const SETTLED_AFTER_MINUTES = 60;

const TRIGGER_SOURCE_OF_CONNECTOR: Readonly<Record<string, string>> = {
  gmail: 'gmail',
  'google-calendar': 'google_calendar',
};

const KEPT_TOOL_KEYS = [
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
];
const REMOVED_ACTIVITY_KEYS = ['output', 'error', 'sources', 'files', 'inputRequest'];

type ResultsDb = Pick<DatabaseAdapter, 'query' | 'execute' | 'transaction'>;

interface Progress {
  /** Rows a legal hold keeps, which stay due until it is released. */
  held: number;
  /** False when time ran out, a row was busy, or the person connected again. */
  complete: boolean;
}

interface Scope {
  db: ResultsDb;
  userId: string;
  connectorId: string;
  serverIds: string[];
  toolPrefixes: string[];
  deadlineAt: number;
}

/**
 * True while the connection $1 (person) and $2 (connector) name is over. In every statement that
 * removes something, because a person can connect again while a pass is still running, and what the
 * new connection returns is theirs to keep.
 */
const STILL_ENDED = `not exists (
        select 1 from public.connector_oauth_grants live
         where live.user_id = $1 and live.connector_id = $2 and live.revoked_at is null)`;

/** Collects the values of one statement; $1 and $2 are always the person and the connector. */
function statementParams(scope: Scope): { params: unknown[]; bind: (value: unknown) => string } {
  const params: unknown[] = [scope.userId, scope.connectorId];
  return { params, bind: (value) => `$${params.push(value)}` };
}

type Hold = (params: unknown[]) => string;

function holdOn(
  resourceType: Parameters<typeof legalHoldPredicate>[0],
  options: Omit<Parameters<typeof legalHoldPredicate>[1], 'nextParamIndex'>,
): Hold {
  return (params) => {
    const hold = legalHoldPredicate(resourceType, {
      ...options,
      nextParamIndex: params.length + 1,
    });
    params.push(...hold.params);
    return hold.sql;
  };
}

const namesOneOf = (name: string, prefixes: string): string =>
  `exists (select 1 from unnest(${prefixes}::text[]) as called(prefix)
            where starts_with(${name}, called.prefix))`;

/** Rebuilds a JSON array in its order; anything that is not an array stays as it is. */
const mapped = (array: string, item: string): string =>
  `(select coalesce(jsonb_agg(${item} order by entry.place), '[]'::jsonb)
      from jsonb_array_elements(${array}) with ordinality as entry(value, place))`;

// The rewriting is done in SQL: a number JavaScript cannot hold exactly would come back changed,
// and a row saved again in between is rewritten from its newest content.
function metadataWithoutResults(row: string, scope: Scope, bind: (value: unknown) => string) {
  const prefixes = bind(scope.toolPrefixes);
  const servers = bind(scope.serverIds);
  const kept = bind(KEPT_TOOL_KEYS);
  const removed = bind(REMOVED_ACTIVITY_KEYS);
  const text = bind(CONNECTOR_RESULT_REMOVED_TEXT);
  const tool = `case
        when jsonb_typeof(entry.value) = 'object'
         and (${namesOneOf("entry.value ->> 'name'", prefixes)}
              or entry.value ->> 'connectorId' = any(${servers}::text[]))
        then (select coalesce(jsonb_object_agg(field.key,
                         case when field.key = 'approvalRequest' and jsonb_typeof(field.value) = 'object'
                              then field.value - 'mail'::text else field.value end), '{}'::jsonb)
                from jsonb_each(entry.value) as field
               where field.key = any(${kept}::text[]))
             || case when entry.value ->> 'status' in ('completed', 'failed')
                  then jsonb_build_object('result', ${text}::text) else '{}'::jsonb end
        else entry.value end`;
  const step = `case
        when jsonb_typeof(entry.value) = 'object'
         and ${namesOneOf("entry.value ->> 'name'", prefixes)}
        then entry.value - ${removed}::text[]
        else entry.value end`;
  const withTools = `case when jsonb_typeof(${row}.metadata -> 'tools') = 'array'
        then jsonb_set(${row}.metadata, '{tools}', ${mapped(`${row}.metadata -> 'tools'`, tool)})
        else ${row}.metadata end`;
  const activity = `${row}.metadata #> '{agentActivity,entries}'`;
  return `case when jsonb_typeof(${activity}) = 'array'
        then jsonb_set(${withTools}, '{agentActivity,entries}', ${mapped(activity, step)})
        else ${withTools} end`;
}

function transcriptWithoutResults(row: string, scope: Scope, bind: (value: unknown) => string) {
  const prefixes = bind(scope.toolPrefixes);
  const text = bind(CONNECTOR_RESULT_REMOVED_TEXT);
  const answersTheConnector = `exists (
          select 1
            from jsonb_array_elements(${row}.messages) as message,
                 jsonb_array_elements(case when jsonb_typeof(message -> 'tool_calls') = 'array'
                   then message -> 'tool_calls' else '[]'::jsonb end) as call
           where call ->> 'id' = entry.value ->> 'tool_call_id'
             and ${namesOneOf("call #>> '{function,name}'", prefixes)})`;
  return mapped(
    `${row}.messages`,
    `case when entry.value ->> 'role' = 'tool' and ${answersTheConnector}
          then (entry.value - '__retainedToolResultReference')
               || jsonb_build_object('content', ${text}::text)
          else entry.value end`,
  );
}

interface Counted {
  held: number;
  open: number;
}

/** Clears the due rows of one page of chats or runs. */
async function clearPage(
  scope: Scope,
  due: (binder: ReturnType<typeof statementParams>) => string,
  hold: Hold,
  clear: () => Promise<number>,
): Promise<Progress> {
  const counting = statementParams(scope);
  const from = due(counting);
  const held = hold(counting.params);
  const [counted] = await scope.db.query<Counted>(
    `select count(*) filter (where kept)::int as held, count(*) filter (where not kept)::int as open
       from (select ${held} as kept ${from} and $2::text is not null) due`,
    counting.params,
  );
  const open = counted?.open ?? 0;
  let written = 0;
  while (written < open) {
    if (Date.now() > scope.deadlineAt) break;
    const batch = await clear();
    written += batch;
    if (batch < WRITE_BATCH) break;
  }
  return { held: counted?.held ?? 0, complete: written >= open };
}

/** A message in which a tool of this connector ran. */
const namesTheConnector = (row: string, scope: Scope, bind: (value: unknown) => string): string =>
  `(${row}.metadata ? 'tools' or ${row}.metadata ? 'agentActivity')
              and exists (select 1 from unnest(${bind([
                ...scope.toolPrefixes,
                ...scope.serverIds.map((id) => `"connectorId": ${JSON.stringify(id)}`),
              ])}::text[]) as mention(needle) where strpos(${row}.metadata::text, mention.needle) > 0)`;

function clearMessages(scope: Scope, chatIds: string[]): Promise<Progress> {
  const hold = holdOn('message', { alias: 'm' });
  const due = ({ bind }: ReturnType<typeof statementParams>) =>
    `from public.web_messages m
             join public.web_conversations c on c.id = m.conversation_id
            where c.user_id = $1
              and m.conversation_id = any(${bind(chatIds)}::uuid[])
              and ${namesTheConnector('m', scope, bind)}
              and m.metadata is distinct from ${metadataWithoutResults('m', scope, bind)}`;
  return clearPage(scope, due, hold, () => {
    const binder = statementParams(scope);
    const from = due(binder);
    const held = hold(binder.params);
    return scope.db.execute(
      `update public.web_messages stored
          set metadata = ${metadataWithoutResults('stored', scope, binder.bind)}
        where stored.id in (select m.id ${from} and not ${held} limit ${WRITE_BATCH})
          and ${STILL_ENDED}`,
      binder.params,
    );
  });
}

/**
 * The summary is written by a model that read the results, so it can repeat them. It is a saved
 * shortcut and is written again when the chat needs it.
 */
function clearSummaries(scope: Scope, chatIds: string[]): Promise<Progress> {
  const hold = holdOn('conversation', { alias: 'c' });
  const due = ({ bind }: ReturnType<typeof statementParams>) =>
    `from public.web_conversations c
            where c.user_id = $1
              and c.id = any(${bind(chatIds)}::uuid[])
              and c.compaction_summary is not null
              and exists (
                select 1 from public.web_messages m
                 where m.conversation_id = c.id and ${namesTheConnector('m', scope, bind)})`;
  return clearPage(scope, due, hold, () => {
    const binder = statementParams(scope);
    const from = due(binder);
    const held = hold(binder.params);
    return scope.db.execute(
      `update public.web_conversations
          set compaction_summary = null,
              compaction_summary_through_message_id = null,
              compaction_summary_digest = null
        where id in (select c.id ${from} and not ${held} limit ${WRITE_BATCH})
          and ${STILL_ENDED}`,
      binder.params,
    );
  });
}

function clearCheckpoints(scope: Scope, runIds: string[]): Promise<Progress> {
  const hold = holdOn('work_run', { alias: 'r' });
  const due = ({ bind }: ReturnType<typeof statementParams>) =>
    `from public.cloud_agent_approval_checkpoints k
             join public.cloud_agent_runs r on r.id = k.run_id
            where k.user_id = $1
              and k.run_id = any(${bind(runIds)}::uuid[])
              and k.messages is distinct from ${transcriptWithoutResults('k', scope, bind)}`;
  return clearPage(scope, due, hold, () => {
    const binder = statementParams(scope);
    const from = due(binder);
    const held = hold(binder.params);
    return scope.db.execute(
      `update public.cloud_agent_approval_checkpoints stored
          set messages = ${transcriptWithoutResults('stored', scope, binder.bind)}
        where stored.id in (select k.id ${from} and not ${held} limit ${WRITE_BATCH})
          and ${STILL_ENDED}`,
      binder.params,
    );
  });
}

function clearOperations(scope: Scope, runIds: string[]): Promise<Progress> {
  const hold = holdOn('work_run', { alias: 'r' });
  // The operation does not name its tool; the journal does, under the same call id. A call that
  // went on after the person answered the server's own question adds `:input:<n>` to it. A
  // running attempt is its worker's to write, so the daily pass takes its result.
  const due = ({ bind }: ReturnType<typeof statementParams>) =>
    `from public.cloud_agent_execution_operations o
             join public.cloud_agent_runs r on r.id = o.run_id
            where o.user_id = $1
              and o.run_id = any(${bind(runIds)}::uuid[])
              and o.operation_kind = 'tool'
              and o.status <> 'running'
              and o.result is not null
              and o.result ->> 'content' is distinct from ${bind(CONNECTOR_RESULT_REMOVED_TEXT)}::text
              and exists (
                select 1
                  from public.cloud_agent_events e
                 where e.run_id = o.run_id
                   and e.event_type = 'tool-execution-end'
                   and ('tool:' || (e.envelope #>> '{event,toolCallId}') = o.operation_key
                        or starts_with(o.operation_key,
                             'tool:' || (e.envelope #>> '{event,toolCallId}') || ':input:'))
                   and ${namesOneOf("e.envelope #>> '{event,name}'", bind(scope.toolPrefixes))})`;
  return clearPage(scope, due, hold, () =>
    scope.db.transaction(async (tx) => {
      const binder = statementParams(scope);
      const from = due(binder);
      const held = hold(binder.params);
      const rows = await tx.query<{ id: string }>(
        `select step.id
           from public.cloud_agent_execution_operations step
          where step.user_id = $1
            and step.id in (select o.id ${from} and not ${held} limit ${WRITE_BATCH})
            and step.status <> 'running'
            and $2::text is not null
            for update skip locked`,
        binder.params,
      );
      if (rows.length === 0) return 0;
      return tx.execute(
        `update public.cloud_agent_execution_operations
            set result = jsonb_build_object(
                  'content', $4::text, 'isError', coalesce(result -> 'isError', 'false'))
          where user_id = $1 and id = any($3::uuid[])
            and ${STILL_ENDED}`,
        [scope.userId, scope.connectorId, rows.map((row) => row.id), CONNECTOR_RESULT_REMOVED_TEXT],
      );
    }),
  );
}

function clearEvents(scope: Scope, runIds: string[]): Promise<Progress> {
  const hold = holdOn('work_run', { alias: 'r' });
  const due = ({ bind }: ReturnType<typeof statementParams>) =>
    `from public.cloud_agent_events e
             join public.cloud_agent_runs r on r.id = e.run_id
            where r.user_id = $1
              and e.run_id = any(${bind(runIds)}::uuid[])
              and e.event_type = 'tool-execution-end'
              and ${namesOneOf("e.envelope #>> '{event,name}'", bind(scope.toolPrefixes))}
              and e.envelope #> '{event,output}'
                  is distinct from to_jsonb(${bind(CONNECTOR_RESULT_REMOVED_TEXT)}::text)`;
  return clearPage(scope, due, hold, () => {
    const binder = statementParams(scope);
    const from = due(binder);
    const held = hold(binder.params);
    return scope.db.execute(
      `update public.cloud_agent_events
          set envelope = jsonb_set(
                envelope, '{event,output}', to_jsonb(${binder.bind(CONNECTOR_RESULT_REMOVED_TEXT)}::text))
        where user_id = $1
          and id in (select e.id ${from} and not ${held} limit ${WRITE_BATCH})
          and ${STILL_ENDED}`,
      binder.params,
    );
  });
}

/** The mail or event a trigger carried, in a job that finished: a waiting one still needs it. */
function clearCarriedMail(scope: Scope): Promise<Progress> {
  const source = TRIGGER_SOURCE_OF_CONNECTOR[scope.connectorId];
  if (!source) return Promise.resolve({ held: 0, complete: true });
  const hold = holdOn(null, { alias: 'j', owner: 'j.user_id', organization: 'j.organization_id' });
  const due = ({ bind }: ReturnType<typeof statementParams>) =>
    `from public.background_jobs j
            where j.user_id = $1
              and j.kind = 'event-triggers.fire'
              and j.status in ('succeeded', 'dead', 'cancelled')
              and j.payload #>> '{event,source}' = ${bind(source)}::text
              and j.payload #> '{event,data}' is distinct from '{}'::jsonb`;
  return clearPage(scope, due, hold, () => {
    const binder = statementParams(scope);
    const from = due(binder);
    const held = hold(binder.params);
    return scope.db.execute(
      `update public.background_jobs
          set payload = jsonb_set(payload, '{event,data}', '{}'::jsonb)
        where user_id = $1
          and id in (select j.id ${from} and not ${held} limit ${WRITE_BATCH})
          and ${STILL_ENDED}`,
      binder.params,
    );
  });
}

/** A view records its person and no workspace, so a hold in any workspace of theirs keeps it. */
function deleteAppViews(scope: Scope): Promise<Progress> {
  const covers = holdOn(null, {
    alias: 'a',
    owner: 'a.user_id',
    organization: 'seat.organization_id',
  });
  const hold: Hold = (params) =>
    `exists (select 1 from public.organization_members seat
              where seat.user_id = a.user_id and ${covers(params)})`;
  const due = ({ bind }: ReturnType<typeof statementParams>) =>
    `from public.mcp_app_payloads a
            where a.user_id = $1 and a.connector_id = any(${bind(scope.serverIds)}::text[])`;
  return clearPage(scope, due, hold, () => {
    const binder = statementParams(scope);
    const from = due(binder);
    const held = hold(binder.params);
    return scope.db.execute(
      `delete from public.mcp_app_payloads
        where user_id = $1
          and id in (select a.id ${from} and not ${held} limit ${WRITE_BATCH})
          and ${STILL_ENDED}`,
      binder.params,
    );
  });
}

/**
 * Every chat or run of the person, a page at a time. Their ids are collected first: ordered by id
 * with a limit, the planner walks everybody's rows to find one person's.
 */
async function* pagesOf(
  scope: Scope,
  parent: 'web_conversations' | 'cloud_agent_runs',
): AsyncGenerator<string[]> {
  for (let after = ZERO_UUID; ;) {
    const rows = await scope.db.query<{ id: string }>(
      `with own as materialized (select id from public.${parent} where user_id = $1)
       select id::text as id from own where id > $2::uuid order by id limit ${PARENT_PAGE}`,
      [scope.userId, after],
    );
    if (rows.length > 0) yield rows.map((row) => row.id);
    if (rows.length < PARENT_PAGE) return;
    after = rows.at(-1)!.id;
  }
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
  const serverIds = [...new Set([connectorId, directoryServerId(connectorId)])];
  const scope: Scope = {
    db,
    userId,
    connectorId,
    serverIds,
    toolPrefixes: serverIds.map((id) => `mcp__${id}__`),
    deadlineAt,
  };
  await purgeMcpResponseCachePartitions(
    ended.account_keys.map((key) =>
      mcpAuthorizationContext.userOauthConnector(userId, connectorId, key),
    ),
  );
  const total: Progress = { held: 0, complete: true };
  const add = (part: Progress) => {
    total.held += part.held;
    total.complete &&= part.complete;
  };
  for (const id of serverIds) {
    await clearMcpBackgroundTaskContent(db, userId, {
      connectorId: id,
      endedConnection: connectorId,
    });
  }
  add(await deleteAppViews(scope));
  add(await clearCarriedMail(scope));
  for (const [parent, stores] of [
    ['web_conversations', [clearMessages, clearSummaries]],
    // Operations before events: both read the tool's name in the journal.
    ['cloud_agent_runs', [clearOperations, clearEvents, clearCheckpoints]],
  ] as const) {
    for await (const ids of pagesOf(scope, parent)) {
      for (const clear of stores) {
        if (Date.now() > deadlineAt) return { ...total, complete: false };
        add(await clear(scope, ids));
      }
    }
  }
  return total;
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
      order by max(ended.revoked_at)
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
      const { held, complete } = await removeResults(
        db,
        ended,
        Math.min(deadlineAt, Date.now() + CONNECTION_BUDGET_MS),
      );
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
