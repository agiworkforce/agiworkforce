import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../mcp-background-task-jobs', async (importOriginal) => ({
  ...(await importOriginal<JobsModule>()),
  cancelMcpBackgroundTasksQuietly: vi.fn(async () => undefined),
  enqueueMcpTaskPoll: vi.fn(async () => true),
}));

type JobsModule = typeof import('../mcp-background-task-jobs');

import { recoverMcpBackgroundTasks } from '../mcp-background-task-recovery';
import { MCP_TASK_HOST_MAX_LIFETIME_DAYS } from '../mcp-background-task-retention';

describe('the recovery prune', () => {
  it('removes a finished result of a turn with no conversation at the task TTL, capped by the host', async () => {
    const executed: { sql: string; params: unknown[] }[] = [];
    const db = {
      query: vi.fn(async () => []),
      execute: vi.fn(async (sql: string, params: unknown[]) => {
        executed.push({ sql, params });
        return 0;
      }),
    };
    await recoverMcpBackgroundTasks(db as never);
    const prune = executed.find((entry) =>
      entry.sql.includes('delete from public.mcp_background_tasks'),
    );
    const where = prune?.sql.replace(/\s+/g, ' ') ?? '';
    expect(where).toContain('conversation_id is null and delivered_at is null');
    expect(where).toContain("status not in ('working', 'input_required')");
    expect(where).toContain('least(coalesce(ttl_ms, $4), $4)');
    expect(prune?.params[3]).toBe(MCP_TASK_HOST_MAX_LIFETIME_DAYS * 24 * 60 * 60_000);
  });
});
