-- Reverses 0497. Nothing is lost but speed. Reverse 0498 first, or its check of
-- a new member's seat reads the whole of token_credits.

begin;

drop index if exists public.idx_token_credits_subscription_period;

delete from public.schema_migrations where filename = '0497_token_credits_by_subscription.sql';

commit;
