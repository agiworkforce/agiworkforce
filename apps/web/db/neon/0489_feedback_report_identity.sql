-- =============================================================================
-- Migration 0489: a feedback report keeps the id its client gave it
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : a report whose answer was lost is sent again, and the table had no way
--          to know it was the same report: it stored two rows, two pictures and
--          two emails. Clients that keep an unsent report and retry it later
--          (offline, a server outage) need the retry to be safe.
--
-- Shape  : feedback gains client_report_id, made once by the client per report,
--          unique for its sender, and occurred_at, when the person wrote it, which
--          a queued report sends later than created_at. The key includes the
--          account, so one person's id can never hide another person's report.
--
-- Access : unchanged. The owner policy of 0054 covers the new columns.
--
-- Empty  : rows from clients without an id keep null in both and are not deduplicated.
--
-- Depends: 0016 (feedback), 0054 (its row level security)
-- =============================================================================

begin;

alter table public.feedback
  add column if not exists client_report_id text,
  add column if not exists occurred_at timestamptz;

alter table public.feedback
  add constraint feedback_client_report_id_shape
    check (client_report_id is null or client_report_id ~ '^[A-Za-z0-9_-]{16,64}$');

create unique index if not exists feedback_one_row_per_client_report
  on public.feedback ((coalesce(user_id, '')), client_report_id)
  where client_report_id is not null;

comment on column public.feedback.client_report_id is
  'The id the client made for this report and keeps across retries. Unique for its sender; null for clients that send none.';
comment on column public.feedback.occurred_at is
  'When the person wrote the report, by their device clock, for a report sent later than it was written. Null when it was sent at once.';

commit;
