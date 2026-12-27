import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

type SecurityAuditModule = typeof import('@/lib/security-audit');
type LoggerModule = typeof import('@/lib/logger');

interface LiveSubscription {
  id: string;
  status: string;
  cancel_at_period_end: boolean;
  cancel_at: number | null;
  canceled_at: number | null;
  schedule: string | null;
  metadata: Record<string, string>;
}

type SubscriptionPatch = Partial<Omit<LiveSubscription, 'metadata'>> & {
  metadata?: Record<string, string>;
  expand?: string[];
};

const world = vi.hoisted(() => ({
  live: {} as LiveSubscription,
  invoices: [] as Array<{ id: string; status: string; auto_advance: boolean }>,
  failCancellations: 0,
  beforeUpdate: null as null | (() => Promise<void>),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/stripe-client', () => {
  const stripe = {
    subscriptions: {
      retrieve: async () => structuredClone(world.live),
      update: async (_id: string, { metadata, expand: _expand, ...patch }: SubscriptionPatch) => {
        const before = world.beforeUpdate;
        world.beforeUpdate = null;
        await before?.();
        if (patch.cancel_at_period_end !== undefined && world.failCancellations > 0) {
          world.failCancellations -= 1;
          throw new Error('billing unavailable');
        }
        Object.assign(world.live, patch);
        for (const [key, value] of Object.entries(metadata ?? {})) {
          if (value === '') delete world.live.metadata[key];
          else world.live.metadata[key] = value;
        }
        return structuredClone(world.live);
      },
    },
    subscriptionSchedules: {
      retrieve: async (id: string) => ({
        id,
        status: 'active',
        end_behavior: 'release',
        current_phase: { start_date: 1, end_date: 2 },
        phases: [{ start_date: 1 }, { start_date: 2 }],
      }),
      release: async () => {
        world.live.schedule = null;
        return {};
      },
    },
    invoices: {
      list: async function* ({ status }: { status: string }) {
        yield* world.invoices.filter((invoice) => invoice.status === status);
      },
      update: async (id: string, patch: { auto_advance: boolean }) =>
        Object.assign(
          world.invoices.find((invoice) => invoice.id === id)!,
          patch,
        ),
    },
  };
  return { getStripeClient: () => stripe, getStripeClientOrNull: () => stripe };
});

import {
  settlePlanRenewalForAccountStatus,
  type AccountStatusPlanStep,
} from './account-status-plan-renewal';
import { keepCurrentPlan } from './stripe-plan-change';
import { getStripeClient } from './stripe-client';

const USER_ID = 'user_target';

interface Account {
  db: DatabaseAdapter;
  suspend(): Promise<AccountStatusPlanStep>;
  reactivate(): Promise<AccountStatusPlanStep>;
}

function account(
  live: Partial<LiveSubscription> = {},
  row: Record<string, unknown> = {},
  openDispute = false,
): Account {
  world.live = {
    id: 'sub_target',
    status: 'active',
    cancel_at_period_end: false,
    cancel_at: null,
    canceled_at: null,
    schedule: null,
    metadata: {},
    ...live,
  };
  world.invoices = [];
  world.failCancellations = 0;
  world.beforeUpdate = null;
  const stored = {
    plan_tier: 'premium',
    status: world.live.status,
    stripe_customer_id: 'cus_target',
    stripe_subscription_id: 'sub_target',
    apple_original_transaction_id: null,
    google_purchase_token: null,
    current_period_end: null,
    ...row,
  };
  const actions: Array<{ id: string; action: string }> = [];
  let accountStatus = 'active';
  const db = {
    query: async (sql: string, params: unknown[]) => {
      if (sql.includes('from public.subscriptions')) return [stored];
      if (sql.includes('from public.billing_disputes')) return openDispute ? [{ id: 'dp_1' }] : [];
      if (sql.includes('from public.profiles')) return [{ account_status: accountStatus }];
      if (sql.includes('from public.admin_account_actions')) {
        const last = actions.filter((entry) => entry.id !== params[1]).at(-1);
        return last ? [last] : [];
      }
      return [];
    },
    execute: async () => 1,
  } as unknown as DatabaseAdapter;
  const act = (action: string, status: 'active' | 'suspended') => {
    const id = `action-${actions.length + 1}`;
    actions.push({ id, action });
    accountStatus = status;
    return settlePlanRenewalForAccountStatus(db, USER_ID, status, id);
  };
  return {
    db,
    suspend: () => act('suspend-user', 'suspended'),
    reactivate: () => act('reactivate-user', 'active'),
  };
}

function customerResumes() {
  return keepCurrentPlan(
    getStripeClient(),
    { subscription: structuredClone(world.live) } as unknown as Parameters<
      typeof keepCurrentPlan
    >[1],
    'keep-1',
  );
}

beforeEach(() => vi.clearAllMocks());

describe('suspending an account whose payment failed', () => {
  it.each(['past_due', 'unpaid'])(
    'stops the retries of a %s renewal and never calls that period paid',
    async (status) => {
      const target = account({ status });
      world.invoices = [
        { id: 'in_renewal', status: 'open', auto_advance: true },
        { id: 'in_paid', status: 'paid', auto_advance: false },
      ];

      const step = await target.suspend();

      expect(world.live.cancel_at_period_end).toBe(true);
      expect(world.invoices[0]).toMatchObject({ status: 'open', auto_advance: false });
      expect(step.status).toBe('stopped');
      expect(step.message).toContain('no longer retried');
      expect(step.message).not.toContain('already paid for');
    },
  );

  it('stops the retries of a plan the customer had already cancelled', async () => {
    const target = account({ status: 'past_due', cancel_at_period_end: true });
    world.invoices = [{ id: 'in_renewal', status: 'open', auto_advance: true }];

    const step = await target.suspend();

    expect(world.invoices[0]?.auto_advance).toBe(false);
    expect(step).toMatchObject({ status: 'already_ending' });
    expect(step.message).toContain('no longer retried');
  });

  it('says at reactivation that the failed payment is theirs to make', async () => {
    const target = account({ status: 'past_due' });
    world.invoices = [{ id: 'in_renewal', status: 'open', auto_advance: true }];
    await target.suspend();

    const step = await target.reactivate();

    expect(step.status).toBe('restored');
    expect(step.message).toContain('failed payment is not retried');
    expect(world.invoices[0]?.auto_advance).toBe(false);
  });
});

describe('a suspension that removed a scheduled plan change and then failed', () => {
  it('says the change is gone, and a second try leaves nothing that renews the old plan', async () => {
    const target = account({ schedule: 'sub_sched_1' });
    world.failCancellations = 1;

    const first = await target.suspend();
    expect(first.status).toBe('failed');
    expect(first.message).toContain('scheduled plan change was removed');

    const second = await target.suspend();
    expect(second.status).toBe('stopped');
    expect(second.message).toContain('scheduled plan change was removed');

    expect((await target.reactivate()).status).toBe('none');
    expect(world.live).toMatchObject({ cancel_at_period_end: true, metadata: {} });
  });

  it('ends the plan at reactivation when nobody tried again', async () => {
    const target = account({ schedule: 'sub_sched_1' });
    world.failCancellations = 1;
    await target.suspend();

    const step = await target.reactivate();

    expect(world.live).toMatchObject({ cancel_at_period_end: true, metadata: {} });
    expect(step.status).toBe('stopped');
    expect(step.message).toContain('scheduled plan change');
  });
});

describe('a tag an earlier suspension left behind', () => {
  async function reactivationFailed(): Promise<Account> {
    const target = account();
    await target.suspend();
    world.failCancellations = 1;
    expect((await target.reactivate()).status).toBe('failed');
    return target;
  }

  it('is gone once the customer resumes the plan, so a later cancellation of theirs stands', async () => {
    const target = await reactivationFailed();
    await customerResumes();
    world.live.cancel_at_period_end = true;

    expect((await target.reactivate()).status).toBe('none');
    expect(world.live.cancel_at_period_end).toBe(true);
  });

  it('is removed by a new suspension of an account that was open again', async () => {
    const target = await reactivationFailed();

    expect((await target.suspend()).status).toBe('already_ending');
    expect((await target.reactivate()).status).toBe('none');
    expect(world.live.cancel_at_period_end).toBe(true);
  });

  it('survives a repeated suspension', async () => {
    const target = account();
    await target.suspend();
    await target.suspend();

    expect((await target.reactivate()).status).toBe('restored');
  });
});

describe('two changes to one account at once', () => {
  it('turns renewal back on when a reactivation overtakes a slow suspension', async () => {
    const target = account();
    let reactivated: AccountStatusPlanStep | undefined;
    world.beforeUpdate = async () => {
      reactivated = await target.reactivate();
    };

    const step = await target.suspend();

    expect(reactivated?.status).toBe('none');
    expect(world.live).toMatchObject({ cancel_at_period_end: false, metadata: {} });
    expect(step.status).toBe('restored');
    expect(step.message).toContain('changed again');
  });

  it('stops renewal again when a suspension overtakes a slow reactivation', async () => {
    const target = account();
    await target.suspend();
    world.beforeUpdate = async () => {
      await target.suspend();
    };

    const step = await target.reactivate();

    expect(world.live.cancel_at_period_end).toBe(true);
    expect(step.status).toBe('stopped');
  });
});

it('says no payment is taken while a card dispute is open', async () => {
  const target = account({}, { status: 'past_due' }, true);
  await target.suspend();

  const step = await target.reactivate();

  expect(step.status).toBe('restored');
  expect(step.message).toContain('card dispute');
});
