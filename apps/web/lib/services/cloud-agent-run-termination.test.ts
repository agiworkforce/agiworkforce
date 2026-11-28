import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const order = vi.hoisted(() => [] as string[]);
const mocks = vi.hoisted(() => ({
  appendCloudAgentEvents: vi.fn(),
  requestCloudAgentRunCancellation: vi.fn(),
  cancelWorld: vi.fn(),
}));
vi.mock('./cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  appendCloudAgentEvents: mocks.appendCloudAgentEvents,
  requestCloudAgentRunCancellation: mocks.requestCloudAgentRunCancellation,
}));
vi.mock('workflow/api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRun: () => ({ cancel: mocks.cancelWorld }),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  DURABLE_STREAM_SILENT_CODE,
  DURABLE_STREAM_SILENT_MESSAGE,
} from '@/lib/workflows/durable-stream-bounds';
import { endStalledCloudAgentRun } from './cloud-agent-run-termination';

const RUN = {
  runId: '0190a000-0000-7000-8000-0000000000aa',
  userId: 'user-1',
  workflowRunId: 'wrun_1',
  message: DURABLE_STREAM_SILENT_MESSAGE,
  code: DURABLE_STREAM_SILENT_CODE,
  summary: 'Stopped reporting progress.',
};

function database() {
  const query = vi.fn(async (sql: string) => {
    order.push('read-row');
    return sql.includes('from public.cloud_agent_runs')
      ? [{ conversation_id: 'c-1', request_id: 'turn-1', model: 'm', last_event_sequence: 24 }]
      : [];
  });
  const execute = vi.fn(async () => 0);
  return { db: { query, execute } as unknown as DatabaseAdapter, query, execute };
}

describe('endStalledCloudAgentRun', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    order.length = 0;
    mocks.requestCloudAgentRunCancellation.mockImplementation(async () => {
      order.push('request-cancel');
    });
    mocks.cancelWorld.mockImplementation(async () => {
      order.push('cancel-world');
    });
    mocks.appendCloudAgentEvents.mockImplementation(async () => {
      order.push('journal');
    });
  });

  it('records the run cancellation the running step polls, before anything else', async () => {
    const { db } = database();

    await endStalledCloudAgentRun(db, RUN);

    expect(mocks.requestCloudAgentRunCancellation).toHaveBeenCalledWith(db, {
      userId: RUN.userId,
      runId: RUN.runId,
    });
    expect(order).toEqual(['request-cancel', 'cancel-world', 'read-row', 'journal']);
  });

  it('still ends the run when the cancellation cannot be recorded, and never touches billing', async () => {
    mocks.requestCloudAgentRunCancellation.mockRejectedValueOnce(new Error('database away'));
    const { db, query, execute } = database();

    await endStalledCloudAgentRun(db, RUN);

    expect(order).toEqual(['cancel-world', 'read-row', 'journal']);
    expect(query).toHaveBeenCalledTimes(1);
    expect(execute).not.toHaveBeenCalled();
  });

  it('tells the person what happened in one line, without claiming nothing was charged', () => {
    expect(DURABLE_STREAM_SILENT_MESSAGE).not.toMatch(/charg/i);
    expect(DURABLE_STREAM_SILENT_MESSAGE.split(/[.;]\s/)).toHaveLength(1);
  });
});
