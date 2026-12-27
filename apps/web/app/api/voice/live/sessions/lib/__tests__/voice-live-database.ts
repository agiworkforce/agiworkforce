import type { DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * The gate the live voice tests share: a loopback database named by
 * AGI_LIVE_DATABASE_URL, as CI provides a freshly migrated one, and the flag
 * that opts this group in. Anything else skips them.
 */
export const voiceLiveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

export const voiceLiveDatabaseEnabled =
  process.env['AGI_TEST_LIVE_VOICE_CLOCK'] === '1' && isLoopbackDatabase(voiceLiveDatabaseUrl);

if (
  voiceLiveDatabaseEnabled &&
  !/^\/[a-z0-9_]+_test$/.test(new URL(voiceLiveDatabaseUrl).pathname)
) {
  throw new Error(
    'The live voice tests run only against a local database whose name ends in _test.',
  );
}

/**
 * Every table a live voice case writes under its own fresh account, children
 * before the rows they reference. The database is shared with other suites, so
 * a case removes exactly the accounts it opened and nothing else.
 */
const ACCOUNT_TABLES = [
  'credit_settlement_jobs',
  'credit_idempotency_keys',
  'credit_transactions',
  'provider_cost_events',
  'usage_events',
  'background_jobs',
  'managed_usage_plan_breaker_holds',
  'managed_usage_requests',
  'live_voice_admissions',
  'voice_sessions',
  'retrieval_documents',
  'web_conversations',
  'token_credits',
  'subscriptions',
] as const;

interface PlanDay {
  plan_tier: string;
  day: string;
}

interface PlanDayAmount extends PlanDay {
  amount: string;
}

/**
 * What the accounts still count in each plan-day of the plan breaker (0441,
 * 0459): the estimates of their holds that never settled, and the provider
 * cost of every cost row the breaker's cost trigger counted. A hold that
 * settled appended its own negative change, so it nets to zero. The cost
 * filter, the plan and the day are resolved as
 * managed_usage_plan_breaker_cost resolves them; it reads the account's
 * requests, so it runs before they are deleted.
 */
const CONTRIBUTION_SQL = `
  with counted as (
    select hold.plan_tier, hold.day, hold.admitted_microusd as amount
      from public.managed_usage_plan_breaker_holds hold
     where hold.user_id = any($1::text[])
    union all
    select coalesce(
             (select subscription.plan_tier
                from public.subscriptions subscription
               where subscription.user_id = event.user_id
                 and subscription.status = any (array['active', 'trialing'])
               limit 1),
             'free'
           ),
           (event.occurred_at at time zone 'UTC')::date,
           greatest(
             coalesce(event.provider_estimated_cost_microusd, 0),
             coalesce(event.provider_cost_cents, 0)::bigint * 10000
           )
      from public.provider_cost_events event
     where event.user_id = any($1::text[])
       and (event.source_ref like 'managed\\_usage:%' escape '\\'
            or event.source_ref like 'absorbed\\_managed\\_usage:%' escape '\\')
       and not exists (
         select 1 from public.managed_usage_requests request
          where request.user_id = event.user_id
            and request.is_overage
            and event.source_ref like 'managed\\_usage:%' escape '\\'
            and event.source_ref = 'managed_usage:' || request.user_id || ':'
                                   || request.idempotency_key || ':' || request.request_hash
       )
  )
  select plan_tier, day::text as day, sum(amount)::text as amount
    from counted
   where amount > 0
   group by plan_tier, day`;

/**
 * Removes the accounts and takes back what they put into the plan breaker, so
 * the breaker is left as the case found it. The breaker's ceiling is the sum
 * of the plan-day's managed_usage_plan_daily_accounts rows and its spend is
 * the plan-day's committed_microusd plus its unfolded
 * managed_usage_plan_daily_spend_changes; deleting the account rows alone
 * leaves the accounts' spend against a smaller ceiling and refuses the next
 * reservation on that plan, any suite's, as the daily limit.
 *
 * The change rows carry no account, so the accounts' own rows cannot be picked
 * out: under the plan-day row lock this folds the plan-day's changes into
 * committed_microusd exactly as admission does before every decision (which
 * leaves every other account's spend where it was), then subtracts what the
 * accounts contributed and deletes their account rows. A spend row left with
 * nothing in it is indistinguishable from none and is deleted.
 *
 * Lock order matches admission (0459): the account-row table, which admission
 * writes before it locks the plan-day row, so no admission is between the two
 * while a spend row may be deleted; then the plan-day rows; then account rows.
 */
export async function removeVoiceTestAccounts(
  db: DatabaseAdapter,
  userIds: readonly string[],
): Promise<void> {
  if (userIds.length === 0) return;
  const ids = [...userIds];
  await db.transaction(async (tx) => {
    await tx.execute(
      'lock table public.managed_usage_plan_daily_accounts in share row exclusive mode',
    );
    const contributions = await tx.query<PlanDayAmount>(CONTRIBUTION_SQL, [ids]);
    const touched = await tx.query<PlanDay>(
      `select distinct plan_tier, day::text as day
         from public.managed_usage_plan_daily_accounts
        where user_id = any($1::text[])`,
      [ids],
    );
    const planDays = new Map<string, PlanDay>();
    for (const row of [...touched, ...contributions]) {
      planDays.set(`${row.plan_tier}/${row.day}`, { plan_tier: row.plan_tier, day: row.day });
    }
    const ordered = [...planDays.values()].sort((a, b) =>
      a.plan_tier === b.plan_tier ? a.day.localeCompare(b.day) : a.plan_tier < b.plan_tier ? -1 : 1,
    );

    for (const { plan_tier, day } of ordered) {
      const locked = await tx.query(
        `select 1 from public.managed_usage_plan_daily_spend
          where plan_tier = $1 and day = $2::date
          for update`,
        [plan_tier, day],
      );
      const contribution = contributions.find(
        (row) => row.plan_tier === plan_tier && row.day === day,
      );
      if (locked.length === 0) {
        if (contribution) {
          throw new Error(
            `The voice test accounts counted spend in plan-day ${plan_tier}/${day}, which has no breaker row to take it back from.`,
          );
        }
        continue;
      }
      await tx.execute(
        `with folded as (
           delete from public.managed_usage_plan_daily_spend_changes change
            where change.plan_tier = $1 and change.day = $2::date
           returning change.delta_microusd
         )
         update public.managed_usage_plan_daily_spend spend
            set committed_microusd = greatest(
                  0, spend.committed_microusd + (select coalesce(sum(delta_microusd), 0) from folded)
                ),
                updated_at = now()
          where spend.plan_tier = $1 and spend.day = $2::date
            and exists (select 1 from folded)`,
        [plan_tier, day],
      );
      if (contribution) {
        const taken = await tx.execute(
          `update public.managed_usage_plan_daily_spend
              set committed_microusd = committed_microusd - $3::bigint, updated_at = now()
            where plan_tier = $1 and day = $2::date and committed_microusd >= $3::bigint`,
          [plan_tier, day, contribution.amount],
        );
        if (taken !== 1) {
          throw new Error(
            `Plan-day ${plan_tier}/${day} holds less spend than the voice test accounts counted in it.`,
          );
        }
      }
    }

    await tx.execute(
      `delete from public.managed_usage_plan_daily_accounts where user_id = any($1::text[])`,
      [ids],
    );
    for (const table of ACCOUNT_TABLES) {
      await tx.execute(`delete from public.${table} where user_id = any($1::text[])`, [ids]);
    }
    await tx.execute(`delete from public.profiles where id = any($1::text[])`, [ids]);

    for (const { plan_tier, day } of ordered) {
      await tx.execute(
        `delete from public.managed_usage_plan_daily_spend spend
          where spend.plan_tier = $1 and spend.day = $2::date
            and spend.committed_microusd = 0 and not spend.alerted and not spend.tripped
            and not exists (select 1 from public.managed_usage_plan_daily_accounts account
                             where account.plan_tier = $1 and account.day = $2::date)
            and not exists (select 1 from public.managed_usage_plan_breaker_holds hold
                             where hold.plan_tier = $1 and hold.day = $2::date)
            and not exists (select 1 from public.managed_usage_plan_daily_spend_changes change
                             where change.plan_tier = $1 and change.day = $2::date)`,
        [plan_tier, day],
      );
    }

    const [left] = await tx.query<{ rows: string }>(
      `select count(*)::text as rows from public.managed_usage_plan_daily_accounts
        where user_id = any($1::text[])`,
      [ids],
    );
    if (Number(left?.rows) !== 0) {
      throw new Error('The voice test accounts still have plan breaker account rows.');
    }
  });
}
