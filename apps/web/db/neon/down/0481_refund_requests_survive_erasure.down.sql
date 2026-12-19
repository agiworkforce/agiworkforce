-- Reversal of 0481.
--
-- WHAT THIS COSTS: refund requests kept after their account was erased (user_id
-- null) are deleted, because the restored schema requires an account on every
-- request; those financial records are lost. Requests of live accounts stay.

begin;

delete from public.billing_refund_requests where user_id is null;

alter table public.billing_refund_requests
  drop constraint if exists billing_refund_requests_user_id_fkey;
alter table public.billing_refund_requests
  add constraint billing_refund_requests_user_id_fkey
    foreign key (user_id) references public.profiles(id) on delete cascade;

alter table public.billing_refund_requests
  alter column user_id set not null;

comment on column public.billing_refund_requests.user_id is null;

delete from public.schema_migrations where filename = '0481_refund_requests_survive_erasure.sql';

commit;
