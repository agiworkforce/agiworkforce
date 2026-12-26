// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  finishTask: vi.fn(),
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
  finishTask: mocks.finishTask,
}));

import { ID, LEASE, TOKEN, send } from '../../../__tests__/runner-request';
import { POST } from './route';

const PATH = `/api/improvement/runner/tasks/${ID}/finish`;
const BODY = { outcome: 'failed', leaseToken: LEASE, spentMicrousd: 0, reason: 'x' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('IMPROVEMENT_RUNNER_TOKEN', TOKEN);
});
afterEach(() => vi.unstubAllEnvs());

describe('a result a runner hands in', () => {
  it('says whether it was used, so a repeated one is not an error', async () => {
    mocks.finishTask.mockResolvedValue({ accepted: false, state: 'cancelled' });
    const response = await send(POST, PATH, BODY);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accepted: false, state: 'cancelled' });
  });

  it('hides what went wrong inside', async () => {
    mocks.finishTask.mockRejectedValue(new Error('password=hunter2 at 10.0.0.1'));
    const response = await send(POST, PATH, BODY);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('hunter2');
  });

  it('refuses a change with a path outside the repository', async () => {
    const result = {
      summary: 'x',
      rootCause: 'x',
      changedFiles: ['../outside.ts'],
      regressionTests: [],
      testsFailWithoutFix: false,
      linesChanged: 1,
      baseSha: 'a'.repeat(40),
      headSha: 'b'.repeat(40),
      branch: 'improvement/x',
      pullRequest: { number: 1, url: 'https://example.test/1' },
    };
    const body = { outcome: 'fixed', leaseToken: LEASE, spentMicrousd: 0, result };
    expect((await send(POST, PATH, body)).status).toBe(400);
    expect(mocks.finishTask).not.toHaveBeenCalled();
  });
});
