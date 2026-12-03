import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CloudAgentRunSnapshotPageSchema,
  AGENT_EVENT_SCHEMA_VERSION,
} from '@agiworkforce/cloud-contracts';
import { NextRequest } from 'next/server';

type StoppedRunTurnModule = typeof import('@/app/api/llm/v1/chat/completions/lib/stopped-run-turn');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(() => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(() => null) }));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: vi.fn() }));
vi.mock('@/app/api/llm/v1/chat/completions/lib/stopped-run-turn', async (importOriginal) => ({
  ...(await importOriginal<StoppedRunTurnModule>()),
  recordStoppedRunAssistantTurn: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/cloud-agent-run-service', async () => {
  const { HUMAN_HELD_TASK_STATES } = await vi.importActual<ImportedModule0>(
    '@/lib/services/cloud-agent-run-service',
  );
  return {
    CloudAgentRunNotFoundError: class CloudAgentRunNotFoundError extends Error {},
    HUMAN_HELD_TASK_STATES,
    cancelHumanHeldCloudAgentRun: vi.fn(),
    getCloudAgentRun: vi.fn(),
    isCloudAgentRunHumanHeld: (state: string) =>
      (HUMAN_HELD_TASK_STATES as readonly string[]).includes(state),
    requestCloudAgentRunCancellation: vi.fn(),
  };
});

import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  HUMAN_HELD_TASK_STATES,
  cancelHumanHeldCloudAgentRun,
  getCloudAgentRun,
  requestCloudAgentRunCancellation,
} from '@/lib/services/cloud-agent-run-service';
import { recordStoppedRunAssistantTurn } from '@/app/api/llm/v1/chat/completions/lib/stopped-run-turn';
import { GET, OPTIONS, POST } from '@/app/api/llm/v1/chat/completions/runs/[runId]/route';

const db = { query: vi.fn() };
const run = {
  id: '0190a000-0000-7000-8000-000000000001',
  userId: 'user-1',
  requestId: 'agi.chat.web.send.turn-1',
  conversationId: '0190a000-0000-7000-8000-000000000099',
  originSurface: 'web',
  workMode: 'agiwork',
  state: 'running',
  provider: 'anthropic',
  model: 'claude-test',
  lastEventSequence: 2,
  cancellationRequestedAt: null,
  completedAt: null,
  createdAt: '2026-07-17T20:00:00.000Z',
  updatedAt: '2026-07-17T20:00:01.000Z',
};
const event = {
  schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
  sessionId: run.conversationId,
  turnId: run.requestId,
  sequence: 2,
  emittedAtMs: 1_752_780_000_000,
  event: { type: 'lifecycle', phase: 'started' },
};
const context = { params: Promise.resolve({ runId: run.id }) };

describe('/api/llm/v1/chat/completions/runs/[runId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUserScopedDb).mockResolvedValue({ db, userId: 'user-1' } as never);
  });

  it('returns owner-scoped state plus canonical events after a cursor', async () => {
    vi.mocked(getCloudAgentRun).mockResolvedValue({ run, events: [event] } as never);

    const response = await GET(
      new NextRequest(
        `http://localhost/api/llm/v1/chat/completions/runs/${run.id}?after=1&limit=50`,
      ),
      context,
    );

    expect(response.status).toBe(200);
    expect(getCloudAgentRun).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      runId: run.id,
      afterSequence: 1,
      limit: 50,
    });
    const body = await response.json();
    expect(() => CloudAgentRunSnapshotPageSchema.parse(body)).not.toThrow();
    expect(body).toMatchObject({
      run: { id: run.id, state: 'running' },
      events: [event],
      nextAfterSequence: 2,
    });
  });

  it('advances the replay cursor only through events included in this page', async () => {
    vi.mocked(getCloudAgentRun).mockResolvedValue({
      run: { ...run, lastEventSequence: 100 },
      events: [event],
    } as never);

    const response = await GET(
      new NextRequest(
        `http://localhost/api/llm/v1/chat/completions/runs/${run.id}?after=1&limit=1`,
      ),
      context,
    );

    await expect(response.json()).resolves.toMatchObject({ nextAfterSequence: 2 });
  });

  it('allows authenticated Desktop and Mobile clients to read the reconnect cursor', async () => {
    vi.mocked(getCloudAgentRun).mockResolvedValue({ run, events: [] } as never);
    const url = `http://localhost/api/llm/v1/chat/completions/runs/${run.id}`;

    const response = await GET(
      new NextRequest(url, { headers: { Origin: 'https://tauri.localhost' } }),
      context,
    );
    const preflight = OPTIONS(
      new NextRequest(url, {
        method: 'OPTIONS',
        headers: { Origin: 'https://tauri.localhost' },
      }),
    );

    expect(response.headers.get('access-control-allow-origin')).toBe('https://tauri.localhost');
    expect(response.headers.get('access-control-allow-credentials')).toBe('true');
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('https://tauri.localhost');
  });

  it('does not disclose a missing or cross-tenant run', async () => {
    vi.mocked(getCloudAgentRun).mockResolvedValue(null);

    const response = await GET(
      new NextRequest(`http://localhost/api/llm/v1/chat/completions/runs/${run.id}`),
      context,
    );

    expect(response.status).toBe(404);
  });

  it('refuses a resumed follow whose current token belongs to another user', async () => {
    vi.mocked(getUserScopedDb).mockResolvedValue({ db, userId: 'user-2' } as never);
    vi.mocked(getCloudAgentRun).mockResolvedValue(null);

    const response = await GET(
      new NextRequest(
        `http://localhost/api/llm/v1/chat/completions/runs/${run.id}?after=150&limit=100`,
      ),
      context,
    );

    expect(getCloudAgentRun).toHaveBeenCalledWith(db, {
      userId: 'user-2',
      runId: run.id,
      afterSequence: 150,
      limit: 100,
    });
    expect(response.status).toBe(404);
  });

  it('records an authenticated cancellation request', async () => {
    vi.mocked(requestCloudAgentRunCancellation).mockResolvedValue({
      ...run,
      cancellationRequestedAt: '2026-07-17T20:00:02.000Z',
    } as never);

    const response = await POST(
      new NextRequest(`http://localhost/api/llm/v1/chat/completions/runs/${run.id}`, {
        method: 'POST',
      }),
      context,
    );

    expect(response.status).toBe(202);
    expect(requestCloudAgentRunCancellation).toHaveBeenCalledWith(db, {
      userId: 'user-1',
      runId: run.id,
    });
    await expect(response.json()).resolves.toMatchObject({
      run: {
        state: 'running',
        cancellationRequestedAt: '2026-07-17T20:00:02.000Z',
      },
    });
    expect(cancelHumanHeldCloudAgentRun).not.toHaveBeenCalled();
  });

  it('records the turn as stopped by the person once the cancel request is stored', async () => {
    vi.mocked(getUserScopedDb).mockResolvedValue({
      db,
      userId: 'user-1',
      organizationId: '0190a000-0000-7000-8000-0000000000aa',
    } as never);
    vi.mocked(requestCloudAgentRunCancellation).mockResolvedValue({
      ...run,
      cancellationRequestedAt: '2026-07-17T20:00:02.000Z',
    } as never);

    const response = await POST(
      new NextRequest(`http://localhost/api/llm/v1/chat/completions/runs/${run.id}`, {
        method: 'POST',
      }),
      context,
    );

    expect(response.status).toBe(202);
    expect(recordStoppedRunAssistantTurn).toHaveBeenCalledWith({
      userId: 'user-1',
      organizationId: '0190a000-0000-7000-8000-0000000000aa',
      runId: run.id,
    });
    expect(vi.mocked(recordStoppedRunAssistantTurn).mock.invocationCallOrder[0]).toBeGreaterThan(
      vi.mocked(requestCloudAgentRunCancellation).mock.invocationCallOrder[0]!,
    );
  });

  it('records no stop when only the run is read', async () => {
    vi.mocked(getCloudAgentRun).mockResolvedValue({ run, events: [event] } as never);

    await GET(
      new NextRequest(`http://localhost/api/llm/v1/chat/completions/runs/${run.id}`),
      context,
    );

    expect(recordStoppedRunAssistantTurn).not.toHaveBeenCalled();
  });

  it('ends a run parked on a person at once, for every state that parks one', async () => {
    for (const parked of HUMAN_HELD_TASK_STATES) {
      vi.clearAllMocks();
      vi.mocked(getUserScopedDb).mockResolvedValue({ db, userId: 'user-1' } as never);
      vi.mocked(requestCloudAgentRunCancellation).mockResolvedValue({
        ...run,
        state: 'awaiting_input',
        workState: parked,
        cancellationRequestedAt: '2026-07-17T20:00:02.000Z',
      } as never);
      vi.mocked(cancelHumanHeldCloudAgentRun).mockResolvedValue({
        ...run,
        state: 'cancelled',
        workState: 'cancelled',
        cancellationRequestedAt: '2026-07-17T20:00:02.000Z',
      } as never);

      const response = await POST(
        new NextRequest(`http://localhost/api/llm/v1/chat/completions/runs/${run.id}`, {
          method: 'POST',
        }),
        context,
      );

      expect(response.status).toBe(202);
      expect(cancelHumanHeldCloudAgentRun).toHaveBeenCalledWith(db, {
        userId: 'user-1',
        runId: run.id,
      });
      await expect(response.json()).resolves.toMatchObject({ run: { state: 'cancelled' } });
    }
  });
});

type ImportedModule0 = typeof import('@/lib/services/cloud-agent-run-service');
