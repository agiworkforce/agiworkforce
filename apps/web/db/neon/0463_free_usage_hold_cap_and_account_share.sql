-- =============================================================================
-- Migration 0463: one Free hold is capped against the shared stop, and an
-- account that commits a large share of a budget line is named
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : the shared daily stop counts the money held for turns still running.
--          A tool-capable Free turn holds many times its first step, and a hold
--          that did not fit took the whole remaining room, so a few accounts
--          with one turn each in flight could close Free for every account
--          (known flaw BILLING-FREE-SHARED-STOP-MULTI-ACCOUNT-01). Separately,
--          the cost-outlier check compares accounts only with their class
--          median, which names no one when a few heavy accounts are most of a
--          quiet day's spenders.
--
-- Hold   : free_usage_budget_lines.max_hold_pct caps what one reservation may
--          hold, as a percentage of the line's limit for the current period
--          (free_usage_line_limit, so a scaled line's cap grows with it). Null
--          is no cap. free_usage_hold_cap returns the tightest cap of the lines
--          a class and provider charge; admission reads it in the reservation
--          transaction, after free_usage_admit has locked the class's counters.
--          The cap is a separate value from the line's room, so a turn larger
--          than the cap is refused as too large for Free and never recorded as
--          a trip of the stop.
--
--          public_free_all_day is seeded at 10: when nothing else is
--          committed, holding the stop shut with holds alone takes at least
--          ten holds in flight. Settled spend counts too, so accounts that
--          spend their own windows close a floor-sized stop with fewer holds
--          or none: the cap raises the cost of the holds-only attack, it does
--          not bound what a few accounts can spend. Free chat runs
--          one turn per account at a time (the Free plan's maxConcurrentTurns),
--          but a background call or a sandbox holds its own reservation beside
--          it, each under the same cap, so the cap bounds a hold, not an
--          account. One provider step of every Free model at its full context
--          and output, the least a chat turn holds, stays under the cap even at
--          the line's floor (free-trial-service.test.ts checks the catalog), so
--          an ordinary turn is unchanged and a long tool turn has its later
--          steps' output fitted to the capped hold; a turn that runs out of a
--          capped hold is not told the account's reset time, since the account
--          may still have room. Tune it from the
--          reservation ledger's real hold sizes. The early-access lines keep
--          no cap.
--
-- Share  : free_usage_budget_lines.account_alert_pct (default 25) names any
--          account whose commitment to a line in one period (open holds,
--          settled spend, absorbed cost and external spend, attributed to the
--          line exactly as the counters attribute them) is more than that
--          percentage of the line's limit for the period.
--          free_usage_account_shares returns them, for the sweep's outlier
--          log, and with the line's largest committers whatever the threshold
--          for the text of a tripped stop's alert: an account whose capped
--          hold is under the share is still listed there. A hold counts only
--          while open, so a sweep after holds settle reads their spend.
--
-- Access : app_rls may execute free_usage_hold_cap, which reads only the lines
--          of the class asked about. free_usage_account_shares names
--          accounts and is closed to app_rls: the sweep runs on the unscoped
--          handle.
--
-- Depends: 0440 (free_usage_budget_lines, free_usage_line_covers,
--          free_usage_external_spend), 0462 (free_usage_line_limit)
-- Reverse: down/0463_free_usage_hold_cap_and_account_share.down.sql
-- =============================================================================

begin;

alter table public.free_usage_budget_lines
  add column max_hold_pct integer,
  add column account_alert_pct integer not null default 25;

alter table public.free_usage_budget_lines
  add constraint free_usage_budget_lines_max_hold_pct_range
    check (max_hold_pct is null or max_hold_pct between 1 and 100),
  add constraint free_usage_budget_lines_account_alert_pct_range
    check (account_alert_pct between 1 and 100);

comment on column public.free_usage_budget_lines.max_hold_pct is
  'The most one Free reservation may hold, as a percentage of this line''s limit for the current period. Null is no cap. Admission reads it through free_usage_hold_cap.';
comment on column public.free_usage_budget_lines.account_alert_pct is
  'An account whose commitment to this line in one period is more than this percentage of the line''s limit is named by free_usage_account_shares.';

update public.free_usage_budget_lines
   set max_hold_pct = 10,
       updated_at = now()
 where id = 'public_free_all_day';

-- The tightest per-reservation cap among the active lines a class and
-- provider charge, against each line's limit for the current period, counting
-- the account asking as free_usage_class_room does. Null when no such line has
-- a cap. Call in the admission transaction, after free_usage_admit.
create function public.free_usage_hold_cap(p_class text, p_provider text)
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select min(floor(
           public.free_usage_line_limit(
             line,
             public.free_usage_period_start(line.period, now()),
             public.current_app_user_id())::numeric
           * line.max_hold_pct / 100))::bigint
    from public.free_usage_budget_lines line
   where line.funding_class = p_class
     and line.active
     and line.max_hold_pct is not null
     and public.free_usage_line_covers(line, p_provider);
$$;

revoke all on function public.free_usage_hold_cap(text, text) from public;
grant execute on function public.free_usage_hold_cap(text, text) to app_rls;

comment on function public.free_usage_hold_cap(text, text) is
  'The most one Free reservation of this class and provider may hold now: the smallest max_hold_pct share of the covering lines'' current limits. Null is no cap.';

-- Each account's commitment to a line in one period, for the accounts over the
-- line's account_alert_pct of its limit plus, whatever the threshold, the
-- p_top largest committers of each line (0 asks for the accounts over it
-- only). A null line means every active line; a null period means each line's
-- current one. Amounts are attributed as free_usage_apply_reservation and the
-- external-spend trigger attribute them: an open hold by its provider,
-- settled token spend and absorbed cost by its provider, settled tool spend
-- under 'web_tools'. A hold counts only while it is open, so a reading after
-- holds settle shows what they spent, not what they held.
create function public.free_usage_account_shares(
  p_line_id text,
  p_period_start date,
  p_top integer
)
returns table(
  line_id text,
  period_start date,
  user_id text,
  committed_microusd bigint,
  limit_microusd bigint,
  alert_pct integer,
  over_share boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with lines as (
    select line,
           coalesce(p_period_start, public.free_usage_period_start(line.period, now())) as start_day
      from public.free_usage_budget_lines line
     where (p_line_id is null and line.active) or line.id = p_line_id
  ),
  limited as (
    select lines.line,
           lines.start_day,
           (lines.start_day::timestamp at time zone 'UTC') as starts_at,
           public.free_usage_period_end((lines.line).period, lines.start_day) as ends_at,
           public.free_usage_line_limit(lines.line, lines.start_day, null) as line_limit
      from lines
  ),
  charges as (
    select (limited.line).id as line_id, limited.start_day, reservation.user_id,
           case
             when reservation.settled_at is null then
               case when public.free_usage_line_covers(
                           limited.line, coalesce(reservation.provider, 'unknown'))
                    then reservation.reserved_microusd else 0 end
             else
               (case when public.free_usage_line_covers(
                            limited.line, coalesce(reservation.provider, 'unknown'))
                     then coalesce(reservation.actual_cost_microusd, 0)
                          - coalesce(reservation.tool_cost_microusd, 0)
                          + coalesce(reservation.absorbed_cost_microusd, 0)
                     else 0 end)
               + (case when public.free_usage_line_covers(limited.line, 'web_tools')
                       then coalesce(reservation.tool_cost_microusd, 0) else 0 end)
           end as amount
      from limited
      join public.free_daily_usage_reservations reservation
        on reservation.funding_class = (limited.line).funding_class
       and reservation.created_at >= limited.starts_at
       and reservation.created_at < limited.ends_at
    union all
    select (limited.line).id, limited.start_day, spend.user_id,
           case when public.free_usage_line_covers(limited.line, spend.provider)
                then spend.spent_microusd else 0 end
      from limited
      join public.free_usage_external_spend spend
        on spend.funding_class = (limited.line).funding_class
       and spend.created_at >= limited.starts_at
       and spend.created_at < limited.ends_at
  ),
  totals as (
    select charges.line_id, charges.start_day, charges.user_id,
           sum(charges.amount)::bigint as committed,
           limited.line_limit,
           (limited.line).account_alert_pct as alert_pct
      from charges
      join limited on (limited.line).id = charges.line_id
     where limited.line_limit > 0
     group by charges.line_id, charges.start_day, charges.user_id, limited.line_limit,
              (limited.line).account_alert_pct
    having sum(charges.amount) > 0
  ),
  ranked as (
    select totals.*,
           totals.committed::numeric * 100 > totals.line_limit::numeric * totals.alert_pct
             as is_over,
           row_number() over (partition by totals.line_id
                              order by totals.committed desc, totals.user_id) as place
      from totals
  )
  select ranked.line_id, ranked.start_day, ranked.user_id, ranked.committed,
         ranked.line_limit, ranked.alert_pct, ranked.is_over
    from ranked
   where ranked.is_over or ranked.place <= greatest(coalesce(p_top, 0), 0)
   order by ranked.line_id, ranked.committed desc, ranked.user_id
   limit 100;
$$;

revoke all on function public.free_usage_account_shares(text, date, integer) from public;

comment on function public.free_usage_account_shares(text, date, integer) is
  'Accounts whose commitment to a Free budget line in one period is more than the line''s account_alert_pct of its limit, plus the p_top largest committers of each line. Closed to app_rls.';

commit;
