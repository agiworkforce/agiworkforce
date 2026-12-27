import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { TERMINAL_AGENT_TASK_STATES } from '@agiworkforce/types';
import { CLOUD_AGENT_WORKFLOW_INVOCATION_LIMIT_MS } from '@/lib/deadline-policy';
import {
  CLOUD_AGENT_RUN_ABANDONED_CODE,
  cancelCloudAgentWorkflowRun,
  explainCloudAgentRunEnding,
} from './cloud-agent-run-termination';
import { MAX_OPERATION_LEASE_SECONDS } from './cloud-agent-execution-service';
import { STREAMED_PIECE_EVENT_TYPES } from './cloud-agent-event-journal';
import { EXECUTOR_HELD_TASK_STATES } from './cloud-agent-run-service';
import { UNSAVED_CHAT_RUN_DAYS } from './cloud-agent-run-retention';
import { legalHoldExclusion } from './legal-hold-gate';

export const CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS =
  CLOUD_AGENT_WORKFLOW_INVOCATION_LIMIT_MS / 1_000 + MAX_OPERATION_LEASE_SECONDS;

const REAP_BATCH_SIZE = 200;
const MAX_REAP_BATCHES = 25;
const REAP_BUDGET_MS = 240_000;
const CANCELLED_STATE = 'cancelled';

/**
 * Every state a worker is supposed to be driving, read from the one place that
 * classifies the vocabulary. A state added to the engine but not to the sweep
 * leaves runs nothing ever ends: they keep a conversation blocked and keep
 * reporting themselves as live. States parked on a person are not here, because
 * waiting for an answer is not a stall.
 */
const REAPABLE_STATE_VALUES: string[] = [...EXECUTOR_HELD_TASK_STATES];

const CANCEL_CONCURRENCY = 8;

const ORPHANED_RUN_MESSAGE =
  'This turn did not finish: the run working on it ended before it could report back.';
const STOPPED_RUN_MESSAGE =
  'You stopped this turn, and the run working on it ended before it could report back.';

export interface CloudAgentRunReapReport {
  reaped: number;
  stoppedByUser: number;
  worldRunsCancelled: number;
  worldRunsUncancelled: number;
  remaining: boolean;
}

interface ReapedRunRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  state: string;
  conversation_id: string | null;
  request_id: string;
  model: string;
  last_event_sequence: number | string;
  workflow_run_id: string | null;
}

function explainReapedRun(db: DatabaseAdapter, row: ReapedRunRow): Promise<void> {
  const stopped = row.state === CANCELLED_STATE;
  return explainCloudAgentRunEnding(db, {
    runId: row.id,
    userId: row.user_id,
    conversationId: row.conversation_id,
    turnId: row.request_id,
    model: row.model,
    lastEventSequence: Number(row.last_event_sequence),
    state: stopped ? 'cancelled' : 'failed',
    message: stopped ? STOPPED_RUN_MESSAGE : ORPHANED_RUN_MESSAGE,
    code: CLOUD_AGENT_RUN_ABANDONED_CODE,
    summary: stopped ? 'Stopped before it finished.' : 'Ended without finishing.',
  });
}

// A reaped row whose world run still exists is redelivered and burns a whole
// invocation limit each time; one refusal never stops the others.
async function cancelReapedWorldRuns(
  rows: readonly ReapedRunRow[],
  report: CloudAgentRunReapReport,
): Promise<void> {
  const pending = rows.map((row) => row.workflow_run_id).filter((id): id is string => Boolean(id));
  for (let index = 0; index < pending.length; index += CANCEL_CONCURRENCY) {
    const outcomes = await Promise.all(
      pending.slice(index, index + CANCEL_CONCURRENCY).map(cancelCloudAgentWorkflowRun),
    );
    for (const cancelled of outcomes) {
      if (cancelled) report.worldRunsCancelled += 1;
      else report.worldRunsUncancelled += 1;
    }
  }
}

export async function reapOrphanedCloudAgentRuns(
  db: DatabaseAdapter,
  options: { now?: () => number } = {},
): Promise<CloudAgentRunReapReport> {
  const now = options.now ?? Date.now;
  const startedAtMs = now();
  const report: CloudAgentRunReapReport = {
    reaped: 0,
    stoppedByUser: 0,
    worldRunsCancelled: 0,
    worldRunsUncancelled: 0,
    remaining: false,
  };

  for (let batch = 0; batch < MAX_REAP_BATCHES; batch += 1) {
    if (now() - startedAtMs > REAP_BUDGET_MS) {
      report.remaining = true;
      return report;
    }

    const reaped = await db.query<ReapedRunRow>(
      `update public.cloud_agent_runs
          set state = case when cancellation_requested_at is null then 'failed' else 'cancelled' end,
              completed_at = coalesce(completed_at, now()),
              updated_at = now()
        where id in (
          select id
            from public.cloud_agent_runs
           where state = any($3::text[])
             and updated_at < now() - make_interval(secs => $1)
           order by updated_at
           limit $2
        )
      returning id, user_id, state, conversation_id, request_id, model, last_event_sequence,
                workflow_run_id`,
      [CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS, REAP_BATCH_SIZE, REAPABLE_STATE_VALUES],
    );

    if (reaped.length === 0) return report;
    report.reaped += reaped.length;
    report.stoppedByUser += reaped.filter((row) => row.state === CANCELLED_STATE).length;

    await cancelReapedWorldRuns(reaped, report);

    for (const row of reaped) {
      await explainReapedRun(db, row);
    }

    if (reaped.length < REAP_BATCH_SIZE) return report;
  }

  report.remaining = true;
  return report;
}

/** Long enough that no reader is still following the run piece by piece. */
export const FINISHED_RUN_EVENT_DAYS = 3;
const COMPACT_BATCH_SIZE = 50;
const MAX_COMPACT_BATCHES = 400;
const COMPACT_BUDGET_MS = 45_000;

const TERMINAL_STATE_VALUES: string[] = [...TERMINAL_AGENT_TASK_STATES];
const STREAMED_PIECE_TYPES: string[] = [...STREAMED_PIECE_EVENT_TYPES];

const NOT_HELD = legalHoldExclusion('work_run', { alias: 'candidate', nextParamIndex: 5 });

export interface FinishedRunCompactionReport {
  runsCompacted: number;
  eventRowsJoined: number;
  remaining: boolean;
}

/**
 * Joins neighbouring pieces of the same passage. The first piece stays as it
 * was and the last one takes the text of all the others, so a reader folds the
 * same words with the same start and end time, and no sequence number moves.
 * Every other event ends a passage, and a signed piece is never joined.
 */
export async function compactFinishedRunEvents(
  db: DatabaseAdapter,
  options: { now?: () => number } = {},
): Promise<FinishedRunCompactionReport> {
  const now = options.now ?? Date.now;
  const startedAtMs = now();
  const joinPieces = `with due as (
    select candidate.id
      from public.cloud_agent_runs candidate
     where candidate.events_compacted_at is null
       and candidate.completed_at is not null
       and candidate.state = any($1::text[])
       and candidate.updated_at < now() - make_interval(days => $2)
       and ${NOT_HELD.sql}
     order by candidate.updated_at
     limit $3
     for update skip locked
  ), keyed as (
    select event.id, event.run_id, event.sequence,
           coalesce(event.envelope #>> '{event,delta}', event.envelope #>> '{event,deltaJson}') as piece,
           case when event.event_type = any($4::text[])
                 and not (event.envelope -> 'event') ? 'signature'
             then jsonb_build_array(event.event_type, event.envelope -> 'sessionId',
                    event.envelope -> 'turnId', event.envelope #> '{event,toolUseId}')
           end as passage
      from public.cloud_agent_events event
      join due on due.id = event.run_id
  ), marked as (
    select keyed.*,
           case when passage is not distinct from
                  lag(passage) over (partition by run_id order by sequence)
             then 0 else 1 end as starts
      from keyed
  ), numbered as (
    select marked.*,
           sum(starts) over (partition by run_id order by sequence) as segment
      from marked
  ), placed as (
    select numbered.*,
           row_number() over (partition by run_id, segment order by sequence) as place,
           count(*) over (partition by run_id, segment) as pieces
      from numbered
     where passage is not null and piece is not null
  ), tails as (
    select run_id, segment, string_agg(piece, '' order by sequence) as text
      from placed
     where pieces > 2 and place > 1
     group by run_id, segment
  ), joined as (
    update public.cloud_agent_events target
       set envelope = jsonb_set(
             target.envelope,
             case when target.envelope -> 'event' ? 'deltaJson'
               then '{event,deltaJson}'::text[] else '{event,delta}'::text[] end,
             to_jsonb(tails.text))
      from placed
      join tails on tails.run_id = placed.run_id and tails.segment = placed.segment
     where target.id = placed.id
       and placed.place = placed.pieces
  ), removed as (
    delete from public.cloud_agent_events target
     using placed
     where target.id = placed.id
       and placed.place > 1
       and placed.place < placed.pieces
    returning 1
  ), done as (
    update public.cloud_agent_runs run
       set events_compacted_at = now()
      from due
     where run.id = due.id
    returning 1
  )
  select (select count(*) from done)::int as runs, (select count(*) from removed)::int as rows`;
  const report: FinishedRunCompactionReport = {
    runsCompacted: 0,
    eventRowsJoined: 0,
    remaining: false,
  };
  for (let batch = 0; batch < MAX_COMPACT_BATCHES; batch += 1) {
    if (now() - startedAtMs > COMPACT_BUDGET_MS) break;
    const [result] = await db.query<{ runs: number; rows: number }>(joinPieces, [
      TERMINAL_STATE_VALUES,
      FINISHED_RUN_EVENT_DAYS,
      COMPACT_BATCH_SIZE,
      STREAMED_PIECE_TYPES,
      ...NOT_HELD.params,
    ]);
    const runs = result?.runs ?? 0;
    report.runsCompacted += runs;
    report.eventRowsJoined += result?.rows ?? 0;
    if (runs < COMPACT_BATCH_SIZE) return report;
  }
  report.remaining = true;
  return report;
}

const UNSAVED_RUN_BATCH_SIZE = 200;

export interface UnsavedChatRunReport {
  runsDeleted: number;
  remaining: boolean;
}

/** AGI Work tasks and agent runs stay: the person still sees those in their lists. */
export async function deleteUnsavedChatRuns(
  db: DatabaseAdapter,
  options: { now?: () => number } = {},
): Promise<UnsavedChatRunReport> {
  const now = options.now ?? Date.now;
  const startedAtMs = now();
  const notHeld = legalHoldExclusion('work_run', { alias: 'candidate', nextParamIndex: 4 });
  const report: UnsavedChatRunReport = { runsDeleted: 0, remaining: false };
  while (now() - startedAtMs <= COMPACT_BUDGET_MS) {
    const deleted = await db.query<{ id: string }>(
      `delete from public.cloud_agent_runs
        where id in (
          select candidate.id
            from public.cloud_agent_runs candidate
           where candidate.conversation_id is null
             and candidate.agent_id is null
             and candidate.work_mode <> 'agiwork'
             and candidate.state <> all($1::text[])
             and candidate.updated_at < now() - make_interval(days => $2)
             and ${notHeld.sql}
           order by candidate.updated_at
           limit $3
           for update skip locked
        )
        returning id`,
      [
        [...EXECUTOR_HELD_TASK_STATES],
        UNSAVED_CHAT_RUN_DAYS,
        UNSAVED_RUN_BATCH_SIZE,
        ...notHeld.params,
      ],
    );
    report.runsDeleted += deleted.length;
    if (deleted.length < UNSAVED_RUN_BATCH_SIZE) return report;
  }
  report.remaining = true;
  return report;
}
