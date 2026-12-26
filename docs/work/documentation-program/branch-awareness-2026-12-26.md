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
- The baseline moved during the work: pull request 742 merged on 2026-12-26, and pull requests 743 to
  745 were opened the same day. Everything below was read against `main` after the merge of 742, and
  the list of branches was read again at 07:25 UTC.

Commit ids are not used here. History was rewritten on 2026-12-22 and ids written before that day do
not resolve in a clone.

## Three states that are easy to confuse

| State              | On 2026-12-26                                                                                                                                                                                                 | Where to read it again                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| On `main`          | Pull requests through 742, migrations through 0488                                                                                                                                                            | `git log --first-parent main`                                                                            |
| In production      | The web build of pull request 732, merged 2026-12-21, with migrations through 0486. The version address returned no migration number, which fits the database being recorded as paused until about 2027-01-01 | `/api/version`, `scripts/config/production-migrations-applied.json`, `docs/work/mac-studio-first-run.md` |
| Released to people | One GitHub release, version 0.0.1 of the CLI. Chrome 0.0.5 and VS Code 0.0.1 preview were in their stores when last read on 2026-12-04; not read again                                                        | GitHub releases, `docs/runbooks/public-launch.md`, `apps/web/lib/surface-status.ts`                      |

The production web, staging web and relay deployment workflows are disabled by hand on GitHub, so a
merge to `main` deploys nothing.

The public health address (`/api/health`) answered 503 on 2026-12-26: the database, payments, durable
work and search were unavailable. So the deployed build was not usable for a signed-in person that
day, whatever the code can do.

## Branches on origin

| Branch                                                                                                                                                                    | Against `main`            | State                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------- |
| `fix/cli-account-copy-2026-12-26`                                                                                                                                         | 9 commits ahead, 43 files | Pull request 741, in the merge queue                                            |
| `fix/zealous-ptolemy-nim8qv`                                                                                                                                              | 512 files                 | Pull request 743, open. The same branch carried 737 and 742                     |
| `fix/cli-chat-project-2026-12-26`                                                                                                                                         | 80 files, built on 741    | Pull request 744, open                                                          |
| `fix/local-model-address-2026-12-26`                                                                                                                                      | 9 files                   | Pull request 745, open                                                          |
| `dependabot/github_actions/actions-patch-minor-e3816ebe21`                                                                                                                | 1 commit, 1 file          | Pull request 734, open                                                          |
| `dependabot/cargo/rust-patch-minor-91031f8c07`                                                                                                                            | 1 commit, 1 file          | Pull request 733, open                                                          |
| `feat/model-catalog-1222`, `chore/remove-public-pictures`, `work/chrome-extension-qa-2026-12-25`, `work/vscode-qa-2026-12-25`, `work/web-redis-read-test-race-2026-12-25` | nothing ahead             | Merged as 736, 735, 739, 740 and 738; safe to delete, which is the owner's call |

A further branch with alerting, payment recovery and a hosting guard was announced by another session
and was not on origin when this was written. Its rows are in "Open again after a merge".

## Open pull requests

### 741: a rewind also leaves the account

Status: Implemented on branch, waiting in the merge queue.

| Area          | Change                                                                                                                                                                                                                     |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Behaviour     | When a person rewinds, reverts or edits an earlier message of a cloud coding chat, the removed messages are also deleted from the account. Until it merges they stay there and other apps still show them                  |
| Architecture  | The CLI matches a turn to its account message by who said it and in what words, never by position. Removals still to do are kept in a file beside the cloud cache and continue after a restart, a bounded number at a time |
| API and data  | None new. It uses the message deletion and sync routes already on `main`. No migration, no permission                                                                                                                      |
| Surfaces      | CLI, VS Code, the desktop coding host, and one sentence on the web                                                                                                                                                         |
| Release order | The oldest CLI version the apps accept has to be raised to the first release with this change before VS Code or Desktop ship the new wording                                                                               |
| Risk          | High by its own form, because it deletes account messages; only ones the person took back                                                                                                                                  |

### 743: a new VS Code panel, with changes to keep or undo

Status: Implemented on branch.

| Area         | Change                                                                                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Behaviour    | A question before a change shows the change itself, with Allow and Deny. Lines a reply wrote are marked in the editor with Keep and Undo, and the newest reply's changes can be undone as a whole                                    |
| Architecture | Undo uses the runtime's checkpoint of that one turn. Files the reply created go to the Trash, and a file that changed since is left alone. The line comparison moves to `packages/platform/utils`, and the web's own copy is removed |
| API and data | None. No migration, price, plan or provider                                                                                                                                                                                          |
| Surfaces     | VS Code; help articles and developer pages on the web                                                                                                                                                                                |
| Documents    | It rebuilds the VS Code part of the knowledge base and its test plans                                                                                                                                                                |

### 744: a coding chat keeps its project, or says why not

Status: Implemented on branch, on top of 741.

| Area         | Change                                                                                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Behaviour    | After a change of account, the CLI used to drop a project's instructions without a word. It now adds them itself, and VS Code marks the project "Instructions only" with the reason |
| Architecture | A saved chat keeps which account it goes on in and what that account last said of it. A chat of one account is no longer saved to another without that choice                       |
| Contracts    | VS Code gives the CLI the project's instructions with each managed turn                                                                                                             |
| Decision     | Recorded beside E58 in `docs/decisions/2026-12-13-vscode-readiness-decisions.md` on that branch                                                                                     |

### 745: the written web tests can reach the test model

Status: Implemented on branch. A provider address an operator set may be on the same machine when the
site itself runs there and is not a production deployment. Until it merges, the web steps in `docs/qa/`
that point at the repository's test model cannot run.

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

| When                                            | Open again                                                                                                                                                                                                       | Why                                                                                                                                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 741 merges                                      | `knowledge-base/40-systems/sync-and-continuity.md`, `knowledge-base/30-surfaces/cli.md`, `knowledge-base/30-surfaces/vscode.md`, `knowledge-base/30-surfaces/desktop.md`                                         | How a coding chat matches its account copy, and how removals are kept and retried                                                                                                    |
| 741 merges                                      | `docs/qa/vscode/commands-sessions-and-context.md`, `docs/qa/code/local-code-in-desktop-panes.md`, `docs/qa/cli/install-sign-in-and-chat.md`                                                                      | The confirmation says the messages also leave the account                                                                                                                            |
| 741 merges                                      | `docs/architecture/RETENTION_MATRIX.md`                                                                                                                                                                          | A local file then lists account messages waiting to be deleted                                                                                                                       |
| 743 merges                                      | `knowledge-base/README.md`, `knowledge-base/index.json`, `knowledge-base/20-features/catalog.json`, `knowledge-base/90-meta/` and the generated help corpus                                                      | Both branches rebuild them. Do not merge them by hand: take either side and run the build of `knowledge-base/90-meta/maintenance-guide.md` and the two generators of the web content |
| 743 merges                                      | `docs/architecture/agi-code.md`, `docs/architecture/agent-runtime.md`, `audit/ledger/feature-surface-map.json`                                                                                                   | How a change is shown, kept and undone in VS Code                                                                                                                                    |
| 744 merges                                      | `docs/architecture/memory-and-context.md`, `docs/architecture/agi-code.md`, `knowledge-base/40-systems/sync-and-continuity.md`, `docs/decisions/README.md`                                                       | When project instructions reach a coding turn, and the note beside E58                                                                                                               |
| 745 merges                                      | `docs/architecture/provider-routing.md`, `docs/security/threat-model.md`                                                                                                                                         | A provider address on the same machine is allowed outside production                                                                                                                 |
| The alerting and payment recovery branch merges | `docs/runbooks/incident-response.md`, `docs/architecture/background-work-and-events.md`, `docs/architecture/billing-and-pricing.md`, `docs/runbooks/billing-support-and-refunds.md`, `docs/MAC_STUDIO_SETUP.md`  | Security alerts by email, an alert for an empty provider account, a daily replay of lost payment events, and a missing checkout setting read as closed                               |
| The same branch merges                          | `docs/product/non-functional-requirements.md`, `docs/product/success-metrics.md`, `docs/architecture/data-and-analytics.md`, `docs/architecture/model-selection.md`, `docs/architecture/release-architecture.md` | Where tool execution is measured, which objectives are not measured, a second family for Free in Auto, and a build that stops while the policies name another host                   |
| The next production deploy                      | `docs/architecture/release-architecture.md`, `docs/runbooks/public-launch.md`, `docs/architecture/infrastructure.md`                                                                                             | State of production, migrations, plans on sale                                                                                                                                       |
| The move to the Mac Studio                      | `docs/architecture/infrastructure.md` and every runbook with a "Where production runs today" line                                                                                                                | The planned home becomes the current one                                                                                                                                             |
| The repository becomes private                  | `docs/company/decisions-and-approvals.md`, `docs/architecture/release-architecture.md`, `SECURITY.md`                                                                                                            | Merge rules, deployment approval and the report channel change                                                                                                                       |
| AGI Code is packaged                            | `docs/architecture/agi-code.md`, `docs/architecture/trust-boundaries.md`                                                                                                                                         | "Your plan" moves from Planned to what was built                                                                                                                                     |

## Unknown or in conflict

- The launch target, the move to the Mac and the return of the database are all recorded for
  2027-01-01. No document says which comes first.
- No guard stops a deployment to the current hosting while the policies describe our own server.
- Whether durable cloud code turns and chat files above the normal size are switched on in production
  cannot be read from the repository.
- 555 of the 558 commit ids cited in Markdown outside `docs/research/` did not resolve when they were
  counted. Repairing them by commit subject, or dropping them, is not decided.
- The AGI Code project has no home on GitHub (`docs/MAC_STUDIO_SETUP.md`), so its code could not be
  read here.
