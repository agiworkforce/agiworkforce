import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type {
  SupportToolFindings,
  SupportToolKind,
  SupportToolRunStatus,
  SupportToolViewer,
} from './types';

/**
 * support_tool_runs (0475): what the assistant or a specialist checked or did,
 * with its verified, redacted finding. The table is service-context only (no
 * app_rls grant), so the recorder writes through the service connection and
 * names the conversation on every statement. Staff read it as the
 * investigation record; no customer route reads it.
 */

export interface ToolRunRow {
  id: string;
  session_id: string;
  tool: string;
  kind: 'read' | 'action';
  status: 'pending' | SupportToolRunStatus;
  summary: string;
  findings: SupportToolFindings;
  error_code: string | null;
  actor_kind: 'ai' | 'staff' | 'customer';
  started_at: string | Date;
  finished_at: string | Date | null;
}

const RUN_COLUMNS = `id, session_id, tool, kind, status, summary, findings, error_code, actor_kind,
  started_at, finished_at`;

const ERROR_CODE = /^[a-z][a-z0-9_]{0,63}$/;

function storedKind(kind: SupportToolKind): 'read' | 'action' {
  return kind === 'read' ? 'read' : 'action';
}

function actorOf(viewer: SupportToolViewer): { kind: 'ai' | 'staff'; userId: string | null } {
  // A customer's turn is the assistant acting for them; a specialist acts as themselves.
  return viewer.kind === 'staff'
    ? { kind: 'staff', userId: viewer.userId }
    : { kind: 'ai', userId: viewer.userId };
}

/**
 * The stored key is namespaced by the conversation, so the global unique index
 * on (tool, idempotency_key) can never hand one conversation's result to a
 * caller in another that guessed or reused the key.
 */
export function storedIdempotencyKey(conversationId: string, key: string): string {
  return `${conversationId}:${key}`;
}

export type ClaimedRun =
  | { kind: 'claimed'; runId: string }
  | { kind: 'replay'; row: ToolRunRow }
  | { kind: 'in_progress'; row: ToolRunRow };

export async function claimToolRun(
  db: DatabaseAdapter,
  input: {
    conversationId: string;
    ticketId: string | null;
    viewer: SupportToolViewer;
    tool: string;
    kind: SupportToolKind;
    idempotencyKey: string;
  },
): Promise<ClaimedRun> {
  const actor = actorOf(input.viewer);
  const key = storedIdempotencyKey(input.conversationId, input.idempotencyKey);
  const [inserted] = await db.query<{ id: string }>(
    `insert into public.support_tool_runs
       (session_id, ticket_id, actor_kind, actor_user_id, tool, kind, status, summary, idempotency_key,
        started_at)
     values ($1, $2, $3, $4, $5, $6, 'pending', 'Running.', $7, clock_timestamp())
     on conflict (tool, idempotency_key) where idempotency_key is not null do nothing
     returning id`,
    [
      input.conversationId,
      input.ticketId,
      actor.kind,
      actor.userId,
      input.tool,
      storedKind(input.kind),
      key,
    ],
  );
  if (inserted) return { kind: 'claimed', runId: inserted.id };

  const [existing] = await db.query<ToolRunRow>(
    `select ${RUN_COLUMNS} from public.support_tool_runs
      where tool = $1 and idempotency_key = $2 and session_id = $3
      limit 1`,
    [input.tool, key, input.conversationId],
  );
  if (!existing) {
    throw new Error('A support tool run conflicted on a key outside its conversation');
  }
  return existing.status === 'pending'
    ? { kind: 'in_progress', row: existing }
    : { kind: 'replay', row: existing };
}

export async function settleToolRun(
  db: DatabaseAdapter,
  input: {
    runId: string;
    conversationId: string;
    status: SupportToolRunStatus;
    summary: string;
    findings: SupportToolFindings;
    errorCode: string | null;
  },
): Promise<void> {
  const errorCode = input.errorCode && ERROR_CODE.test(input.errorCode) ? input.errorCode : null;
  await db.execute(
    `update public.support_tool_runs
        set status = $3, summary = $4, findings = $5::jsonb, error_code = $6, finished_at = clock_timestamp()
      where id = $1 and session_id = $2 and status = 'pending'`,
    [
      input.runId,
      input.conversationId,
      input.status,
      input.summary,
      JSON.stringify(input.findings),
      errorCode,
    ],
  );
}

/** A refusal before any tool code ran (unknown tool, bad input, no account): recorded, never replayed. */
export async function recordRefusedToolRun(
  db: DatabaseAdapter,
  input: {
    conversationId: string;
    ticketId: string | null;
    viewer: SupportToolViewer;
    tool: string;
    kind: SupportToolKind;
    summary: string;
    errorCode: string;
  },
): Promise<string> {
  const actor = actorOf(input.viewer);
  const [row] = await db.query<{ id: string }>(
    `insert into public.support_tool_runs
       (session_id, ticket_id, actor_kind, actor_user_id, tool, kind, status, summary, error_code,
        started_at, finished_at)
     values ($1, $2, $3, $4, $5, $6, 'refused', $7, $8, clock_timestamp(), clock_timestamp())
     returning id`,
    [
      input.conversationId,
      input.ticketId,
      actor.kind,
      actor.userId,
      input.tool,
      storedKind(input.kind),
      input.summary,
      ERROR_CODE.test(input.errorCode) ? input.errorCode : 'refused',
    ],
  );
  if (!row) throw new Error('Failed to record a refused support tool run');
  return row.id;
}

export interface SupportToolRunView {
  id: string;
  tool: string;
  kind: 'read' | 'action';
  actorKind: 'ai' | 'staff' | 'customer';
  status: 'pending' | SupportToolRunStatus;
  summary: string;
  findings: SupportToolFindings;
  errorCode: string | null;
  startedAt: string;
  finishedAt: string | null;
}

function toView(row: ToolRunRow): SupportToolRunView {
  return {
    id: row.id,
    tool: row.tool,
    kind: row.kind,
    actorKind: row.actor_kind,
    status: row.status,
    summary: row.summary,
    findings: row.findings ?? {},
    errorCode: row.error_code,
    startedAt: new Date(row.started_at).toISOString(),
    finishedAt: row.finished_at === null ? null : new Date(row.finished_at).toISOString(),
  };
}

/**
 * The investigation record for the desk. Staff only: the caller has already
 * checked the capability; this names the conversation and never a customer.
 */
export async function listToolRunsForConversation(
  db: DatabaseAdapter,
  conversationId: string,
  limit = 100,
): Promise<SupportToolRunView[]> {
  const rows = await db.query<ToolRunRow>(
    `select ${RUN_COLUMNS} from public.support_tool_runs
      where session_id = $1
      order by started_at asc, id asc
      limit $2`,
    [conversationId, Math.max(1, Math.min(limit, 500))],
  );
  return rows.map(toView);
}

/**
 * The record of an action the customer confirmed (a refund filed, a
 * cancellation scheduled): actor 'customer', settled at once, keyed by its
 * proposal so a retried confirmation is one record.
 */
export async function recordCustomerActionRun(
  db: DatabaseAdapter,
  input: {
    conversationId: string;
    ticketId: string | null;
    customerUserId: string;
    tool: string;
    status: SupportToolRunStatus;
    summary: string;
    findings: SupportToolFindings;
    errorCode: string | null;
    idempotencyKey: string;
  },
): Promise<string | null> {
  const [row] = await db.query<{ id: string }>(
    `insert into public.support_tool_runs
       (session_id, ticket_id, actor_kind, actor_user_id, tool, kind, status, summary, findings,
        error_code, idempotency_key, started_at, finished_at)
     values ($1, $2, 'customer', $3, $4, 'action', $5, $6, $7::jsonb, $8, $9, clock_timestamp(),
             clock_timestamp())
     on conflict (tool, idempotency_key) where idempotency_key is not null do nothing
     returning id`,
    [
      input.conversationId,
      input.ticketId,
      input.customerUserId,
      input.tool,
      input.status,
      input.summary.slice(0, 2_000) || 'Done.',
      JSON.stringify(input.findings),
      input.errorCode && ERROR_CODE.test(input.errorCode) ? input.errorCode : null,
      storedIdempotencyKey(input.conversationId, input.idempotencyKey),
    ],
  );
  return row?.id ?? null;
}
