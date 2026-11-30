-- Reversal of 0455: the person's rules for an agent's cloud computer go.
--
-- WHAT THIS COSTS: every rule a person set for an agent's computer, such as
-- "never purchase", is lost, and the computer falls back to its defaults (a
-- purchase asks instead of being refused).
--
-- ROLLBACK ORDER matters. Deploy a build that does not read computer_rules
-- first: a build that reads it declares no cloud computer on any turn once the
-- column is gone, because it cannot read the person's rules.

begin;

alter table public.user_agent_threads
  drop constraint if exists user_agent_threads_computer_rules_check,
  drop column if exists computer_rules;

delete from public.schema_migrations
 where filename = '0455_agent_computer_rules.sql';

commit;
