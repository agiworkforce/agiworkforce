// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  heartbeatTask: vi.fn(),
  limit: vi.fn(async (..._args: unknown[]) => null),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  withRateLimit: mocks.limit,
}));
vi.mock('@/lib/improvement/tasks', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  heartbeatTask: mocks.heartbeatTask,
}));

import { ImprovementTaskNotFoundError } from '@/lib/improvement/tasks';

import { ID, LEASE, TOKEN, send } from '../../../__tests__/runner-request';
import { POST } from './route';

const PATH = `/api/improvement/runner/tasks/${ID}/heartbeat`;
const BODY = { leaseToken: LEASE, spentMicrousd: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('IMPROVEMENT_RUNNER_TOKEN', TOKEN);
});
afterEach(() => vi.unstubAllEnvs());

describe('a runner’s heartbeat', () => {
  it('passes on whether to stop, limited by the task only this runner holds', async () => {
    mocks.heartbeatTask.mockResolvedValue({ stop: true, reason: 'gone' });
    const response = await send(POST, PATH, BODY);
    expect(await response.json()).toEqual({ stop: true, reason: 'gone' });
    expect(mocks.heartbeatTask).toHaveBeenCalledWith(expect.anything(), ID, BODY);
    expect(mocks.limit).toHaveBeenCalledWith(expect.anything(), 'improvement-runner', `task:${ID}`);
  });

  it('answers "not found" for a task that is not one', async () => {
    expect((await send(POST, PATH, BODY, { id: 'x' })).status).toBe(404);
    mocks.heartbeatTask.mockRejectedValue(new ImprovementTaskNotFoundError(ID));
    expect((await send(POST, PATH, BODY)).status).toBe(404);
  });

  it('refuses a spend that is not a whole amount of money', async () => {
    for (const spentMicrousd of [-1, 0.5, 'all', 1e12]) {
      expect((await send(POST, PATH, { ...BODY, spentMicrousd })).status).toBe(400);
    }
    expect(mocks.heartbeatTask).not.toHaveBeenCalled();
  });
});
