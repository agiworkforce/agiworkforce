-- =============================================================================
-- Migration 0451: route restrictions keep explicit settings and drop stored defaults
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : an organisation's route restrictions are now separate dimensions
--          (model developer, inference operator, gateway, processing location,
--          storage location) in an `inference` block on the workspace controls
--          (`organization_admin_policies.metadata.controls.inference`) and on
--          each override layer (`organization_policy_overrides.layer`), read by
--          one evaluator, evaluateRouteAccess. Nothing is stored in that block
--          yet, so this migration does not create one for anybody: a customer
--          restriction is never invented from a system default.
--
-- Carried, unchanged in place (no data moves):
--   - organization_model_policies: the provider and model lists keep their
--     columns and their exact meaning; the evaluator reads them as before (a
--     provider block matches the model's developer or the transport, a
--     provider allow is satisfied by the developer), proven route by route
--     against the previous evaluator in route-access.test.ts.
--   - organization_admin_policies.metadata.zeroDataRetentionOnly: unchanged.
--   - organizations.data_region: storage region, and still the pinned
--     residency region when it differs from the deployment's own region,
--     which only the running deployment knows, so SQL cannot seed it as a
--     processing location.
--   - profiles.routing_preferences.us_only = true: the user's own choice,
--     still enforced by the US-only rule (a developer exclusion, never a
--     region), unchanged.
--
-- Dropped: profiles.routing_preferences.us_only = false. It is the default
--          (absent reads as false) and was stored only because a client echoed
--          it, so a later reader cannot tell it apart from a decision.
--
-- Empty  : no-op on an empty database.
--
-- Depends: 0002 (profiles.routing_preferences)
-- =============================================================================

begin;

update public.profiles
   set routing_preferences = routing_preferences - 'us_only'
 where jsonb_typeof(routing_preferences) = 'object'
   and routing_preferences -> 'us_only' = 'false'::jsonb;

commit;
