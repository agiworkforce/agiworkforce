import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ store: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/key-value', () => ({ getKeyValueStore: () => mocks.store() }));

import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';

import {
  admitDeepResearchContinuation,
  admitDeepResearchRun,
  DEEP_RESEARCH_COUNT_UNAVAILABLE_CODE,
  DEEP_RESEARCH_LIMIT_REACHED_CODE,
  MAX_DEEP_RESEARCH_CONTINUATIONS,
  rememberResearchPlanSteps,
} from '../deep-research-count';

function memoryStore() {
  const values = new Map<string, unknown>();
  return {
    values,
    increment: vi.fn(async (key: string, amount = 1) => {
      const next = ((values.get(key) as number | undefined) ?? 0) + amount;
      values.set(key, next);
      return next;
    }),
    expire: vi.fn(async () => undefined),
    get: vi.fn(async (key: string) => values.get(key) ?? null),
    set: vi.fn(async (key: string, value: unknown) => {
      values.set(key, value);
      return true;
    }),
    delete: vi.fn(async (...keys: string[]) => keys.filter((key) => values.delete(key)).length),
  };
}

// Wednesday 2 December 2026: the week began Monday 30 November, the month on 1 December.
const NOW = new Date('2026-12-02T15:30:00.000Z');
const WEEK_KEY = 'agi:research:weekly:user-1:2026-11-30';
const MONTH_KEY = 'agi:research:monthly:user-1:2026-12-01';

let store: ReturnType<typeof memoryStore>;

beforeEach(() => {
  store = memoryStore();
  mocks.store.mockReturnValue(store);
});

describe('admitDeepResearchRun', () => {
  it('counts a run in its week and its month', async () => {
    await admitDeepResearchRun({ userId: 'user-1', plan: 'premium', now: NOW });

    expect(store.values.get(WEEK_KEY)).toBe(1);
    expect(store.values.get(MONTH_KEY)).toBe(1);
  });

  it('refuses the twenty-first Premium run of a week, says when runs start again, and spends nothing', async () => {
    store.values.set(WEEK_KEY, 20);
    store.values.set(MONTH_KEY, 20);

    const refusal = await admitDeepResearchRun({
      userId: 'user-1',
      plan: 'premium',
      now: NOW,
    }).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ManagedUsageRequestError);
    expect(refusal).toMatchObject({
      status: 429,
      code: DEEP_RESEARCH_LIMIT_REACHED_CODE,
      limitContext: { resetsAt: '2026-12-07T00:00:00.000Z' },
    });
    expect((refusal as Error).message).toBe(
      'Premium plans include 20 Deep Research runs a week, and this week’s are used. More are available on Monday, 7 December at 00:00 UTC.',
    );
    expect(store.values.get(WEEK_KEY)).toBe(20);
    expect(store.values.get(MONTH_KEY)).toBe(20);
  });

  it('names the month when the monthly runs are the ones used up', async () => {
    store.values.set(MONTH_KEY, 40);

    await expect(
      admitDeepResearchRun({ userId: 'user-1', plan: 'premium', now: NOW }),
    ).rejects.toMatchObject({
      code: DEEP_RESEARCH_LIMIT_REACHED_CODE,
      limitContext: { resetsAt: '2027-01-01T00:00:00.000Z' },
    });
  });

  it('gives a run back when the turn it admitted never started', async () => {
    const run = await admitDeepResearchRun({ userId: 'user-1', plan: 'premium', now: NOW });
    await run.release();

    expect(store.values.get(WEEK_KEY)).toBe(0);
    expect(store.values.get(MONTH_KEY)).toBe(0);
  });

  it('refuses rather than runs uncounted when the count cannot be kept', async () => {
    mocks.store.mockReturnValue(null);

    await expect(
      admitDeepResearchRun({ userId: 'user-1', plan: 'max', now: NOW }),
    ).rejects.toMatchObject({ status: 503, code: DEEP_RESEARCH_COUNT_UNAVAILABLE_CODE });
  });

  it('refuses Free, which includes no runs, without touching the store', async () => {
    await expect(
      admitDeepResearchRun({ userId: 'user-1', plan: 'free', now: NOW }),
    ).rejects.toMatchObject({
      status: 429,
      message: 'Free plans do not include Deep Research runs.',
    });
    expect(store.increment).not.toHaveBeenCalled();
  });
});

describe('admitDeepResearchContinuation', () => {
  const continueRun = (runId: string | undefined, userId = 'user-1') =>
    admitDeepResearchContinuation({ userId, plan: 'premium', runId, now: NOW });

  it('counts a resume with no run id as a new run', async () => {
    const run = await continueRun(undefined);

    expect(store.values.get(WEEK_KEY)).toBe(1);
    expect(run.runId).toEqual(expect.any(String));
  });

  it('counts a resume whose run id the server never issued', async () => {
    await continueRun('11111111-1111-4111-8111-111111111111');
    await continueRun('not-a-run-id');

    expect(store.values.get(WEEK_KEY)).toBe(2);
  });

  it('continues a counted run once per id, handing out a fresh id each time', async () => {
    const started = await admitDeepResearchRun({ userId: 'user-1', plan: 'premium', now: NOW });
    const approved = await continueRun(started.runId);

    expect(store.values.get(WEEK_KEY)).toBe(1);
    expect(approved.runId).not.toBe(started.runId);

    await continueRun(started.runId);
    expect(store.values.get(WEEK_KEY)).toBe(2);
  });

  it("counts another user's run id as a new run", async () => {
    const started = await admitDeepResearchRun({ userId: 'user-1', plan: 'premium', now: NOW });
    await continueRun(started.runId, 'user-2');

    expect(store.values.get('agi:research:weekly:user-2:2026-11-30')).toBe(1);
    expect(store.values.get(WEEK_KEY)).toBe(1);
  });

  it('counts again once a run has used its continuations', async () => {
    let run = await admitDeepResearchRun({ userId: 'user-1', plan: 'premium', now: NOW });
    for (let step = 0; step < MAX_DEEP_RESEARCH_CONTINUATIONS; step += 1) {
      run = await continueRun(run.runId);
    }
    expect(store.values.get(WEEK_KEY)).toBe(1);

    await continueRun(run.runId);
    expect(store.values.get(WEEK_KEY)).toBe(2);
  });

  it('gives a continuation back, id included, when its turn never started', async () => {
    const started = await admitDeepResearchRun({ userId: 'user-1', plan: 'premium', now: NOW });
    const approved = await continueRun(started.runId);
    await approved.release();

    await continueRun(started.runId);
    expect(store.values.get(WEEK_KEY)).toBe(1);
  });
});

describe('a continuation and the plan its run holds (S-F77)', () => {
  const step = (description: string, query?: string) => ({
    description,
    ...(query ? { query } : {}),
  });
  const continueWith = (runId: string, approvedSteps: ReturnType<typeof step>[]) =>
    admitDeepResearchContinuation({
      userId: 'user-1',
      plan: 'premium',
      runId,
      approvedSteps,
      now: NOW,
    });
  const start = () => admitDeepResearchRun({ userId: 'user-1', plan: 'premium', now: NOW });

  it('lets the person edit the plan before it first runs, without a second count', async () => {
    const started = await start();

    await continueWith(started.runId, [step('A topic the person typed in', 'their own query')]);

    expect(store.values.get(WEEK_KEY)).toBe(1);
  });

  it('counts a continuation that runs steps the run never held', async () => {
    const started = await start();
    const ran = await continueWith(started.runId, [step('Find prices', 'gpu prices 2026')]);

    await continueWith(ran.runId, [step('Another topic', 'something else entirely')]);

    expect(store.values.get(WEEK_KEY)).toBe(2);
  });

  it('lets a retry continue the steps the run already holds', async () => {
    const started = await start();
    const ran = await continueWith(started.runId, [
      step('Find prices', 'GPU prices 2026'),
      step('Find vendors'),
    ]);

    const retried = await continueWith(ran.runId, [step('Find vendors')]);
    await continueWith(retried.runId, [step('find prices', '  gpu   prices 2026 ')]);

    expect(store.values.get(WEEK_KEY)).toBe(1);
  });

  it('lets a retry continue a step the run added while it ran, once the run records it', async () => {
    const started = await start();
    const ran = await continueWith(started.runId, [step('Find prices')]);
    await rememberResearchPlanSteps('user-1', ran.runId, [
      step('Find prices'),
      step('Follow up on the cheapest vendor', 'cheapest vendor reviews'),
    ]);

    await continueWith(ran.runId, [step('Follow up', 'cheapest vendor reviews')]);

    expect(store.values.get(WEEK_KEY)).toBe(1);
  });

  it('leaves the run id usable when a continuation on other steps is counted instead', async () => {
    const started = await start();
    const ran = await continueWith(started.runId, [step('Find prices')]);

    await continueWith(ran.runId, [step('Another topic')]);
    await continueWith(ran.runId, [step('Find prices')]);

    expect(store.values.get(WEEK_KEY)).toBe(2);
  });

  it('binds a plan a counted resume runs, so its id cannot run another plan uncounted', async () => {
    const counted = await admitDeepResearchContinuation({
      userId: 'user-1',
      plan: 'premium',
      runId: undefined,
      approvedSteps: [step('Find prices')],
      now: NOW,
    });

    await continueWith(counted.runId, [step('Another topic')]);

    expect(store.values.get(WEEK_KEY)).toBe(2);
  });

  it('reads steps a resume carries as done as part of the plan it runs', async () => {
    const carried = (description: string) => ({
      description,
      type: 'search',
      status: 'completed',
    });
    const carryOn = (runId: string, description: string) =>
      admitDeepResearchContinuation({
        userId: 'user-1',
        plan: 'premium',
        runId,
        approvedSteps: [],
        priorSteps: [carried(description)],
        now: NOW,
      });
    const started = await start();
    const ran = await continueWith(started.runId, [step('Find prices')]);

    const retried = await carryOn(ran.runId, 'Find prices');
    expect(store.values.get(WEEK_KEY)).toBe(1);

    await carryOn(retried.runId, 'A different question altogether');
    expect(store.values.get(WEEK_KEY)).toBe(2);
  });

  it('keeps no step text in the store', async () => {
    const started = await start();
    await continueWith(started.runId, [step('A private question', 'my diagnosis results')]);

    expect(JSON.stringify([...store.values.values()])).not.toContain('diagnosis');
  });
});

describe('a continuation and the question its run was counted for (S-F77)', () => {
  const QUESTION = 'How do solid-state batteries compare on cost?';
  const startOn = (question: string) =>
    admitDeepResearchRun({ userId: 'user-1', plan: 'premium', question, now: NOW });
  const continueOn = (runId: string, question: string) =>
    admitDeepResearchContinuation({ userId: 'user-1', plan: 'premium', runId, question, now: NOW });

  it('counts a continuation that asks a different question', async () => {
    const started = await startOn(QUESTION);

    await continueOn(started.runId, 'Write me a market report on GPUs.');

    expect(store.values.get(WEEK_KEY)).toBe(2);
  });

  it('keeps the same question one run, whitespace and case aside', async () => {
    const started = await startOn(QUESTION);
    const again = await continueOn(started.runId, QUESTION);
    await continueOn(again.runId, `  how do SOLID-STATE batteries\n compare   on cost?  `);

    expect(store.values.get(WEEK_KEY)).toBe(1);
  });

  it('leaves the run id usable when a different question is counted instead', async () => {
    const started = await startOn(QUESTION);

    await continueOn(started.runId, 'Another question entirely');
    await continueOn(started.runId, QUESTION);

    expect(store.values.get(WEEK_KEY)).toBe(2);
  });

  it('keeps no question text in the store', async () => {
    await startOn('my private diagnosis results');

    expect(JSON.stringify([...store.values.values()])).not.toContain('diagnosis');
  });
});
