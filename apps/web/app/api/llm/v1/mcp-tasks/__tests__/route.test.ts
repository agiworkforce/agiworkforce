import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  ListMcpBackgroundTasksResponseSchema,
  mcpBackgroundTasksPath,
} from '@agiworkforce/cloud-contracts';

const mocks = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
  list: vi.fn(),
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
vi.mock('@/lib/connectors/mcp-background-tasks', async (importOriginal) => ({
  ...(await importOriginal<BackgroundTasksModule>()),
  listMcpBackgroundTasks: mocks.list,
}));

import { GET } from '../route';

type BackgroundTasksModule = typeof import('@/lib/connectors/mcp-background-tasks');
type RateLimitModule = typeof import('@/lib/rate-limit');
type RlsDbModule = typeof import('@/lib/server/rls-db');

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
});

describe('GET /api/llm/v1/mcp-tasks', () => {
  it('lists a conversation’s tasks without their result or server handle', async () => {
    mocks.list.mockResolvedValue([taskRow('working')]);
    const response = await GET(
      new NextRequest(`http://localhost${mcpBackgroundTasksPath(CONVERSATION)}`),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    const parsed = ListMcpBackgroundTasksResponseSchema.parse(body);
    expect(parsed.tasks).toEqual([
      expect.objectContaining({ id: TASK, status: 'working', statusMessage: 'Reading accounts' }),
    ]);
    expect(JSON.stringify(body)).not.toContain('secret-task-handle');
    expect(JSON.stringify(body)).not.toContain('a result the list never shows');
    expect(mocks.list).toHaveBeenCalledWith(db, 'user-1', CONVERSATION);
  });

  it('refuses a request without a conversation id', async () => {
    const response = await GET(new NextRequest('http://localhost/api/llm/v1/mcp-tasks'));
    expect(response.status).toBe(400);
  });
});
