import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  CancelMcpBackgroundTaskResponseSchema,
  mcpBackgroundTaskCancelPath,
} from '@agiworkforce/cloud-contracts';

const mocks = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
  csrf: vi.fn(),
  read: vi.fn(),
  cancel: vi.fn(),
  audit: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: mocks.csrf,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: mocks.audit,
}));
vi.mock('@/lib/connectors/mcp-background-tasks', async (importOriginal) => ({
  ...(await importOriginal<BackgroundTasksModule>()),
  readMcpBackgroundTask: mocks.read,
}));
vi.mock('@/lib/connectors/mcp-background-task-jobs', async (importOriginal) => ({
  ...(await importOriginal<TaskJobsModule>()),
  cancelMcpBackgroundTasks: mocks.cancel,
}));

import { POST } from './route';

type SecurityAuditModule = typeof import('@/lib/security-audit');
type BackgroundTasksModule = typeof import('@/lib/connectors/mcp-background-tasks');
type RateLimitModule = typeof import('@/lib/rate-limit');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type CsrfModule = typeof import('@/lib/csrf');
type TaskJobsModule = typeof import('@/lib/connectors/mcp-background-task-jobs');

const CONVERSATION = '0190a000-0000-4000-8000-0000000000c1';
const TASK = '0190a000-0000-4000-8000-000000000001';
const db = { query: vi.fn() };

function taskRow(status: string) {
  const now = new Date().toISOString();
  return {
    id: TASK,
    user_id: 'user-1',
    organization_id: 'org-1',
    conversation_id: CONVERSATION,
    run_id: null,
    turn_id: 'turn-1',
    tool_call_id: 'call-1',
    connector_id: 'fixture-crm',
    tool_name: 'research_account',
    task_id: 'secret-task-handle',
    status,
    status_message: 'Reading accounts',
    google_user_data: false,
    poll_interval_ms: 5_000,
    ttl_ms: null,
    poll_seq: 1,
    poll_failures: 0,
    next_poll_at: now,
    result_text: 'a result the list never shows',
    result_is_error: false,
    error_text: null,
    cancel_requested_at: status === 'cancelled' ? now : null,
    delivered_at: null,
    server_created_at: now,
    created_at: now,
    updated_at: now,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserScopedDb.mockResolvedValue({ db, userId: 'user-1', organizationId: 'org-1' });
  mocks.csrf.mockResolvedValue(null);
});

describe('POST /api/llm/v1/mcp-tasks/:id/cancel', () => {
  function post(id = TASK) {
    return POST(
      new NextRequest(`http://localhost${mcpBackgroundTaskCancelPath(id)}`, { method: 'POST' }),
      {
        params: Promise.resolve({ id }),
      },
    );
  }

  it('cancels the caller’s task now and returns its state', async () => {
    mocks.read
      .mockResolvedValueOnce(taskRow('working'))
      .mockResolvedValueOnce(taskRow('cancelled'));
    const response = await post();
    expect(response.status).toBe(200);
    expect(mocks.cancel).toHaveBeenCalledWith(
      { userId: 'user-1', organizationId: 'org-1' },
      { taskRowId: TASK },
      { immediate: true },
    );
    expect(CancelMcpBackgroundTaskResponseSchema.parse(await response.json()).task.status).toBe(
      'cancelled',
    );
    expect(mocks.audit).toHaveBeenCalled();
  });

  it('answers not found for a task the caller does not own', async () => {
    mocks.read.mockResolvedValue(null);
    expect((await post()).status).toBe(404);
    expect(mocks.cancel).not.toHaveBeenCalled();
  });

  it('refuses without the CSRF token', async () => {
    mocks.csrf.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await post()).status).toBe(403);
    expect(mocks.cancel).not.toHaveBeenCalled();
  });
});
