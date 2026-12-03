import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ store: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/key-value', () => ({ getKeyValueStore: () => mocks.store() }));

import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';

import {
  admitDeepResearchRun,
  DEEP_RESEARCH_COUNT_UNAVAILABLE_CODE,
  DEEP_RESEARCH_LIMIT_REACHED_CODE,
} from '../deep-research-count';

function memoryStore() {
  const values = new Map<string, number>();
  return {
    values,
    increment: vi.fn(async (key: string, amount = 1) => {
      const next = (values.get(key) ?? 0) + amount;
      values.set(key, next);
      return next;
    }),
    expire: vi.fn(async () => undefined),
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
    await admitDeepResearchRun({ userId: 'user-1', plan: 'basic', now: NOW });

    expect(store.values.get(WEEK_KEY)).toBe(1);
    expect(store.values.get(MONTH_KEY)).toBe(1);
  });

  it('refuses the sixth Basic run of a week, says when runs start again, and spends nothing', async () => {
    store.values.set(WEEK_KEY, 5);
    store.values.set(MONTH_KEY, 5);

    const refusal = await admitDeepResearchRun({ userId: 'user-1', plan: 'basic', now: NOW }).catch(
      (error: unknown) => error,
    );

    expect(refusal).toBeInstanceOf(ManagedUsageRequestError);
    expect(refusal).toMatchObject({
      status: 429,
      code: DEEP_RESEARCH_LIMIT_REACHED_CODE,
      limitContext: { resetsAt: '2026-12-07T00:00:00.000Z' },
    });
    expect((refusal as Error).message).toBe(
      'Basic plans include 5 Deep Research runs a week, and this week’s are used. More are available on Monday, 7 December at 00:00 UTC.',
    );
    expect(store.values.get(WEEK_KEY)).toBe(5);
    expect(store.values.get(MONTH_KEY)).toBe(5);
  });

  it('names the month when the monthly runs are the ones used up', async () => {
    store.values.set(MONTH_KEY, 10);

    await expect(
      admitDeepResearchRun({ userId: 'user-1', plan: 'basic', now: NOW }),
    ).rejects.toMatchObject({
      code: DEEP_RESEARCH_LIMIT_REACHED_CODE,
      limitContext: { resetsAt: '2027-01-01T00:00:00.000Z' },
    });
  });

  it('gives a run back when the turn it admitted never started', async () => {
    const run = await admitDeepResearchRun({ userId: 'user-1', plan: 'pro', now: NOW });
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
