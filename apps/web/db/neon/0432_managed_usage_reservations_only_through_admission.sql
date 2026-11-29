-- =============================================================================
-- Migration 0432: the application books a reservation only through admission
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : reserve_managed_usage_request_microusd (0182) and its cents twin
--          reserve_managed_usage_request (0056) insert a reserved request and
--          book its hold with no rolling-window, billing-period or admission
--          hook check. Both were executable by app_rls, so any application
--          query could open a funded reservation that skipped the
--          organization ceiling and the platform hook 0429 added. No
--          application code calls either one: the web service reaches the
--          ledger through reserve_managed_usage_request_with_limits_microusd,
--          the extra-usage and artifact reservations, and the cents
--          with-limits wrapper, all of which pass the hooks.
--
-- Shape  : EXECUTE on both bypassing functions is revoked from PUBLIC and
--          app_rls; only their owner keeps it. The two hooked functions that
--          call the base reservation inside, the 14-argument with-limits
--          reservation and the extra-usage reservation, become SECURITY
--          DEFINER with a pinned search_path, so they can still call it. Their
--          bodies are unchanged: each still refuses any caller whose
--          request.jwt.claim.sub is not p_user_id before touching a row, every
--          table they read keeps forced row-level security keyed on that
--          claim, and their own grants stay app_rls only. The cents
--          with-limits wrapper and the artifact reservation delegate to the
--          with-limits reservation and keep working unchanged.
--
--          Settlement entry points (enqueue_credit_settlement_microusd,
--          settle_managed_usage_credits_microusd, finalize, deduct_credits)
--          stay as they are: they move money on requests already admitted or
--          charge the user, and admit no new provider spend.
--
--          A later CREATE OR REPLACE of either hooked function resets it to
--          SECURITY INVOKER; its call to the base reservation then fails with
--          42501, which refuses the reservation rather than skipping a hook.
--
-- Empty  : no rows are touched.
--
-- Depends: 0429 (both hooked bodies), 0182, 0056
-- =============================================================================

begin;

alter function public.reserve_managed_usage_request_with_limits_microusd(
  text, text, text, text, text, bigint, text, integer, bigint, bigint, bigint, boolean, bigint, text
) security definer set search_path = pg_catalog, public;

alter function public.reserve_managed_usage_request_on_extra_usage_microusd(
  text, text, text, text, text, bigint, text, integer, boolean
) security definer set search_path = pg_catalog, public;

revoke all on function public.reserve_managed_usage_request_microusd(
  text, text, text, text, text, bigint, text, integer
) from public, app_rls;

revoke all on function public.reserve_managed_usage_request(
  text, text, text, text, text, integer, text, integer
) from public, app_rls;

commit;
