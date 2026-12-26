-- =============================================================================
-- Migration 0499: an image or video prompt goes with the chat or the image it was for
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Loses  : the prompt and plan of finished jobs whose chat or whose last image
--          was permanently deleted. Nothing can read them back.
--
-- Why    : both job tables point at the chat with on delete set null, so a job
--          outlived the chat it was asked in with the person's words still on
--          it. Media history hides a job whose chat is in Recently deleted, but
--          a job with no chat reads like one made outside a chat, so the prompt
--          of a failed image came back in the Library once the chat was gone for
--          good. Permanently deleting an image removed the image and left its
--          prompt on the job until the account was deleted.
--
-- Shape  : a job that loses its chat is marked temporary_chat (0339): media
--          history stops listing it and the temporary-chat purge deletes it 30
--          days after it was made. A finished job also loses its prompt at once.
--          One still being made keeps it, because the attempt reads it, until
--          that purge. An image that was waiting for "Try again" is closed.
--          The triggers sit on the job tables, so every path that deletes a chat
--          is covered: the soft-delete purge, workspace retention and a deleted
--          workspace. A completed image job loses its prompt when the last of
--          its images is deleted. The row itself stays, because the daily and
--          weekly image counts are read from it.
--
-- Rows   : completed image jobs with no image left lose their prompt once. A job
--          whose chat was purged before this ran cannot be told from one made
--          outside a chat, so it is left as it is.
--
-- Access : the functions run as the caller. app_rls already updates these rows.
--
-- Depends: 0105 and 0226 (the job tables), 0339 (temporary_chat)
-- =============================================================================

begin;
set local lock_timeout = '5s';

create or replace function public.image_job_loses_its_chat()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.temporary_chat := true;
  if new.status in ('completed', 'failed', 'canceled') then
    new.prompt := 'Deleted';
    new.plan := '{}'::jsonb;
    if new.retryable then
      new.retryable := false;
      new.terminal_at := now();
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.video_job_loses_its_chat()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.temporary_chat := true;
  if new.status in ('completed', 'failed', 'outcome_unknown') then
    new.prompt := 'Deleted';
  end if;
  return new;
end;
$$;

create or replace function public.image_job_loses_its_last_image()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  update public.image_generation_jobs job
     set prompt = 'Deleted',
         plan = '{}'::jsonb,
         updated_at = now()
   where job.id = old.job_id
     and job.status = 'completed'
     and not exists (
       select 1 from public.image_generation_job_assets kept where kept.job_id = old.job_id
     );
  return null;
end;
$$;

revoke all on function public.image_job_loses_its_chat() from public;
revoke all on function public.video_job_loses_its_chat() from public;
revoke all on function public.image_job_loses_its_last_image() from public;

drop trigger if exists trg_image_generation_jobs_chat_deleted on public.image_generation_jobs;
create trigger trg_image_generation_jobs_chat_deleted
  before update of conversation_id on public.image_generation_jobs
  for each row
  when (old.conversation_id is not null and new.conversation_id is null)
  execute function public.image_job_loses_its_chat();

drop trigger if exists trg_video_generation_jobs_chat_deleted on public.video_generation_jobs;
create trigger trg_video_generation_jobs_chat_deleted
  before update of conversation_id on public.video_generation_jobs
  for each row
  when (old.conversation_id is not null and new.conversation_id is null)
  execute function public.video_job_loses_its_chat();

drop trigger if exists trg_image_generation_job_assets_deleted
  on public.image_generation_job_assets;
create trigger trg_image_generation_job_assets_deleted
  after delete on public.image_generation_job_assets
  for each row
  execute function public.image_job_loses_its_last_image();

update public.image_generation_jobs job
   set prompt = 'Deleted',
       plan = '{}'::jsonb
 where job.status = 'completed'
   and not exists (
     select 1 from public.image_generation_job_assets kept where kept.job_id = job.id
   );

commit;
