import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BILLING_PLAN_PRICING,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  isPerSeatBillingPlan,
} from '@agiworkforce/types';
import { runDevAccounts, type DevAccountCommands } from '../dev-accounts/cli';
import {
  DevAccountsRefusal,
  assertLocalServerAddress,
  assertLocalTestEnvironment,
  type DevAccountsRefusalCode,
} from '../dev-accounts/environment';
import { DEV_ACCOUNTS, findDevAccount, inSeedOrder, slugOfPlan } from '../dev-accounts/catalog';
import { setSignInMethods } from '../dev-accounts/clerk';
import {
  devAccountPassword,
  devAccountTotpSecret,
  totpCode,
} from '../dev-accounts/sign-in-secrets';
import { dropDeadStripeCustomerLink } from '../dev-accounts/stripe-customer-link';
import {
  ageFreeAccount,
  fillFreeLongWindow,
  fillFreeWindow,
  type FreeLongWindow,
} from '../dev-accounts/free-window';

const LOCAL_ENV = {
  AGI_DATABASE_URL: 'postgresql://owner@127.0.0.1:5432/agiworkforce_dev',
  DATABASE_URL: 'postgresql://owner@127.0.0.1:5432/agiworkforce_dev',
  CLERK_SECRET_KEY: 'sk_test_local',
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_local',
  STRIPE_SECRET_KEY: 'sk_test_local',
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_local',
};

function refusalOf(env: Record<string, string | undefined>): DevAccountsRefusalCode | null {
  try {
    assertLocalTestEnvironment(env);
    return null;
  } catch (error) {
    if (error instanceof DevAccountsRefusal) return error.code;
    throw error;
  }
}

describe('dev accounts environment guard', () => {
  it('accepts the local stack', () => {
    expect(refusalOf(LOCAL_ENV)).toBeNull();
  });

  it.each([
    'postgresql://u:p@localhost/db',
    'postgresql://u:p@db.localhost/db',
    'postgresql://u:p@agi.test:5432/db',
    'postgres://u:p@[::1]:5432/db',
  ])('accepts the local database %s', (url) => {
    expect(refusalOf({ ...LOCAL_ENV, AGI_DATABASE_URL: url, DATABASE_URL: url })).toBeNull();
  });

  it.each([
    ['a Neon host', 'postgresql://u:p@ep-cool-name.us-east-2.aws.neon.tech/neondb'],
    ['a staging host', 'postgresql://u:p@staging-db.example.com/db'],
    ['a private network address', 'postgresql://u:p@10.0.0.5/db'],
    ['a name that only contains localhost', 'postgresql://u:p@localhost.attacker.com/db'],
    ['a name that only starts like loopback', 'postgresql://u:p@127.attacker.com/db'],
  ])('refuses %s', (_label, url) => {
    expect(refusalOf({ ...LOCAL_ENV, DATABASE_URL: url })).toBe('database_not_local');
    expect(refusalOf({ ...LOCAL_ENV, AGI_DATABASE_URL: url })).toBe('database_not_local');
  });

  it('refuses when any other postgres URL in the environment is remote', () => {
    expect(
      refusalOf({
        ...LOCAL_ENV,
        DATABASE_URL_UNPOOLED: 'postgresql://u:p@ep-x.eu-central-1.aws.neon.tech/db',
      }),
    ).toBe('database_not_local');
  });

  it('refuses without a database URL', () => {
    expect(refusalOf({ ...LOCAL_ENV, AGI_DATABASE_URL: undefined, DATABASE_URL: undefined })).toBe(
      'database_url_missing',
    );
  });

  it('refuses a database URL that is not postgres', () => {
    expect(
      refusalOf({
        ...LOCAL_ENV,
        AGI_DATABASE_URL: 'mysql://127.0.0.1/db',
        DATABASE_URL: undefined,
      }),
    ).toBe('database_url_invalid');
  });

  it('refuses a websocket proxy that is not on this machine', () => {
    expect(refusalOf({ ...LOCAL_ENV, AGI_DATABASE_WS_PROXY: 'proxy.example.com:4444' })).toBe(
      'database_proxy_not_local',
    );
    expect(refusalOf({ ...LOCAL_ENV, AGI_DATABASE_WS_PROXY: '127.0.0.1:4444' })).toBeNull();
  });

  it.each([
    ['VERCEL_ENV', 'production'],
    ['VERCEL_ENV', 'preview'],
    ['AGI_DEPLOY_ENV', 'production'],
    ['NODE_ENV', 'production'],
  ])('refuses a runtime that declares %s=%s', (key, value) => {
    expect(refusalOf({ ...LOCAL_ENV, [key]: value })).toBe('deployed_runtime');
  });

  it('has no override for a remote database', () => {
    expect(
      refusalOf({
        ...LOCAL_ENV,
        DATABASE_URL: 'postgresql://u:p@ep-x.aws.neon.tech/db',
        AGI_ALLOW_REMOTE_DATABASE: 'yes-i-am-pointing-a-development-runtime-at-a-shared-database',
      }),
    ).toBe('database_not_local');
  });

  it('refuses a missing or production Clerk key', () => {
    expect(refusalOf({ ...LOCAL_ENV, CLERK_SECRET_KEY: undefined })).toBe('clerk_key_missing');
    expect(refusalOf({ ...LOCAL_ENV, CLERK_SECRET_KEY: 'sk_live_production' })).toBe(
      'clerk_key_not_development',
    );
    expect(
      refusalOf({ ...LOCAL_ENV, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_production' }),
    ).toBe('clerk_key_not_development');
  });

  it('refuses a missing or live Stripe key', () => {
    expect(refusalOf({ ...LOCAL_ENV, STRIPE_SECRET_KEY: undefined })).toBe('stripe_key_missing');
    expect(refusalOf({ ...LOCAL_ENV, STRIPE_SECRET_KEY: 'sk_live_production' })).toBe(
      'stripe_key_not_test',
    );
    expect(refusalOf({ ...LOCAL_ENV, STRIPE_SECRET_KEY: 'rk_live_restricted' })).toBe(
      'stripe_key_not_test',
    );
    expect(refusalOf({ ...LOCAL_ENV, STRIPE_SECRET_KEY: 'rk_test_restricted' })).toBeNull();
    expect(refusalOf({ ...LOCAL_ENV, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_live_x' })).toBe(
      'stripe_key_not_test',
    );
  });

  it('refuses a database server that answers from another machine', () => {
    expect(() => assertLocalServerAddress('127.0.0.1/32')).not.toThrow();
    expect(() => assertLocalServerAddress('::1/128')).not.toThrow();
    expect(() => assertLocalServerAddress(null)).not.toThrow();
    expect(() => assertLocalServerAddress('34.201.10.4/32')).toThrow(DevAccountsRefusal);
  });
});

describe('dev accounts command', () => {
  function commands(): DevAccountCommands {
    return {
      seed: vi.fn(async () => undefined),
      reset: vi.fn(async () => undefined),
      list: vi.fn(async () => undefined),
    };
  }

  it('refuses before loading anything that can write', async () => {
    const loadCommands = vi.fn(async () => commands());
    const errors: string[] = [];
    const exit = await runDevAccounts(
      ['seed', 'all'],
      { ...LOCAL_ENV, DATABASE_URL: 'postgresql://u:p@ep-x.aws.neon.tech/db' },
      loadCommands,
      () => undefined,
      (line) => errors.push(line),
    );
    expect(exit).toBe(1);
    expect(loadCommands).not.toHaveBeenCalled();
    expect(errors.join('\n')).toContain('database_not_local');
  });

  it.each([
    ['reset', ['reset', 'premium']],
    ['list', ['list']],
  ])('refuses %s with a live Stripe key before loading commands', async (_name, argv) => {
    const loadCommands = vi.fn(async () => commands());
    const exit = await runDevAccounts(
      argv,
      { ...LOCAL_ENV, STRIPE_SECRET_KEY: 'sk_live_production' },
      loadCommands,
      () => undefined,
      () => undefined,
    );
    expect(exit).toBe(1);
    expect(loadCommands).not.toHaveBeenCalled();
  });

  it('runs the named command once the environment is local', async () => {
    const loaded = commands();
    const exit = await runDevAccounts(
      ['reset', 'premium'],
      LOCAL_ENV,
      async () => loaded,
      () => undefined,
      () => undefined,
    );
    expect(exit).toBe(0);
    expect(loaded.reset).toHaveBeenCalledWith(
      expect.objectContaining({ databaseHost: '127.0.0.1' }),
      'premium',
      expect.any(Function),
    );
  });

  it('asks for a name before resetting', async () => {
    const loadCommands = vi.fn(async () => commands());
    expect(
      await runDevAccounts(
        ['reset'],
        LOCAL_ENV,
        loadCommands,
        () => undefined,
        () => undefined,
      ),
    ).toBe(2);
    expect(loadCommands).not.toHaveBeenCalled();
  });
});

describe('dev accounts catalog', () => {
  it('has one account per individual plan, named from the plan catalog', () => {
    for (const plan of SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER) {
      const account = findDevAccount(slugOfPlan(plan));
      expect(account?.plan).toBe(plan);
      expect(account?.billing).toBe('manual');
    }
    expect(findDevAccount(slugOfPlan('ultra'))?.purpose).toContain(
      BILLING_PLAN_PRICING.ultra.label,
    );
  });

  it('seats the team member in a per-seat workspace after its owner', () => {
    const member = DEV_ACCOUNTS.find((account) => account.seatIn);
    const owner = member?.seatIn ? findDevAccount(member.seatIn) : undefined;
    expect(owner && isPerSeatBillingPlan(owner.plan)).toBe(true);
    expect(owner?.teamSeats).toBeGreaterThanOrEqual(2);
    const order = inSeedOrder(DEV_ACCOUNTS).map((account) => account.name);
    expect(order.indexOf(member!.name)).toBeGreaterThan(order.indexOf(owner!.name));
  });

  it('gives every lane that needs isolation its own account', () => {
    for (const lane of ['chrome', 'vscode', 'desktop', 'cli', 'mobile', 'credits']) {
      expect(findDevAccount(`lane-${lane}`)).toBeDefined();
    }
  });

  it('covers extra usage, a nearly full window and Stripe billing', () => {
    expect(DEV_ACCOUNTS.some((account) => account.extraUsageTopUpUsd !== undefined)).toBe(true);
    expect(DEV_ACCOUNTS.some((account) => (account.fiveHourWindowPercent ?? 0) > 0)).toBe(true);
    expect(DEV_ACCOUNTS.some((account) => account.billing === 'stripe')).toBe(true);
  });

  it('covers both kinds of team seat, Enterprise, a password, a second factor and a suspension', () => {
    expect(findDevAccount('team-premium')).toMatchObject({ plan: 'team', premiumSeat: true });
    expect(findDevAccount('enterprise')).toMatchObject({ plan: 'enterprise', teamSeats: 2 });
    expect(findDevAccount('with-password')).toMatchObject({ password: true });
    expect(findDevAccount('with-second-factor')).toMatchObject({
      password: true,
      secondFactor: true,
    });
    expect(findDevAccount('suspended')).toMatchObject({ suspended: true });
  });

  it('uses unique names', () => {
    const names = DEV_ACCOUNTS.map((account) => account.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('dev accounts sign-in methods', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives the RFC 6238 code for the RFC 6238 secret', () => {
    expect(totpCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000)).toBe('287082');
  });

  it('works out the same secrets again, and others for another account or key', () => {
    const secret = devAccountTotpSecret('sk_test_a', 'one');
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(devAccountTotpSecret('sk_test_a', 'one')).toBe(secret);
    expect(devAccountTotpSecret('sk_test_a', 'two')).not.toBe(secret);
    expect(devAccountPassword('sk_test_a', 'one')).not.toBe(devAccountPassword('sk_test_b', 'one'));
  });

  it('tells Clerk about the password and the authenticator, and nothing for other accounts', async () => {
    const request = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', request);
    await setSignInMethods('sk_test_a', findDevAccount('with-second-factor')!, 'user_1');
    await setSignInMethods('sk_test_a', findDevAccount('free')!, 'user_2');
    expect(request).toHaveBeenCalledTimes(1);
    const [address, init] = request.mock.calls[0] as unknown as [string, RequestInit];
    expect(address).toBe('https://api.clerk.com/v1/users/user_1');
    expect(JSON.parse(init.body as string)).toEqual({
      password: devAccountPassword('sk_test_a', 'with-second-factor'),
      skip_password_checks: true,
      totp_secret: devAccountTotpSecret('sk_test_a', 'with-second-factor'),
    });
  });
});

describe('dev accounts Stripe customer link on reset', () => {
  function linkStore(customerId: string | null) {
    const state = { customerId };
    return {
      state,
      read: vi.fn(async () => state.customerId),
      clear: vi.fn(async (_userId: string, id: string) => {
        if (state.customerId === id) state.customerId = null;
      }),
    };
  }

  it('drops a link to a customer Stripe deleted, so the account can check out again', async () => {
    const store = linkStore('cus_deleted1');
    const retrieve = vi.fn(async () => ({ id: 'cus_deleted1', deleted: true }));
    await expect(dropDeadStripeCustomerLink('user_1', store, { retrieve })).resolves.toBe(
      'cus_deleted1',
    );
    expect(store.clear).toHaveBeenCalledWith('user_1', 'cus_deleted1');
    expect(store.state.customerId).toBeNull();
  });

  it('drops a link to a customer this Stripe account does not have', async () => {
    const store = linkStore('cus_unknown1');
    const missing = Object.assign(new Error('No such customer'), { code: 'resource_missing' });
    await dropDeadStripeCustomerLink('user_1', store, {
      retrieve: async () => Promise.reject(missing),
    });
    expect(store.state.customerId).toBeNull();
  });

  it('never drops a live customer link', async () => {
    const store = linkStore('cus_live1');
    await expect(
      dropDeadStripeCustomerLink('user_1', store, { retrieve: async () => ({ id: 'cus_live1' }) }),
    ).resolves.toBeNull();
    expect(store.clear).not.toHaveBeenCalled();
  });

  it('leaves the link alone when Stripe cannot be read', async () => {
    const store = linkStore('cus_maybe1');
    await expect(
      dropDeadStripeCustomerLink('user_1', store, {
        retrieve: async () => Promise.reject(new Error('timeout')),
      }),
    ).rejects.toThrow('timeout');
    expect(store.clear).not.toHaveBeenCalled();
  });

  it('asks Stripe nothing when the profile has no customer', async () => {
    const retrieve = vi.fn();
    await expect(
      dropDeadStripeCustomerLink('user_1', linkStore(null), { retrieve }),
    ).resolves.toBeNull();
    expect(retrieve).not.toHaveBeenCalled();
  });
});

describe('dev accounts Free window', () => {
  // A meter like the Free-trial service: one hold is capped, a hold past the budget is refused.
  function meter(budgetMicrousd: number, holdCapMicrousd: number) {
    const state = { spent: 0, held: [] as number[] };
    return {
      state,
      budgetMicrousd,
      begin: vi.fn(async (_requestId: string, estimatedMicrousd: number) => {
        const room = budgetMicrousd - state.spent;
        if (room <= 0) return { ok: false as const };
        const reserved = Math.min(estimatedMicrousd, holdCapMicrousd, room);
        return { ok: true as const, reservation: reserved, reservedMicrousd: reserved };
      }),
      settleInFull: vi.fn(async (reservation: number) => {
        state.spent += reservation;
        state.held.push(reservation);
      }),
    };
  }

  it('fills a Free window to its cap under the per-hold cap, then stops at the refusal', async () => {
    const m = meter(1_000, 300);
    await expect(fillFreeWindow(100, 'seed', m)).resolves.toEqual({
      spentMicrousd: 1_000,
      atCap: true,
    });
    expect(m.state.held).toEqual([300, 300, 300, 100]);
    expect(m.begin).toHaveBeenCalledTimes(5);
  });

  it('stops at a partial target without asking for the refusal', async () => {
    const m = meter(1_000, 300);
    await expect(fillFreeWindow(50, 'seed', m)).resolves.toEqual({
      spentMicrousd: 500,
      atCap: false,
    });
  });

  it('gives each hold its own request id, so a resend is never mistaken for a new turn', async () => {
    const m = meter(600, 300);
    await fillFreeWindow(100, 'agi-dev-account:free-at-cap:free-window:run1', m);
    const ids = m.begin.mock.calls.map((call) => call[0]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('fails loudly when the window refuses before a partial target', async () => {
    const m = meter(100, 300);
    await expect(fillFreeWindow(50, 'seed', { ...m, budgetMicrousd: 1_000 })).rejects.toThrow(
      /below its target/,
    );
  });

  it('seeds a Free account at its cap in the catalog', () => {
    const account = findDevAccount('free-at-cap');
    expect(account?.billing).toBe('none');
    expect(account?.freeWindowPercent).toBe(100);
    expect(account?.plan).toBe(DEV_ACCOUNTS.find((candidate) => candidate.name === 'free')?.plan);
  });
});

describe('dev accounts with a used up Free week or month', () => {
  const DAY = 24;
  const WEEK = 7 * DAY;
  const SHORTEST_MONTH = 28 * DAY;

  // The Free meter's three windows over the hours an account has lived.
  function freeAccount(limits: { day: number; week: number; month: number }) {
    const spends: { hoursAgo: number; amount: number }[] = [];
    let livedHours = 0;
    const usedWithin = (hours: number) =>
      spends
        .filter((spend) => spend.hoursAgo <= hours)
        .reduce((sum, { amount }) => sum + amount, 0);
    const room = () =>
      Math.min(
        limits.day - usedWithin(DAY),
        limits.week - usedWithin(WEEK),
        limits.month - usedWithin(SHORTEST_MONTH),
      );
    return {
      usedWithin,
      room,
      lived: () => livedHours,
      days: (window: FreeLongWindow) => ({
        spendToday: async () => {
          const amount = room();
          if (amount > 0) spends.push({ hoursAgo: 0, amount });
        },
        isFull: async () =>
          window === 'week'
            ? usedWithin(WEEK) >= limits.week
            : usedWithin(SHORTEST_MONTH) >= limits.month,
        passOneDay: async () => {
          livedHours += DAY + 1 / 60;
          for (const spend of spends) spend.hoursAgo += DAY + 1 / 60;
        },
      }),
    };
  }

  const WHILE_TESTING = { day: 1_500, week: 1_800, month: 2_000 };
  const AFTER = { day: 50, week: 100, month: 400 };

  it.each([
    ['the allowance while testing', WHILE_TESTING],
    ['the smaller allowance after it', AFTER],
  ])('fills the week under %s and leaves today open', async (_which, limits) => {
    const account = freeAccount(limits);
    await fillFreeLongWindow(account.days('week'));

    expect(account.usedWithin(WEEK)).toBe(limits.week);
    expect(account.usedWithin(DAY)).toBe(0);
    expect(account.usedWithin(SHORTEST_MONTH)).toBeLessThan(limits.month);
    expect(account.room()).toBe(0);
  });

  it.each([
    ['the allowance while testing', WHILE_TESTING],
    ['the smaller allowance after it', AFTER],
  ])('fills the month under %s inside the shortest month', async (_which, limits) => {
    const account = freeAccount(limits);
    await fillFreeLongWindow(account.days('month'));

    expect(account.usedWithin(SHORTEST_MONTH)).toBe(limits.month);
    expect(account.usedWithin(DAY)).toBe(0);
    expect(account.room()).toBe(0);
    expect(account.lived()).toBeLessThan(SHORTEST_MONTH);
  });

  it('gives up loudly when the meter never lets the window fill', async () => {
    const account = freeAccount({ day: 0, week: 100, month: 400 });
    await expect(fillFreeLongWindow(account.days('week'))).rejects.toThrow(/was not filled/);
  });

  it('ages the spends and the account together, and only that account', async () => {
    const execute = vi.fn(async (_sql: string, _params: unknown[]) => 1);
    const db = { transaction: async (run: (tx: unknown) => unknown) => run({ execute }) };
    await ageFreeAccount(db as never, 'user_1', 1_441);

    expect(execute.mock.calls.map(([sql]) => /update public\.(\w+)/.exec(sql)?.[1])).toEqual([
      'free_daily_usage_reservations',
      'profiles',
    ]);
    for (const [sql, params] of execute.mock.calls) {
      expect(sql).toMatch(/where (user_)?id = \$1/);
      expect(params).toEqual(['user_1', 1_441]);
    }
  });

  it('seeds one Free account for each, before the one whose spend stays on today', () => {
    const names = DEV_ACCOUNTS.map((account) => account.name);
    for (const [name, window] of [
      ['free-week-full', 'week'],
      ['free-month-full', 'month'],
    ] as const) {
      const account = findDevAccount(name);
      expect(account?.freeLongWindowFull).toBe(window);
      expect(account?.billing).toBe('none');
      expect(account?.plan).toBe(findDevAccount('free')?.plan);
      expect(names.indexOf(name)).toBeLessThan(names.indexOf('free-at-cap'));
    }
  });
});
