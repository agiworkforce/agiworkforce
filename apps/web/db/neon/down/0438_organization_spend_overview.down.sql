-- Reversal of 0438: the operator's organization spend views are removed.
--
-- WHAT THIS COSTS: the operator cost panel can no longer list organizations
-- against their ceilings or their largest members, and readOperatorCosts fails
-- until the code that calls organization_spend_overview is rolled back. The
-- ceiling itself (0437) keeps being enforced; nothing billed depends on these
-- views.

begin;

drop function public.organization_member_spend_microusd(uuid, timestamptz, integer);
drop function public.organization_spend_overview(timestamptz);

delete from public.schema_migrations
where filename = '0438_organization_spend_overview.sql';

commit;
