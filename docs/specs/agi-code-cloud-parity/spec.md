# AGI Code cloud sessions at Claude's level

Status: In progress; T1 to T3, T15 and T16 done, T7, T6 and T10 partly built, the rest not started
Checked: 2026-12-12 against `main`; "What changed since" on 2026-12-26
Owner: Code surface maintainers
Last updated: 2026-12-26

## What changed since, read on 2026-12-26

- Pull request 737 rebuilt the session screen on the web (merged 2026-12-25, on main, not deployed):
  one transcript with steps, changes and questions in place, a composer that holds the model, the
  reasoning level and the permission choice, and a list that says which session waits for an answer.
  Parts were ported from T3 Code under its MIT licence (`THIRD_PARTY_LICENSES.md`, D-2026-12-24-02).
- Requirement 3 moved: the composer's permission menu lists the account's tool approval choices and
  Plan (`CodePermissionMenu` in `apps/web/features/code/components/CodeComposer.tsx`). A separate
  "Accept edits" mode for cloud sessions still does not exist.
- Requirements 1 and 2 have not moved: no session starts from a saved environment (only its
  own service and routes and the account export read one), and nothing runs its setup script.
- Production is applied through the migration named in
  `scripts/config/production-migrations-applied.json`, which is past every migration this spec names.

## Status on 2026-12-12

Evidence is read from `main`, not from a running app. Where it differs, the section above wins.

- Requirements 9 and 10 are done (pull request 581), as the list below says.
- Requirement 1 is partly built: the `cloud_code_environments` table (migration
  `apps/web/db/neon/0423_cloud_code_environments.sql`, applied in production), `apps/web/lib/services/cloud-code-environment-service.ts` and the routes under
  `apps/web/app/api/code/environments/`. Nothing in `cloud-code-session-service.ts` or
  `cloud-code-session-open.ts` reads an environment, there is no custom allowlist level, and no
  network secrets or proxy substitution exist, so a session cannot start from a saved environment yet.
- Requirement 2 (setup script run after the clone, snapshot cache): the script is stored on the
  environment row only; no code runs it and no snapshot cache exists in `apps/web/lib/e2b`.
- Requirement 3: Plan mode exists (`apps/web/db/neon/0335_cloud_code_plan_turns.sql`,
  `cloud-code-agent-service.ts:1273`); Auto and Accept edits as per-harness modes were not found.
- Requirement 4: a turn's steps fold into one plain line (pull request 628); real
  provisioning steps (container, clone, setup, agent) were not found.
- Requirement 5: a durable turn transport exists (`cloud-code-turn-transport.ts`,
  `cloud-code-durable-run.ts`, `apps/web/lib/workflows/start-cloud-code-turn-workflow.ts`) and is
  used only when its environment switch (`areDurableCodeTurnsEnabled`) is on; the inline path and
  its time limit remain the default. Whether the switch is on in production is unknown.
- Requirements 6, 7 and 8: no capacity ceiling or queue in `apps/web/lib/e2b` (only the daily harness
  budget in `provider-proxy-budget.ts`), no pinned templates beyond the chat template, no mark as
  unread, sections or multi-repository sessions found.
- Acceptance (a task longer than 15 minutes through to a pull request on a preview deployment) has no
  evidence record.

## What and why

AGI Code's cloud sessions (the website's Code page, run in E2B sandboxes) must do at
least what Claude Code's cloud sessions do, work end to end with GitHub, and let a person
pick any coding agent the account's sandboxes carry, not only AGI's own.

Evidence, read 2026-10-27: Claude's cloud environment and cloud session docs
(`code.claude.com/docs/en/cloud-environments.md`, `claude-code-on-the-web.md`), ChatGPT's
Codex cloud docs (`learn.chatgpt.com/docs/cloud.md`,
`learn.chatgpt.com/docs/environments/cloud-environments.md`), Cursor's cloud agent docs
(`cursor.com/docs/cloud-agent.md`), and Claude's Code screens observed the same day.

## Requirements

Already in place, verified in code: a repository and branch picker with search, a branch
of its own per session, separate least-privilege clone and push credentials, pull
request creation, pin, rename, copy link, share, archive and delete, slash commands, the
context window, pausing between turns, a per-session network policy with extra hosts, and
a choice of agent: AGI's own and seven CLIs.

Missing or below Claude:

1. Saved environments: a name, a network level (none, trusted, full, custom allowlist),
   environment variables, and network secrets the proxy adds outside the sandbox.
2. A setup script per environment, run after the clone as a real step, with its result
   cached as a sandbox snapshot so later sessions start with dependencies installed.
3. Permission modes for cloud sessions: Auto, Accept edits and Plan.
4. Real progress steps from the session (container, clone, setup, agent), and grouped
   tool activity ("ran 7 commands, read 2 files").
5. Turns with no practical time limit: the agent runs in the background in the sandbox
   and the page follows it, instead of a web request held open (today about 12 minutes).
6. Shared sandbox capacity: a ceiling under the provider's 100 concurrent sandboxes, a
   queue instead of an error, and paid plans first.
7. Our own pinned agent templates sized to the plan (8 vCPU, 8 GB, 20 GB), not the
   provider's public ones, which change under us.
8. Mark as unread, sections, more than one repository per session, and a repository
   access check.
9. Agents that need the person's own key ask for it (done, pull request 581).
10. Generous limits like Claude, ChatGPT and Cursor (done, pull request 581): 24-hour runs on
    paid plans and 2 to 20 parallel sandboxes per person.

## Acceptance

A person signs in on the website, connects GitHub, picks a repository and branch and an
agent, starts a task that runs longer than 15 minutes, sees real steps, gets a branch and a
pull request, and can resume the session later. Each item has tests that fail without it.

## Non-goals

Claude's own models, Claude Tag channels, Dispatch from a phone and the iOS Simulator.
