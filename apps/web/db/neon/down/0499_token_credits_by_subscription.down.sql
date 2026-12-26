-- Reverses 0499. Nothing is lost but speed. Reverse 0500 first, or its check of
-- a new member's seat reads the whole of token_credits.

begin;

drop index if exists public.idx_token_credits_subscription_period;

delete from public.schema_migrations where filename = '0499_token_credits_by_subscription.sql';

commit;
