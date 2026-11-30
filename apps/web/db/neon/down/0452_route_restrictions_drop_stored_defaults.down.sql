-- Reversal of 0452: nothing structural to undo.
--
-- WHAT THIS COSTS: nothing. 0452 removed only stored `us_only: false` values
-- from profiles.routing_preferences, and an absent key reads as false, so the
-- rows mean the same thing either way; the values are not put back.

begin;

delete from public.schema_migrations
 where filename = '0452_route_restrictions_drop_stored_defaults.sql';

commit;
