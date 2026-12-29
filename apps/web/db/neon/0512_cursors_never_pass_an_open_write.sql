-- =============================================================================
-- Migration 0512: a cursor never passes a write that is still open
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : three readers page a table by a number or a time that is taken when
--          the writing statement starts, while the row becomes visible only
--          when its transaction commits. A row that commits late lands below a
--          cursor that has already moved on, and is never read:
--            - a sync pull (web, mobile, extension, CLI, VS Code) loses a
--              message, a rename or a deletion made on another device;
--            - the audit stream to a customer's SIEM loses an event;
--            - the copy of stored files to the backup bucket loses a file.
--
-- What   : 1. Commit order, for the first two. A writer takes a shared
--             transaction lock on its stream and owner BEFORE it draws its
--             number, and keeps it until it commits. commit_order_ceiling()
--             takes the same lock exclusively for an instant, without waiting,
--             and reads the sequence: at that instant no write of that owner is
--             open, so every number up to the answer is committed. A reader
--             asks first, reads after, and never moves its cursor past the
--             answer. NULL means a write was open the whole time: the reader
--             may use the rows it sees but keeps its cursor.
--          2. assign_cloud_sync_version() takes that lock for the five synced
--             tables a pull pages. The versions, the wire format and every
--             stored cursor stay as they are.
--          3. enterprise_audit_events gets stream_position, drawn under the same
--             lock per workspace, and a destination gets the position it was
--             sent up to. Events written before this migration keep a null
--             position; all of them are committed, so the old cursor is exact
--             for them.
--          4. The backup copy gets a queue written in the transaction that
--             stores the file, so it has no cursor to pass anything. Files
--             stored before this migration enter it page by page from the cron,
--             by primary key; object_backup_backfills holds how far that is.
--
-- Locks  : the shared locks never wait for each other. The exclusive one is
--          only ever tried, never waited for, and is let go before the function
--          returns, so it cannot be part of a deadlock. Owners share 1,024 lock
--          numbers, so a statement that writes for every account at once cannot
--          fill the lock table. A shared number costs a reader a retry, never a
--          row.
--
-- Size   : no table is rewritten or scanned. Both new columns are nullable with
--          no default, and the triggers need a short lock only. The index the
--          audit stream reads by is built by 0513, while the table takes writes.
--
-- Order  : before the code. The release that runs today keeps working: it reads
--          none of the new objects, and its writes fill them. If the code comes
--          first, every sync pull answers 500, the audit stream delivers
--          nothing and the backup cron answers 500, until this is applied.
--
-- Depends: 0038 (cloud_sync_version_seq, assign_cloud_sync_version),
--          0076 and 0087 (enterprise_audit_events and its writer),
--          0231 (object_backup_replicas)
-- Reverse: down/0512_cursors_never_pass_an_open_write.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

create sequence if not exists public.enterprise_audit_stream_seq as bigint;

create or replace function public.commit_order_bucket(p_owner text)
returns integer
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
  select (hashtextextended(p_owner, 0) & 1023)::integer
$$;

-- For the writer, before it draws its number. An owner that cannot be read takes
-- every bucket, so that a reader of any owner still sees the open write.
create or replace function public.enter_commit_order(p_stream text, p_owner text)
returns void
language plpgsql
volatile
set search_path = pg_catalog
as $$
begin
  if p_owner is null then
    perform pg_advisory_xact_lock_shared(hashtext('commit-order:' || p_stream), bucket)
       from generate_series(0, 1023) as bucket;
  else
    perform pg_advisory_xact_lock_shared(
      hashtext('commit-order:' || p_stream), public.commit_order_bucket(p_owner));
  end if;
end;
$$;

-- For the reader, in a statement of its own before the one that reads the rows.
-- The inner block always ends in its own exception: rolling it back is the only
-- way to let a transaction lock go early, and it leaves nothing behind when the
-- statement is cancelled, which a session lock on a pooled connection would.
create or replace function public.commit_order_ceiling(p_stream text, p_owner text)
returns bigint
language plpgsql
volatile
set search_path = pg_catalog
as $$
declare
  v_ceiling bigint;
begin
  if p_owner is null or p_stream not in ('cloud_sync', 'enterprise_audit') then
    raise exception 'commit_order_ceiling: unknown stream or owner' using errcode = '22023';
  end if;

  for attempt in 1..12 loop
    begin
      if pg_try_advisory_xact_lock(
           hashtext('commit-order:' || p_stream), public.commit_order_bucket(p_owner)) then
        if p_stream = 'cloud_sync' then
          select case when is_called then last_value else last_value - 1 end
            into v_ceiling from public.cloud_sync_version_seq;
        else
          select case when is_called then last_value else last_value - 1 end
            into v_ceiling from public.enterprise_audit_stream_seq;
        end if;
      end if;
      raise exception using errcode = 'AGICO';
    exception when sqlstate 'AGICO' then
      null;
    end;
    exit when v_ceiling is not null;
    perform pg_sleep(0.02);
  end loop;

  return v_ceiling;
end;
$$;

grant execute on function public.commit_order_bucket(text) to app_rls;
grant execute on function public.enter_commit_order(text, text) to app_rls;
grant execute on function public.commit_order_ceiling(text, text) to app_rls;
grant select on sequence public.cloud_sync_version_seq to app_rls;
revoke all on sequence public.enterprise_audit_stream_seq from app_rls;

comment on function public.commit_order_ceiling(text, text) is
  'The highest number of a stream that is certainly committed for one owner, or null while a write is open. Call it in its own statement before reading, and never move a cursor past it. Read committed only: a repeatable-read snapshot is older than the answer.';

create or replace function public.assign_cloud_sync_version()
returns trigger
language plpgsql
as $$
declare
  v_owner text;
begin
  if tg_table_name in ('web_conversations', 'web_artifacts', 'user_memories', 'user_projects') then
    v_owner := new.user_id;
    perform public.enter_commit_order('cloud_sync', v_owner);
  elsif tg_table_name = 'web_messages' then
    select chat.user_id into v_owner
      from public.web_conversations chat
     where chat.id = new.conversation_id;
    perform public.enter_commit_order('cloud_sync', v_owner);
  end if;
  new.server_version := nextval('public.cloud_sync_version_seq');
  return new;
end;
$$;

alter table public.enterprise_audit_events
  add column if not exists stream_position bigint;

alter table public.organization_audit_destinations
  add column if not exists last_delivered_position bigint;

comment on column public.enterprise_audit_events.stream_position is
  'Delivery order of the audit stream, drawn under the workspace commit-order lock. Null for events written before 0512.';
comment on column public.organization_audit_destinations.last_delivered_position is
  'The stream_position this destination was sent up to. Null until the first event that has one was delivered.';

create or replace function public.assign_enterprise_audit_stream_position()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  new.stream_position := null;
  if new.organization_id is not null then
    perform public.enter_commit_order('enterprise_audit', new.organization_id::text);
    new.stream_position := nextval('public.enterprise_audit_stream_seq');
  end if;
  return new;
end;
$$;

revoke all on function public.assign_enterprise_audit_stream_position() from public, app_rls;

drop trigger if exists enterprise_audit_events_stream_position on public.enterprise_audit_events;
create trigger enterprise_audit_events_stream_position
  before insert on public.enterprise_audit_events
  for each row execute function public.assign_enterprise_audit_stream_position();

create sequence if not exists public.object_backup_queue_revision_seq as bigint;

create table if not exists public.object_backup_queue (
  source text not null check (source in ('media', 'project-knowledge')),
  object_reference text not null check (char_length(object_reference) between 1 and 4096),
  revision bigint not null default nextval('public.object_backup_queue_revision_seq'),
  next_attempt_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  last_outcome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (source, object_reference)
);

create index if not exists idx_object_backup_queue_due
  on public.object_backup_queue (attempts, next_attempt_at);

create table if not exists public.object_backup_backfills (
  source text primary key check (source in ('media', 'project-knowledge')),
  after_id uuid not null default '00000000-0000-0000-0000-000000000000',
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_object_backup_queue_updated_at on public.object_backup_queue;
create trigger set_object_backup_queue_updated_at
  before update on public.object_backup_queue
  for each row execute function public.set_row_updated_at();

drop trigger if exists set_object_backup_backfills_updated_at on public.object_backup_backfills;
create trigger set_object_backup_backfills_updated_at
  before update on public.object_backup_backfills
  for each row execute function public.set_row_updated_at();

insert into public.object_backup_backfills (source)
values ('media'), ('project-knowledge')
on conflict (source) do nothing;

alter table public.object_backup_queue enable row level security;
alter table public.object_backup_backfills enable row level security;
revoke all on public.object_backup_queue from app_rls;
revoke all on public.object_backup_backfills from app_rls;
revoke all on sequence public.object_backup_queue_revision_seq from app_rls;

comment on table public.object_backup_queue is
  'Stored files that still need their copy in the backup bucket. Written in the transaction that stores the file, removed when the copy exists. A row that changes while it is being copied gets a new revision and stays.';

create or replace function public.queue_object_backup()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_source text;
  v_reference text;
begin
  if tg_table_name = 'media_assets' then
    if tg_op = 'UPDATE'
       and new.storage_pathname is not distinct from old.storage_pathname
       and new.byte_size is not distinct from old.byte_size
       and new.content_sha256 is not distinct from old.content_sha256 then
      return null;
    end if;
    v_source := 'media';
    v_reference := new.storage_pathname;
  else
    if tg_op = 'UPDATE' and new.storage_uri is not distinct from old.storage_uri then
      return null;
    end if;
    v_source := 'project-knowledge';
    v_reference := new.storage_uri;
  end if;

  if v_reference is null or char_length(v_reference) not between 1 and 4096 then
    return null;
  end if;

  insert into public.object_backup_queue as queued (source, object_reference)
  values (v_source, v_reference)
  on conflict (source, object_reference) do update
     set revision = nextval('public.object_backup_queue_revision_seq'),
         next_attempt_at = now(),
         attempts = 0,
         last_outcome = null;
  return null;
end;
$$;

revoke all on function public.queue_object_backup() from public, app_rls;

drop trigger if exists media_assets_queue_object_backup on public.media_assets;
create trigger media_assets_queue_object_backup
  after insert or update of storage_pathname, byte_size, content_sha256 on public.media_assets
  for each row execute function public.queue_object_backup();

drop trigger if exists project_knowledge_files_queue_object_backup on public.project_knowledge_files;
create trigger project_knowledge_files_queue_object_backup
  after insert or update of storage_uri on public.project_knowledge_files
  for each row execute function public.queue_object_backup();

commit;
