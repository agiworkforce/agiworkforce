-- Reversal of 0480.
--
-- WHAT THIS COSTS: the review queue and every reviewer's note are dropped; the
-- conversations themselves are untouched.

begin;

drop index if exists public.idx_support_review_items_kind;
drop index if exists public.idx_support_review_items_open;
drop index if exists public.support_review_items_one_per_signal;
alter table if exists public.support_review_items no force row level security;
alter table if exists public.support_review_items disable row level security;
drop table if exists public.support_review_items;

delete from public.schema_migrations where filename = '0480_support_review_items.sql';

commit;
