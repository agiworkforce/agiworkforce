// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// Accounts another record still points at, erased by the real eraseUserAccountData on Postgres.
// Every case commits rows under ids it makes up, and deletes them after.

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
if (live) {
  process.env['AGI_DATABASE_URL'] = liveDatabaseUrl;
  process.env['DATABASE_URL'] = liveDatabaseUrl;
  process.env['AGI_DATABASE_PROVIDER'] = process.env['AGI_LIVE_DATABASE_PROVIDER'] ?? 'postgres';
  process.env['AGI_KV_PROVIDER'] = 'none';
}
const db = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;
const { eraseUserAccountData } = await import('../account-erasure');

const people: string[] = [];

async function person(name: string): Promise<string> {
  const id = `erasure-link-${name}-${randomUUID()}`;
  people.push(id);
  await db.execute('insert into public.profiles (id, email) values ($1, $2)', [
    id,
    `${id}@example.test`,
  ]);
  return id;
}

async function organization(owner: string): Promise<string> {
  const id = randomUUID();
  await db.execute(
    `insert into public.organizations (id, name, slug, licensed_seats)
     values ($1::uuid, 'Erasure link', $2, 5)`,
    [id, `erasure-link-${id}`],
  );
  await db.execute(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'owner')`,
    [id, owner],
  );
  return id;
}

async function expectErased(userId: string): Promise<void> {
  const report = await eraseUserAccountData(userId);
  const kept = Object.entries(report.tables).filter(([, outcome]) => !outcome.deleted);
  expect(kept).toEqual([]);
  expect(report.complete).toBe(true);
  expect(await db.query('select id from public.profiles where id = $1', [userId])).toEqual([]);
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; it removes what it made.
describe.skipIf(!live)('erasing an account other records point at (0514)', () => {
  afterEach(async () => {
    await db.execute('delete from public.managed_usage_requests where user_id = any($1)', [people]);
    await db.execute('delete from public.credit_transactions where user_id = any($1)', [people]);
    await db.execute('delete from public.token_credits where user_id = any($1)', [people]);
    await db.execute('delete from public.subscriptions where user_id = any($1)', [people]);
    await db.execute('delete from public.support_tickets where user_id = any($1)', [people]);
    await db.execute(
      `delete from public.organizations where id in (
         select organization_id from public.organization_members where user_id = any($1))`,
      [people],
    );
    await db.execute('delete from public.profiles where id = any($1)', [people]);
    people.length = 0;
  });

  afterAll(async () => {
    await db?.dispose();
  });

  it('erases a Team payer whose members have used their seats, and ends those seats', async () => {
    const payer = await person('payer');
    const member = await person('member');
    const [subscription] = await db.query<{ id: string }>(
      `insert into public.subscriptions (user_id, plan_tier, status)
       values ($1, 'team', 'active') returning id`,
      [payer],
    );
    const seat = (monthsAgo: number) =>
      db.execute(
        `insert into public.token_credits
           (user_id, subscription_id, period_start, period_end, credits_allocated_microusd,
            credits_used_microusd, top_up_allocated_microusd)
         values ($1, $2, now() - make_interval(months => $3::int, days => 5),
                 now() - make_interval(months => $3::int) + interval '25 days',
                 30000000, 5000000, case when $3::int = 0 then 7000000 else 0 end)`,
        [member, subscription!.id, monthsAgo],
      );
    await seat(2);
    await seat(0);

    await expectErased(payer);

    const periods = await db.query<{ plan: string | null; open: boolean; bought: string }>(
      `select subscription_id as plan, period_end > now() as open,
              top_up_allocated_microusd as bought
         from public.token_credits where user_id = $1 order by period_start`,
      [member],
    );
    expect(periods.map(({ plan, open, bought }) => [plan, open, Number(bought)])).toEqual([
      [subscription!.id, false, 0],
      [subscription!.id, false, 0],
      [null, true, 7_000_000],
    ]);
    await expectErased(member);
  });

  async function teamWithOpenSeat(): Promise<{
    payer: string;
    member: string;
    subscriptionId: string;
  }> {
    const payer = await person('payer');
    const member = await person('member');
    const [subscription] = await db.query<{ id: string }>(
      `insert into public.subscriptions (user_id, plan_tier, status)
       values ($1, 'team', 'active') returning id`,
      [payer],
    );
    await openSeat(db, member, subscription!.id);
    return { payer, member, subscriptionId: subscription!.id };
  }

  async function openSeat(
    on: Pick<PostgresDatabaseAdapter, 'query'>,
    member: string,
    subscriptionId: string,
  ): Promise<void> {
    await on.query(
      `select public.get_or_create_credit_account_microusd(
         $1, $2::uuid, date_trunc('day', now()), date_trunc('day', now()) + interval '30 days',
         30000000)`,
      [member, subscriptionId],
    );
  }

  const balance = async (member: string): Promise<number> => {
    const [row] = await db.query<{ left: string }>(
      'select credits_remaining_microusd as left from public.get_credit_balance_microusd($1)',
      [member],
    );
    return Number(row!.left);
  };

  const admit = async (member: string): Promise<string> =>
    db.transaction(async (tx) => {
      await tx.query(
        `select set_config('request.jwt.claim.sub', $1, true),
                set_config('agi.breaker_user_daily_max_microusd', 'unbounded', true)`,
        [member],
      );
      const [row] = await tx.query<{ decision: string }>(
        `select reservation_decision as decision
           from public.reserve_managed_usage_request_with_limits_microusd(
             $1, $2, repeat('a', 64), 'provider', 'model', 1000, $3, 60,
             null, null, null, false, 0, null)`,
        [member, `turn-${randomUUID()}`, randomUUID()],
      );
      return row!.decision;
    });

  // The release before this one deletes the subscription and nothing else.
  it('leaves a member nothing to spend when only the subscription is deleted', async () => {
    const { payer, member } = await teamWithOpenSeat();
    expect(await balance(member)).toBe(30_000_000);
    expect(await admit(member)).toBe('acquired');

    await db.execute('delete from public.subscriptions where user_id = $1', [payer]);

    expect(await balance(member)).toBe(0);
    expect(await admit(member)).toBe('declined');
  });

  it('opens no seat under a subscription that is gone', async () => {
    const { payer, member, subscriptionId } = await teamWithOpenSeat();
    await db.execute('delete from public.subscriptions where user_id = $1', [payer]);
    const late = await person('late');

    await expect(openSeat(db, late, subscriptionId)).rejects.toMatchObject({ code: '23503' });
    expect(await balance(late)).toBe(0);
    expect(await balance(member)).toBe(0);
  });

  it('ends a seat that was being opened while the payer was erased', async () => {
    const { payer, subscriptionId } = await teamWithOpenSeat();
    const late = await person('late');
    let erased: Promise<void> | undefined;

    await db.transaction(async (tx) => {
      await openSeat(tx, late, subscriptionId);
      erased = db
        .execute('delete from public.subscriptions where user_id = $1', [payer])
        .then(() => undefined);
      await vi.waitFor(
        async () => {
          const [row] = await db.query<{ waiting: boolean }>(
            `select exists (select 1 from pg_stat_activity
                             where wait_event_type = 'Lock'
                               and query like 'delete from public.subscriptions%') as waiting`,
          );
          expect(row!.waiting).toBe(true);
        },
        { timeout: 2_000 },
      );
    });
    await erased;

    expect(await balance(late)).toBe(0);
  });

  it('keeps the payer when the seats cannot be ended', async () => {
    const { payer, member, subscriptionId } = await teamWithOpenSeat();
    await db.execute(
      `create or replace function public.erasure_link_refuse() returns trigger
       language plpgsql as $$ begin raise exception 'refused by the test'; end; $$`,
    );
    await db.execute(
      `create trigger erasure_link_refuse before update of period_end on public.token_credits
         for each row when (old.subscription_id = '${subscriptionId}')
         execute function public.erasure_link_refuse()`,
    );
    try {
      const report = await eraseUserAccountData(payer);
      expect(report.complete).toBe(false);
      expect(report.tables['subscriptions']?.deleted).toBe(false);
      expect(
        await db.query('select id from public.subscriptions where user_id = $1', [payer]),
      ).toEqual([{ id: subscriptionId }]);
      expect(await balance(member)).toBe(30_000_000);
    } finally {
      await db.execute('drop trigger erasure_link_refuse on public.token_credits');
      await db.execute('drop function public.erasure_link_refuse()');
    }
  });

  it('erases a staff member and leaves the case open for the next one', async () => {
    const customer = await person('customer');
    const staff = await person('staff');
    const [ticket] = await db.query<{ id: string }>(
      `insert into public.support_tickets
         (user_id, name, email, subject, message, assigned_to_user_id, assigned_at)
       values ($1, 'C', 'c@example.test', 'Help', 'Help', $2, now()) returning id`,
      [customer, staff],
    );

    await expectErased(staff);

    expect(
      await db.query(
        'select assigned_to_user_id, assigned_at, status from public.support_tickets where id = $1',
        [ticket!.id],
      ),
    ).toEqual([{ assigned_to_user_id: null, assigned_at: null, status: 'open' }]);
  });

  it('erases an administrator who revoked a delegation, which stays revoked', async () => {
    const owner = await person('owner');
    const administrator = await person('administrator');
    const delegate = await person('delegate');
    const organizationId = await organization(owner);
    await db.execute(
      `insert into public.organization_admin_delegations
         (organization_id, delegate_user_id, granted_by_user_id, scopes, expires_at,
          revoked_at, revoked_by_user_id)
       values ($1, $2, $3, '{members}', now() + interval '1 day', now(), $4)`,
      [organizationId, delegate, owner, administrator],
    );

    await expectErased(administrator);

    expect(
      await db.query(
        `select revoked_at is not null as revoked, revoked_by_user_id
           from public.organization_admin_delegations where organization_id = $1`,
        [organizationId],
      ),
    ).toEqual([{ revoked: true, revoked_by_user_id: null }]);
  });
});
