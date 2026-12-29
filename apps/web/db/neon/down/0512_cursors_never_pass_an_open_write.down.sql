-- Reverses 0512. The code that reads it must be rolled back first: a sync pull
-- calls commit_order_ceiling, and the audit stream and the backup cron read the
-- columns and tables dropped here. Files still in the backup queue lose their
-- place in it and are copied again only if 0512 is applied again.
begin;
set local lock_timeout = '5s';

drop trigger if exists project_knowledge_files_queue_object_backup on public.project_knowledge_files;
drop trigger if exists media_assets_queue_object_backup on public.media_assets;
drop function if exists public.queue_object_backup();
drop table if exists public.object_backup_backfills;
drop index if exists public.idx_object_backup_queue_due;
drop table if exists public.object_backup_queue;
drop sequence if exists public.object_backup_queue_revision_seq;

drop trigger if exists enterprise_audit_events_stream_position on public.enterprise_audit_events;
drop function if exists public.assign_enterprise_audit_stream_position();
alter table public.organization_audit_destinations drop column if exists last_delivered_position;
alter table public.enterprise_audit_events drop column if exists stream_position;

create or replace function public.assign_cloud_sync_version()
returns trigger as $$
begin
  new.server_version := nextval('public.cloud_sync_version_seq');
  return new;
end;
$$ language plpgsql;

drop function if exists public.commit_order_ceiling(text, text);
drop function if exists public.enter_commit_order(text, text);
drop function if exists public.commit_order_bucket(text);
drop sequence if exists public.enterprise_audit_stream_seq;

delete from public.schema_migrations
 where filename = '0512_cursors_never_pass_an_open_write.sql';

commit;
