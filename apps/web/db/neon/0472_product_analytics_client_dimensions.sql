-- =============================================================================
-- Migration 0472: a coarse device class and operating-system family on each
--                 product analytics event
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : D-2026-12-08-14 (docs/decisions/2026-12-08-staff-console-roles.md).
--          The staff overview needs "which device classes and operating
--          systems do people use", and nothing stored it: surface says which
--          app, not whether it ran on a phone or a laptop.
--
-- Shape  : expand only. Two nullable text columns, each a closed list, written
--          by the web server at ingestion from the request's client hints or
--          User-Agent (apps/web/lib/server/request-context-dimensions.ts) and
--          never from a value the event body carries. Null means nothing was
--          established, which is what every row written before this migration
--          and every event raised server-side without a request reads as. No
--          version string, model, screen size or language is stored.
--
-- Advisory: the values come from headers the caller sets, so they feed
--          breakdowns and rollouts only, never an entitlement, billing or
--          security decision. They are consent-gated with the rest of the row:
--          an event is written only after the account granted the
--          product_analytics purpose.
--
-- Access : unchanged from 0213: service connection only, app_rls holds nothing.
--          Rows are deleted with the account and by the retention rollup
--          already registered for this table, so no new privacy entry exists.
--
-- Depends: 0213 (product_analytics_events)
-- =============================================================================

begin;

alter table public.product_analytics_events
  add column if not exists client_device_class text
    check (client_device_class is null or client_device_class in ('desktop', 'mobile', 'tablet')),
  add column if not exists client_os text
    check (client_os is null or client_os in ('windows', 'macos', 'linux', 'ios', 'android', 'chromeos'));

comment on column public.product_analytics_events.client_device_class is
  'Advisory: desktop, mobile or tablet as the request''s client hints or User-Agent stated it at ingestion; null when not established. Never used for entitlement or security.';
comment on column public.product_analytics_events.client_os is
  'Advisory: the operating-system family (no version) the request''s client hints or User-Agent stated at ingestion; null when not established. Never used for entitlement or security.';

commit;
