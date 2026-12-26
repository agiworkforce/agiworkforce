# Branch awareness, 2026-12-26

Status: Dated report, true for the day it was written
Owner: Documentation program
Last updated: 2026-12-26

What existed outside `main` on 2026-12-26, what recent merges changed, and which documents to open
again when the open work lands. The lasting method is in `docs/development/agent-workflow.md`
(Branch and pull request awareness); what is on `main` but not switched on is owned by
`docs/architecture/release-architecture.md` (Merged, migrated, deployed, switched on). This page is
temporary: delete it when every row of "Open again after a merge" is done.

## How it was read

- Every branch on origin was compared with `main` from its merge base, by its full diff and not by its
  last commit or its description.
- The open and recently closed pull requests were read through the GitHub API, with their checks.
- What production serves was read once from its public version address. Consoles, stores and
  production settings were not read.
- The baseline moved during the work: pull requests 742, 741, 745 and 743 merged on 2026-12-26, and
  746 to 751 were opened the same day. Everything below was read against `main` after the merge of 743,
  and the list of branches was read again at 15:50 UTC. For the pull requests opened that day the
  description and the list of files were read, not every line.

Commit ids are not used here. History was rewritten on 2026-12-22 and ids written before that day do
not resolve in a clone.

## Three states that are easy to confuse

| State              | On 2026-12-26                                                                                                                                                                                                 | Where to read it again                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| On `main`          | Pull requests through 743 and 745, migrations through 0488                                                                                                                                                    | `git log --first-parent main`                                                                            |
| In production      | The web build of pull request 732, merged 2026-12-21, with migrations through 0486. The version address returned no migration number, which fits the database being recorded as paused until about 2027-01-01 | `/api/version`, `scripts/config/production-migrations-applied.json`, `docs/work/mac-studio-first-run.md` |
| Released to people | One GitHub release, version 0.0.1 of the CLI. Chrome 0.0.5 and VS Code 0.0.1 preview were in their stores when last read on 2026-12-04; not read again                                                        | GitHub releases, `docs/runbooks/public-launch.md`, `apps/web/lib/surface-status.ts`                      |

The production web, staging web and relay deployment workflows are disabled by hand on GitHub, so a
merge to `main` deploys nothing.

The public health address (`/api/health`) answered 503 on 2026-12-26: the database, payments, durable
work and search were unavailable. So the deployed build was not usable for a signed-in person that
day, whatever the code can do.

## Branches on origin

| Branch                                                                                                                                                                                                                                                                           | Against `main`                      | State                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| `fix/focused-ramanujan-3xympy`                                                                                                                                                                                                                                                   | 15 commits, 225 files               | Pull request 746, in the merge queue                                                           |
| `fix/cli-chat-project-2026-12-26`                                                                                                                                                                                                                                                | 16 commits, 65 files                | Pull request 744, merges by itself when its checks pass                                        |
| `fix/vscode-agent-runs-2026-12-26`                                                                                                                                                                                                                                               | 37 commits, 137 files, built on 744 | Pull request 747, open                                                                         |
| `fix/web-messages-and-files-2026-12-26`                                                                                                                                                                                                                                          | 35 commits, 113 files               | Pull request 748, open                                                                         |
| `feat/support-desk-2026-12-26`                                                                                                                                                                                                                                                   | 31 commits, 155 files               | Pull request 749, open                                                                         |
| `fix/turn-context-after-tools-2026-12-26`                                                                                                                                                                                                                                        | 9 commits, 29 files                 | Pull request 751, open                                                                         |
| `fix/trusting-meitner-c922fb`                                                                                                                                                                                                                                                    | this documentation                  | Pull request 750, open                                                                         |
| `dependabot/github_actions/actions-patch-minor-e3816ebe21`                                                                                                                                                                                                                       | 1 commit, 1 file                    | Pull request 734, open                                                                         |
| `dependabot/cargo/rust-patch-minor-91031f8c07`                                                                                                                                                                                                                                   | 1 commit, 1 file                    | Pull request 733, open                                                                         |
| `feat/model-catalog-1222`, `chore/remove-public-pictures`, `work/chrome-extension-qa-2026-12-25`, `work/vscode-qa-2026-12-25`, `work/web-redis-read-test-race-2026-12-25`, `fix/cli-account-copy-2026-12-26`, `fix/zealous-ptolemy-nim8qv`, `fix/local-model-address-2026-12-26` | nothing ahead                       | Merged as 736, 735, 739, 740, 738, 741, 743 and 745; safe to delete, which is the owner's call |

## Open pull requests

Everything in this section is Implemented on branch, and none of it is on `main`. What was checked is
what the pull request itself says.

### 746: keep working, and say so, when a dependency fails

| Area        | Change                                                                                                                                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Payments    | A daily job applies Stripe events that never arrived, and the nightly check looks for paid plans no account holds. A refunded or disputed payment no longer grants a plan late. Checkout stays closed until the server setting or the console opens it |
| Models      | Auto on Free falls back to a second provider when the first fails                                                                                                                                                                                      |
| Alerts      | A provider out of credit, a refused key, an unreadable service level, a security alert and an unapplied payment reach a person by email                                                                                                                |
| Release     | A build for the hosted site stops while the legal pages describe our own server                                                                                                                                                                        |
| Data        | No migration. One new daily job in `vercel.json`                                                                                                                                                                                                       |
| Not checked | Stripe test mode, a real provider failure, the new screens in a browser                                                                                                                                                                                |

### 744: a coding chat keeps its project, or says why not

| Area         | Change                                                                                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Behaviour    | After a change of account, the CLI used to drop a project's instructions without a word. It now adds them itself, and VS Code marks the project "Instructions only" with the reason |
| Architecture | A saved chat keeps which account it goes on in and what that account last said of it. A chat of one account is no longer saved to another without that choice                       |
| Contracts    | VS Code gives the CLI the project's instructions with each managed turn                                                                                                             |
| Decision     | Recorded beside E58 in `docs/decisions/2026-12-13-vscode-readiness-decisions.md` on that branch                                                                                     |

### 747: a long task in VS Code finishes

| Area      | Change                                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Behaviour | A turn can take 200 steps instead of 25, and says so when it runs out. VS Code shows the agent's to-do list and offers Continue. `/workflow` works in VS Code                              |
| Hooks     | A Stop hook runs each time the agent finishes and can send it back to work, a bounded number of times; SessionEnd is the hook for quitting; SubagentStop runs when a subagent has finished |
| Privacy   | What hooks, teammates and plan notes tell the agent no longer shows as the person's own words in exports, search, memory or the account                                                    |
| Order     | Built on 744                                                                                                                                                                               |

### 748: files, words and threads stay in the web chat

| Area        | Change                                                                                                                                                                                    |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Files       | Taking a file off the message box no longer moves the person's own file to Recently deleted. A new upload carries a mark until something uses it, and only a marked copy can be discarded |
| Messages    | Two tabs keep the same thread after an edit, a regenerated answer or a delete. A refused delete, pin or rating says so                                                                    |
| Data        | No migration and no new setting                                                                                                                                                           |
| Not checked | The steps in the running site                                                                                                                                                             |

### 749: one support desk

| Area        | Change                                                                                                                                                |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Behaviour   | Reports, conversations and cases stand in one desk; a report becomes a case with one press, and a closed request opens again when the customer writes |
| Access      | A Support role reaches the desk only. Reads of customer text are answered only when the audit row could be written                                    |
| Data        | Migrations 0489 and 0490 add indexes. Each blocks writes to its table while it builds                                                                 |
| Documents   | It changes `docs/runbooks/support-operations.md`, `docs/runbooks/admin-surfaces.md` and two feature specifications, which this program also corrected |
| Not checked | A real email delivery, and the phone on a device                                                                                                      |

### 751: the app's own notes after a tool result

| Area      | Change                                                                                                                                                                                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Behaviour | After a step on the person's computer the newest message a model got held only the app's notes, so a model could answer that the message was empty. The notes become a system or developer message where the provider takes one, and say that the request still stands |
| Security  | The server marks its own notes, and a client can no longer send text that is taken for them                                                                                                                                                                            |
| Not shown | That the wrong answer is gone: `TURN-CONTEXT-AFTER-TOOLS-LIVE-01` stays open on that branch                                                                                                                                                                            |

### 734 and 733: dependency updates

- 734 moves the CodeQL action from 4.39.6 to 4.39.7. The newer version fixes a published advisory on
  tokens given to the action (GHSA-r4rr-x8p7-qv2x), so it is worth merging first. It needs a fresh run.
- 733 moves `tar`, `tracing` and `tracing-subscriber`. Two Rust jobs failed on its old base.

## Merged since production was last deployed

None of this is in production. Each row is Implemented on main.

| Pull request | What changed                                                                                                                                                                                                                                                     | Not on yet because                                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 735          | Outdated screenshots removed; Git history rewritten                                                                                                                                                                                                              |                                                                                                                                                      |
| 736          | Newest models in four families; a closed model is served by its creator first and an open one through a gateway; the thinking level reaches every route                                                                                                          | Deployment. The models are to be tested after it (D-2026-12-23-02)                                                                                   |
| 737          | Basic plan removed; credits without a plan; no separate choice of a task; public website rebuilt; AGI Code window in Desktop; one owner for the addresses the CLI follows; three more own-key providers; hosting on our own machine; test steps for every screen | Migrations 0487 and 0488 before the code; credits without a plan switched off; the AGI Code window switched off and not packaged; the Mac not set up |
| 738          | One test made reliable                                                                                                                                                                                                                                           |                                                                                                                                                      |
| 739          | Chrome asks in the panel before attaching a private or sensitive page, and respects a block at once                                                                                                                                                              | Store release                                                                                                                                        |
| 740          | VS Code keeps chat names and rewinds; the CLI keeps cut turns cut on the device; limits said in plain words                                                                                                                                                      | A CLI release first (`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`)                                                                 |
| 742          | Login starts with Log In and Sign Up and asks for the address on a second step; new start screen in the Chrome panel; fonts and base colours moved to the shared token package                                                                                   | Deployment and store release                                                                                                                         |
| 741          | A rewind, a revert or an edit of an earlier message in a Cloud coding chat also deletes the messages it takes back from the account, and goes on after a restart                                                                                                 | A CLI release first, then the oldest CLI version the apps accept raised to it                                                                        |
| 745          | A site that runs on this machine and is not in production may use a model on this machine, so the written web tests can reach the test model                                                                                                                     | It is for local runs only                                                                                                                            |
| 743          | VS Code shows the change itself in its question, marks what a reply wrote with Keep and Undo, and can undo the newest reply's changes as a whole; new help pages and pictures of it                                                                              | A store release, after a CLI release                                                                                                                 |

Effects on the documents, by kind:

- **Architecture:** a second home for the whole product (`infrastructure/self-host/`), a local store for
  durable runs, a scheduler in place of the hosted cron, one more desktop window with its own code
  base, shared fonts and tokens.
- **Contracts and data:** two migrations, new credit functions, new protocol types for questions and
  approvals in the CLI.
- **Plans:** Free, Premium, Max and Ultra for one person; Team, Team Premium and Enterprise unchanged.
- **Policies:** nine policies dated 2026-12-25 describe the service on our own server. They would be
  untrue on the current hosting, so that text and the move belong together.

## Closed without merging

| Pull request | Why                                                                                     |
| ------------ | --------------------------------------------------------------------------------------- |
| 650          | Settings regroup: the phone half landed in 728 and a newer web layout replaced the rest |
| 699          | Replaced by 706, the same change cut from `main`                                        |
| 710          | Another repair of the same failure was kept, in 705 and 707                             |

## Coming next, decided but not built or not finished

Private repository and own runners (D-2026-12-24-08), production on the Mac Studio (D-2026-12-25-02),
a plan the person already pays for inside AGI Code (D-2026-12-24-03), AGI Agents phases 2 to 4
(`docs/specs/agi-agents/README.md`) and the cloud computer agent, whose first phase is on `main` and
switched off (`docs/specs/cloud-computer-agent/README.md`). `docs/product/roadmap.md` owns the order.

## Open again after a merge

The documents for 741, 743 and 745 were brought up to date after those merges. Three test plans are
left to the session that owns `docs/qa` (`docs/work/local-testing.md`): since 741,
`docs/qa/vscode/commands-sessions-and-context.md`, `docs/qa/code/local-code-in-desktop-panes.md` and
`docs/qa/cli/install-sign-in-and-chat.md` have to say that in a Cloud chat the messages also leave the
account.

| When                           | Open again                                                                                                                                                                                                                                                              | Why                                                                                                                                                                                  |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 746 merges                     | `docs/runbooks/incident-response.md`, `docs/architecture/background-work-and-events.md`, `docs/architecture/billing-and-pricing.md`, `docs/runbooks/billing-support-and-refunds.md`, `docs/MAC_STUDIO_SETUP.md`                                                         | Alerts by email, an alert for an empty provider account, a daily replay of lost payment events, and a missing checkout setting read as closed                                        |
| 746 merges                     | `docs/product/non-functional-requirements.md`, `docs/product/success-metrics.md`, `docs/architecture/data-and-analytics.md`, `docs/architecture/model-selection.md`, `docs/architecture/release-architecture.md`, and the second line of "Unknown or in conflict" below | Where tool execution is measured, which objectives are not measured, a second provider for Free in Auto, and a build that stops while the policies name another host                 |
| 744 merges                     | `docs/architecture/memory-and-context.md`, `docs/architecture/agi-code.md`, `knowledge-base/40-systems/sync-and-continuity.md`, `docs/decisions/README.md`                                                                                                              | When project instructions reach a coding turn, and the note beside E58                                                                                                               |
| 747 merges                     | `docs/architecture/agent-runtime.md`, `docs/architecture/extensions.md` (the row about Stop hooks), `docs/architecture/agi-code.md`, `knowledge-base/30-surfaces/cli.md`, `knowledge-base/30-surfaces/vscode.md`                                                        | The step limit, what happens when it is reached, the hooks, and `/workflow` in VS Code                                                                                               |
| 748 merges                     | `docs/specs/large-file-uploads/spec.md`, `knowledge-base/40-systems/chat-turn-pipeline.md`                                                                                                                                                                              | A staged upload and who may discard it                                                                                                                                               |
| 749 merges                     | `docs/runbooks/support-operations.md`, `docs/runbooks/admin-surfaces.md`, `docs/architecture/administration.md`, `docs/company/roles/` (support), `docs/specs/support-ecosystem/README.md`, `docs/specs/ceo-dashboard/README.md`                                        | One desk, the Support role and how a report becomes a case                                                                                                                           |
| 749 merges                     | `git grep -n 0488 -- docs`: every line that calls it the newest migration                                                                                                                                                                                               | 0489 and 0490 follow it                                                                                                                                                              |
| 751 merges                     | `docs/architecture/provider-routing.md`, `docs/architecture/memory-and-context.md`, `docs/architecture/chat-turn-pipeline.md`                                                                                                                                           | Where the app's own notes stand in a request after a tool result                                                                                                                     |
| Any of 744, 747 or 749 merges  | `knowledge-base/index.json`, `knowledge-base/20-features/`, `knowledge-base/90-meta/`, `knowledge-base/README.md` and the generated help corpus                                                                                                                         | Every branch rebuilds them. Do not merge them by hand: take either side and run the build of `knowledge-base/90-meta/maintenance-guide.md` and the two generators of the web content |
| The next production deploy     | `docs/architecture/release-architecture.md`, `docs/runbooks/public-launch.md`, `docs/architecture/infrastructure.md`                                                                                                                                                    | State of production, migrations, plans on sale                                                                                                                                       |
| The move to the Mac Studio     | `docs/architecture/infrastructure.md` and every runbook with a "Where production runs today" line                                                                                                                                                                       | The planned home becomes the current one                                                                                                                                             |
| The repository becomes private | `docs/company/decisions-and-approvals.md`, `docs/architecture/release-architecture.md`, `SECURITY.md`                                                                                                                                                                   | Merge rules, deployment approval and the report channel change                                                                                                                       |
| AGI Code is packaged           | `docs/architecture/agi-code.md`, `docs/architecture/trust-boundaries.md`                                                                                                                                                                                                | "Your plan" moves from Planned to what was built                                                                                                                                     |

## Unknown or in conflict

- The launch target, the move to the Mac and the return of the database are all recorded for
  2027-01-01. No document says which comes first.
- No guard on `main` stops a deployment to the current hosting while the policies describe our own
  server. Pull request 746 adds one.
- Whether durable cloud code turns and chat files above the normal size are switched on in production
  cannot be read from the repository.
- 555 of the 558 commit ids cited in Markdown outside `docs/research/` did not resolve when they were
  counted. Repairing them by commit subject, or dropping them, is not decided.
- The AGI Code project has no home on GitHub (`docs/MAC_STUDIO_SETUP.md`), so its code could not be
  read here.
