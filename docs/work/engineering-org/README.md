# Engineering organization: Free launch operation

Status: Current
Owner: Team Lead session (Claude Code), reporting to the founder
Last updated: 2026-12-04

The live dashboard for the founder's 2026-12-04 charter: run the repository as an engineering
organization, through a native Claude Code Agent Team working in small waves, until the Free
Product is public on all six surfaces. This file holds coordination state only. Defects go to
`audit/registers/known-flaws.md`, open product work to `audit/`, decisions to `docs/decisions/`,
verification results to `audit/ledger/verification-records.jsonl` (AGENTS.md §11). Delete this
folder when the operation ends, after moving anything still true to those owners.

## Current state

| Field          | Value                                                                                                           |
| -------------- | --------------------------------------------------------------------------------------------------------------- |
| Phase          | 4: foundation remediation (Phases 0-2 done; W1 report `wave-01-discovery.md`)                                   |
| Wave           | W2 remediation: code written, lead review in progress, nothing committed except these records                   |
| Code base      | `origin/main` at `e41c8a720b` (production serves it); work branch `fix/free-launch-wave2`                       |
| Worktrees      | `~/.cache/agi-audit/worktrees/eng-org-w1` (W2 edits), `~/.cache/agi-audit/worktrees/w2-qa-web` (clean QA build) |
| Launch status  | Web deployed; no surface production-verified for a Free user (W1 readiness table)                               |
| Execution mode | Founder requires a native Agent Team; the team tools load only in a session started after the setting           |
| Next           | Restart the lead session, create the team, run W3 (below)                                                       |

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
  a team. One review workflow (W2-T5a) was started while the founder had allowed workflows; it is
  verification of finished W2 work, not an assignment.

## Phase 0 findings (2026-12-04)

- **Agent Teams.** Off at session start: no team tools, no team parameters on the Agent tool. The
  setting is `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` (code.claude.com/docs/en/agent-teams);
  in-process teammates are not restored by `/resume`, so this file, not the team's mailbox, is the
  record.
- **Models, from runtime transcripts.** Every W1 and W2 worker's turns carry the Opus 5.5 model
  ID. The `advisor` tool is backed by Fable 5.2 (runtime attachment); `Agent` with `model: fable`
  is the route for an independent Fable review.
- **The main checkout is stale.** `~/Desktop/agiworkforce` is at `76ea3df1b9` (2026-11-30),
  1,288 commits behind `origin/main`; the operation works in its own worktrees.
- **In-flight work owned elsewhere.** `fix/release-1204-followups` (iOS submission, PR #644) is
  driven by another live session; `codex/android-play-v14` holds one Android commit. The operation
  does not touch either. PR #644 also edits `docs/decisions/README.md`,
  `scripts/config/migration-dependency-allowlist.json` and `production-migrations-applied.json`.
- **Machine.** 16 GB RAM. Heavy jobs go one at a time through `scripts/dev/heavy-job.sh`.
- **Existing process.** The repository already has the core SDLC owners the charter asks for
  (AGENTS.md, `docs/` tiers, `audit/` trackers, evidence ledger, guard chain). The operation
  extends them rather than creating parallel documents.

## Wave 2 status (task by task)

| Task   | Owner  | Objective                                                                          | Files (uncommitted in `eng-org-w1`)                                                                                                                                                                                                                | State                                                                                                                            |
| ------ | ------ | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| W2-T1  | W2-SEC | Close `CLI-SHELL-OPTION-SKIPS-NEVER-RUN-01` fail-closed                            | `apps/cli/src/safety/{program,command_shape,mod}.rs`, `crates/agiworkforce-sandbox-policy/src/{lib,launch_files}.rs`, new `crates/agiworkforce-sandbox-policy/src/shell_command_line.rs`                                                           | Code and tests written; final clippy running; needs independent review (Fable bypass hunt) before commit                         |
| W2-T2  | W2-SRE | Rollback drill, live eval and env-drift never report success unmeasured            | `.github/workflows/{db-restore-drill,env-drift,evals}.yml`, `scripts/require-ci-secrets{,.test}.mjs` (new), `scripts/run-live-evals{,.test}.mjs`, `docs/development/ci-and-deploys.md`; lead: `.github/rulesets/environments.json`, `package.json` | Done by worker (15 guards, 164 tests pass); under W2-T5a review                                                                  |
| W2-T3  | W2-PM  | Free copy and product docs follow the 2026-12-01/02 decisions                      | mobile `plans/index.tsx`, `plans/usageResetLine.ts` (new), `cloud-usage/index.tsx` and two tests; web `plan-card-copy.ts` and its claim test; 12 `pricing.json`; `docs/product/{definition,commercial}.md`; `docs/work/app-store-listing.md`       | Done by worker (web 413 and mobile 146 tests pass, both type checks clean); under W2-T5a review; translations not native-checked |
| W2-T4  | W2-QA  | First Free-plan evidence for the web journey on a local build of `e41c8a720b`      | evidence ledger lines in `w2-qa-web`; artifacts in the private archive                                                                                                                                                                             | Running (fourth journey pass)                                                                                                    |
| W2-T5a | Lead   | Adversarial review of W2-T2, W2-T3 and the lead's record edits                     | none (read-only)                                                                                                                                                                                                                                   | Running                                                                                                                          |
| W2-T5  | Lead   | Accept or return each task, register defects, commit per task, write the W2 report | `audit/registers/known-flaws.md` (two rows updated, two added), blockers 14 and 35, `audit/decisions/founder-actions.md`                                                                                                                           | In progress                                                                                                                      |

Raw worker reports are in the private archive
(`~/agiworkforce-archive/2026-12-04-engineering-org/wave-02/`); they may describe unfixed
security detail, so only reviewed summaries land here.

## Next: W3 as a native Agent Team

First actions of the next lead session: confirm the team tools are loaded, create one team, and
create the W3 tasks in its shared task list. Standing roles (Opus, model verified from each
teammate's transcript):

| Teammate  | Role                                 | W3 ownership                                                                                                                   |
| --------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| architect | Principal Software Architect         | Widen the migration dependency guard (after PR #644 merges); architecture pages for database, auth, memory, chat-turn pipeline |
| pm        | Product Manager                      | Decision records: Free projects (5), Chrome on Free, Cloud on CLI and VS Code for Free, Free vs CAP-079; surface status labels |
| qa        | QA Engineer                          | Accept or redo W2-T4; Free journey on Chrome, VS Code and CLI; re-verify W2-T1 and W2-T3 in running apps                       |
| secinfra  | Security and Infrastructure Engineer | Review and land W2-T1 and W2-T2; prove the alert path once the founder's monitoring accounts exist; database launch posture    |

Teammates message each other directly on overlaps (pm and architect on contracts, qa to the owner
of any defect it finds, secinfra with architect on migrations). The lead reviews every report and
the evidence behind it before a task is accepted.

## Founder decisions open

1. Production database plan: Neon Free suspends on quota (it did 2026-11-24 to 12-01); Launch
   plan about $31 a month at recorded usage. Recommended: upgrade.
2. Monitoring: Sentry Developer and Better Stack free tiers ($0). Recommended: both; the founder
   creates the accounts.
3. GitHub settings: secret scanning, push protection, and a `main` rule requiring a pull request
   with `CI complete` (admin bypass kept). Recommended: all three.
4. CI credentials from W2-T2: a `production-web-readonly` environment with a read-only Vercel
   token, and a funded `ANTHROPIC_API_KEY` repository secret (steps in
   `docs/development/ci-and-deploys.md`, "Scheduled checks that need credentials").

## Decision log (operation)

| Date       | Decision                                               | Why                                                                                                                                                                      |
| ---------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-04 | W1 and W2 run as Opus sub-agents                       | Teams was off at session start                                                                                                                                           |
| 2026-12-04 | Opus is the primary worker model                       | Founder charter, overriding the `sonnet` sub-agent default for this operation                                                                                            |
| 2026-12-04 | Work from fresh worktrees on `origin/main`             | The main checkout is 1,288 commits stale; another session owns in-flight release branches                                                                                |
| 2026-12-04 | W1-PM's "Free is not live" finding superseded          | Production `/api/version` shows `e41c8a720b` with migration 462 applied 2026-12-03                                                                                       |
| 2026-12-04 | EEA question not put to the founder                    | Already decided: EEA open at launch, Article 27 representative bought at the first EU customer that needs one (founder-actions TC06; 2026-09-04 data-residency decision) |
| 2026-12-04 | Agent Teams turned on in `.claude/settings.local.json` | Founder's instruction; the tools load only in a new session, so W3 starts after a restart                                                                                |

## Continuity

A new Team Lead resumes from this file: read Current state, the Wave 2 status table, the W1 report
and the private W2 reports, check `git -C ~/.cache/agi-audit/worktrees/eng-org-w1 status`, then
create the team and the W3 tasks. Session mailboxes and team config are not kept.
