import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

type CouncilStoreModule = typeof import('@/lib/council/store');

const mocks = vi.hoisted(() => ({ load: vi.fn(), view: vi.fn() }));
const db = vi.hoisted(() => ({ role: 'the caller’s own' }));

type RateLimitModule = typeof import('@/lib/rate-limit');
type ViewModule = typeof import('@/lib/council/view');

type RlsDbModule = typeof import('@/lib/server/rls-db');

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({ db, userId: 'user_2', organizationId: 'org' })),
}));
vi.mock('@/lib/council/store', async (actual) => ({
  ...(await actual<CouncilStoreModule>()),
  loadCouncil: mocks.load,
}));
vi.mock('@/lib/council/view', async (importOriginal) => ({
  ...(await importOriginal<ViewModule>()),
  viewCouncil: vi.fn(),
  viewCouncilAgent: mocks.view,
}));

import { GET } from './route';

const RUN = '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a01';
const AGENT = '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a02';
const STRANGER = '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a08';

const read = (agentId: string) =>
  GET(new NextRequest(`http://localhost/api/council/runs/${RUN}/agents/${agentId}`), {
    params: Promise.resolve({ id: RUN, agentId }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.load.mockResolvedValue({ runId: RUN, agents: [{ id: AGENT }] });
  mocks.view.mockResolvedValue({ agentId: AGENT });
});

it('reads with the caller’s own role and identity, never one the request names', async () => {
  expect(await (await read(AGENT)).json()).toEqual({ agentId: AGENT });
  expect(mocks.load).toHaveBeenCalledWith(db, {
    runId: RUN,
    userId: 'user_2',
    organizationId: 'org',
  });
});

it('shows no agent of another council', async () => {
  expect((await read(STRANGER)).status).toBe(404);
  expect((await read('everyone')).status).toBe(404);
  expect(mocks.view).not.toHaveBeenCalled();
});
