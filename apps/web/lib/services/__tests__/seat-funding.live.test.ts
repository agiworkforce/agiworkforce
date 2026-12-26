// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type LoggerModule = typeof import('@/lib/logger');
type SecurityAuditModule = typeof import('@/lib/security-audit');

/**
 * Which subscription funds an organization's seats, and which organization a
 * seat event writes, against the real schema. Every case runs in one
 * transaction that rolls back; the privileged connection is bound to it.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The seat funding fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const boundDb = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    if (!boundDb.current) throw new Error('fixture database is not bound');
    return boundDb.current;
  },
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(),
}));

import { persistPurchasedSeatsOnOrganization } from '@/app/api/stripe-webhook/lib/seats';
import {
  listSeatedMembersFundedBy,
  resolveEntitlementBundle,
} from '@/lib/services/entitlement-resolution';
import { provisionSeatMemberCreditAccounts } from '@/lib/services/effective-subscription-service';
import { resolveOrganizationEntitlementPlan } from '@/lib/services/org-entitlements';
import { getPlanUsageBudgetMicrousd } from '@/lib/server/managed-usage-policy';
import { SubscriptionService } from '@/lib/services/subscription-service';

class RolledBack extends Error {}

interface Fixture {
  tx: DatabaseAdapter;
  suffix: string;
}

async function inFixture(db: DatabaseAdapter, work: (fixture: Fixture) => Promise<void>) {
  await expect(
    db.transaction(async (tx) => {
      boundDb.current = tx;
      await work({ tx, suffix: randomUUID().slice(0, 8) });
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
  boundDb.current = undefined;
}

async function profile(tx: DatabaseAdapter, userId: string) {
  await tx.execute('insert into public.profiles (id) values ($1) on conflict do nothing', [userId]);
}

async function subscription(
  tx: DatabaseAdapter,
  userId: string,
  input: { planTier: string; status?: string; stripeSubscriptionId: string | null },
): Promise<string> {
  await profile(tx, userId);
  const [row] = await tx.query<{ id: string }>(
    `insert into public.subscriptions
       (user_id, plan_tier, status, stripe_subscription_id, current_period_start, current_period_end)
     values ($1, $2, $3, $4, now() - interval '1 day', now() + interval '29 days')
     on conflict (user_id) do update
       set plan_tier = excluded.plan_tier,
           status = excluded.status,
           stripe_subscription_id = excluded.stripe_subscription_id
     returning id`,
    [userId, input.planTier, input.status ?? 'active', input.stripeSubscriptionId],
  );
  return row!.id;
}

async function organization(
  tx: DatabaseAdapter,
  input: {
    ownerUserId: string;
    slug: string;
    licensedSeats: number;
    planTier: string;
    stripeSubscriptionId: string | null;
  },
): Promise<string> {
  await profile(tx, input.ownerUserId);
  const id = randomUUID();
  await tx.execute(
    `insert into public.organizations
       (id, name, slug, created_by, licensed_seats, billing_plan_tier, stripe_subscription_id)
     values ($1, 'Fixture', $2, $3, $4, $5, $6)`,
    [
      id,
      input.slug,
      input.ownerUserId,
      input.licensedSeats,
      input.planTier,
      input.stripeSubscriptionId,
    ],
  );
  await join(tx, id, input.ownerUserId, 'owner');
  return id;
}

async function join(tx: DatabaseAdapter, organizationId: string, userId: string, role: string) {
  await profile(tx, userId);
  await tx.execute(
    `insert into public.organization_members (organization_id, user_id, role, joined_at)
     values ($1, $2, $3, now() + (select count(*) from public.organization_members
                                   where organization_id = $1) * interval '1 second')`,
    [organizationId, userId, role],
  );
}

async function transferOwnership(
  tx: DatabaseAdapter,
  organizationId: string,
  from: string,
  to: string,
) {
  await tx.execute(
    `update public.organization_members set role = 'admin' where organization_id = $1 and user_id = $2`,
    [organizationId, from],
  );
  await tx.execute(
    `update public.organization_members set role = 'owner' where organization_id = $1 and user_id = $2`,
    [organizationId, to],
  );
}

async function cancelStripeSubscription(tx: DatabaseAdapter, stripeSubscriptionId: string) {
  await tx.execute(
    `update public.subscriptions set status = 'canceled', plan_tier = 'free'
      where stripe_subscription_id = $1`,
    [stripeSubscriptionId],
  );
  await tx.execute(
    `update public.organizations set stripe_subscription_id = null
      where stripe_subscription_id = $1`,
    [stripeSubscriptionId],
  );
}

async function memberPlan(tx: DatabaseAdapter, userId: string) {
  const bundle = await resolveEntitlementBundle(tx, userId);
  return { plan: bundle.plan, source: bundle.source };
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('seat funding follows the subscription that pays for it', () => {
  let db: DatabaseAdapter;
  beforeAll(() => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 1,
      statementTimeoutMs: 30_000,
    });
  });
  afterAll(async () => {
    await db?.dispose();
  });

  it('seats a member while the anchored Team subscription is live', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const owner = `owner-${suffix}`;
      const member = `member-${suffix}`;
      await subscription(tx, owner, {
        planTier: 'team',
        stripeSubscriptionId: `sub_team_${suffix}`,
      });
      const org = await organization(tx, {
        ownerUserId: owner,
        slug: `team-${suffix}`,
        licensedSeats: 5,
        planTier: 'team',
        stripeSubscriptionId: `sub_team_${suffix}`,
      });
      await join(tx, org, member, 'member');

      await expect(memberPlan(tx, member)).resolves.toEqual({ plan: 'team', source: 'seat' });
    });
  });

  it('drops seats when the owner cancels Team and buys an individual plan', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const owner = `owner-${suffix}`;
      const member = `member-${suffix}`;
      await subscription(tx, owner, {
        planTier: 'team',
        stripeSubscriptionId: `sub_team_${suffix}`,
      });
      const org = await organization(tx, {
        ownerUserId: owner,
        slug: `team-${suffix}`,
        licensedSeats: 20,
        planTier: 'team',
        stripeSubscriptionId: `sub_team_${suffix}`,
      });
      await join(tx, org, member, 'member');

      await cancelStripeSubscription(tx, `sub_team_${suffix}`);
      await subscription(tx, owner, {
        planTier: 'premium',
        stripeSubscriptionId: `sub_basic_${suffix}`,
      });

      await expect(memberPlan(tx, member)).resolves.toEqual({ plan: 'free', source: 'none' });
    });
  });

  it('drops seats when ownership moves to an account on an individual plan and Team is cancelled', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const owner = `owner-${suffix}`;
      const successor = `successor-${suffix}`;
      const member = `member-${suffix}`;
      await subscription(tx, owner, {
        planTier: 'team',
        stripeSubscriptionId: `sub_team_${suffix}`,
      });
      await subscription(tx, successor, {
        planTier: 'premium',
        stripeSubscriptionId: `sub_pro_${suffix}`,
      });
      const org = await organization(tx, {
        ownerUserId: owner,
        slug: `team-${suffix}`,
        licensedSeats: 20,
        planTier: 'team',
        stripeSubscriptionId: `sub_team_${suffix}`,
      });
      await join(tx, org, successor, 'admin');
      await join(tx, org, member, 'member');
      await transferOwnership(tx, org, owner, successor);

      await expect(memberPlan(tx, member)).resolves.toEqual({ plan: 'team', source: 'seat' });

      await cancelStripeSubscription(tx, `sub_team_${suffix}`);

      await expect(memberPlan(tx, member)).resolves.toEqual({ plan: 'free', source: 'none' });
    });
  });

  it('keeps seats for an owner who resubscribed to Team under a new id while the old anchor stayed', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const owner = `owner-${suffix}`;
      const member = `member-${suffix}`;
      await subscription(tx, owner, {
        planTier: 'team',
        stripeSubscriptionId: `sub_new_${suffix}`,
      });
      const org = await organization(tx, {
        ownerUserId: owner,
        slug: `team-${suffix}`,
        licensedSeats: 5,
        planTier: 'team',
        stripeSubscriptionId: `sub_old_${suffix}`,
      });
      await join(tx, org, member, 'member');

      await expect(memberPlan(tx, member)).resolves.toEqual({ plan: 'team', source: 'seat' });
      await expect(resolveOrganizationEntitlementPlan(org)).resolves.toBe('team');
    });
  });

  it('writes a seat event to the anchored organization only when its owner also owns an unbound one', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const victim = `victim-${suffix}`;
      const pusher = `pusher-${suffix}`;
      await subscription(tx, victim, {
        planTier: 'team',
        stripeSubscriptionId: `sub_victim_${suffix}`,
      });
      const own = await organization(tx, {
        ownerUserId: victim,
        slug: `own-${suffix}`,
        licensedSeats: 3,
        planTier: 'team',
        stripeSubscriptionId: `sub_victim_${suffix}`,
      });
      const pushed = await organization(tx, {
        ownerUserId: pusher,
        slug: `pushed-${suffix}`,
        licensedSeats: 2,
        planTier: 'team',
        stripeSubscriptionId: null,
      });
      await join(tx, pushed, victim, 'member');
      await transferOwnership(tx, pushed, pusher, victim);

      await expect(
        persistPurchasedSeatsOnOrganization(tx, {
          ownerUserId: victim,
          seats: 7,
          premiumSeats: 0,
          planTier: 'team',
          stripeSubscriptionId: `sub_victim_${suffix}`,
          stripeCustomerId: `cus_victim_${suffix}`,
        }),
      ).resolves.toBe('persisted');

      const rows = await tx.query<{
        id: string;
        licensed_seats: number;
        stripe_subscription_id: string | null;
      }>(
        `select id, licensed_seats, stripe_subscription_id from public.organizations
          where id = any($1::uuid[])`,
        [[own, pushed]],
      );
      const byId = new Map(rows.map((row) => [row.id, row]));
      expect(byId.get(own)).toMatchObject({
        licensed_seats: 7,
        stripe_subscription_id: `sub_victim_${suffix}`,
      });
      expect(byId.get(pushed)).toMatchObject({ licensed_seats: 2, stripe_subscription_id: null });
    });
  });

  it('refuses to guess between two unbound organizations of one owner', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const owner = `owner-${suffix}`;
      const pusher = `pusher-${suffix}`;
      await subscription(tx, owner, {
        planTier: 'team',
        stripeSubscriptionId: `sub_team_${suffix}`,
      });
      const first = await organization(tx, {
        ownerUserId: owner,
        slug: `first-${suffix}`,
        licensedSeats: 2,
        planTier: 'team',
        stripeSubscriptionId: null,
      });
      const second = await organization(tx, {
        ownerUserId: pusher,
        slug: `second-${suffix}`,
        licensedSeats: 2,
        planTier: 'team',
        stripeSubscriptionId: null,
      });
      await join(tx, second, owner, 'member');
      await transferOwnership(tx, second, pusher, owner);

      await expect(
        persistPurchasedSeatsOnOrganization(tx, {
          ownerUserId: owner,
          seats: 9,
          premiumSeats: 0,
          planTier: 'team',
          stripeSubscriptionId: `sub_team_${suffix}`,
          stripeCustomerId: null,
        }),
      ).resolves.toBe('ambiguous_organization');

      const [row] = await tx.query<{ bound: string }>(
        `select count(*)::text as bound from public.organizations
          where id = any($1::uuid[]) and stripe_subscription_id is not null`,
        [[first, second]],
      );
      expect(row?.bound).toBe('0');
    });
  });
  it('seats the owner and the earliest members after a purchase below the seats in use, until more are bought', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const owner = `owner-${suffix}`;
      const sub = `sub_team_${suffix}`;
      await subscription(tx, owner, { planTier: 'team', stripeSubscriptionId: sub });
      const org = await organization(tx, {
        ownerUserId: owner,
        slug: `team-${suffix}`,
        licensedSeats: 5,
        planTier: 'team',
        stripeSubscriptionId: sub,
      });
      const members = ['a', 'b', 'c', 'd'].map((name) => `member-${name}-${suffix}`);
      for (const member of members) await join(tx, org, member, 'member');
      const purchase = (seats: number) =>
        persistPurchasedSeatsOnOrganization(tx, {
          ownerUserId: owner,
          seats,
          premiumSeats: 0,
          planTier: 'team',
          stripeSubscriptionId: sub,
          stripeCustomerId: null,
        });
      const plans = async () =>
        Promise.all(members.map(async (member) => (await memberPlan(tx, member)).plan));

      await expect(purchase(3)).resolves.toBe('persisted');
      const [row] = await tx.query<{ licensed_seats: number; seats_consumed: number }>(
        'select licensed_seats, seats_consumed from public.organizations where id = $1',
        [org],
      );
      expect(row).toEqual({ licensed_seats: 3, seats_consumed: 5 });
      await expect(plans()).resolves.toEqual(['team', 'team', 'free', 'free']);

      await expect(join(tx, org, `late-${suffix}`, 'member')).rejects.toMatchObject({
        constraint: 'organizations_seats_within_license',
      });
    });
  });

  it('restores the later members once enough seats are bought again', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const owner = `owner-${suffix}`;
      const sub = `sub_team_${suffix}`;
      await subscription(tx, owner, { planTier: 'team', stripeSubscriptionId: sub });
      const org = await organization(tx, {
        ownerUserId: owner,
        slug: `team-${suffix}`,
        licensedSeats: 4,
        planTier: 'team',
        stripeSubscriptionId: sub,
      });
      const members = ['a', 'b', 'c'].map((name) => `member-${name}-${suffix}`);
      for (const member of members) await join(tx, org, member, 'member');
      const purchase = (seats: number) =>
        persistPurchasedSeatsOnOrganization(tx, {
          ownerUserId: owner,
          seats,
          premiumSeats: 0,
          planTier: 'team',
          stripeSubscriptionId: sub,
          stripeCustomerId: null,
        });

      await purchase(2);
      await expect(memberPlan(tx, members[2]!)).resolves.toEqual({ plan: 'free', source: 'none' });

      await expect(purchase(4)).resolves.toBe('persisted');
      for (const member of members) {
        await expect(memberPlan(tx, member)).resolves.toEqual({ plan: 'team', source: 'seat' });
      }
    });
  });

  it('counts the owner first even when the owner joined after the members', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const founder = `founder-${suffix}`;
      const owner = `owner-${suffix}`;
      const sub = `sub_team_${suffix}`;
      await subscription(tx, owner, { planTier: 'team', stripeSubscriptionId: sub });
      const org = await organization(tx, {
        ownerUserId: founder,
        slug: `team-${suffix}`,
        licensedSeats: 4,
        planTier: 'team',
        stripeSubscriptionId: sub,
      });
      const early = `member-early-${suffix}`;
      const later = `member-later-${suffix}`;
      await join(tx, org, early, 'member');
      await join(tx, org, later, 'member');
      await join(tx, org, owner, 'admin');
      await transferOwnership(tx, org, founder, owner);
      await tx.execute(
        'delete from public.organization_members where organization_id = $1 and user_id = $2',
        [org, founder],
      );

      await persistPurchasedSeatsOnOrganization(tx, {
        ownerUserId: owner,
        seats: 2,
        premiumSeats: 0,
        planTier: 'team',
        stripeSubscriptionId: sub,
        stripeCustomerId: null,
      });

      await expect(memberPlan(tx, early)).resolves.toEqual({ plan: 'team', source: 'seat' });
      await expect(memberPlan(tx, later)).resolves.toEqual({ plan: 'free', source: 'none' });
    });
  });
  it('opens monthly ledgers only for members who hold a seat at the capacity boundary, the owner counted first', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const owner = `owner-${suffix}`;
      const sub = `sub_team_${suffix}`;
      const subscriptionId = await subscription(tx, owner, {
        planTier: 'team',
        stripeSubscriptionId: sub,
      });
      const founder = `founder-${suffix}`;
      const org = await organization(tx, {
        ownerUserId: founder,
        slug: `team-${suffix}`,
        licensedSeats: 6,
        planTier: 'team',
        stripeSubscriptionId: sub,
      });
      const members = ['a', 'b', 'c', 'd'].map((name) => `member-${name}-${suffix}`);
      for (const member of members) await join(tx, org, member, 'member');
      await join(tx, org, owner, 'admin');
      await transferOwnership(tx, org, founder, owner);
      await tx.execute(
        'delete from public.organization_members where organization_id = $1 and user_id = $2',
        [org, founder],
      );
      await persistPurchasedSeatsOnOrganization(tx, {
        ownerUserId: owner,
        seats: 3,
        premiumSeats: 0,
        planTier: 'team',
        stripeSubscriptionId: sub,
        stripeCustomerId: null,
      });
      const [period] = await tx.query<{ start: Date; end: Date }>(
        'select current_period_start as start, current_period_end as "end" from public.subscriptions where id = $1',
        [subscriptionId],
      );

      const provisioned = await provisionSeatMemberCreditAccounts(tx, {
        ownerUserId: owner,
        subscriptionId,
        periodStart: new Date(period!.start),
        periodEnd: new Date(period!.end),
      });

      const ledgers = await tx.query<{ user_id: string }>(
        `select user_id from public.token_credits
          where subscription_id = $1 and user_id = any($2::text[])
          order by user_id`,
        [subscriptionId, members],
      );
      expect(provisioned).toBe(2);
      expect(ledgers.map((row) => row.user_id)).toEqual(members.slice(0, 2));
      for (const member of members.slice(2)) {
        await expect(memberPlan(tx, member)).resolves.toEqual({ plan: 'free', source: 'none' });
      }
    });
  });

  it('keeps a new owner with no plan of their own on the Team seat, ledger included, when they joined last', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const payer = `payer-${suffix}`;
      const successor = `successor-${suffix}`;
      const sub = `sub_team_${suffix}`;
      const subscriptionId = await subscription(tx, payer, {
        planTier: 'team',
        stripeSubscriptionId: sub,
      });
      const org = await organization(tx, {
        ownerUserId: payer,
        slug: `team-${suffix}`,
        licensedSeats: 5,
        planTier: 'team',
        stripeSubscriptionId: sub,
      });
      await join(tx, org, `member-a-${suffix}`, 'member');
      await join(tx, org, `member-b-${suffix}`, 'member');
      await join(tx, org, successor, 'admin');
      await expect(memberPlan(tx, successor)).resolves.toEqual({ plan: 'team', source: 'seat' });

      await transferOwnership(tx, org, payer, successor);
      await persistPurchasedSeatsOnOrganization(tx, {
        ownerUserId: payer,
        seats: 2,
        premiumSeats: 0,
        planTier: 'team',
        stripeSubscriptionId: sub,
        stripeCustomerId: null,
      });

      await expect(memberPlan(tx, successor)).resolves.toEqual({ plan: 'team', source: 'seat' });
      const seated = await listSeatedMembersFundedBy(tx, subscriptionId);
      expect(seated.map((row) => row.user_id)).toEqual([successor]);
    });
  });

  it('keeps the Premium seat of the person who still pays after they hand the workspace over', async () => {
    await inFixture(db, async ({ tx, suffix }) => {
      const payer = `payer-${suffix}`;
      const successor = `successor-${suffix}`;
      const sub = `sub_team_${suffix}`;
      await subscription(tx, payer, { planTier: 'team', stripeSubscriptionId: sub });
      const org = await organization(tx, {
        ownerUserId: payer,
        slug: `team-${suffix}`,
        licensedSeats: 5,
        planTier: 'team',
        stripeSubscriptionId: sub,
      });
      await join(tx, org, successor, 'admin');
      await tx.execute('update public.organizations set licensed_premium_seats = 1 where id = $1', [
        org,
      ]);
      await tx.execute(
        `update public.organization_members set seat_type = 'premium'
          where organization_id = $1 and user_id = $2`,
        [org, payer],
      );
      const before = await memberPlan(tx, payer);
      expect(before.plan).not.toBe('team');

      await transferOwnership(tx, org, payer, successor);

      await expect(memberPlan(tx, payer)).resolves.toEqual(before);
    });
  });

  it.each(['allocateCreditsForPeriod', 'resetCreditsForNewPeriod'] as const)(
    'opens the month of a paying previous owner at their Premium seat: %s',
    async (open) => {
      await inFixture(db, async ({ tx, suffix }) => {
        const payer = `payer-${suffix}`;
        const successor = `successor-${suffix}`;
        const sub = `sub_team_${suffix}`;
        const subscriptionId = await subscription(tx, payer, {
          planTier: 'team',
          stripeSubscriptionId: sub,
        });
        const org = await organization(tx, {
          ownerUserId: payer,
          slug: `team-${suffix}`,
          licensedSeats: 5,
          planTier: 'team',
          stripeSubscriptionId: sub,
        });
        await join(tx, org, successor, 'admin');
        await tx.execute(
          'update public.organizations set licensed_premium_seats = 1 where id = $1',
          [org],
        );
        await tx.execute(
          `update public.organization_members set seat_type = 'premium'
            where organization_id = $1 and user_id = $2`,
          [org, payer],
        );
        await transferOwnership(tx, org, payer, successor);
        const [period] = await tx.query<{ start: Date; end: Date }>(
          'select current_period_start as start, current_period_end as "end" from public.subscriptions where id = $1',
          [subscriptionId],
        );

        const accountId = await SubscriptionService[open](
          payer,
          subscriptionId,
          'team',
          new Date(period!.start),
          new Date(period!.end),
          { db: tx, catalogVersion: null },
        );

        const [ledger] = await tx.query<{ allocated: string }>(
          'select credits_allocated_microusd::text as allocated from public.token_credits where id = $1',
          [accountId],
        );
        expect(Number(ledger?.allocated)).toBe(
          getPlanUsageBudgetMicrousd({ tier: 'team_premium', catalogVersion: null }),
        );
      });
    },
  );
});
