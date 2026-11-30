-- =============================================================================
-- Migration 0455: the person's rules for an agent's cloud computer
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : the cloud computer's safety plane (docs/specs/cloud-computer-agent,
--          Phase 2) lets the person tighten what the agent may do on its
--          computer, such as "never purchase", including in runs nobody is
--          watching. A rule belongs to the person, not to the agent's builder,
--          so it sits on the person's thread with the agent beside the other
--          choices that are theirs (notify_level, memory_enabled).
--
-- Shape  : user_agent_threads.computer_rules is a JSON object from an action
--          class to what happens to it. The classes and values are the closed
--          lists in packages/contracts/cloud-contracts/src/cloud-computer-safety.ts
--          (CLOUD_COMPUTER_RULE_CLASSES, CloudComputerRuleSchema); the check
--          refuses any other key or value, so a rule the server cannot read
--          is never stored. The server reads it with the thread on every
--          computer turn and refuses the computer when it does not parse.
--
-- Empty  : every existing thread gets {} (no rules), which changes nothing.
--
-- Depends: 0454 (user_agent_threads)
-- =============================================================================

begin;

alter table public.user_agent_threads
  add column if not exists computer_rules jsonb not null default '{}'::jsonb;

alter table public.user_agent_threads
  add constraint user_agent_threads_computer_rules_check
    check (
      jsonb_typeof(computer_rules) = 'object'
      and computer_rules - array['interact', 'submit', 'send', 'purchase', 'account_change'] = '{}'::jsonb
      and not jsonb_path_exists(
        computer_rules,
        '$.* ? (@.type() != "string" || (@ != "ask" && @ != "take_over" && @ != "never"))'
      )
    );

comment on column public.user_agent_threads.computer_rules is
  'The person''s rules for this agent''s cloud computer: action class to ask, take_over or never. Rules only tighten what the computer does.';

commit;
