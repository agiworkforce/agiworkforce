import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

type ClaimedUserScopeDbModule = typeof import('@/lib/server/claimed-user-scope-db');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ClaimedUserScopeDbModule>()),
  createClaimedUserScopedDb: vi.fn((db: DatabaseAdapter) => db),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { toolApprovalActionHash } from '@/app/api/llm/v1/chat/completions/lib/tool-approval-action';
import {
  ScheduleConflictError,
  ScheduleValidationError,
  claimScheduleRunApproval,
  mapScheduleRun,
} from '../schedule-service';

type LoggerModule = typeof import('@/lib/logger');

const USER = 'user-1';
const AGENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const NOW = new Date('2026-07-15T12:00:10.000Z');

const checkpoint = {
  sessionId: 'session-1',
  turnId: 'turn-1',
  nextEventSequence: 3,
  completedSteps: 1,
  messages: [],
  pendingToolCalls: [
    {
      id: 'call-1',
      qualifiedName: 'gmail__send_email',
      args: { to: 'ceo@example.com', body: 'Quarterly numbers' },
      approvalScopes: [],
    },
  ],
  route: { provider: 'p', providerModelId: 'm', modelKey: 'k', routeId: 'r' },
  sensitiveContextPresent: false,
};
const RIGHT_HASH = toolApprovalActionHash(checkpoint, checkpoint.pendingToolCalls[0]!);
const OTHER_HASH = toolApprovalActionHash(checkpoint, {
  ...checkpoint.pendingToolCalls[0]!,
  args: { to: 'attacker@example.net', body: 'Quarterly numbers' },
});

const taskRow = (agentId: string | null) => ({
  id: 'task-1',
  user_id: USER,
  organization_id: null,
  project_id: null,
  agent_id: agentId,
  name: 'Send the numbers',
  description: null,
  schedule_type: 'interval',
  cron_expression: null,
  execute_at: null,
  interval_ms: 900_000,
  timezone: 'UTC',
  is_enabled: false,
  expires_at: null,
  max_executions: null,
  execution_count: 1,
  action_type: 'agent',
  action_config: null,
  prompt: 'Send the numbers',
  model: 'auto',
  status: 'paused',
  last_executed_at: null,
  next_execution_at: null,
  last_error: null,
  metadata: null,
  created_at: '2026-07-01T00:00:00.000Z',
  updated_at: '2026-07-15T12:00:00.000Z',
  paused_reason: 'approval_required',
});

const runRow = {
  id: 'run-1',
  task_id: 'task-1',
  status: 'awaiting_approval',
  trigger_source: 'schedule',
  scheduled_for: '2026-07-15T12:00:00.000Z',
  started_at: '2026-07-15T12:00:00.000Z',
  completed_at: null,
  duration_ms: null,
  result: { text: 'Waiting' },
  error: null,
  idempotency_key: 'schedule:x',
  lease_expires_at: null,
  attempt_count: 1,
  approval_checkpoint: checkpoint,
  approval_request: {
    toolCalls: [{ id: 'call-1', name: 'gmail__send_email', summary: 'Send an email', input: null }],
  },
  approval_requested_at: '2026-07-15T12:00:05.000Z',
  approval_expires_at: '2026-07-16T12:00:05.000Z',
};

function database(agentId: string | null) {
  const resumed = vi.fn();
  const query = async (sql: string) => {
    if (sql.includes('from scheduled_tasks where id = $1')) return [taskRow(agentId)];
    if (sql.includes('from scheduled_task_runs where id = $1')) return [runRow];
    if (sql.includes("set status = 'running'")) {
      resumed();
      return [{ ...runRow, status: 'running', approval_checkpoint: null }];
    }
    return [];
  };
  const db = {
    query,
    execute: vi.fn(),
    transaction: async <T>(callback: (tx: DatabaseAdapter) => Promise<T>) =>
      callback(db as unknown as DatabaseAdapter),
  } as unknown as DatabaseAdapter;
  return { db, resumed };
}

function claim(
  db: DatabaseAdapter,
  approval: { decision: 'approved' | 'rejected'; actionHashes?: Record<string, string> },
) {
  return claimScheduleRunApproval(db, {
    userId: USER,
    taskId: 'task-1',
    runId: 'run-1',
    approval: { ...approval, toolCallIds: ['call-1'] },
    now: NOW,
  });
}

describe('approving a scheduled step is bound to the exact action', () => {
  it('refuses an approval of an agent-bound run that names no action', async () => {
    const { db, resumed } = database(AGENT);
    await expect(claim(db, { decision: 'approved' })).rejects.toBeInstanceOf(
      ScheduleValidationError,
    );
    expect(resumed).not.toHaveBeenCalled();
  });

  it('refuses an approval whose hash belongs to a different action, and does not resume', async () => {
    const { db, resumed } = database(AGENT);
    await expect(
      claim(db, { decision: 'approved', actionHashes: { 'call-1': OTHER_HASH } }),
    ).rejects.toBeInstanceOf(ScheduleConflictError);
    expect(resumed).not.toHaveBeenCalled();
  });

  it('resumes an agent-bound run once the approval names the action it was shown', async () => {
    const { db, resumed } = database(AGENT);
    const { resume } = await claim(db, {
      decision: 'approved',
      actionHashes: { 'call-1': RIGHT_HASH },
    });
    expect(resume.decision).toBe('approved');
    expect(resumed).toHaveBeenCalledTimes(1);
  });

  it('lets a denial through with no hash, since a denial authorises nothing', async () => {
    const { db, resumed } = database(AGENT);
    const { resume } = await claim(db, { decision: 'rejected' });
    expect(resume.decision).toBe('rejected');
    expect(resumed).toHaveBeenCalledTimes(1);
  });

  it('keeps the hash optional for a run no agent owns, as the chat approval does', async () => {
    const { db } = database(null);
    await expect(claim(db, { decision: 'approved' })).resolves.toMatchObject({
      resume: { decision: 'approved' },
    });
  });

  it('still refuses a wrong hash on a run no agent owns', async () => {
    const { db } = database(null);
    await expect(
      claim(db, { decision: 'approved', actionHashes: { 'call-1': OTHER_HASH } }),
    ).rejects.toBeInstanceOf(ScheduleConflictError);
  });
});

describe('the pending approval a client shows', () => {
  it('carries the hash of each action, computed from the paused checkpoint', () => {
    const run = mapScheduleRun({ ...runRow } as unknown as Parameters<typeof mapScheduleRun>[0]);
    expect(run.pendingApproval?.toolCalls[0]?.actionHash).toBe(RIGHT_HASH);
  });
});
