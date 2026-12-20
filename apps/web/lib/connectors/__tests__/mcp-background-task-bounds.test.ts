import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

type NeonDbModule = typeof import('@/lib/server/neon-db');
type UserConnectorToolsModule = typeof import('@/lib/user-connector-tools');
type ConnectorToolPermissionsModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions');
type SecretPolicyModule = typeof import('@/lib/security/tool-result-secret-policy');
type JobServiceModule = typeof import('@/lib/jobs/job-service');
type OAuthStoreModule = typeof import('@/lib/connectors/oauth-store');
type OAuthRegistryModule = typeof import('@/lib/connectors/oauth-registry');

// A slow or hostile MCP server against the real task runtime: the real claimed
// scope (which refuses every statement once its signal aborted), the real poll
// rules over an in-memory table, and only the connector handle replaced.
const state = vi.hoisted(() => ({
  db: null as unknown,
  openHandle: vi.fn(),
  enqueue: vi.fn(),
  capture: vi.fn(),
  cancelPending: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => state.db,
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<UserConnectorToolsModule>()),
  withUserConnectorMcpHandle: state.openHandle,
}));
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions',
  async (importOriginal) => ({
    ...(await importOriginal<ConnectorToolPermissionsModule>()),
    loadConnectorToolPermissions: async () => ({
      isConnectorDenied: () => false,
      isConnectorToolDenied: () => false,
    }),
  }),
);
vi.mock('@/lib/security/tool-result-secret-policy', async (importOriginal) => ({
  ...(await importOriginal<SecretPolicyModule>()),
  evaluateToolResultSecretPolicy: async (_userId: string, _tool: string, content: string) => ({
    content,
  }),
}));
vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<JobServiceModule>()),
  enqueueJob: state.enqueue,
}));
vi.mock('@/lib/connectors/oauth-store', async (importOriginal) => ({
  ...(await importOriginal<OAuthStoreModule>()),
  captureAndRevokeConnectorOAuthGrants: state.capture,
  cancelPendingConnectorAuthorizations: state.cancelPending,
}));
vi.mock('@/lib/connectors/oauth-registry', async (importOriginal) => ({
  ...(await importOriginal<OAuthRegistryModule>()),
  getConnectorOAuthProvider: () => ({ connectorId: 'linear', displayName: 'Linear' }),
  connectorsSharingOAuthClient: () => [],
}));

import { MCP_TASK_MAX_POLL_FAILURES } from '../mcp-background-tasks';
import {
  MCP_TASK_IMMEDIATE_CANCEL_MS,
  MCP_TASK_POLL_ROUND_MS,
  cancelMcpBackgroundTasks,
  pollMcpTasksForTurn,
  runMcpTaskPollJob,
} from '../mcp-background-task-jobs';
import { disconnectConnectorOAuthGrant } from '../oauth-access';
import { USER, baseRow, memoryDb } from './mcp-background-task-memory-db';

const LATE_OPEN_MS = 10 * MCP_TASK_POLL_ROUND_MS;

/** A server whose connect and discovery finish only after `afterMs`. */
function openHandleAfter(afterMs: number, server: { get?: unknown; cancel?: unknown }) {
  state.openHandle.mockImplementation(
    (_userId: string, connectorId: string, operation: (connection: unknown) => Promise<unknown>) =>
      new Promise((resolve, reject) => {
        setTimeout(() => {
          operation({ connectorId, connectorLabel: connectorId, handle: { tasks: server } }).then(
            resolve,
            reject,
          );
        }, afterMs);
      }),
  );
}

function pollJob(row: { id: string; poll_seq: number }) {
  const startedAt = new Date().toISOString();
  return {
    job: {
      id: 'job-1',
      userId: USER,
      organizationId: null,
      payload: { taskRowId: row.id, expectedSeq: row.poll_seq },
    },
    db: { query: vi.fn(async () => [{ id: 'job-1', started_at: startedAt }]) },
    signal: new AbortController().signal,
    isFinalAttempt: false,
  } as never;
}

function settledFlag<T>(promise: Promise<T>) {
  const flag = { settled: false, promise };
  void promise.then(
    () => (flag.settled = true),
    () => (flag.settled = true),
  );
  return flag;
}

beforeEach(() => {
  vi.useFakeTimers();
  state.openHandle.mockReset();
  state.enqueue.mockReset().mockResolvedValue(undefined);
  state.capture
    .mockReset()
    .mockResolvedValue({ disconnected: true, tokens: [], incomplete: false });
  state.cancelPending.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a server slower than the poll round', () => {
  it('counts each poll whose handle opens after the round aborted, and the fifth ends the task as lost', async () => {
    const { db, rows } = memoryDb([baseRow()]);
    state.db = db;
    const get = vi.fn(async () => ({ status: 'working' }));
    openHandleAfter(LATE_OPEN_MS, { get });

    for (let attempt = 1; attempt <= MCP_TASK_MAX_POLL_FAILURES; attempt += 1) {
      rows[0]!.next_poll_at = new Date(Date.now() - 1).toISOString();
      const run = settledFlag(runMcpTaskPollJob(pollJob(rows[0]!)));
      await vi.advanceTimersByTimeAsync(MCP_TASK_POLL_ROUND_MS);
      expect(run.settled).toBe(true);
      const result = (await run.promise) as { outcome: string; status?: string };
      if (attempt < MCP_TASK_MAX_POLL_FAILURES) {
        expect(result).toEqual({ outcome: 'pending', status: 'working' });
        expect(rows[0]!.poll_failures).toBe(attempt);
      } else {
        expect(result).toEqual({ outcome: 'finished', status: 'lost' });
      }
    }
    expect(rows[0]!.status).toBe('lost');
    // The handles that opened late never send the request they were opened for.
    await vi.advanceTimersByTimeAsync(LATE_OPEN_MS);
    expect(get).not.toHaveBeenCalled();
    expect(state.enqueue).toHaveBeenCalledTimes(MCP_TASK_MAX_POLL_FAILURES - 1);
  });
});

describe('a round the caller ends before the server is slow', () => {
  it('does not count a poll the end of a live wait cut short against the task', async () => {
    const { db, rows } = memoryDb([baseRow()]);
    state.db = db;
    const get = vi.fn(async () => ({ status: 'working' }));
    // A healthy server: it answers in two seconds, well inside its round.
    openHandleAfter(2_000, { get });
    const polled = settledFlag(
      pollMcpTasksForTurn({ userId: USER, organizationId: null }, 'turn-1', undefined, 1_000),
    );
    await vi.advanceTimersByTimeAsync(1_000);
    expect(polled.settled).toBe(true);
    expect((await polled.promise).active).toBe(1);
    expect(rows[0]).toMatchObject({ status: 'working', poll_failures: 0 });
    expect(state.enqueue).toHaveBeenCalledTimes(1);
  });

  it('does not count a poll a stopped turn abandoned against the task', async () => {
    const { db, rows } = memoryDb([baseRow()]);
    state.db = db;
    openHandleAfter(LATE_OPEN_MS, { get: vi.fn(async () => ({ status: 'working' })) });
    const stop = new AbortController();
    const polled = settledFlag(
      pollMcpTasksForTurn({ userId: USER, organizationId: null }, 'turn-1', stop.signal),
    );
    await vi.advanceTimersByTimeAsync(500);
    stop.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(polled.settled).toBe(true);
    expect(rows[0]).toMatchObject({ status: 'working', poll_failures: 0 });
  });
});

describe('an immediate cancel against a server that never opens', () => {
  it('records the cancel on the host and returns within its bound', async () => {
    const { db, rows } = memoryDb([baseRow()]);
    state.db = db;
    state.openHandle.mockImplementation(() => new Promise(() => undefined));
    const cancel = settledFlag(
      cancelMcpBackgroundTasks(
        { userId: USER, organizationId: null },
        { taskRowId: rows[0]!.id },
        { immediate: true },
      ),
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(rows[0]!.status).toBe('cancelled');
    await vi.advanceTimersByTimeAsync(MCP_TASK_IMMEDIATE_CANCEL_MS);
    expect(cancel.settled).toBe(true);
    expect(state.openHandle).toHaveBeenCalledTimes(1);
  });

  it('hands the bound to the dial itself, so the abandoned connect is closed, not left running', async () => {
    const { db, rows } = memoryDb([baseRow()]);
    state.db = db;
    state.openHandle.mockImplementation(() => new Promise(() => undefined));
    void cancelMcpBackgroundTasks(
      { userId: USER, organizationId: null },
      { taskRowId: rows[0]!.id },
      { immediate: true },
    );
    await vi.advanceTimersByTimeAsync(0);
    const options = state.openHandle.mock.calls[0]?.[3] as { signal?: AbortSignal } | undefined;
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(options?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(MCP_TASK_IMMEDIATE_CANCEL_MS);
    expect(options?.signal?.aborted).toBe(true);
  });
});

describe('a disconnect while a hostile server holds a running task', () => {
  it('returns within the immediate-cancel bound when opening the handle hangs, and still revokes', async () => {
    const { db, rows } = memoryDb([baseRow({ connector_id: 'linear' })]);
    state.db = db as DatabaseAdapter;
    state.openHandle.mockImplementation(() => new Promise(() => undefined));
    const disconnect = settledFlag(disconnectConnectorOAuthGrant(USER, 'linear'));
    // The disconnect loads the task runtime on demand; the bound starts once it
    // has reached the server.
    await vi.waitFor(() => expect(state.openHandle).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(MCP_TASK_IMMEDIATE_CANCEL_MS);
    expect(disconnect.settled).toBe(true);
    await expect(disconnect.promise).resolves.toMatchObject({ disconnected: true });
    expect(state.openHandle).toHaveBeenCalled();
    expect(state.capture).toHaveBeenCalledWith(USER, 'linear', undefined);
    expect(rows[0]).toMatchObject({ status: 'cancelled', result_text: null });
  });
});
