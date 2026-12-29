-- non-transactional: builds its index while the audit table takes writes
-- =============================================================================
-- Migration 0513: the audit stream reads by position
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : 0512 gave every new audit event a stream_position. The stream reads
--          one workspace's events above a position, in that order, and
--          enterprise_audit_events is a table that only grows.
--
-- What   : one partial index on (organization_id, stream_position).
--
-- Size   : the build scans the table once and blocks no write. A build that
--          fails leaves an invalid index; applying the file again drops it and
--          builds it anew.
--
-- Order  : before the code. Nothing breaks if the code comes first: the stream
--          delivers the same events, by reading the workspace's whole trail.
--
-- Depends: 0512 (enterprise_audit_events.stream_position)
-- Reverse: down/0513_audit_stream_position_index.down.sql
-- =============================================================================

drop index concurrently if exists public.idx_enterprise_audit_events_org_position;
create index concurrently idx_enterprise_audit_events_org_position
  on public.enterprise_audit_events (organization_id, stream_position)
  where stream_position is not null;
