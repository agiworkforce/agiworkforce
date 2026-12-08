-- =============================================================================
-- Migration 0469: ads pilot, the facts, decisions, events and preferences of one person, the
-- house-ad catalogue and the daily totals
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : the ads pilot (docs/specs/ads-pilot/README.md, sections 2, 7, 9 and 11) is built with
--          every switch off. One clearly labelled card under a finished answer is chosen from
--          server-recorded facts, never from anything the client or the answer says. These are
--          the tables behind it. Nothing reads or writes them while the master switch is off.
--
-- Shape  : four tables belong to one person, with the row-level security of 0454 (user_id
--          references profiles, revoke from public and app_rls, grant, enable and force, an owner
--          policy):
--            ad_turn_facts   one row per saved chat-route answer, keyed by the answer's message.
--                            Every fact is nullable. Null means ineligible for each blocking
--                            fact, so a fact the server did not record can only ever mean no ad.
--                            Three columns are the exceptions: sensitive_context blocks only
--                            when true, the two provider limits read as strictest when null,
--                            and served_provider is the provider that served the answer, which
--                            must equal the topic check's provider (null means no ad).
--            ad_decisions    one row per decision, the ad or the reason there was none.
--            ad_events       impression, click, hide and report, once each per decision.
--            ad_preferences  the ads the person hid and the topics they turned off.
--          The first three are append-only for the application (select, insert, delete): nothing
--          edits a fact or an event, and delete is for "Delete ads data", erasure and the 30-day
--          purge. A decision has one narrow exception: the decision service claims the answer
--          with a row whose reason is 'classifying' before it spends a model call and finishes
--          that claim once; a trigger refuses every other update. ad_preferences also updates.
--          The three event tables hold nothing past 30 days, kept by the application's nightly
--          retention step.
--          The topic check's daily spend is bounded from these rows: a person counts their own,
--          and the platform-wide count is a count-only function that reads no row out.
--          Two tables hold no user data. ad_house_creatives is the operator-managed catalogue:
--          user-scoped connections can read approved, reviewed rows and can never write, so a
--          person's own request cannot change what is served. ad_metrics_daily holds totals per
--          arm and is reachable by no user-scoped connection at all; the rollup and the purge
--          run on the owner connection.
--          Enums mirror packages/contracts/cloud-contracts/src/ads.ts: surfaces, arms, outcomes,
--          event types, report reasons, topics and languages are closed checks. A decision's
--          reason, a provider and a metric are closed codes by shape only, because the contract
--          does not enumerate them.
--
-- Empty  : every table starts empty and this migration seeds nothing. Production holds no house
--          creative until the founder runs a reviewed insert.
--
-- Depends: 0001 (web_conversations), 0037 (profiles, current_app_user_id), 0076
--          (set_row_updated_at)
-- =============================================================================

begin;

create table if not exists public.ad_turn_facts (
  message_id uuid primary key,
  user_id text not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.web_conversations(id) on delete cascade,
  surface text not null,
  plan_tier text,
  task_type text,
  workspace_turn boolean,
  temporary_chat boolean,
  work_mode boolean,
  agent_turn boolean,
  cloud_host boolean,
  research_mode boolean,
  cloud_run boolean,
  tool_used boolean,
  sources_cited boolean,
  google_user_data boolean,
  untrusted_context boolean,
  attachments_present boolean,
  large_file_turn boolean,
  project_sources_present boolean,
  health_space boolean,
  memory_in_context boolean,
  memory_cited boolean,
  past_chats_cited boolean,
  sensitive_context boolean,
  zero_data_retention_only boolean,
  no_training_only boolean,
  served_provider text,
  created_at timestamptz not null default now(),
  constraint ad_turn_facts_surface_check
    check (surface in ('web', 'desktop')),
  constraint ad_turn_facts_plan_tier_check
    check (plan_tier is null or plan_tier ~ '^[a-z][a-z0-9_-]{0,39}$'),
  constraint ad_turn_facts_task_type_check
    check (task_type is null or task_type ~ '^[a-z][a-z0-9_-]{0,63}$'),
  constraint ad_turn_facts_served_provider_check
    check (served_provider is null or served_provider ~ '^[a-z][a-z0-9_.-]{0,63}$')
);

create index if not exists ad_turn_facts_conversation_idx
  on public.ad_turn_facts (conversation_id, created_at desc);

create index if not exists ad_turn_facts_user_idx
  on public.ad_turn_facts (user_id, created_at desc);

create index if not exists ad_turn_facts_created_idx
  on public.ad_turn_facts (created_at);

comment on table public.ad_turn_facts is
  'What the server knew about one saved chat-route answer when it was saved, for the ads eligibility rule. A conversation may show an ad only when every assistant answer in its active path has a row and every row passes. Nothing else writes answers into a conversation with a row, so those stay ineligible. Kept 30 days.';
comment on column public.ad_turn_facts.message_id is
  'The saved assistant message. Not a foreign key: the row is written after the save and must never block it.';
comment on column public.ad_turn_facts.workspace_turn is
  'Whether the turn ran in a workspace. Only the fact is kept, never which workspace, so this table is no organization''s data.';
comment on column public.ad_turn_facts.surface is
  'web or desktop. A turn from any other surface gets no row.';
comment on column public.ad_turn_facts.temporary_chat is
  'Every boolean fact is true when the thing was present, false when it was not and null when the server did not record it. For every blocking fact, null and true are both ineligible. The exceptions: sensitive_context blocks only when true (the chat route never sets it, and every source it would stand for is a blocking fact of its own), and the two provider limits are inputs to route admission, where null reads as the strictest.';
comment on column public.ad_turn_facts.served_provider is
  'The provider key that served the final answer, or null when it is unknown or more than one provider was involved. A turn may carry an ad only when this equals the provider the topic check will call, so no text reaches a provider that did not already process it.';

revoke all on public.ad_turn_facts from public, app_rls;
grant select, insert, delete on public.ad_turn_facts to app_rls;
alter table public.ad_turn_facts enable row level security;
alter table public.ad_turn_facts force row level security;

drop policy if exists ad_turn_facts_owner on public.ad_turn_facts;
create policy ad_turn_facts_owner
  on public.ad_turn_facts for all to app_rls
  using (user_id = (select public.current_app_user_id()))
  with check (
    user_id = (select public.current_app_user_id())
    and exists (
      select 1
        from public.web_conversations conversation
       where conversation.id = ad_turn_facts.conversation_id
         and conversation.user_id = (select public.current_app_user_id())
    )
  );

create table if not exists public.ad_decisions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.web_conversations(id) on delete cascade,
  message_id uuid not null,
  arm text not null,
  outcome text not null,
  reason text not null,
  topic text,
  provider text,
  ad_id text,
  ad_advertiser text,
  ad_title text,
  latency_ms integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_decisions_arm_check
    check (arm in ('control', 'ads')),
  constraint ad_decisions_outcome_check
    check (outcome in ('ad', 'none')),
  constraint ad_decisions_reason_check
    check (reason ~ '^[a-z][a-z0-9_]{0,63}$'),
  constraint ad_decisions_topic_check
    check (
      topic is null
      or topic in (
        'software', 'developer_tools', 'productivity', 'writing', 'learning', 'travel',
        'food_and_drink', 'home', 'electronics', 'entertainment'
      )
    ),
  constraint ad_decisions_provider_check
    check (provider is null or provider ~ '^[a-z][a-z0-9_.-]{0,63}$'),
  constraint ad_decisions_ad_id_check
    check (ad_id is null or ad_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  constraint ad_decisions_latency_check
    check (latency_ms is null or latency_ms >= 0),
  constraint ad_decisions_ad_is_complete
    check (outcome <> 'ad' or (arm = 'ads' and ad_id is not null and provider is not null and topic is not null)),
  constraint ad_decisions_ad_snapshot_check
    check (
      (
        outcome = 'ad'
        and ad_advertiser is not null
        and ad_title is not null
        and char_length(btrim(ad_advertiser)) between 1 and 80
        and char_length(btrim(ad_title)) between 1 and 90
      )
      or (outcome <> 'ad' and ad_advertiser is null and ad_title is null)
    )
);

create unique index if not exists ad_decisions_message_idx
  on public.ad_decisions (message_id);

create index if not exists ad_decisions_user_idx
  on public.ad_decisions (user_id, created_at desc);

create index if not exists ad_decisions_conversation_idx
  on public.ad_decisions (conversation_id, created_at desc);

create index if not exists ad_decisions_created_idx
  on public.ad_decisions (created_at);

comment on table public.ad_decisions is
  'One decision per answer: the ad that was chosen, or the closed reason there was none. The reason stays here and is never sent to the client. Frequency caps are counted from the rows with outcome ad. A row with reason classifying is a claim: the answer is being classified or the request died while doing it, so the answer gets no ad, and the claim counts as a topic-check call toward the daily limits. Kept 30 days.';
comment on column public.ad_decisions.updated_at is
  'When the claim was finished, set by the trigger; equal to created_at for a row that was never a claim. A decision is edited only by that one finish.';
comment on column public.ad_decisions.message_id is
  'The answer the decision was for. Unique, so a second request for the same answer can never serve a second ad.';
comment on column public.ad_decisions.arm is
  'control is the holdout and never shows an ad; ads is the exposed arm.';
comment on column public.ad_decisions.ad_advertiser is
  'The advertiser name as the person saw it, copied when the ad was decided. Required when outcome is ad, null otherwise, so the history shows what was shown even after the creative is paused or withdrawn.';
comment on column public.ad_decisions.ad_title is
  'The ad title as the person saw it, copied when the ad was decided, with the same rules as ad_advertiser.';
comment on column public.ad_decisions.ad_id is
  'The provider''s id for the ad shown, as the contract''s AdUnit id. Not a foreign key: a provider other than the house catalogue may name it.';

revoke all on public.ad_decisions from public, app_rls;
grant select, insert, delete on public.ad_decisions to app_rls;
-- Only the columns a finished claim sets, so identity, conversation, arm and time cannot change.
grant update (outcome, reason, topic, provider, ad_id, ad_advertiser, ad_title, latency_ms)
  on public.ad_decisions to app_rls;
alter table public.ad_decisions enable row level security;
alter table public.ad_decisions force row level security;

drop policy if exists ad_decisions_owner on public.ad_decisions;
create policy ad_decisions_owner
  on public.ad_decisions for all to app_rls
  using (user_id = (select public.current_app_user_id()))
  with check (
    user_id = (select public.current_app_user_id())
    and exists (
      select 1
        from public.web_conversations conversation
       where conversation.id = ad_decisions.conversation_id
         and conversation.user_id = (select public.current_app_user_id())
    )
  );

-- A decision is never edited, with one exception: a claim in progress is finished once, into the
-- ad or the reason there was none. Anything else (a finished decision, a second finish) is refused.
create or replace function public.ad_decisions_finish_claim_only()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.reason <> 'classifying' or new.reason = 'classifying' then
    raise exception 'ad_decisions rows are append-only; only a claim in progress may be finished, once'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

drop trigger if exists ad_decisions_finish_claim_only on public.ad_decisions;
create trigger ad_decisions_finish_claim_only
  before update on public.ad_decisions
  for each row execute function public.ad_decisions_finish_claim_only();

-- Not a column the application sets: it is not in the update grant above, and the trigger writes it.
drop trigger if exists set_ad_decisions_updated_at on public.ad_decisions;
create trigger set_ad_decisions_updated_at
  before update on public.ad_decisions
  for each row execute function public.set_row_updated_at();

-- The reasons a decision row only carries once the topic check was started: the claim itself and
-- every way a started check ends. The partial index and the count below name the same list, so the
-- count reads only the index. The application's AD_CLASSIFIER_CALL_REASONS is the same list.
create index if not exists ad_decisions_classifier_calls_idx
  on public.ad_decisions (created_at)
  where reason in (
    'classifying', 'ad_shown', 'classifier_failed', 'classifier_sensitive', 'classifier_unsure',
    'classifier_no_topic', 'classifier_timeout', 'no_match'
  );

-- How many topic checks were started in the last 24 hours, across every person. Row security hides
-- other people's decisions from a person's own connection, so the platform-wide daily limit reads
-- the count through this function, which returns one number and no row.
create or replace function public.ads_classifier_calls_last_day()
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(*)
    from public.ad_decisions
   where created_at > now() - interval '24 hours'
     and reason in (
       'classifying', 'ad_shown', 'classifier_failed', 'classifier_sensitive', 'classifier_unsure',
       'classifier_no_topic', 'classifier_timeout', 'no_match'
     );
$$;

revoke all on function public.ads_classifier_calls_last_day() from public;
grant execute on function public.ads_classifier_calls_last_day() to app_rls;

create table if not exists public.ad_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(id) on delete cascade,
  decision_id uuid not null references public.ad_decisions(id) on delete cascade,
  type text not null,
  report_reason text,
  created_at timestamptz not null default now(),
  constraint ad_events_type_check
    check (type in ('impression', 'click', 'hide', 'report')),
  constraint ad_events_report_reason_check
    check (
      report_reason is null
      or (
        type = 'report'
        and report_reason in (
          'misleading', 'offensive', 'irrelevant', 'sensitive_topic', 'repetitive', 'other'
        )
      )
    ),
  constraint ad_events_once_per_decision unique (decision_id, type)
);

create index if not exists ad_events_user_idx
  on public.ad_events (user_id, created_at desc);

create index if not exists ad_events_created_idx
  on public.ad_events (created_at);

comment on table public.ad_events is
  'What happened to a shown ad, first party only. One row per decision and type, so a retried request is idempotent. Kept 30 days.';

revoke all on public.ad_events from public, app_rls;
grant select, insert, delete on public.ad_events to app_rls;
alter table public.ad_events enable row level security;
alter table public.ad_events force row level security;

drop policy if exists ad_events_owner on public.ad_events;
create policy ad_events_owner
  on public.ad_events for all to app_rls
  using (user_id = (select public.current_app_user_id()))
  with check (
    user_id = (select public.current_app_user_id())
    and exists (
      select 1
        from public.ad_decisions decision
       where decision.id = ad_events.decision_id
         and decision.user_id = (select public.current_app_user_id())
    )
  );

create table if not exists public.ad_preferences (
  user_id text primary key references public.profiles(id) on delete cascade,
  hidden_ad_ids text[] not null default '{}',
  hidden_topics text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_preferences_hidden_ad_ids_check
    check (cardinality(hidden_ad_ids) <= 500),
  constraint ad_preferences_hidden_topics_check
    check (
      cardinality(hidden_topics) <= 10
      and hidden_topics <@ array[
        'software', 'developer_tools', 'productivity', 'writing', 'learning', 'travel',
        'food_and_drink', 'home', 'electronics', 'entertainment'
      ]::text[]
    )
);

drop trigger if exists set_ad_preferences_updated_at on public.ad_preferences;
create trigger set_ad_preferences_updated_at
  before update on public.ad_preferences
  for each row execute function public.set_row_updated_at();

comment on table public.ad_preferences is
  'The ads a person hid and the topics they turned off. Kept until the person deletes their ads data or the account goes.';

revoke all on public.ad_preferences from public, app_rls;
grant select, insert, update, delete on public.ad_preferences to app_rls;
alter table public.ad_preferences enable row level security;
alter table public.ad_preferences force row level security;

drop policy if exists ad_preferences_owner on public.ad_preferences;
create policy ad_preferences_owner
  on public.ad_preferences for all to app_rls
  using (user_id = (select public.current_app_user_id()))
  with check (user_id = (select public.current_app_user_id()));

create table if not exists public.ad_house_creatives (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'draft',
  locale text not null,
  topics text[] not null default '{}',
  title text not null,
  body text not null,
  cta_label text not null,
  href text not null,
  image_path text,
  reviewed_by text,
  reviewed_at timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_house_creatives_status_check
    check (status in ('draft', 'approved', 'paused')),
  constraint ad_house_creatives_locale_check
    check (locale in ('en', 'es', 'hi', 'ar', 'de', 'fr', 'it', 'ja', 'ko', 'pt', 'ru', 'zh')),
  constraint ad_house_creatives_topics_check
    check (
      cardinality(topics) between 1 and 10
      and topics <@ array[
        'software', 'developer_tools', 'productivity', 'writing', 'learning', 'travel',
        'food_and_drink', 'home', 'electronics', 'entertainment'
      ]::text[]
    ),
  constraint ad_house_creatives_title_check
    check (char_length(btrim(title)) between 1 and 90),
  constraint ad_house_creatives_body_check
    check (char_length(btrim(body)) between 1 and 300),
  constraint ad_house_creatives_cta_label_check
    check (char_length(btrim(cta_label)) between 1 and 40),
  constraint ad_house_creatives_href_check
    check (
      char_length(href) <= 2048
      and href ~ '^/([^/\\[:space:][:cntrl:]][^\\[:space:][:cntrl:]]*)?$'
      and href !~* '^/api([/?#]|%2f|$)'
      and href !~* '^/[^/?#]*%(41|49|50|61|69|70)'
      and href !~* '(^|/)(\.|%2e){1,2}($|[/?#]|%2f)'
    ),
  constraint ad_house_creatives_image_path_check
    check (
      image_path is null
      or (
        char_length(image_path) <= 2048
        and image_path ~ '^/([^/\\[:space:][:cntrl:]][^\\[:space:][:cntrl:]]*)?$'
        and image_path !~* '^/api([/?#]|%2f|$)'
        and image_path !~* '^/[^/?#]*%(41|49|50|61|69|70)'
        and image_path !~* '(^|/)(\.|%2e){1,2}($|[/?#]|%2f)'
      )
    ),
  constraint ad_house_creatives_window_check
    check (starts_at is null or ends_at is null or ends_at > starts_at),
  constraint ad_house_creatives_approval_is_reviewed
    check (
      status <> 'approved'
      or (reviewed_at is not null and reviewed_by is not null and btrim(reviewed_by) <> '')
    )
);

create index if not exists ad_house_creatives_approved_idx
  on public.ad_house_creatives (locale)
  where status = 'approved';

drop trigger if exists set_ad_house_creatives_updated_at on public.ad_house_creatives;
create trigger set_ad_house_creatives_updated_at
  before update on public.ad_house_creatives
  for each row execute function public.set_row_updated_at();

comment on table public.ad_house_creatives is
  'The house-ad catalogue. No customer data. Only a platform admin changes it, from the admin console on the owner connection, or the founder by a reviewed run; a person''s own request never does. A user-scoped connection can read approved, reviewed rows and cannot write. status is the per-ad kill switch.';
comment on column public.ad_house_creatives.reviewed_by is
  'The account id of the platform admin who reviewed the ad, as plain text with no foreign key, so removing that account never removes or blocks a catalogue row. It names an operator, never a customer.';
comment on column public.ad_house_creatives.href is
  'A path on this origin, as the contract''s same-origin rule, and never one that reaches this origin''s API: not under /api, no percent-encoded letters of api in the first segment, no dot segment. The same three rules as adPathReachesApi in the ads contract.';

revoke all on public.ad_house_creatives from public, app_rls;
grant select on public.ad_house_creatives to app_rls;
alter table public.ad_house_creatives enable row level security;
alter table public.ad_house_creatives force row level security;

drop policy if exists ad_house_creatives_serve_approved on public.ad_house_creatives;
create policy ad_house_creatives_serve_approved
  on public.ad_house_creatives for select to app_rls
  using (status = 'approved' and reviewed_at is not null);

create table if not exists public.ad_metrics_daily (
  day date not null,
  arm text not null,
  metric text not null,
  value double precision not null,
  created_at timestamptz not null default now(),
  primary key (day, arm, metric),
  constraint ad_metrics_daily_arm_check
    check (arm in ('control', 'ads', 'all')),
  constraint ad_metrics_daily_metric_check
    check (metric ~ '^[a-z][a-z0-9_]{0,63}$'),
  constraint ad_metrics_daily_value_check
    check (value >= 0)
);

comment on table public.ad_metrics_daily is
  'Daily totals per arm (all for a total that belongs to no arm, such as the purge backlog), with no user id, rolled up from the 30-day tables before they are purged. Written and read on the owner connection only: no user-scoped connection can reach it.';

revoke all on public.ad_metrics_daily from public, app_rls;
alter table public.ad_metrics_daily enable row level security;
alter table public.ad_metrics_daily force row level security;

commit;
