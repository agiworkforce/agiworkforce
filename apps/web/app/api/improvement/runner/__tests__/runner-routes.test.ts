// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  db: vi.fn(() => ({})),
  limit: vi.fn(async (..._args: unknown[]) => null as Response | null),
  claimTask: vi.fn(),
  recordRunnerSeen: vi.fn(),
  listWatchedFixes: vi.fn(async () => []),
  claimDeployment: vi.fn(async () => null),
  applyObservations: vi.fn(),
  finishDeployment: vi.fn(),
  storeHistory: vi.fn(async () => ({ changed: 1 })),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  getNeonDb: mocks.db,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  withRateLimit: mocks.limit,
}));
vi.mock('@/lib/improvement/tasks', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  claimTask: mocks.claimTask,
  recordRunnerSeen: mocks.recordRunnerSeen,
}));
vi.mock('@/lib/improvement/delivery', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  listWatchedFixes: mocks.listWatchedFixes,
  claimDeployment: mocks.claimDeployment,
  applyObservations: mocks.applyObservations,
  finishDeployment: mocks.finishDeployment,
  storeHistory: mocks.storeHistory,
}));

import { DeploymentNotFoundError } from '@/lib/improvement/delivery';

import { POST as claim } from '../claim/route';
import { POST as deployment } from '../deployments/[deploymentId]/route';
import { POST as history } from '../history/route';
import { POST as observations } from '../observations/route';
import { POST as finish } from '../tasks/[taskId]/finish/route';
import { POST as heartbeat } from '../tasks/[taskId]/heartbeat/route';
import { POST as steps } from '../tasks/[taskId]/steps/route';
import { POST as watch } from '../watch/route';

import { ID, LEASE, TOKEN, send, type RunnerRoute } from './runner-request';

const CLAIM = '/api/improvement/runner/claim';
const WATCH = '/api/improvement/runner/watch';
const HISTORY = '/api/improvement/runner/history';
const DEPLOYMENTS = '/api/improvement/runner/deployments';
const TASK = `/api/improvement/runner/tasks/${ID}`;

const ROUTES: [string, RunnerRoute][] = [
  [CLAIM, claim],
  [WATCH, watch],
  ['/api/improvement/runner/observations', observations],
  [HISTORY, history],
  [`${TASK}/heartbeat`, heartbeat],
  [`${TASK}/steps`, steps],
  [`${TASK}/finish`, finish],
  [`${DEPLOYMENTS}/${ID}`, deployment],
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('IMPROVEMENT_RUNNER_TOKEN', TOKEN);
});
afterEach(() => vi.unstubAllEnvs());

describe('who may speak for a runner', () => {
  it.each(ROUTES)(
    'answers "not found" on %s to anyone else, before any work',
    async (path, route) => {
      const attempts: (string | null)[] = [
        null,
        'Bearer ',
        'Bearer wrong',
        TOKEN,
        `Basic ${TOKEN}`,
        `Bearer ${TOKEN}x`,
        `Bearer ${TOKEN.slice(0, -1)}`,
      ];
      for (const authorization of attempts) {
        const response = await send(route, path, {}, { authorization });
        expect(response.status, String(authorization)).toBe(404);
        expect(JSON.stringify(await response.json())).not.toMatch(/runner|token|improvement/i);
      }
      expect(mocks.db).not.toHaveBeenCalled();
      expect(mocks.limit).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['unset', ''],
    ['too short', 'short-token'],
  ])('admits nobody while the token is %s', async (_name, value) => {
    vi.stubEnv('IMPROVEMENT_RUNNER_TOKEN', value);
    for (const authorization of ['Bearer ', `Bearer ${value}`, `Bearer ${TOKEN}`]) {
      expect((await send(claim, CLAIM, {}, { authorization })).status).toBe(404);
    }
    expect(mocks.db).not.toHaveBeenCalled();
  });
});

describe('what a runner may send', () => {
  const BODY = { runnerId: 'runner-one', engine: 'claude', kinds: ['fix'] };

  it('hands out a task, limited by the runner’s own name', async () => {
    mocks.claimTask.mockResolvedValue(null);
    const response = await send(claim, CLAIM, BODY);
    expect(await response.json()).toEqual({ task: null });
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(mocks.limit).toHaveBeenCalledWith(
      expect.anything(),
      'improvement-runner',
      'runner:runner-one',
    );
  });

  it('refuses over the limit without touching the database', async () => {
    mocks.limit.mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect((await send(claim, CLAIM, BODY)).status).toBe(429);
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it.each([
    ['not JSON', '{'],
    ['another shape', { runnerId: '../etc', engine: 'x', kinds: [] }],
  ])('refuses a body that is %s', async (_name, body) => {
    expect((await send(claim, CLAIM, body)).status).toBe(400);
    expect(mocks.claimTask).not.toHaveBeenCalled();
  });

  it('refuses a body that is too large, whatever length it declares', async () => {
    const large = { ...BODY, engine: 'x'.repeat(70_000) };
    expect((await send(claim, CLAIM, large)).status).toBe(413);
    const declared = { headers: { 'content-length': '9999999' } };
    expect((await send(claim, CLAIM, BODY, declared)).status).toBe(413);
    expect(mocks.claimTask).not.toHaveBeenCalled();
  });

  it('gives a deployment only to a runner that says it can deploy', async () => {
    const body = { runnerId: 'runner-one', engine: 'claude', canDeploy: false };
    expect(await (await send(watch, WATCH, body)).json()).toEqual({ fixes: [], deployment: null });
    expect(mocks.claimDeployment).not.toHaveBeenCalled();
    await send(watch, WATCH, { ...body, canDeploy: true });
    expect(mocks.claimDeployment).toHaveBeenCalledWith(expect.anything(), 'runner-one');
  });

  it('takes the result of a deployment it holds, and says "not found" for one that is not there', async () => {
    const body = {
      leaseToken: LEASE,
      state: 'verified',
      previousSha: null,
      servingSha: 'c'.repeat(40),
      evidence: 'read',
    };
    mocks.finishDeployment.mockResolvedValueOnce({ accepted: true, state: 'verified' });
    const taken = await send(deployment, `${DEPLOYMENTS}/${ID}`, body);
    expect(await taken.json()).toEqual({ accepted: true, state: 'verified' });
    expect(mocks.finishDeployment).toHaveBeenCalledWith(expect.anything(), ID, body);
    mocks.finishDeployment.mockRejectedValueOnce(new DeploymentNotFoundError(ID));
    expect((await send(deployment, `${DEPLOYMENTS}/${ID}`, body)).status).toBe(404);
    expect((await send(deployment, `${DEPLOYMENTS}/x`, body, { id: 'x' })).status).toBe(404);
  });

  it('stores a batch of history', async () => {
    const entries = [{ kind: 'commit', ref: 'abc', title: 'x', state: 'merged' }];
    const response = await send(history, HISTORY, { runnerId: 'runner-one', entries });
    expect(await response.json()).toEqual({ changed: 1 });
  });
});
