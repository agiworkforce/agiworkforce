# Engineering organization: Free launch operation

Status: Current
Owner: Team Lead session (Claude Code), reporting to the founder
Last updated: 2026-12-12
Checked 2026-12-12 against `origin/main` at `241fadb64b`.

The live dashboard for the founder's 2026-12-04 charter: run the repository as an engineering
organization, through a native Claude Code Agent Team working in small waves, until the Free
Product is public on all six surfaces. This file holds coordination state only. Defects go to
`audit/registers/known-flaws.md`, open product work to `audit/`, decisions to `docs/decisions/`,
verification results to `audit/ledger/verification-records.jsonl` (AGENTS.md §11). Delete this
folder when the operation ends, after moving anything still true to those owners.

## Status on 2026-12-12

Checked against `origin/main` at `241fadb64b` (2026-12-11). The tables below are the 2026-12-05
record and are kept as history; where they disagree with this section, this section wins.

Closed on `main`:

- Pull requests #652 to #661 are merged (#658 launch combined 2026-12-05, #659 CLI 0.0.11 readiness
  2026-12-05, #660 per-plan context window 2026-12-06, #661 visual QA of the extensions). #644 (iOS
  release follow-ups) merged 2026-12-11. W12 shipped as #660 and #653 is merged (2026-12-05).
- Migration 0464 (context window) is recorded; production records applied through 486 on
  2026-12-21 (`scripts/config/production-migrations-applied.json`, `appliedThrough`).
- `CLI-SHELL-OPTION-SKIPS-NEVER-RUN-01` and `CLI-COMMENT-APOSTROPHE-HIDES-COMMAND-01` are no longer
  rows in `audit/registers/known-flaws.md`; the CLI safety work continued in #664, #665, #671
  and #672.
- Decision records E33 to E49 are in `docs/decisions/2026-12-04-engineering-decisions.md`.

Open, and where it lives now:

- CLI 0.0.11: the code is on `main` (`apps/cli/Cargo.toml` is 0.0.11) but the only GitHub release is
  `v-cli-0.0.1`; the tag awaits the founder's confirmation.
- Free shared-stop abuse: `BILLING-FREE-SHARED-STOP-MULTI-ACCOUNT-01`.
- Local environment carrying production storage credentials: `DEV-LOCAL-ENV-PRODUCTION-STORAGE-01`.
- Founder decisions 1 to 3 below (token rotation, Sentry and PostHog accounts, CI credentials): not
  re-checked on 2026-12-12; their state is in `audit/decisions/founder-actions.md`.
- Screenshot QA of the other five surfaces: not re-checked; open work lives in `audit/`.
- Production version and migration status after 2026-12-09 were not read today.

The "Current state" table below describes 2026-12-05 and is superseded by the list above.

## Current state (2026-12-05, superseded)

| Field          | Value                                                                                                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase          | 4: foundation remediation (Phases 0-2 done; W1 report `wave-01-discovery.md`)                                                                                                                                    |
| Wave           | W9, W11, W13, W14 and the 2026-12-05 documentation program in #658 (green, in the merge queue); W12 (context window) committed, pull request next                                                                |
| Code base      | `origin/main` has W7 and W8 (#655) and the merge-queue trigger with the E2B runner (#656); production serves `62483efb1b` with migrations applied through 0463 (read-only status 2026-12-05: 0 pending, 0 drift) |
| Worktrees      | `~/.cache/agi-audit/worktrees/eng-org-w9`, `-w11` (merged into the combined branch), `-w12`, `-w13`, `-w14` (combined branch), `-w15`                                                                            |
| Launch status  | Web deployed; no surface production-verified for a Free user (W1 readiness table)                                                                                                                                |
| Execution mode | Small waves through the `Workflow` tool (founder charter of 2026-12-04: no Agent Teams; no tool named "Small Workflows" is installed)                                                                            |
| Next           | Land #658 and close #653; land W12 and, with the founder's approval, deploy with migration 0464; CLI 0.0.11 tag with the founder's confirmation; screenshot QA of the other five surfaces                        |

## Delivery time (2026-12-05)

The founder asked why the work was slow. Measured causes, largest first:

| Cause                                                                                                             | Cost                                                                                          | Change                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `main` requires each pull request to pass CI while up to date, so stacked pull requests merge one after another   | about 1 hour of CI per pull request after each merge (#652, #653 and #654 took about 3 hours) | Merge queue on since 2026-12-05: #656 added the `merge_group` trigger, then the `main-protection` ruleset gained the queue rule |
| Every push runs the full pre-push hook (235 guards, lint, typecheck) on the 16 GB laptop, one heavy job at a time | about 40 minutes per push, queued behind the waves' builds                                    | Founder approved moving heavy builds and suites to capped E2B sandboxes (2026-12-05)                                            |
| Three pushes failed at the end of the hook on stale generated files                                               | about 2 hours lost                                                                            | Regenerate before pushing (`docs/development/troubleshooting.md`, validation traps)                                             |
| Each wave is build, independent review and fix                                                                    | 2 to 2.5 hours per wave                                                                       | Kept: the review found real defects in every wave; later waves go out as one pull request each                                  |

## Founder instructions that govern the operation

- 2026-12-04 charter (pasted twice): native Claude Code Agent Teams as the engineering
  organization; teammates own real implementation, documentation and testing, talk to each other
  directly and report to the lead; small waves inside one standing team and one shared task list;
  Opus teammates with the model verified; Fable only for consequential independent opinions; no
  UltraCode workflows for individual assignments; ask the founder only for authority, money,
  credentials or irreversible actions.
- W1 and W2 ran as Opus sub-agents because this session started with teams off. The founder
  objected ("it was told to you to use agent team"). The setting is now on
  (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` in `.claude/settings.local.json`); W3 onward runs as
  a team when a session starts with the team tools loaded. Later on 2026-12-04 the founder said
  "instead of agent team you can start workflows if needed", so the remaining W2 reviews and fixes
  ran as Opus workflows (Fable for one independent lens each).
- 2026-12-04 roster: the founder sent three role lists (product and company roles, an 8-group
  engineering organization, and an 81-title job list). They are being merged into one roster of
  distinct agents in `.claude/agents/` (branch `chore/agent-roster`), with every requested title
  mapped to the role that holds it in `docs/company/roles/titles.md`. On 2026-12-31 the 90 agent
  files became 12; `docs/company/roles/README.md` says which agent does the work of each role.
  Management titles (CTO, VP, directors, managers) map to the Team Lead and each department's
  lead agent, because a team has one lead and teammates cannot manage teammates.

## Phase 0 findings (2026-12-04)

- **Agent Teams.** Off at session start: no team tools, no team parameters on the Agent tool. The
  setting is `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` (code.claude.com/docs/en/agent-teams);
  in-process teammates are not restored by `/resume`, so this file, not the team's mailbox, is the
  record.
- **Models, from runtime transcripts.** Every W1 and W2 worker's turns carry the Opus 5.5 model
  ID. The `advisor` tool is backed by Fable 5.2 (runtime attachment); `Agent` with `model: fable`
  is the route for an independent Fable review.
- **The main checkout was stale.** `~/Desktop/agiworkforce` was at `76ea3df1b9` (2026-11-30),
  1,288 commits behind `origin/main`; it was fast-forwarded to `e41c8a720b` on 2026-12-04 (clean,
  fast-forward only). The operation works in its own worktrees.
- **In-flight work owned elsewhere.** `fix/release-1204-followups` (iOS submission, PR #644) is
  driven by another live session; `codex/android-play-v14` holds one Android commit. The operation
  does not touch either. PR #644 also edits `docs/decisions/README.md`,
  `scripts/config/migration-dependency-allowlist.json` and `production-migrations-applied.json`.
- **Machine.** 16 GB RAM. Heavy jobs go one at a time through `scripts/dev/heavy-job.sh`.
- **Existing process.** The repository already has the core SDLC owners the charter asks for
  (AGENTS.md, `docs/` tiers, `audit/` trackers, evidence ledger, guard chain). The operation
  extends them rather than creating parallel documents.

## Wave 2 status (task by task)

| Task   | Owner  | Objective                                                                          | Files (uncommitted in `eng-org-w1`)                                                                                                                                                                                                                | State                                                                                                                                                    |
| ------ | ------ | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W2-T1  | W2-SEC | Close `CLI-SHELL-OPTION-SKIPS-NEVER-RUN-01` fail-closed                            | `apps/cli/src/safety/{program,command_shape,mod}.rs`, `crates/agiworkforce-sandbox-policy/src/{lib,launch_files}.rs`, a new shell-command module in the same crate (uncommitted)                                                                   | Accepted after five rounds and independent Fable checks; closes CLI-SHELL-OPTION-SKIPS-NEVER-RUN-01 under decision E33; branch `fix/cli-never-run-floor` |
| W2-T2  | W2-SRE | Rollback drill, live eval and env-drift never report success unmeasured            | `.github/workflows/{db-restore-drill,env-drift,evals}.yml`, `scripts/require-ci-secrets{,.test}.mjs` (new), `scripts/run-live-evals{,.test}.mjs`, `docs/development/ci-and-deploys.md`; lead: `.github/rulesets/environments.json`, `package.json` | Accepted after two fix rounds and independent checks; red until the founder creates `production-web-readonly` and adds a funded Anthropic key            |
| W2-T3  | W2-PM  | Free copy and product docs follow the 2026-12-01/02 decisions                      | mobile `plans/index.tsx`, `plans/usageResetLine.ts` (new), `cloud-usage/index.tsx` and two tests; web `plan-card-copy.ts` and its claim test; 12 `pricing.json`; `docs/product/{definition,commercial}.md`; `docs/work/app-store-listing.md`       | Accepted after two fix rounds and independent checks; translations not native-checked                                                                    |
| W2-T4  | W2-QA  | First Free-plan evidence for the web journey on a local build of `e41c8a720b`      | evidence ledger lines in `w2-qa-web`; artifacts in the private archive                                                                                                                                                                             | Done: 6 of 9 Free steps pass, 2 partial, 1 fail (three web defects registered); ledger lines need home paths removed                                     |
| W2-T5a | Lead   | Adversarial review of W2-T2, W2-T3 and the lead's record edits                     | none (read-only)                                                                                                                                                                                                                                   | Done: 21 findings confirmed, all fixed or recorded                                                                                                       |
| W2-T5  | Lead   | Accept or return each task, register defects, commit per task, write the W2 report | `audit/registers/known-flaws.md` (three rows updated, seven added, one removed), blockers 14 and 35, `audit/decisions/founder-actions.md`, AC-05 in `docs/compliance/soc2-controls.json`                                                           | In progress                                                                                                                                              |

## Incidents (2026-12-04)

- **Environment printed into a transcript (W2-T1).** A worker probing `env` options ran it with no
  command, which printed the lead shell's tokens into that worker's session transcript. Nothing was
  sent to another service. Rotation of the exposed tokens is a founder action (open). Every brief
  touching shells now forbids commands that print the environment.
- **Local test wrote to production storage (W2-T4).** The local web environment holds production
  object-storage credentials, so one local upload put a 725-byte synthetic file in the production
  private media bucket. Registered as DEV-LOCAL-ENV-PRODUCTION-STORAGE-01; the test files were deleted
  on 2026-12-04, and the cause (production credentials in the local file) stays open in that row.
- **Two OpenAI calls (W2-T4).** Free title generation called an OpenAI model twice before the worker
  blanked the OpenAI and gateway keys. It also showed that Free's default Auto route is an OpenAI
  model. The founder confirmed on 2026-12-04 that production's OpenAI account is funded.

Raw worker reports are in the private archive
(`~/agiworkforce-archive/2026-12-04-engineering-org/wave-02/`); they may describe unfixed
security detail, so only reviewed summaries land here.

## Wave 3 status (task by task)

Ran as Opus workflows (team tools are not loaded in this session; the founder allowed workflows
on 2026-12-04). Each task had an independent review, Fable for the privacy and security ones, and
one local runtime check covered the web changes.

| Task  | Objective                                                                                 | State                                                                                                                                  |
| ----- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| W3-T1 | Close CLI-COMMENT-APOSTROPHE-HIDES-COMMAND-01 (default-mode approval)                     | Fixed after review found a carriage-return and Unicode-whitespace variant; CLI suite and clippy pass                                   |
| W3-T2 | Free composer: reset time at the limit, Enter after enabling search, Deep Research reason | Fixed; seen working on a local build (evidence S10.28, S34.07, S78.07); the Continue path finished in a follow-up                      |
| W3-T3 | Local runs can never write to production storage                                          | Source fixed and tested; production verified to receive its runtime region from Vercel; runtime acceptance open (row kept open)        |
| W3-T4 | Consent-first PostHog on the web (decision E36)                                           | Built and tested; nothing loads before consent; stays off until the cookie notice is re-dated at a founder-ordered deploy              |
| W3-T5 | Second route for the Free open-weight model                                               | Reverted: no funded second route exists, and removing the model from Free would contradict D-2026-12-01-04; the routing row is updated |

## Wave 4 status (task by task)

| Task  | Objective                                                                                    | State                                                                                                                                                                    |
| ----- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| W4-T1 | One deployment resolver so a local build never reaches production data                       | Done after Fable review: `packages/platform/utils/src/deploymentEnvironment.ts` is the one owner; full web suite passes (52,669 tests); two narrow cases stay registered |
| W4-T2 | First Free-plan evidence for the Chrome extension and the CLI (local builds)                 | Recorded; three steps honestly graded partial after review; three new CLI rows and two updated                                                                           |
| W4-T3 | Architecture pages: database, auth and authorization, memory and context, chat-turn pipeline | Written from the code, reviewed and corrected; `ARCHITECTURE.md` and the repo map fixed                                                                                  |
| W4-T4 | Free shared-stop abuse brief (private, with economics)                                       | Done after Fable review: two Free accounts can empty the stop today while it sits at its floor; six billing rows registered; engineering fix is W5                       |

## Wave 5 status (task by task)

| Task  | Objective                                                           | State                                                                                                                                                                                                                                                           |
| ----- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W5-T1 | Harden the shared Free stop from the W4 brief (option H and alerts) | Done after Fable review and a fix round: migration 0463 caps one hold at a share of the stop, a trip alerts on every incident channel, and an account over a set share of the stop is named; 30 live database cases and 1,527 caller tests pass; 0463 unapplied |

One release precondition follows: 0463 must be applied before the build that carries this code
serves (`audit/decisions/founder-actions.md`). The production deploy workflow already refuses a
pending migration. BILLING-FREE-SHARED-STOP-MULTI-ACCOUNT-01 stays open: the cap raises the cost of
holding the stop shut, but two accounts spending their own windows still close a floor-sized day.

## Wave 6 status (task by task)

| Task  | Objective                                                                                         | State                                                                                                                                                                                                                       |
| ----- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W6-T1 | CLI Free plan: paywall for the plan refusal, plan check before a managed send, local model choice | Done after Fable review: a Free managed send is refused before any request leaves (end-to-end test with a request counter); `--provider ollama` picks the first installed chat model; tested, not yet seen in a built `agi` |
| W6-T2 | A saved allow rule no longer forces a prompt for the whole line                                   | Done; floors, Forbidden and explicit prompt rules unchanged (reviewed)                                                                                                                                                      |
| W6-T3 | `check:migration-dependencies` tracks functions from unapplied migrations                         | Done: 51 pending functions, 89 allowlisted references, qualified or not                                                                                                                                                     |

## Waves 7 and 8 (merged in #655)

| Workflow | Surface or area          | Objective                                                                                                                                               |
| -------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W7       | Desktop, VS Code, mobile | Desktop release candidate and Free journey; VS Code Free journey; mobile launch status (read-only)                                                      |
| W8       | Chrome, operations       | Chrome release through the pipeline; feedback and bug reports; monitoring readiness; known limitations and the launch checklist; security launch review |

## Waves 9 to 15

| Wave | Objective                                                                                                                             | State                                                                                                                                            |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| W9   | AGI product names from the registry on every surface; CLI local-provider fix and version header; desktop verify return link           | Committed; in `fix/launch-combined` with #653's CLI work                                                                                         |
| W10  | Merge-queue trigger, ruleset and capped E2B runner                                                                                    | Merged (#656); queue rule applied 2026-12-05                                                                                                     |
| W11  | Company foundation: docs index, contradiction register, compliance matrix, enterprise readiness, SEO, marketing, model selection      | Committed; in `fix/launch-combined`                                                                                                              |
| W12  | Per-plan context window with a "This chat is full." card (New chat with summary, or Upgrade); E38, migration 0464                     | Built, reviewed twice for security, runtime-rechecked (W12B to W12D: 7 of 8 steps seen working, Premium recall partial); pull request after #658 |
| W13  | Screenshot QA of every web screen and state, with fixes                                                                               | Two fix rounds, review and fixes committed; in `fix/launch-combined`; other five surfaces still to shoot                                         |
| W14  | Findings recovered from earlier audits: managed-compute fail-closed, bug-report email, UI-gap baseline, economics files moved private | Committed; in `fix/launch-combined`                                                                                                              |
| W15  | Stop committing the whole-repo agent-context graph (E39); record production migrations through 0463                                   | Merged (#657) through the merge queue                                                                                                            |

## Founder decisions open

1. Rotate the tokens printed in the W2-T1 incident: GitHub, Cloudflare, the Apple app password
   and the desktop update signing key. The session's encryption keys and cron secret do not match
   production (hash comparison, 2026-12-04), so production encryption is not exposed.
2. Create the free Sentry, Better Stack and PostHog accounts (approved 2026-12-04) and hand back
   the Sentry DSN and the PostHog project key; the lead wires them in, and they take effect on the
   next deploy the founder orders.
3. CI credentials from W2-T2: the `production-web-readonly` environment with a read-only Vercel
   token (`audit/decisions/founder-actions.md`, "[CI] Reviewer-free read-only production
   environment for the drift check and rollback drill"), and a funded `ANTHROPIC_API_KEY`
   repository secret (the funded-key entry in the same file).
4. The production database stays on Neon Free (founder, 2026-12-04). It suspended 2026-11-24 to
   12-01; W3 gives the reliability owner the job of keeping production inside the Free allowance
   and alerting before it runs out. Launch readiness keeps this as an accepted risk.

Settled on 2026-12-04: secret scanning and push protection are on, and ruleset `main-protection`
requires a pull request with a green, up-to-date `CI complete` (founder action F13 done); the stray
production storage objects were deleted; production's OpenAI account is funded. The lead decided
under the follow-the-leaders rule that Free keeps 5 projects and Chrome cloud chat stays on Free;
the decision record lands in `docs/decisions/` after PR #644 merges.

## Decision log (operation)

| Date       | Decision                                                                                                                                     | Why                                                                                                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-04 | W1 and W2 run as Opus sub-agents                                                                                                             | Teams was off at session start                                                                                                                                           |
| 2026-12-04 | Opus is the primary worker model                                                                                                             | Founder charter, overriding the `sonnet` sub-agent default for this operation                                                                                            |
| 2026-12-04 | Work from fresh worktrees on `origin/main`                                                                                                   | The main checkout is 1,288 commits stale; another session owns in-flight release branches                                                                                |
| 2026-12-04 | W1-PM's "Free is not live" finding superseded                                                                                                | Production `/api/version` shows `e41c8a720b` with migration 462 applied 2026-12-03                                                                                       |
| 2026-12-04 | EEA question not put to the founder                                                                                                          | Already decided: EEA open at launch, Article 27 representative bought at the first EU customer that needs one (founder-actions TC06; 2026-09-04 data-residency decision) |
| 2026-12-04 | Agent Teams turned on in `.claude/settings.local.json`                                                                                       | Founder's instruction; the tools load only in a new session, so W3 starts after a restart                                                                                |
| 2026-12-04 | Waves 3 and 4 run as Opus workflows with Fable reviews                                                                                       | The team tools never loaded in this session; the founder allowed workflows the same day                                                                                  |
| 2026-12-04 | The Free stop floor stays at its decided value until the founder answers                                                                     | Raising it amends D-2026-12-02-08 and raises worst-case spend; the founder's question timed out, so engineering fixes the root cause first                               |
| 2026-12-04 | Deploy main once #652 merges green, applying 0463; next CLI release is 0.0.11; Free evidence on local builds only; all six surfaces in scope | Founder answers to the launch questions (the CLI version was his choice over 0.0.2)                                                                                      |
| 2026-12-05 | GitHub merge queue and capped E2B offload for heavy jobs                                                                                     | Founder answers to the delivery-time question                                                                                                                            |
| 2026-12-05 | Merge-queue rule applied to `main-protection` after #656 merged                                                                              | Founder approved the queue; the rule body kept every live rule unchanged                                                                                                 |
| 2026-12-05 | Whole-repo agent-context graph rendered on demand, not committed (E39)                                                                       | Every update-branch and queue group made it stale and turned CI red                                                                                                      |
| 2026-12-05 | W9, W11, W13 and W14 ship as one launch pull request                                                                                         | Saves a 40-minute pre-push run and a CI cycle per wave                                                                                                                   |
| 2026-12-05 | Documentation runs as parallel workflows, never behind pushes                                                                                | Founder asked why the work was slow; six groups (33 lanes) wrote or reviewed every partial row of `docs/README.md`                                                       |
| 2026-12-05 | Context window: Premium recall gap filed, feature not held                                                                                   | 7 of 8 runtime steps pass; the gap traces to turn guidance placed after the question, shared by every chat turn                                                          |
| 2026-12-04 | Idle worktrees removed; uncommitted changes saved as patches in the private archive                                                          | Founder asked to clear the cache worktrees and free disk (31 GB to 96 GB free)                                                                                           |

## Decision records

- `docs/decisions/2026-12-04-engineering-decisions.md`: E33 (CLI never-run floor is best-effort
  behind the default sandbox), E34 (Free keeps 5 projects), E35 (Chrome cloud chat stays on Free),
  E36 (consent-first PostHog analytics), E37 (scheduled checks fail when unmeasured), E39
  (whole-repo agent-context indexes rendered on demand).

## Continuity

A new Team Lead resumes from this file: read Current state and the latest wave table, the W1
report and the private wave reports in `~/agiworkforce-archive/2026-12-04-engineering-org/`, then
check `git status` in the worktrees named above. Session mailboxes and team config are not kept.
