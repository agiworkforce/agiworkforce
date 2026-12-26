-- Reverses 0501. Prompts already overwritten are gone, and jobs already marked
-- temporary_chat stay marked: they belong to chats that no longer exist.

begin;

drop trigger if exists trg_image_generation_job_assets_deleted
  on public.image_generation_job_assets;
drop trigger if exists trg_video_generation_jobs_chat_deleted on public.video_generation_jobs;
drop trigger if exists trg_image_generation_jobs_chat_deleted on public.image_generation_jobs;

drop function if exists public.image_job_loses_its_last_image();
drop function if exists public.video_job_loses_its_chat();
drop function if exists public.image_job_loses_its_chat();

delete from public.schema_migrations where filename = '0501_media_prompts_follow_their_chat.sql';

commit;
