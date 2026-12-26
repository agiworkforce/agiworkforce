// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  recordTaskStep: vi.fn(),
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
  recordTaskStep: mocks.recordTaskStep,
}));

import { ID, LEASE, TOKEN, send } from '../../../__tests__/runner-request';
import { POST } from './route';

const PATH = `/api/improvement/runner/tasks/${ID}/steps`;
const BODY = { leaseToken: LEASE, step: 'tests', state: 'passed', summary: 'x', durationMs: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('IMPROVEMENT_RUNNER_TOKEN', TOKEN);
});
afterEach(() => vi.unstubAllEnvs());

describe('a step a runner reports', () => {
  it('is taken from the runner that holds the task', async () => {
    mocks.recordTaskStep.mockResolvedValue({ recorded: true, stop: false, reason: null });
    const response = await send(POST, PATH, BODY);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ stop: false, reason: null });
  });

  it('is refused as a conflict once the lease is lost, which is how the runner knows to stop', async () => {
    mocks.recordTaskStep.mockResolvedValue({ recorded: false, stop: true, reason: 'gone' });
    expect((await send(POST, PATH, BODY)).status).toBe(409);
  });

  it('is refused when it names a step that does not exist', async () => {
    expect((await send(POST, PATH, { ...BODY, step: 'deploy' })).status).toBe(400);
    expect(mocks.recordTaskStep).not.toHaveBeenCalled();
  });
});
