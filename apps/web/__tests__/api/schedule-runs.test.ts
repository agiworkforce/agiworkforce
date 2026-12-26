import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SCHEDULED_RUN_BUDGET_MS, SCHEDULED_RUN_LEASE_SECONDS } from '@/lib/deadline-policy';
import { NextRequest } from 'next/server';

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(() => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(() => null) }));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: vi.fn() }));
vi.mock('@/lib/services/schedule-service', async (importOriginal) => ({
  ...(await importOriginal<ScheduleServiceModule>()),
  ScheduleConflictError: class ScheduleConflictError extends Error {},
  ScheduleNotFoundError: class ScheduleNotFoundError extends Error {},
  ScheduleValidationError: class ScheduleValidationError extends Error {},
  createManualScheduleRun: vi.fn(),
  listScheduleRuns: vi.fn(),
  mapScheduleRun: (row: unknown) => row,
  processClaimedScheduleRun: vi.fn(),
}));
vi.mock('@/lib/services/scheduled-agent-executor', () => ({ executeScheduledAgent: vi.fn() }));

import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  ScheduleNotFoundError,
  createManualScheduleRun,
  listScheduleRuns,
  processClaimedScheduleRun,
} from '@/lib/services/schedule-service';
import { GET, POST } from '@/app/api/schedules/[id]/runs/route';
type ScheduleServiceModule = typeof import('@/lib/services/schedule-service');

const db = { query: vi.fn() };
const context = { params: Promise.resolve({ id: 'task-1' }) };

describe('/api/schedules/[id]/runs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUserScopedDb).mockResolvedValue({ db, userId: 'user-1' } as never);
    vi.mocked(listScheduleRuns).mockResolvedValue([]);
  });

  it('clamps pagination and delegates history through the owner-scoped service', async () => {
    const response = await GET(
      new NextRequest('http://localhost/api/schedules/task-1/runs?limit=500&offset=-3'),
      context,
    );
    expect(response.status).toBe(200);
    expect(listScheduleRuns).toHaveBeenCalledWith(db, 'user-1', 'task-1', {
      limit: 100,
      offset: 0,
    });
  });

  it('returns the chat each run wrote into, so every surface can open it', async () => {
    vi.mocked(listScheduleRuns).mockResolvedValueOnce([
      { id: 'run-2', taskId: 'task-1', status: 'success', conversationId: 'conv-1' },
      { id: 'run-1', taskId: 'task-1', status: 'failed', conversationId: null },
    ] as never);

    const response = await GET(
      new NextRequest('http://localhost/api/schedules/task-1/runs?limit=2'),
      context,
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { runs: Array<{ conversationId: string | null }> };
    expect(body.runs.map((run) => run.conversationId)).toEqual(['conv-1', null]);
  });

  it('does not disclose a cross-user schedule', async () => {
    vi.mocked(listScheduleRuns).mockRejectedValueOnce(new ScheduleNotFoundError('not found'));
    const response = await GET(
      new NextRequest('http://localhost/api/schedules/task-1/runs'),
      context,
    );
    expect(response.status).toBe(404);
  });

  it('requires a caller idempotency key before executing a manual run', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/schedules/task-1/runs', { method: 'POST' }),
      context,
    );
    expect(response.status).toBe(400);
    expect(createManualScheduleRun).not.toHaveBeenCalled();
  });

  it('maps a malformed caller idempotency key to a validation response', async () => {
    const { ScheduleValidationError } = await import('@/lib/services/schedule-service');
    vi.mocked(createManualScheduleRun).mockRejectedValueOnce(
      new ScheduleValidationError('Idempotency-Key must be URL-safe'),
    );

    const response = await POST(
      new NextRequest('http://localhost/api/schedules/task-1/runs', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'bad key!' },
      }),
      context,
    );
    expect(response.status).toBe(400);
  });

  it('returns the terminal run after executing a newly claimed manual occurrence', async () => {
    const claimed = { runId: 'run-1', task: { id: 'task-1' } };
    vi.mocked(createManualScheduleRun).mockResolvedValue({
      claim: claimed,
      replay: false,
    } as never);
    vi.mocked(processClaimedScheduleRun).mockResolvedValue({
      id: 'run-1',
      taskId: 'task-1',
      status: 'success',
      conversationId: 'conv-1',
    } as never);

    const response = await POST(
      new NextRequest('http://localhost/api/schedules/task-1/runs', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'request-12345678' },
      }),
      context,
    );
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      run: { status: 'success', conversationId: 'conv-1' },
    });
    expect(createManualScheduleRun).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ leaseSeconds: SCHEDULED_RUN_LEASE_SECONDS }),
    );
    expect(processClaimedScheduleRun).toHaveBeenCalledWith(
      expect.anything(),
      claimed,
      expect.anything(),
      expect.objectContaining({ timeoutMs: SCHEDULED_RUN_BUDGET_MS }),
    );
  });

  it('keeps the run going when the person closes the page', async () => {
    const claimed = { runId: 'run-1', task: { id: 'task-1' } };
    vi.mocked(createManualScheduleRun).mockResolvedValue({
      claim: claimed,
      replay: false,
    } as never);
    const page = new AbortController();
    let runSignal: AbortSignal | undefined;
    vi.mocked(processClaimedScheduleRun).mockImplementation(async (_db, _claim, _run, options) => {
      page.abort();
      runSignal = options.signal;
      return { id: 'run-1', taskId: 'task-1', status: 'success' } as never;
    });

    await POST(
      new NextRequest('http://localhost/api/schedules/task-1/runs', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'request-12345678' },
        signal: page.signal,
      }),
      context,
    );

    expect(processClaimedScheduleRun).toHaveBeenCalledOnce();
    expect(runSignal?.aborted ?? false).toBe(false);
  });

  it('replays a completed manual occurrence without executing it twice', async () => {
    vi.mocked(createManualScheduleRun).mockResolvedValue({
      replay: true,
      run: { id: 'run-1', status: 'success' },
    } as never);

    const response = await POST(
      new NextRequest('http://localhost/api/schedules/task-1/runs', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'request-12345678' },
      }),
      context,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ replay: true });
    expect(processClaimedScheduleRun).not.toHaveBeenCalled();
  });

  it('reports an in-progress idempotent replay as a conflict', async () => {
    vi.mocked(createManualScheduleRun).mockResolvedValue({
      replay: true,
      run: { id: 'run-1', status: 'running' },
    } as never);

    const response = await POST(
      new NextRequest('http://localhost/api/schedules/task-1/runs', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'request-12345678' },
      }),
      context,
    );

    expect(response.status).toBe(409);
    expect(processClaimedScheduleRun).not.toHaveBeenCalled();
  });
});
