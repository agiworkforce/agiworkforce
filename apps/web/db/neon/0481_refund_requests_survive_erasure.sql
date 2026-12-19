-- =============================================================================
-- Migration 0481: a refund decision is a financial record that outlives the account
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : D-2026-12-13-12. What was charged, what was refunded and how it was
--          decided is a record tax and accounting law requires us to keep, for
--          the same statutory period as the rest of the books (2922 days). At
--          account erasure the request is detached from the account and its
--          personal free text cleared; the charge id, amounts, currency,
--          assessment, status, decision and provider refund id remain, and the
--          financial retention sweep removes the row when the period ends.
--          Until now the row was deleted with the profile (on delete cascade).
--
-- Depends: 0299 (billing_refund_requests)
-- =============================================================================

begin;

alter table public.billing_refund_requests
  alter column user_id drop not null;

alter table public.billing_refund_requests
  drop constraint if exists billing_refund_requests_user_id_fkey;
alter table public.billing_refund_requests
  add constraint billing_refund_requests_user_id_fkey
    foreign key (user_id) references public.profiles(id) on delete set null;

comment on column public.billing_refund_requests.user_id is
  'The account that asked, or null once that account was erased: the decision is kept as a financial record for the statutory period, with details and the decision note cleared.';

commit;
