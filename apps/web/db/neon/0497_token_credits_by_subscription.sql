-- =============================================================================
-- Migration 0497: the usage periods a subscription funds are found by index
--
-- non-transactional: CREATE INDEX CONCURRENTLY, so that people can go on
-- using the product while the index is built.
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : one Team subscription funds a usage period for every seat holder.
--          0498 sums them when a new member asks for work, and token_credits
--          had no index that starts with subscription_id, so that sum would
--          read the whole table. Removing a subscriptions row reads it the
--          same way, because of the foreign key.
--
-- What   : one index on (subscription_id, period_start). Partial, because a
--          period that only holds bought credits has no subscription.
--
-- Locks  : none that stop a read or a write. If a build fails the runner
--          records nothing, and the next run drops what is left and starts over.
--
-- Access : an index only; grants and row policies are unchanged.
--
-- Depends: 0004 (token_credits)
-- =============================================================================

drop index concurrently if exists public.idx_token_credits_subscription_period;
create index concurrently idx_token_credits_subscription_period
  on public.token_credits (subscription_id, period_start)
  where subscription_id is not null;
