-- Reverses 0513. No data is lost: the audit stream still delivers in order, and
-- reads the workspace's whole trail to do it.
begin;
set local lock_timeout = '5s';

drop index if exists public.idx_enterprise_audit_events_org_position;

delete from public.schema_migrations where filename = '0513_audit_stream_position_index.sql';

commit;
