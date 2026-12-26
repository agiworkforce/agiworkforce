import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { Stripe } from '@/lib/stripe-types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type ResyncModule = typeof import('@/lib/support/actions/resync-subscription');

const resync = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/support/actions/resync-subscription', async (importOriginal) => ({
  ...(await importOriginal<ResyncModule>()),
  resyncSubscriptionFromStripe: resync,
}));

import { recoverUnheldPaidSubscriptions } from './paid-subscription-recovery-service';

const NOW = Math.floor(Date.now() / 1000);
const DAY = 86_400;

interface FakeSubscription {
  id: string;
  status: string;
  created: number;
  customer: string;
  metadata: Record<string, string>;
}

let onStripe: FakeSubscription[] = [];
let held = new Set<string>();
let profileByCustomer = new Map<string, string>();

function sold(id: string, over: Partial<FakeSubscription> = {}): FakeSubscription {
  return {
    id,
    status: 'active',
    created: NOW - 5 * DAY,
    customer: `cus_${id}`,
    metadata: { user_id: `user_${id}` },
    ...over,
  };
}

const list = vi.fn(async (params: Record<string, unknown>) => {
  const created = params['created'] as { gte: number; lte: number };
  const matching = onStripe
    .filter(
      (entry) =>
        entry.status === params['status'] &&
        entry.created >= created.gte &&
        entry.created <= created.lte,
    )
    .sort((a, b) => b.created - a.created);
  const from = params['starting_after']
    ? matching.findIndex((entry) => entry.id === params['starting_after']) + 1
    : 0;
  const data = matching.slice(from, from + Number(params['limit']));
  return { data, has_more: from + data.length < matching.length };
});

const db = {
  query: vi.fn(async (sql: string, params: unknown[]) => {
    if (sql.includes('from public.subscriptions')) {
      return (params[0] as string[])
        .filter((id) => held.has(id))
        .map((stripe_subscription_id) => ({ stripe_subscription_id }));
    }
    const id = profileByCustomer.get(String(params[0]));
    return id ? [{ id }] : [];
  }),
} as unknown as DatabaseAdapter;

function run(over: { maxApplied?: number; deadlineMs?: number } = {}) {
  return recoverUnheldPaidSubscriptions({
    db,
    stripe: { subscriptions: { list } } as unknown as Stripe,
    maxApplied: 25,
    deadlineMs: Date.now() + 60_000,
    ...over,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  onStripe = [];
  held = new Set();
  profileByCustomer = new Map();
  resync.mockImplementation(async (_db: unknown, input: { subscriptionId: string }) => {
    held.add(input.subscriptionId);
    return { kind: 'applied', planBefore: 'free', planAfter: 'premium', facts: [], message: 'ok' };
  });
});

describe('recoverUnheldPaidSubscriptions', () => {
  it('applies a paid subscription no row holds, and changes nothing the second time', async () => {
    onStripe = [sold('sub_lost'), sold('sub_held')];
    held.add('sub_held');

    await expect(run()).resolves.toMatchObject({
      listed: 2,
      unheld: 1,
      applied: [{ stripeSubscriptionId: 'sub_lost', userId: 'user_sub_lost' }],
      unresolved: [],
      deferred: 0,
      listingTruncated: false,
    });
    expect(resync).toHaveBeenCalledWith(db, {
      userId: 'user_sub_lost',
      subscriptionId: 'sub_lost',
      source: 'nightly_recovery',
    });

    await expect(run()).resolves.toMatchObject({ unheld: 0, applied: [] });
    expect(resync).toHaveBeenCalledOnce();
  });

  it('reads trials as well, and only subscriptions the webhook has had time to deliver', async () => {
    onStripe = [
      sold('sub_trial', { status: 'trialing' }),
      sold('sub_ended', { status: 'canceled' }),
      sold('sub_just_bought', { created: NOW - 60 }),
    ];
    const summary = await run();
    expect(summary.applied.map((entry) => entry.stripeSubscriptionId)).toEqual(['sub_trial']);
  });

  it('reports a refused subscription and does not apply it', async () => {
    onStripe = [sold('sub_other')];
    resync.mockResolvedValue({
      kind: 'refused',
      code: 'customer_mismatch',
      message: 'not theirs',
      detail: {},
    });
    await expect(run()).resolves.toMatchObject({
      applied: [],
      unresolved: [
        {
          stripeSubscriptionId: 'sub_other',
          userId: 'user_sub_other',
          code: 'customer_mismatch',
        },
      ],
    });
  });

  it('finds the account by its customer when the subscription names none', async () => {
    onStripe = [sold('sub_bare', { metadata: {} }), sold('sub_orphan', { metadata: {} })];
    profileByCustomer.set('cus_sub_bare', 'user_by_customer');
    const summary = await run();
    expect(summary.applied).toEqual([
      expect.objectContaining({ stripeSubscriptionId: 'sub_bare', userId: 'user_by_customer' }),
    ]);
    expect(summary.unresolved).toEqual([
      expect.objectContaining({ stripeSubscriptionId: 'sub_orphan', userId: null }),
    ]);
  });

  it('carries on past one that fails, and reports it', async () => {
    onStripe = [sold('sub_bad', { created: NOW - 9 * DAY }), sold('sub_good')];
    resync.mockRejectedValueOnce(new Error('stripe unreachable'));
    const summary = await run();
    expect(summary.applied).toHaveLength(1);
    expect(summary.unresolved).toEqual([
      expect.objectContaining({ stripeSubscriptionId: 'sub_bad', code: 'apply_failed' }),
    ]);
  });

  it('starts with the buyer who has waited longest, stops at the limit and says how many are left', async () => {
    onStripe = [
      sold('sub_c', { created: NOW - 3 * DAY }),
      sold('sub_a', { created: NOW - 9 * DAY }),
      sold('sub_b', { created: NOW - 6 * DAY }),
    ];
    const first = await run({ maxApplied: 2 });
    expect(first.applied.map((entry) => entry.stripeSubscriptionId)).toEqual(['sub_a', 'sub_b']);
    expect(first.deferred).toBe(1);

    const second = await run({ maxApplied: 2 });
    expect(second.applied.map((entry) => entry.stripeSubscriptionId)).toEqual(['sub_c']);
    expect(second.deferred).toBe(0);
  });

  it('stops when its time is up', async () => {
    onStripe = [sold('sub_a'), sold('sub_b')];
    await expect(run({ deadlineMs: Date.now() - 1 })).resolves.toMatchObject({
      applied: [],
      deferred: 2,
    });
  });

  it('says when Stripe holds more subscriptions than it read', async () => {
    onStripe = Array.from({ length: 1_050 }, (_, index) => sold(`sub_${index}`));
    held = new Set(onStripe.map((entry) => entry.id));
    await expect(run()).resolves.toMatchObject({ listed: 1_000, listingTruncated: true });
  });
});
