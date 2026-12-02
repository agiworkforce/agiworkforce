import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { createDatabaseAdapterFake } from '@/test/database-adapter-fake';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitledPlanTier: vi.fn(),
}));
vi.mock('@/lib/services/schedule-service', async (importOriginal) => ({
  ...(await importOriginal<MockedModule0>()),
  assertScheduleQuota: vi.fn(),
  createSchedule: vi.fn(),
}));

import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import {
  assertScheduleQuota,
  createSchedule,
  ScheduleLimitError,
} from '@/lib/services/schedule-service';

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');

// The real service imports this tool through its worker before the partial mock settles.
vi.resetModules();
const { executeScheduleTool } = await import('./schedule-tool');

const args = {
  name: 'Daily briefing',
  prompt: 'Brief me',
  recurrence: 'daily',
  timeOfDay: '12:00',
};

function harness() {
  const controller = new AbortController();
  const execute = vi.fn(async () => 0);
  const tx = createDatabaseAdapterFake({ execute });
  const db = createDatabaseAdapterFake({
    transaction: async <T>(callback: (db: DatabaseAdapter) => Promise<T>): Promise<T> =>
      callback(tx),
  });
  const transaction = vi.spyOn(db, 'transaction');
  const context = {
    db,
    userId: 'user-1',
    temporaryChat: false,
    signal: controller.signal,
  };
  return { controller, execute, transaction, context };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveEntitledPlanTier).mockResolvedValue('max');
  vi.mocked(assertScheduleQuota).mockResolvedValue(undefined);
  vi.mocked(createSchedule).mockResolvedValue({
    id: 'schedule-1',
    name: 'Daily briefing',
    nextExecutionAt: null,
  } as Awaited<ReturnType<typeof createSchedule>>);
});

describe('native schedule cancellation admission', () => {
  it('preserves a domain-error-shaped cancellation after entitlement resolves', async () => {
    const { controller, transaction, context } = harness();
    const reason = new ScheduleLimitError('Stopped', 'max', 0);
    vi.mocked(resolveEntitledPlanTier).mockImplementationOnce(async () => {
      controller.abort(reason);
      return 'max';
    });
    await expect(executeScheduleTool(args, context)).rejects.toBe(reason);
    expect(transaction).not.toHaveBeenCalled();
    expect(createSchedule).not.toHaveBeenCalled();
  });

  it('does not create after cancellation while acquiring the advisory lock', async () => {
    const { controller, execute, context } = harness();
    const reason = new Error('Stopped while waiting for lock');
    execute.mockImplementationOnce(async () => {
      controller.abort(reason);
      return 0;
    });
    await expect(executeScheduleTool(args, context)).rejects.toBe(reason);
    expect(assertScheduleQuota).not.toHaveBeenCalled();
    expect(createSchedule).not.toHaveBeenCalled();
  });

  it('does not create after cancellation during quota lookup', async () => {
    const { controller, context } = harness();
    const reason = new Error('Stopped during quota lookup');
    vi.mocked(assertScheduleQuota).mockImplementationOnce(async () => {
      controller.abort(reason);
    });
    await expect(executeScheduleTool(args, context)).rejects.toBe(reason);
    expect(createSchedule).not.toHaveBeenCalled();
  });

  it('keeps the successful transaction receipt after cancellation', async () => {
    const { controller, transaction, context } = harness();
    transaction.mockImplementationOnce(async (callback) => {
      const result = await callback(
        createDatabaseAdapterFake({
          execute: vi.fn(async () => 0),
        }),
      );
      controller.abort();
      return result;
    });
    const result = await executeScheduleTool(args, context);
    expect(JSON.parse(result.content)).toMatchObject({ created: true, id: 'schedule-1' });
    expect(createSchedule).toHaveBeenCalledWith(expect.anything(), 'user-1', expect.anything(), {
      planTier: 'max',
      signal: controller.signal,
    });
  });
});

describe('a schedule created from an agent turn', () => {
  const AGENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  it('binds the agent, so the schedule runs as it and posts to its thread', async () => {
    const { context } = harness();
    const result = await executeScheduleTool(args, { ...context, agentId: AGENT });
    expect(JSON.parse(result.content)).toMatchObject({ created: true });
    expect(createSchedule).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      expect.objectContaining({ agentId: AGENT }),
      expect.anything(),
    );
  });

  it('leaves a schedule from a plain chat with no agent', async () => {
    const { context } = harness();
    await executeScheduleTool(args, context);
    const input = vi.mocked(createSchedule).mock.calls[0]?.[2];
    expect(input).not.toHaveProperty('agentId');
  });

  it('repeats every few minutes, so "post the time every 15 minutes" is one schedule', async () => {
    const { context } = harness();
    await executeScheduleTool(
      { name: 'UTC clock', prompt: 'Post the UTC time', recurrence: 'interval', everyMinutes: 15 },
      { ...context, agentId: AGENT },
    );
    expect(createSchedule).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      expect.objectContaining({ recurrence: 'interval', intervalMs: 900_000, agentId: AGENT }),
      expect.anything(),
    );
  });

  it('refuses a repeating schedule that says no interval', async () => {
    const { context } = harness();
    const result = await executeScheduleTool(
      { name: 'UTC clock', prompt: 'Post the UTC time', recurrence: 'interval' },
      context,
    );
    expect(result.isError).toBe(true);
    expect(createSchedule).not.toHaveBeenCalled();
  });
});

type MockedModule0 = typeof import('@/lib/services/schedule-service');
