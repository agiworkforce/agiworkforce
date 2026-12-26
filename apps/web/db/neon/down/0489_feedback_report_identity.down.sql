-- Reversal of 0489.
--
-- WHAT THIS COSTS: the client ids and written times of stored reports are dropped,
-- so a report retried after the reversal is stored a second time.

begin;

drop index if exists public.feedback_one_row_per_client_report;
alter table public.feedback drop constraint if exists feedback_client_report_id_shape;
alter table public.feedback
  drop column if exists occurred_at,
  drop column if exists client_report_id;

delete from public.schema_migrations where filename = '0489_feedback_report_identity.sql';

commit;
