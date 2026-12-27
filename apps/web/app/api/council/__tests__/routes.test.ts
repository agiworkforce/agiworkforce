import { COUNCIL_STARTERS } from '@agiworkforce/cloud-contracts';
import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createError } from '@/lib/errors';

type SecurityAuditModule = typeof import('@/lib/security-audit');
type CouncilPrepareModule = typeof import('@/lib/council/prepare');
type CouncilActionsModule = typeof import('@/lib/council/actions');
type CouncilStoreModule = typeof import('@/lib/council/store');

/**
 * The gates every Council route stands behind, in the order they apply: the rate
 * limit, who is asking, the request token, the body, whose council it is, and
 * whether this person may have one now. What happens past them is proved on a
 * real database in `lib/council/__tests__/council.live.test.ts`.
 */
const mocks = vi.hoisted(() => ({
  limited: vi.fn(),
  scoped: vi.fn(),
  csrf: vi.fn(),
  access: vi.fn(),
  audit: vi.fn(),
  prepare: vi.fn(),
  context: vi.fn(),
  start: vi.fn(),
  act: vi.fn(),
  load: vi.fn(),
  revision: vi.fn(),
  reconcile: vi.fn(),
  view: vi.fn(),
  viewAgent: vi.fn(),
  age: vi.fn(),
  terms: vi.fn(),
  presets: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}));

type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type AdultEligibilityGateModule = typeof import('@/lib/server/adult-eligibility-gate');
type StartModule = typeof import('@/lib/council/start');
type ViewModule = typeof import('@/lib/council/view');

type RlsDbModule = typeof import('@/lib/server/rls-db');
type AdvanceModule = typeof import('@/lib/council/advance');

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mocks.limited,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mocks.scoped,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: mocks.csrf,
}));
vi.mock('@/lib/security-audit', async (actual) => ({
  ...(await actual<SecurityAuditModule>()),
  recordAuditEvent: mocks.audit,
}));
vi.mock('@/lib/server/adult-eligibility-gate', async (importOriginal) => ({
  ...(await importOriginal<AdultEligibilityGateModule>()),
  buildAdultEligibilityGateResponse: mocks.age,
}));
vi.mock('@/lib/server/terms-gate', () => ({
  checkTermsStanding: mocks.terms,
}));
vi.mock('@/lib/council/access', () => ({ readCouncilAccess: mocks.access }));
vi.mock('@/lib/council/prepare', async (actual) => ({
  ...(await actual<CouncilPrepareModule>()),
  prepareCouncil: mocks.prepare,
}));
vi.mock('@/lib/council/context', () => ({ readCouncilContext: mocks.context }));
vi.mock('@/lib/council/start', async (importOriginal) => ({
  ...(await importOriginal<StartModule>()),
  startCouncil: mocks.start,
}));
vi.mock('@/lib/council/actions', async (actual) => ({
  ...(await actual<CouncilActionsModule>()),
  applyCouncilAction: mocks.act,
}));
vi.mock('@/lib/council/store', async (actual) => ({
  ...(await actual<CouncilStoreModule>()),
  loadCouncil: mocks.load,
  readCouncilRevision: mocks.revision,
}));
vi.mock('@/lib/council/advance', async (importOriginal) => ({
  ...(await importOriginal<AdvanceModule>()),
  reconcileCouncil: mocks.reconcile,
}));
vi.mock('@/lib/council/view', async (importOriginal) => ({
  ...(await importOriginal<ViewModule>()),
  viewCouncil: mocks.view,
  viewCouncilAgent: mocks.viewAgent,
}));
vi.mock('@/lib/council/presets', () => ({
  listCouncilPresets: mocks.presets.list,
  createCouncilPreset: mocks.presets.create,
  updateCouncilPreset: mocks.presets.update,
  deleteCouncilPreset: mocks.presets.remove,
}));

import { GET as getOverview } from '../route';
import { POST as postEstimate } from '../estimate/route';
import { DELETE as deletePreset, PATCH as patchPreset } from '../presets/[id]/route';
import { GET as getPresets, POST as postPreset } from '../presets/route';
import { POST as postAction } from '../runs/[id]/actions/route';
import { GET as getAgent } from '../runs/[id]/agents/[agentId]/route';
import { GET as getRun } from '../runs/[id]/route';
import { POST as postRun } from '../runs/route';

const RUN = '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a01';
const AGENT = '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a02';
const PRESET = '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a03';
const db = { id: 'the caller’s own database role' };

const config = COUNCIL_STARTERS[0]!.config;
const startBody = {
  requestId: '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a10',
  conversationId: '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a11',
  userMessageId: '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a12',
  assistantMessageId: '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a13',
  objective: 'Which one?',
  surface: 'web',
};
const refused = {
  allowed: false,
  planTier: 'free',
  reason: 'plan',
  message: 'Council is included in a paid plan.',
  code: 'plan_upgrade_required',
  status: 403,
  requiredPlans: ['max'],
};

function ask(path: string, init?: { method?: string; body?: unknown }): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: init?.method ?? 'GET',
    ...(init?.body === undefined
      ? {}
      : {
          body: typeof init.body === 'string' ? init.body : JSON.stringify(init.body),
          headers: { 'content-type': 'application/json' },
        }),
  });
}
const params = <T>(value: T) => ({ params: Promise.resolve(value) });

const routes: ReadonlyArray<{
  name: string;
  call: () => Promise<Response>;
  writes: boolean;
}> = [
  { name: 'GET /api/council', call: () => getOverview(ask('/api/council')), writes: false },
  {
    name: 'POST /api/council/estimate',
    call: () =>
      postEstimate(ask('/api/council/estimate', { method: 'POST', body: { objectiveChars: 20 } })),
    writes: true,
  },
  {
    name: 'GET /api/council/presets',
    call: () => getPresets(ask('/api/council/presets')),
    writes: false,
  },
  {
    name: 'POST /api/council/presets',
    call: () =>
      postPreset(ask('/api/council/presets', { method: 'POST', body: { name: 'Mine', config } })),
    writes: true,
  },
  {
    name: 'PATCH /api/council/presets/:id',
    call: () =>
      patchPreset(
        ask(`/api/council/presets/${PRESET}`, { method: 'PATCH', body: { name: 'Mine', config } }),
        params({ id: PRESET }),
      ),
    writes: true,
  },
  {
    name: 'DELETE /api/council/presets/:id',
    call: () =>
      deletePreset(
        ask(`/api/council/presets/${PRESET}`, { method: 'DELETE' }),
        params({ id: PRESET }),
      ),
    writes: true,
  },
  {
    name: 'POST /api/council/runs',
    call: () => postRun(ask('/api/council/runs', { method: 'POST', body: startBody })),
    writes: true,
  },
  {
    name: 'GET /api/council/runs/:id',
    call: () => getRun(ask(`/api/council/runs/${RUN}`), params({ id: RUN })),
    writes: false,
  },
  {
    name: 'GET /api/council/runs/:id/agents/:agentId',
    call: () =>
      getAgent(
        ask(`/api/council/runs/${RUN}/agents/${AGENT}`),
        params({ id: RUN, agentId: AGENT }),
      ),
    writes: false,
  },
  {
    name: 'POST /api/council/runs/:id/actions',
    call: () =>
      postAction(
        ask(`/api/council/runs/${RUN}/actions`, { method: 'POST', body: { action: 'resume' } }),
        params({ id: RUN }),
      ),
    writes: true,
  },
];

const work = [
  mocks.prepare,
  mocks.start,
  mocks.act,
  mocks.load,
  mocks.revision,
  mocks.reconcile,
  mocks.presets.list,
  mocks.presets.create,
  mocks.presets.update,
  mocks.presets.remove,
];
const nothingHappened = () => {
  for (const each of work) expect(each).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.limited.mockResolvedValue(null);
  mocks.csrf.mockResolvedValue(null);
  mocks.scoped.mockResolvedValue({ db, userId: 'user_1', organizationId: null });
  mocks.access.mockResolvedValue({ allowed: true, planTier: 'max' });
  mocks.age.mockResolvedValue(null);
  mocks.terms.mockResolvedValue({});
  mocks.audit.mockResolvedValue(undefined);
  mocks.context.mockResolvedValue({ instructionsText: '', contextText: '' });
  mocks.prepare.mockResolvedValue({
    config,
    seats: [],
    estimate: { shortfall: null },
    settings: {},
    problem: null,
  });
  mocks.start.mockResolvedValue({ runId: RUN, userMessageId: null, assistantMessageId: null });
  mocks.act.mockResolvedValue(RUN);
  mocks.load.mockResolvedValue({ runId: RUN, agents: [{ id: AGENT }] });
  mocks.revision.mockResolvedValue({ revision: 4, untold: false });
  mocks.view.mockResolvedValue({ runId: RUN });
  mocks.viewAgent.mockResolvedValue({ agentId: AGENT });
  mocks.presets.list.mockResolvedValue([]);
  mocks.presets.create.mockResolvedValue({ id: PRESET });
  mocks.presets.update.mockResolvedValue({ id: PRESET });
});

describe.each(routes)('$name', ({ call }) => {
  it('stops at the rate limit before it asks who is calling', async () => {
    mocks.limited.mockResolvedValue(new NextResponse(null, { status: 429 }));
    expect((await call()).status).toBe(429);
    expect(mocks.scoped).not.toHaveBeenCalled();
    nothingHappened();
  });

  it('answers nobody who is not signed in', async () => {
    mocks.scoped.mockRejectedValue(createError.unauthorized('Sign in'));
    expect((await call()).status).toBe(401);
    nothingHappened();
  });

  it('keeps its answer out of shared caches', async () => {
    const response = await call();
    expect(response.status).toBeLessThan(300);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });
});

it.each(routes.filter((route) => route.writes))(
  '$name changes nothing without the request token',
  async ({ call }) => {
    mocks.csrf.mockResolvedValue(new NextResponse(null, { status: 403 }));
    expect((await call()).status).toBe(403);
    nothingHappened();
  },
);

describe('what a person may not have', () => {
  it('names the plan that has Council instead of starting or pricing one', async () => {
    mocks.access.mockResolvedValue(refused);
    for (const response of [
      await postRun(ask('/api/council/runs', { method: 'POST', body: startBody })),
      await postEstimate(
        ask('/api/council/estimate', { method: 'POST', body: { objectiveChars: 1 } }),
      ),
    ]) {
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: {
          message: refused.message,
          type: 'invalid_request_error',
          code: 'plan_upgrade_required',
          current_plan: 'free',
          required_plans: ['max'],
        },
      });
    }
    nothingHappened();
  });

  it('still opens the setup screen, which says why', async () => {
    mocks.access.mockResolvedValue(refused);
    mocks.prepare.mockResolvedValue({ config, seats: [], settings: settings() });
    const body = await (await getOverview(ask('/api/council'))).json();
    expect(body.available).toBe(false);
    expect(body.unavailable).toEqual({ reason: 'plan', message: refused.message });
  });
});

describe('an account that has not said its age or agreed to the terms', () => {
  const act = (action: string) =>
    postAction(
      ask(`/api/council/runs/${RUN}/actions`, { method: 'POST', body: { action } }),
      params({ id: RUN }),
    );
  const spending = () => [
    postRun(ask('/api/council/runs', { method: 'POST', body: startBody })),
    ...['resume', 'approve_plan', 'continue'].map(act),
  ];

  it.each([
    ['its age', () => mocks.age.mockResolvedValue(new NextResponse(null, { status: 451 }))],
    [
      'the terms',
      () => mocks.terms.mockResolvedValue({ refusal: new NextResponse(null, { status: 451 }) }),
    ],
  ])('starts and resumes nothing before %s', async (_name, unsaid) => {
    unsaid();
    for (const response of await Promise.all(spending())) expect(response.status).toBe(451);
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.act).not.toHaveBeenCalled();
  });

  it('can still stop what runs', async () => {
    mocks.age.mockResolvedValue(new NextResponse(null, { status: 451 }));
    expect((await act('cancel')).status).toBe(200);
    expect(mocks.act).toHaveBeenCalledOnce();
  });
});

describe('before the council tables exist', () => {
  const unreleased = {
    ...refused,
    reason: 'not_released',
    message: 'Council is not available yet.',
  };

  it('says so, and reads and writes no saved council', async () => {
    mocks.access.mockResolvedValue(unreleased);
    mocks.prepare.mockResolvedValue({ config, seats: [], settings: settings() });
    const overview = await getOverview(ask('/api/council'));
    expect(overview.status).toBe(200);
    expect((await overview.json()).presets).toEqual([]);
    const saved = [
      getPresets(ask('/api/council/presets')),
      postPreset(ask('/api/council/presets', { method: 'POST', body: { name: 'Mine', config } })),
      patchPreset(
        ask(`/api/council/presets/${PRESET}`, { method: 'PATCH', body: { name: 'Mine', config } }),
        params({ id: PRESET }),
      ),
      deletePreset(
        ask(`/api/council/presets/${PRESET}`, { method: 'DELETE' }),
        params({ id: PRESET }),
      ),
    ];
    for (const response of await Promise.all(saved)) expect(response.status).toBe(403);
    for (const each of Object.values(mocks.presets)) expect(each).not.toHaveBeenCalled();
  });
});

describe('an estimate', () => {
  const estimate = (body: Record<string, unknown>) =>
    postEstimate(ask('/api/council/estimate', { method: 'POST', body }));
  const sharedTokens = () => mocks.prepare.mock.calls.at(-1)?.[0].sharedTokens as number;

  it('counts a question in a dense script by its characters', async () => {
    await estimate({ objectiveChars: 40_000 });
    const latin = sharedTokens();
    await estimate({ objectiveChars: 40_000, denseChars: 40_000 });
    expect(sharedTokens()).toBeGreaterThan(latin * 2);
  });

  it('counts the project of a chat that is not saved yet', async () => {
    await estimate({ objectiveChars: 10, projectId: PRESET });
    expect(mocks.context).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ conversationId: null, projectId: PRESET }),
    );
  });
});

describe('what a request may say', () => {
  it.each([
    ['a council with nobody in it', { ...startBody, config: { ...config, seats: [] } }],
    ['a field the contract does not have', { ...startBody, model: 'x', spendMicrousd: 1 }],
    ['no question', { ...startBody, objective: '' }],
    ['something that is not JSON', '{'],
  ])('turns away %s', async (_name, body) => {
    const response = await postRun(ask('/api/council/runs', { method: 'POST', body }));
    expect(response.status).toBe(400);
    expect(mocks.start).not.toHaveBeenCalled();
  });
});

describe('whose council it is', () => {
  it('says not found, and does nothing, for another person’s council', async () => {
    mocks.load.mockResolvedValue(null);
    mocks.revision.mockResolvedValue(null);
    const answers = await Promise.all([
      getRun(ask(`/api/council/runs/${RUN}`), params({ id: RUN })),
      getAgent(
        ask(`/api/council/runs/${RUN}/agents/${AGENT}`),
        params({ id: RUN, agentId: AGENT }),
      ),
      postAction(
        ask(`/api/council/runs/${RUN}/actions`, { method: 'POST', body: { action: 'cancel' } }),
        params({ id: RUN }),
      ),
    ]);
    expect(answers.map((answer) => answer.status)).toEqual([404, 404, 404]);
    expect(mocks.act).not.toHaveBeenCalled();
    expect(mocks.view).not.toHaveBeenCalled();
  });

  it('does not ask the database about an id that is not one', async () => {
    const answer = await getRun(ask('/api/council/runs/latest'), params({ id: 'latest' }));
    expect(answer.status).toBe(404);
    expect(mocks.revision).not.toHaveBeenCalled();
  });
});

describe('following a council', () => {
  const follow = (query = '') =>
    getRun(ask(`/api/council/runs/${RUN}${query}`), params({ id: RUN }));

  it('answers in a word when nothing changed', async () => {
    expect(await (await follow('?since=4')).json()).toEqual({ changed: false, revision: 4 });
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it('sends the council when it did', async () => {
    expect(await (await follow('?since=3')).json()).toEqual({ changed: true, run: { runId: RUN } });
  });

  it('writes the end of a council whose run was ended without it', async () => {
    mocks.revision.mockResolvedValue({ revision: 4, untold: true });
    expect((await (await follow('?since=4')).json()).changed).toBe(true);
    expect(mocks.reconcile).toHaveBeenCalledOnce();
  });
});

it('records who started a council', async () => {
  await postRun(ask('/api/council/runs', { method: 'POST', body: startBody }));
  expect(mocks.audit.mock.calls.map(([event]) => [event.userId, event.detail])).toEqual([
    ['user_1', { resourceId: RUN, status: 'council_started' }],
  ]);
});

function settings() {
  return {
    maxAgents: 9,
    maxReviewRounds: 2,
    maxParallel: 4,
    maxMinutes: 60,
  };
}
