import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValueStore } from '@agiworkforce/key-value';
import {
  MANAGED_USAGE_LIMITS,
  MICROUSD_PER_CREDIT,
  type BillingPlanTier,
} from '@agiworkforce/types';

type LoggerModule = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  admitSecondTry,
  endSecondTry,
  errorIsProviderFailure,
  providerFailedByItself,
  staysUncharged,
  unchargedDayMicrousd,
  type UnchargedDayStore,
} from './uncharged-day';

const ALLOWANCE = unchargedDayMicrousd('premium');
const NOW = new Date('2027-01-02T12:00:00.000Z');
const TOMORROW = new Date('2027-01-03T00:00:01.000Z');

let store: ReturnType<typeof createMemoryKeyValueStore>;
beforeEach(() => {
  store = createMemoryKeyValueStore();
});

function ask(
  turnId: string,
  costMicrousd: number,
  extra: {
    userId?: string;
    neverCharged?: boolean;
    now?: Date;
    store?: UnchargedDayStore | null;
  } = {},
): Promise<boolean> {
  return staysUncharged(
    {
      userId: extra.userId ?? 'user-1',
      turnId,
      costMicrousd,
      allowanceMicrousd: ALLOWANCE,
      neverCharged: extra.neverCharged,
    },
    { store: extra.store === undefined ? store : extra.store, now: extra.now ?? NOW },
  );
}

describe("an account's uncharged turns have a daily allowance", () => {
  it('is a twentieth of the weekly allowance of each plan, and never under the share of Free', () => {
    const share = (plan: BillingPlanTier) =>
      (MANAGED_USAGE_LIMITS[plan].weeklyCredits * MICROUSD_PER_CREDIT) / 20;
    for (const plan of ['free', 'premium', 'max', 'ultra', 'team', 'team_premium', 'enterprise']) {
      expect(unchargedDayMicrousd(plan), plan).toBe(share(plan as BillingPlanTier));
    }
    expect(unchargedDayMicrousd('byok')).toBe(share('free'));
    expect(unchargedDayMicrousd(null)).toBe(share('free'));
  });

  it('leaves the first turn of a day uncharged whatever it cost, and charges the next', async () => {
    expect(await ask('first', ALLOWANCE * 10)).toBe(true);
    expect(await ask('second', 1)).toBe(false);
  });

  it('leaves turns uncharged while the day before them is under the allowance', async () => {
    expect(await ask('a', ALLOWANCE - 1)).toBe(true);
    expect(await ask('b', ALLOWANCE)).toBe(true);
    expect(await ask('c', 1)).toBe(false);
  });

  it('charges the turn that finds the day exactly at the allowance', async () => {
    expect(await ask('a', ALLOWANCE)).toBe(true);
    expect(await ask('b', 1)).toBe(false);
  });

  it('counts a turn that is settled again once, and answers the same', async () => {
    expect(await ask('a', ALLOWANCE - 10)).toBe(true);
    for (let again = 0; again < 5; again += 1) {
      expect(await ask('a', ALLOWANCE - 10)).toBe(true);
    }
    expect(await ask('b', 20)).toBe(true);
    expect(await ask('c', 5)).toBe(false);
    expect(await ask('c', 5)).toBe(false);
    expect(await ask('a', ALLOWANCE - 10)).toBe(true);
  });

  it('keeps the answer of a turn that is settled again after midnight', async () => {
    await ask('a', ALLOWANCE);
    expect(await ask('b', 5)).toBe(false);
    expect(await ask('b', 5, { now: TOMORROW })).toBe(false);
    // The repeat took nothing of the new day.
    expect(await ask('c', ALLOWANCE - 1, { now: TOMORROW })).toBe(true);
    expect(await ask('d', 1, { now: TOMORROW })).toBe(true);
  });

  it('starts again with the UTC day, and for each account by itself', async () => {
    await ask('a', ALLOWANCE);
    expect(await ask('b', 1)).toBe(false);
    expect(await ask('c', 1, { userId: 'user-2' })).toBe(true);
    expect(await ask('d', 1, { now: TOMORROW })).toBe(true);
  });

  it('leaves no more than the allowance and one turn uncharged when many end at once', async () => {
    const COST = Math.ceil(ALLOWANCE / 7.5);
    const ended = await Promise.all(
      Array.from({ length: 200 }, (_, index) => ask(`turn-${index}`, COST)),
    );
    const uncharged = ended.filter(Boolean).length * COST;
    expect(uncharged).toBeGreaterThanOrEqual(ALLOWANCE);
    expect(uncharged).toBeLessThan(ALLOWANCE + COST);
  });

  it('charges when the store cannot answer, and never a turn without a cost', async () => {
    const failing = {
      ...store,
      batch: () => {
        throw new Error('the store is away');
      },
    } as unknown as UnchargedDayStore;
    expect(await ask('a', 5, { store: null })).toBe(false);
    expect(await ask('a', 5, { store: failing })).toBe(false);
    expect(await ask('a', 0, { store: null })).toBe(true);
    expect(await ask('a', 5, { store: null, neverCharged: true })).toBe(true);
    expect(await ask('a', 5, { store: failing, neverCharged: true })).toBe(true);
  });

  it('never charges a failure of the provider, and counts it', async () => {
    expect(await ask('a', ALLOWANCE)).toBe(true);
    expect(await ask('outage', ALLOWANCE, { neverCharged: true })).toBe(true);
    const other = { userId: 'user-2' };
    expect(await ask('outage', ALLOWANCE, { ...other, neverCharged: true })).toBe(true);
    expect(await ask('empty', 1, other)).toBe(false);
  });
});

describe('a failure of the provider alone', () => {
  const withStatus = (status: number, message = 'the provider answered') =>
    Object.assign(new Error(message), { status });

  it.each([500, 502, 503, 529, 429, 401, 402])('is status %i', (status) => {
    expect(errorIsProviderFailure(withStatus(status))).toBe(true);
  });

  it.each([400, 403, 404, 408, 413, 422, 504, 524])(
    'is not status %i, which the request can bring about',
    (status) => {
      expect(errorIsProviderFailure(withStatus(status))).toBe(false);
    },
  );

  it('is the overload event of a stream that had begun', () => {
    expect(
      errorIsProviderFailure(
        new Error('{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}'),
      ),
    ).toBe(true);
  });

  it('is never read from the words of a rejected request', () => {
    expect(
      errorIsProviderFailure(withStatus(400, 'bad input: "type":"overloaded_error" status 503')),
    ).toBe(false);
    expect(errorIsProviderFailure(new Error('503 service unavailable, overloaded'))).toBe(false);
  });

  it.each(['api_timeout', 'connection', 'aborted', 'empty_response', 'max_output'] as const)(
    'is not %s without a status',
    (category) => {
      expect(providerFailedByItself({ category })).toBe(false);
    },
  );
});

describe('a second try an app makes by itself', () => {
  const admit = (requestId: string, over: { store?: UnchargedDayStore | null; now?: Date } = {}) =>
    admitSecondTry(
      { userId: 'user-1', requestId, allowanceMicrousd: ALLOWANCE, leaseSeconds: 60 },
      { store: over.store === undefined ? store : over.store, now: over.now ?? NOW },
    );
  const end = (requestId: string) => endSecondTry({ userId: 'user-1', requestId }, { store });

  it('is made while the day has room, and not after', async () => {
    await ask('first', ALLOWANCE - 1);
    expect(await admit('a-retry')).toBe(true);
    await end('a-retry');
    await ask('second', 1);
    expect(await admit('b-retry')).toBe(false);
    expect(await admit('b-retry', { now: TOMORROW })).toBe(true);
  });

  it('counts nothing by asking', async () => {
    await ask('first', ALLOWANCE - 1);
    for (const requestId of ['a', 'b', 'c']) {
      await admit(requestId);
      await end(requestId);
    }
    expect(await ask('second', 5)).toBe(true);
    expect(await ask('third', 5)).toBe(false);
  });

  it('is made one at a time, however many are asked for at once', async () => {
    const asked = Array.from({ length: 20 }, (_, index) => `try-${index}`);
    const admitted = await Promise.all(asked.map((requestId) => admit(requestId)));
    expect(admitted.filter(Boolean)).toHaveLength(1);
    await end('another');
    expect(await admit('late')).toBe(false);
    await end(asked[admitted.indexOf(true)]!);
    expect(await admit('late')).toBe(true);
  });

  it('is not made when the store cannot answer', async () => {
    expect(await admit('a', { store: null })).toBe(false);
    const broken = Object.assign(createMemoryKeyValueStore(), {
      set: () => Promise.reject(new Error('unreachable')),
    });
    expect(await admit('a', { store: broken })).toBe(false);
  });
});
