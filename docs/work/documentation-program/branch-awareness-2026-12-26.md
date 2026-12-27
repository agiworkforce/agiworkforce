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
- The baseline moved during the work: pull requests 742, 741, 745, 743, 752, 750, 746 and 759 merged on
  2026-12-26, and 746 to 763 were opened the same day. The page was brought up to date after the merge of
  746 (23:25 UTC), and the lists of branches and pull requests were read again at 23:46 UTC. For the pull
  requests still open the description and the list of files were read, not every line.

Commit ids are not used here. History was rewritten on 2026-12-22 and ids written before that day do
not resolve in a clone.

## Three states that are easy to confuse

| State              | On 2026-12-26                                                                                                                                                                                                 | Where to read it again                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| On `main`          | Pull requests through 743, 745, 746, 750, 752 and 759, migrations through 0506. 746 brought 744 and 748 with it                                                                                               | `git log --first-parent main`                                                                            |
| In production      | The web build of pull request 732, merged 2026-12-21, with migrations through 0486. The version address returned no migration number, which fits the database being recorded as paused until about 2027-01-01 | `/api/version`, `scripts/config/production-migrations-applied.json`, `docs/work/mac-studio-first-run.md` |
| Released to people | One GitHub release, version 0.0.1 of the CLI. Chrome 0.0.5 and VS Code 0.0.1 preview were in their stores when last read on 2026-12-04; not read again                                                        | GitHub releases, `docs/runbooks/public-launch.md`, `apps/web/lib/surface-status.ts`                      |

The production web, staging web and relay deployment workflows are disabled by hand on GitHub, so a
merge to `main` deploys nothing.

The public health address (`/api/health`) answered 503 on 2026-12-26: the database, payments, durable
work and search were unavailable. So the deployed build was not usable for a signed-in person that
day, whatever the code can do.

## Branches on origin

| Branch                                                                                                                                                                                                                                                                                                              | Holds                                                         | Pull request                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `fix/zealous-ptolemy-nim8qv`                                                                                                                                                                                                                                                                                        | 1,103 files                                                   | 758, open                                                                                                     |
| `integrate/mac-finished-work-2026-12-26`                                                                                                                                                                                                                                                                            | 484 files; it contains 747, 751, 753, 754 and 755             | 760, open; meant to replace those five                                                                        |
| `fix/web-chat-history-and-tools-2026-12-26`                                                                                                                                                                                                                                                                         | 318 files, built on 754                                       | 756, open                                                                                                     |
| `claude/lucid-thompson-a3c0kz`                                                                                                                                                                                                                                                                                      | 447 files                                                     | 757, open                                                                                                     |
| `fix/web-account-and-settings-2026-12-26`                                                                                                                                                                                                                                                                           | 295 files                                                     | 754, open                                                                                                     |
| `feat/support-desk-2026-12-26`                                                                                                                                                                                                                                                                                      | 155 files                                                     | 749, open                                                                                                     |
| `fix/vscode-agent-runs-2026-12-26`                                                                                                                                                                                                                                                                                  | 134 files                                                     | 747, open                                                                                                     |
| `fix/turn-context-after-tools-2026-12-26`                                                                                                                                                                                                                                                                           | 29 files                                                      | 751, open                                                                                                     |
| the branch of the QA first runs, 2026-12-26                                                                                                                                                                                                                                                                         | 25 files, only under `docs/qa`                                | 755, open                                                                                                     |
| `fix/desktop-local-tools-2026-12-26`                                                                                                                                                                                                                                                                                | 16 files                                                      | 761, open                                                                                                     |
| `fix/log-ids-and-chance-tests-2026-12-26`                                                                                                                                                                                                                                                                           | 8 files                                                       | 753, open, in the merge queue                                                                                 |
| `fix/trusting-meitner-c922fb`                                                                                                                                                                                                                                                                                       | this documentation, brought in line with 746                  | 750 merged; the rest has no pull request yet                                                                  |
| `dependabot/github_actions/actions-patch-minor-37353ad675`                                                                                                                                                                                                                                                          | 3 files                                                       | 762, open                                                                                                     |
| `dependabot/cargo/rust-patch-minor-ddf63b04fa`                                                                                                                                                                                                                                                                      | 3 files                                                       | 763, open                                                                                                     |
| `fix/cli-chat-project-2026-12-26`, `fix/web-messages-and-files-2026-12-26`                                                                                                                                                                                                                                          | one join with `main` each; their work is on `main` inside 746 | 744 and 748, still open; to be closed without merging, which is the owner's call                              |
| `feat/model-catalog-1222`, `chore/remove-public-pictures`, `work/chrome-extension-qa-2026-12-25`, `work/vscode-qa-2026-12-25`, `work/web-redis-read-test-race-2026-12-25`, `fix/cli-account-copy-2026-12-26`, `fix/local-model-address-2026-12-26`, `fix/focused-ramanujan-3xympy`, `claude/exciting-cannon-a6do2p` | nothing ahead of `main`                                       | Merged as 736, 735, 739, 740, 738, 741, 745, 746, and 752 with 759; safe to delete, which is the owner's call |

**Migration numbers clash.** `main` has migrations through 0506: 752 took 0489 and 0490, and 746 took 0491
to 0506. 749 still adds 0489 and 0490, and 757 adds 0491. The file names differ, so Git reports no
conflict. Both have to be renumbered from 0507 on before they merge, and the second one after the first. No
other open branch adds a migration.

## Open pull requests

Everything in this section is Implemented on branch, and none of it is on `main`. What was checked is
what the pull request itself says.

### 747: a long task in VS Code finishes

| Area      | Change                                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Behaviour | A turn can take 200 steps instead of 25, and says so when it runs out. VS Code shows the agent's to-do list and offers Continue. `/workflow` works in VS Code                              |
| Hooks     | A Stop hook runs each time the agent finishes and can send it back to work, a bounded number of times; SessionEnd is the hook for quitting; SubagentStop runs when a subagent has finished |
| Privacy   | What hooks, teammates and plan notes tell the agent no longer shows as the person's own words in exports, search, memory or the account                                                    |
| Order     | Built on 744, which is on `main`. Also in 760                                                                                                                                              |

### 754 and 756: accounts, settings and chat history on the web

Built on 748, which is on `main`. 754 keeps a sign-in, limits, projects and settings right on a slow or
broken line. 756 gives one function on the server the say over a message's place in a chat, mends chats an
older delete cut short, and keeps a Deep Research run through a reload. No migration and no new setting in
either. 754 is also in 760, and 756 is not.

### 757: a council of models

Several models work on one request: a plan, independent answers, an anonymous review, a revision, one
decision and checks. It adds a migration, a decision record and a specification on that branch
(the record of 2026-12-26 on the council, and the specification named council). Its description says little
about what was checked.

### 753 and 755: log identifiers, and corrected test steps

753 keeps trace ids made of digits readable in the logs and mends a test that failed by chance. 755
corrects the web test steps in `docs/qa` after their first real runs.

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

### 760: the finished pieces in one pull request

It joins 747, 751, 753, 754 and 755 with `main`, so that they need one set of checks, and adds an order in
which heavy local jobs get their places. Its description also names 744 and 748, which are on `main`
already. No migration and no new setting. Merge it or the five, not both.

### 758: one look for every signed-in screen

The new look on the signed-in pages of the website, and AGI Code in the whole Desktop window. In VS Code
each chat runs in the mode it shows. A decision record on that branch says why and how to go back
(2026-12-26, one look and code in desktop). Not checked: a real Mac, and the VS Code changes in a real
editor window. No migration.

### 761: Desktop settings that tell the truth

The settings pages for MCP servers, storage and running agents say what the app did and what it could not do.
Tested, not driven in the built app.

### 762 and 763: dependency updates

They replace 734 and 733, which closed the same day.

- 762 moves the CodeQL action from 4.39.6 to 4.39.7. The newer version fixes a published advisory on
  tokens given to the action (GHSA-r4rr-x8p7-qv2x), so it is worth merging first. It also moves the Google
  sign-in and the GitHub release actions of the release workflows.
- 763 moves `tar`, `tracing`, `tracing-subscriber`, `tracing-appender`, `xcap` and `zip`.

The checks of both were still waiting when this was read.

## Merged since production was last deployed

None of this is in production. Each row is Implemented on main.

| Pull request | What changed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Not on yet because                                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 735          | Outdated screenshots removed; Git history rewritten                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |                                                                                                                                                                                    |
| 736          | Newest models in four families; a closed model is served by its creator first and an open one through a gateway; the thinking level reaches every route                                                                                                                                                                                                                                                                                                                                                                  | Deployment. The models are to be tested after it (D-2026-12-23-02)                                                                                                                 |
| 737          | Basic plan removed; credits without a plan; no separate choice of a task; public website rebuilt; AGI Code window in Desktop; one owner for the addresses the CLI follows; three more own-key providers; hosting on our own machine; test steps for every screen                                                                                                                                                                                                                                                         | Migrations 0487 and 0488 before the code; credits without a plan switched off; the AGI Code window switched off and not packaged; the Mac not set up                               |
| 738          | One test made reliable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                    |
| 739          | Chrome asks in the panel before attaching a private or sensitive page, and respects a block at once                                                                                                                                                                                                                                                                                                                                                                                                                      | Store release                                                                                                                                                                      |
| 740          | VS Code keeps chat names and rewinds; the CLI keeps cut turns cut on the device; limits said in plain words                                                                                                                                                                                                                                                                                                                                                                                                              | A CLI release first (`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`)                                                                                               |
| 742          | Login starts with Log In and Sign Up and asks for the address on a second step; new start screen in the Chrome panel; fonts and base colours moved to the shared token package                                                                                                                                                                                                                                                                                                                                           | Deployment and store release                                                                                                                                                       |
| 741          | A rewind, a revert or an edit of an earlier message in a Cloud coding chat also deletes the messages it takes back from the account, and goes on after a restart                                                                                                                                                                                                                                                                                                                                                         | A CLI release first, then the oldest CLI version the apps accept raised to it                                                                                                      |
| 745          | A site that runs on this machine and is not in production may use a model on this machine, so the written web tests can reach the test model                                                                                                                                                                                                                                                                                                                                                                             | It is for local runs only                                                                                                                                                          |
| 743          | VS Code shows the change itself in its question, marks what a reply wrote with Keep and Undo, and can undo the newest reply's changes as a whole; new help pages and pictures of it                                                                                                                                                                                                                                                                                                                                      | A store release, after a CLI release                                                                                                                                               |
| 752          | A report from any app is kept until it is stored and shows where it stands; the support assistant claims only what a record proves; an improvement engine groups reports into problems and can have fixes written, run from `/admin/improvement`                                                                                                                                                                                                                                                                         | Migrations 0489 and 0490 before the code; the engine is switched off (`docs/runbooks/product-improvement.md`)                                                                      |
| 746          | The product keeps working when something fails: Stripe events that never arrived are replayed each day, Auto on Free has a second family of models, and the people who run it hear by email about an empty provider account or a security alert. A cloud Code session keeps its files for a day without use, Continue keeps the first part of an answer, file search stays inside the chat's project, and a log-out on the phone holds without a connection. Its description counts about 290 defects in its second part | Migrations 0491 to 0506 before the code. A production build for Vercel stops while the policies name our own machine as the home (`apps/web/scripts/check-hosting-disclosure.mjs`) |
| 744, in 746  | A coding chat keeps the account it was begun in and its project, or says why not; VS Code gives the CLI the project's instructions                                                                                                                                                                                                                                                                                                                                                                                       | A CLI release first, then VS Code                                                                                                                                                  |
| 748, in 746  | Taking a file off the message box no longer removes the person's own file: only a copy that a draft stored and nothing else uses is discarded. Two tabs keep the same thread after an edit, a new answer or a delete                                                                                                                                                                                                                                                                                                     | Deployment                                                                                                                                                                         |
| 750          | One checked set of documents for the company and the product                                                                                                                                                                                                                                                                                                                                                                                                                                                             |                                                                                                                                                                                    |
| 759          | The code scan may read two files it was refused, and the feedback tests run beside a release id                                                                                                                                                                                                                                                                                                                                                                                                                          |                                                                                                                                                                                    |

Effects on the documents, by kind:

- **Architecture:** a second home for the whole product (`infrastructure/self-host/`), a local store for
  durable runs, a scheduler in place of the hosted cron, one more desktop window with its own code
  base, shared fonts and tokens.
- **Contracts and data:** twenty migrations (0487 to 0506), new credit functions, one new daily job, new
  protocol types for questions, approvals and the project of a chat in the CLI.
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

The documents for 741, 743, 745, 746 (with 744 and 748) and 752 were brought up to date after those
merges. Three test plans are left to the session that owns `docs/qa` (`docs/work/local-testing.md`):
since 741, `docs/qa/vscode/commands-sessions-and-context.md`, `docs/qa/code/local-code-in-desktop-panes.md`
and `docs/qa/cli/install-sign-in-and-chat.md` have to say that in a Cloud chat the messages also leave the
account.

| When                                    | Open again                                                                                                                                                                                                                       | Why                                                                                                                                                                                  |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 747 or 760 merges                       | `docs/architecture/agent-runtime.md`, `docs/architecture/extensions.md` (the row about Stop hooks), `docs/architecture/agi-code.md`, `knowledge-base/30-surfaces/cli.md`, `knowledge-base/30-surfaces/vscode.md`                 | The step limit, what happens when it is reached, the hooks, and `/workflow` in VS Code                                                                                               |
| 754, 756 or 760 merges                  | `docs/architecture/chat-turn-pipeline.md` (Where a message stands in its chat), `knowledge-base/40-systems/chat-turn-pipeline.md`                                                                                                | How a message gets its place in a chat                                                                                                                                               |
| 758 merges                              | `docs/architecture/desktop.md`, `docs/architecture/agi-code.md`, `docs/decisions/README.md`, `knowledge-base/30-surfaces/vscode.md`                                                                                              | AGI Code in the whole window, the new look, and the mode a VS Code chat runs in                                                                                                      |
| 757 merges                              | `docs/architecture/model-selection.md`, `docs/architecture/cost-accounting.md`, `docs/architecture/background-work-and-events.md`, `docs/decisions/README.md`                                                                    | A request that several models answer, and what it costs                                                                                                                              |
| 749 merges                              | `docs/runbooks/support-operations.md`, `docs/runbooks/admin-surfaces.md`, `docs/architecture/administration.md`, `docs/company/roles/` (support), `docs/specs/support-ecosystem/README.md`, `docs/specs/ceo-dashboard/README.md` | One desk, the Support role and how a report becomes a case                                                                                                                           |
| 749 or 757 merges                       | `git grep -n 0506 -- docs knowledge-base`: every line that calls it the newest migration                                                                                                                                         | Later numbers follow it                                                                                                                                                              |
| 751 or 760 merges                       | `docs/architecture/provider-routing.md`, `docs/architecture/memory-and-context.md`, `docs/architecture/chat-turn-pipeline.md`                                                                                                    | Where the app's own notes stand in a request after a tool result                                                                                                                     |
| Any of 747, 749, 757, 758 or 760 merges | `knowledge-base/index.json`, `knowledge-base/20-features/`, `knowledge-base/90-meta/`, `knowledge-base/README.md` and the generated help corpus                                                                                  | Every branch rebuilds them. Do not merge them by hand: take either side and run the build of `knowledge-base/90-meta/maintenance-guide.md` and the two generators of the web content |
| The next production deploy              | `docs/architecture/release-architecture.md`, `docs/runbooks/public-launch.md`, `docs/architecture/infrastructure.md`                                                                                                             | State of production, migrations, plans on sale                                                                                                                                       |
| The move to the Mac Studio              | `docs/architecture/infrastructure.md` and every runbook with a "Where production runs today" line                                                                                                                                | The planned home becomes the current one                                                                                                                                             |
| The repository becomes private          | `docs/company/decisions-and-approvals.md`, `docs/architecture/release-architecture.md`, `SECURITY.md`                                                                                                                            | Merge rules, deployment approval and the report channel change                                                                                                                       |
| AGI Code is packaged                    | `docs/architecture/agi-code.md`, `docs/architecture/trust-boundaries.md`                                                                                                                                                         | "Your plan" moves from Planned to what was built                                                                                                                                     |

## Unknown or in conflict

- The launch target, the move to the Mac and the return of the database are all recorded for
  2027-01-01. No document says which comes first.
- Whether durable cloud code turns and chat files above the normal size are switched on in production
  cannot be read from the repository.
- 555 of the 558 commit ids cited in Markdown outside `docs/research/` did not resolve when they were
  counted. Repairing them by commit subject, or dropping them, is not decided.
- The AGI Code project has no home on GitHub (`docs/MAC_STUDIO_SETUP.md`), so its code could not be
  read here.
