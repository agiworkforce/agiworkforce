---
id: "PLAN-web-067"
type: "test-plan"
title: "Web · 67. Coding capabilities and developer workflows"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "67"
---
# Web · 67. Coding capabilities and developer workflows

29 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S67.01 Explain repository structure.

- **Expected:** The agent reads the repository and explains its structure: main parts, entry points, how they fit.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.02 Find implementations.

- **Expected:** Asked where something is implemented, the agent finds the defining code and cites file and line.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.03 Find references.

- **Expected:** Asked where a symbol is used, the agent finds its references across the repository.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.04 Trace call paths.

- **Expected:** The agent traces how a call flows through the code from entry point to effect.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.05 Answer repository questions.

- **Expected:** The agent answers free-form questions about the repository by reading its files.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.06 Implement a feature.

- **Expected:** Given a feature request, the agent edits and creates files in the repository to implement it.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" > open "Changes" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.07 Fix a defect.

- **Expected:** Given a defect, the agent finds the cause and edits the code to fix it.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" > open "Changes" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.08 Refactor code.

- **Expected:** The agent restructures existing code across files without changing behaviour.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" > open "Changes" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.09 Generate tests.

- **Expected:** The agent writes new test files or cases for existing code.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" > open "Changes" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.10 Run tests.

- **Expected:** The agent runs the project's test suite and reports the result.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question"; or open "Terminal" and type a command in "Run a command" then "Run" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.11 Interpret test failures.

- **Expected:** After a test run fails, the agent reads the failure output and explains or fixes the cause.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" (after a failing run) (labels found in the code)
- **Needs:** a repository with a failing test (Cloud) or a Local folder on the desktop app

## S67.12 Run type checking.

- **Expected:** The agent runs the project's type checker and reports errors.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.13 Run linting.

- **Expected:** The agent runs the project's linter and reports findings.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.14 Build applications.

- **Expected:** The agent builds the application with the project's build command.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.20 Review code changes.

- **Expected:** The agent reviews the current code changes and reports issues with file/line references.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > open a session with changes > type "/review" in "Describe a task or ask a question" (labels found in the code)
- **Needs:** a session with changes in a repository (Cloud), or a Local session with changes

## S67.21 Review pull requests.

- **Expected:** The agent reviews a pull request (fetches its diff) and posts or shows review findings.
- **Code:** done. Evidence moved: apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:987; apps/web/app/api/github/webhook/route.ts:236 (quoted code not found in the file now); apps/web/app/api/github/webhook/route.ts:299
- **Where to find it:** Settings > Plugins > Connectors > GitHub > "Review pull requests" (turn on for the account); or comment "@agi-workforce review" on a pull request in a connected repository on GitHub (labels found in the code)
- **Needs:** a GitHub account with the app installed on a repository, and a pull request

## S67.22 Scan for security problems.

- **Expected:** The agent scans the code for security problems and reports them.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > open a session with changes > type "/security-review" in "Describe a task or ask a question" (labels found in the code)
- **Needs:** a session with changes (Cloud), or a Local session with changes

## S67.23 Explain findings.

- **Expected:** After a review or scan, the agent explains each finding in plain language with its location.
- **Code:** done. Evidence present: apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:987; apps/web/app/api/github/webhook/route.ts:447
- **Where to find it:** Code (sidebar) > open a session > type "/review" in "Describe a task or ask a question" > read the reply (labels found in the code)
- **Needs:** a session with changes (Cloud), or a Local session with changes

## S67.24 Propose patches.

- **Expected:** The agent proposes a change as a reviewable patch before or as it applies it.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > open a Cloud session > "Approval mode" > "Plan" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud); the Plan row shows only on Cloud sessions

## S67.25 Apply selected patches.

- **Expected:** The user picks which of the agent's proposed patches to apply, and only those are applied.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** not found in the code. No control that applies one chosen proposed patch was found. Searched apps/web/features/code for accept, reject, apply and keep. Only whole-file commit selection ("Include in the commit:"), per-section "Revert" and "Apply to local" for a worktree were found, and none is a patch picker.
- **Needs:** a session that has proposed patches

## S67.26 Generate documentation.

- **Expected:** The agent writes or updates documentation (README, doc comments) from the code.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" > open "Changes" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.27 Perform migrations.

- **Expected:** The agent performs a code or schema migration across the repository.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" > open "Changes" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.28 Upgrade dependencies.

- **Expected:** The agent upgrades dependencies and adjusts code to the new versions.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > Change repository > pick a repository > type in "Describe a task or ask a question" > open "Changes" (labels found in the code)
- **Needs:** a repository the GitHub app can reach (Cloud), or a Local folder on the desktop app

## S67.29 Create commits.

- **Expected:** The agent (or user from the coding surface) commits the session's changes with a message.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > open a Cloud session with changes > "Changes" > type in "Commit message" > tick files under "Include in the commit:" > "Commit and push" (labels found in the code)
- **Needs:** a Cloud session with a repository and changed files; a Local session has no commit button

## S67.30 Create branches.

- **Expected:** The agent creates a git branch for its work.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code (sidebar) > open a Cloud session > "Change the branch" > type a new name in "Search or type a branch name" > "Use branch" (labels found in the code)
- **Needs:** a Cloud session with a repository

## S67.31 Create pull requests.

- **Expected:** The agent opens a pull request for its branch on the code host.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > open a session with a repository and a working branch > Changes > Create pull request (labels found in the code)
- **Needs:** a GitHub account with the GitHub App installed, and a session whose branch has commits

## S67.33 Investigate CI failures.

- **Expected:** The agent investigates a failed CI run (reads logs, finds the cause, proposes a fix).
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > open a session with a pull request > Changes > Checks failing (labels found in the code)
- **Needs:** a GitHub account with the GitHub App installed, and a pull request with a failing check

## S67.34 Work from issues or team mentions.

- **Expected:** Work starts from an issue or a team mention (e.g. @agent on GitHub or Slack) and the agent does the coding task.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** no screen of its own. No Slack mention or in-app control for coding tasks was found; Slack appears only as an inbound trigger source in apps/web/lib/triggers with no screen.
- **Needs:** an outside account (GitHub) with the GitHub App installed on a repository

## S67.36 Run bounded goal/completion loops.

- **Expected:** The user sets a goal and a bound (turns/time) and the agent loops until done or the bound is hit.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** not found in the code. Found only fixed bounds (HARNESS_MAX_TURNS = 24 in apps/web/lib/e2b/harnesses/budget.ts, CLOUD_CODE_AGENT_MAX_STEPS in apps/web/lib/services/cloud-code-agent-loop.ts) and the one-shot goal commands /review and /security-review (apps/web/features/code/code-surface.ts); searched apps/web/features/code for maxTurns, max turns, deadline and time limit and found no field where a user sets a goal with its own turn or time bound.
