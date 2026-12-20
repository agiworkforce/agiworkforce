import { vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { McpBackgroundTaskRow } from '../mcp-background-tasks';

export const USER = 'user-1';

export function baseRow(overrides: Partial<McpBackgroundTaskRow> = {}): McpBackgroundTaskRow {
  const now = new Date().toISOString();
  return {
    id: '0190a000-0000-4000-8000-000000000001',
    user_id: USER,
    organization_id: null,
    conversation_id: '0190a000-0000-4000-8000-0000000000c1',
    run_id: null,
    turn_id: 'turn-1',
    tool_call_id: 'call-1',
    connector_id: 'fixture-crm',
    tool_name: 'research_account',
    task_id: 'task-abc',
    status: 'working',
    status_message: null,
    google_user_data: false,
    poll_interval_ms: 1_000,
    ttl_ms: 3_600_000,
    poll_seq: 0,
    poll_failures: 0,
    next_poll_at: new Date(Date.now() - 1_000).toISOString(),
    result_text: null,
    result_is_error: false,
    error_text: null,
    cancel_requested_at: null,
    delivered_at: null,
    delivery_confirmed_at: null,
    server_created_at: now,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

/**
 * A database that holds rows in memory and answers the statements this module
 * issues, so the poll, cancel and delivery rules are exercised against their
 * own SQL predicates rather than a mock that returns whatever a test wants.
 */
export function memoryDb(
  initial: McpBackgroundTaskRow[] = [],
  options: { failReschedule?: boolean } = {},
) {
  const rows = initial.map((row) => ({ ...row }));
  const active = (row: McpBackgroundTaskRow) =>
    row.status === 'working' || row.status === 'input_required';
  const due = (row: McpBackgroundTaskRow) => new Date(row.next_poll_at).getTime() <= Date.now();
  const query = vi.fn(async (sql: string, params: unknown[] = []): Promise<unknown[]> => {
    const text = sql.replace(/\s+/g, ' ').trim();
    if (text.startsWith('select pg_advisory_xact_lock')) return [{}];
    // createClaimedUserScopedDb binds the claimed scope before each statement.
    if (text.startsWith("select set_config('request.jwt.claim.sub'")) return [{}];
    if (
      text.startsWith('select ') &&
      text.includes('from public.mcp_background_tasks where user_id = $1 and turn_id = $2')
    ) {
      const [userId, turnId] = params;
      return rows
        .filter((row) => row.user_id === userId && row.turn_id === turnId && active(row))
        .map((row) => ({ ...row }));
    }
    if (text.startsWith('select distinct organization_id from public.mcp_background_tasks')) {
      const [userId, connectorId] = params;
      return [
        ...new Set(
          rows
            .filter((row) => row.user_id === userId && row.connector_id === connectorId)
            .map((row) => row.organization_id),
        ),
      ].map((organization_id) => ({ organization_id }));
    }
    if (text.startsWith('insert into public.mcp_background_tasks')) {
      const [userId, organizationId] = params;
      const running = rows.filter(
        (row) => row.user_id === userId && row.organization_id === organizationId && active(row),
      ).length;
      if (running >= (params[17] as number)) return [];
      const row = baseRow({
        id: `0190a000-0000-4000-8000-${String(rows.length + 100).padStart(12, '0')}`,
        user_id: userId as string,
        organization_id: organizationId as string | null,
        conversation_id: params[2] as string | null,
        turn_id: params[4] as string,
        tool_call_id: params[5] as string,
        connector_id: params[6] as string,
        tool_name: params[7] as string,
        task_id: params[8] as string,
        status: params[9] as McpBackgroundTaskRow['status'],
        status_message: params[10] as string | null,
        google_user_data: params[11] as boolean,
        poll_interval_ms: params[12] as number | null,
        ttl_ms: params[13] as number | null,
        next_poll_at: new Date(Date.now() + (params[14] as number)).toISOString(),
        server_created_at: params[15] as string | null,
      });
      rows.push(row);
      return [row];
    }
    if (text.includes('set poll_seq = poll_seq + 1')) {
      const [id, userId, , expectedSeq, ignoreSchedule] = params;
      const row = rows.find(
        (candidate) =>
          candidate.id === id &&
          candidate.user_id === userId &&
          active(candidate) &&
          (expectedSeq === null || candidate.poll_seq === expectedSeq) &&
          (ignoreSchedule === true || due(candidate) || candidate.cancel_requested_at !== null),
      );
      if (!row) return [];
      row.poll_seq += 1;
      return [{ ...row }];
    }
    if (
      text.includes('set status = $3, status_message = coalesce($4, status_message), result_text')
    ) {
      const row = rows.find((candidate) => candidate.id === params[0] && active(candidate));
      if (!row) return [];
      Object.assign(row, {
        status: params[2],
        status_message: (params[3] as string | null) ?? row.status_message,
        result_text: params[4],
        result_is_error: params[5],
        error_text: params[6],
      });
      return [{ ...row }];
    }
    if (
      text.includes(
        'set status = $3, status_message = coalesce($4, status_message), poll_interval_ms',
      )
    ) {
      const interval = params[4];
      // The real column: integer, never negative.
      if (
        (typeof interval === 'number' && (interval < 0 || interval > 2_147_483_647)) ||
        (options.failReschedule && params[6] === 0)
      ) {
        throw new Error('new row violates check constraint');
      }
      const row = rows.find((candidate) => candidate.id === params[0] && active(candidate));
      if (!row) return [];
      Object.assign(row, {
        status: params[2],
        status_message: (params[3] as string | null) ?? row.status_message,
        poll_interval_ms: interval,
        ttl_ms: (params[5] as number | null) ?? row.ttl_ms,
        poll_failures: params[6],
        next_poll_at: new Date(Date.now() + (params[7] as number)).toISOString(),
      });
      return [{ ...row }];
    }
    if (text.includes('set cancel_requested_at = coalesce(cancel_requested_at, now())')) {
      const column = /and (\w+) = \$2/.exec(text)?.[1] as keyof McpBackgroundTaskRow;
      return rows
        .filter((row) => row.user_id === params[0] && row[column] === params[1] && active(row))
        .map((row) => {
          row.cancel_requested_at ??= new Date().toISOString();
          row.next_poll_at = new Date().toISOString();
          return { ...row };
        });
    }
    if (text.startsWith('select id, coalesce(char_length(result_text), 0)')) {
      const [userId, , conversationId, turnId, googleRouted, limit] = params;
      return rows
        .filter(
          (row) =>
            row.user_id === userId &&
            row.delivered_at === null &&
            !active(row) &&
            (conversationId === null
              ? row.turn_id === turnId
              : row.conversation_id === conversationId) &&
            (googleRouted === true || !row.google_user_data),
        )
        .slice(0, limit as number)
        .map((row) => ({
          id: row.id,
          size: (row.result_text?.length ?? 0) + (row.error_text?.length ?? 0),
        }));
    }
    if (
      text.includes('set delivered_at = now(), updated_at = now() where user_id = $1 and id = any')
    ) {
      const ids = params[1] as string[];
      return rows
        .filter(
          (row) => row.user_id === params[0] && ids.includes(row.id) && row.delivered_at === null,
        )
        .map((row) => {
          row.delivered_at = new Date().toISOString();
          return { ...row };
        });
    }
    if (text.includes('set delivery_confirmed_at = now(), result_text = null')) {
      const ids = params[1] as string[];
      for (const row of rows) {
        if (row.user_id === params[0] && ids.includes(row.id) && row.delivered_at !== null) {
          Object.assign(row, {
            delivery_confirmed_at: new Date().toISOString(),
            result_text: null,
            error_text: null,
            status_message: null,
          });
        }
      }
      return [];
    }
    if (text.includes('set delivered_at = null')) {
      const ids = params[1] as string[];
      for (const row of rows) {
        if (
          row.user_id === params[0] &&
          ids.includes(row.id) &&
          row.delivery_confirmed_at === null
        ) {
          row.delivered_at = null;
        }
      }
      return [];
    }
    if (
      text.includes(
        'set result_text = null, error_text = null, status_message = null, delivered_at = coalesce',
      )
    ) {
      const column = /where user_id = \$1 and (\w+) = \$2/.exec(
        text,
      )?.[1] as keyof McpBackgroundTaskRow;
      for (const row of rows) {
        if (row.user_id === params[0] && row[column] === params[1]) {
          Object.assign(row, {
            result_text: null,
            error_text: null,
            status_message: null,
            delivered_at: row.delivered_at ?? new Date().toISOString(),
            delivery_confirmed_at: row.delivery_confirmed_at ?? new Date().toISOString(),
          });
        }
      }
      return [];
    }
    throw new Error(`unexpected statement: ${text.slice(0, 80)}`);
  });
  const db = {
    query,
    execute: vi.fn(),
    transaction: vi.fn(async (callback: (tx: DatabaseAdapter) => Promise<unknown>) => callback(db)),
  } as unknown as DatabaseAdapter;
  return { db, rows, query };
}
