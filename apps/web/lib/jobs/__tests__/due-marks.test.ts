import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';

type LoggerModule = typeof import('@/lib/logger');
type KeyValueModule = typeof import('@/lib/server/key-value');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
const mocks = vi.hoisted(() => ({ getKeyValueStore: vi.fn() }));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: mocks.getKeyValueStore,
}));

import { JOB_DUE_MARKS_KEY, markJobDue, takeDueJobMarks } from '../due-marks';
import { enqueueJob, failJob, retryDeadJob } from '../job-service';

const MINUTE = 60_000;
let store: KeyValueStore;

function database(rows: unknown[] = [{ id: 'job-1', status: 'queued' }]): DatabaseAdapter {
  return {
    query: vi.fn(async () => rows),
    execute: vi.fn(async () => 1),
  } as unknown as DatabaseAdapter;
}

const job = {
  kind: 'email.schedule-completed',
  userId: 'user-1',
  idempotencyKey: 'schedule-email:run-1',
  payload: { runId: 'run-1' },
} as const;

beforeEach(() => {
  store = createMemoryKeyValueStore();
  mocks.getKeyValueStore.mockReturnValue(store);
  vi.stubEnv('AGI_DB_LOW_POWER', '1');
});
afterEach(() => vi.unstubAllEnvs());

describe('what the job drain learns without the database', () => {
  it('learns of a job once, as soon as it is queued', async () => {
    expect(await takeDueJobMarks()).toBe(false);
    await enqueueJob(database(), job);
    expect(await takeDueJobMarks()).toBe(true);
    expect(await takeDueJobMarks()).toBe(false);
  });

  it('learns of a later job only when it falls due', async () => {
    const dueAt = Date.now() + 10 * MINUTE;
    await enqueueJob(database(), { ...job, runAfter: new Date(dueAt) });
    expect(await takeDueJobMarks(dueAt - 1)).toBe(false);
    expect(await takeDueJobMarks(dueAt)).toBe(true);
  });

  it('learns of a failed job when its next attempt falls due', async () => {
    const before = Date.now();
    await failJob(
      database(),
      { id: 'job-1', queue: 'email', attempts: 1, maxAttempts: 6 },
      new Error('mail server busy'),
      { random: () => 1 },
    );
    expect(await takeDueJobMarks(before)).toBe(false);
    expect(await takeDueJobMarks(before + 24 * 60 * MINUTE)).toBe(true);
  });

  it('learns of a dead job an operator queued again', async () => {
    await retryDeadJob(database(), 'job-1');
    expect(await takeDueJobMarks()).toBe(true);
  });

  it('marks nothing for a job that was already queued, and nothing outside low power', async () => {
    const repeated = database();
    vi.mocked(repeated.query).mockResolvedValueOnce([]);
    await enqueueJob(repeated, job);
    expect(await takeDueJobMarks()).toBe(false);

    vi.stubEnv('AGI_DB_LOW_POWER', '0');
    await enqueueJob(database(), job);
    expect(await store.sortedSize(JOB_DUE_MARKS_KEY)).toBe(0);
  });

  it('never fails the job it marks, and leaves it to the hourly run, when the store is down', async () => {
    mocks.getKeyValueStore.mockImplementation(() => {
      throw new Error('store down');
    });
    await expect(markJobDue('job-1', Date.now())).resolves.toBeUndefined();
    await expect(enqueueJob(database(), job)).resolves.toMatchObject({ created: true });
    expect(await takeDueJobMarks()).toBe(false);
  });
});
