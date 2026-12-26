# Wave 1: discovery report

Status: Current
Owner: Team Lead session (Claude Code)
Last updated: 2026-12-12
Checked 2026-12-12: historical report, not re-verified line by line.

The lead's reviewed synthesis of five read-only discovery reports on `origin/main` at
`e41c8a720b`. Raw member reports are kept privately because some describe unfixed security
weaknesses; every finding below was either re-checked by the lead (marked **verified**) or is
carried with its source and marked as a member's reading.

## Status on 2026-12-12

This report is a dated snapshot of `e41c8a720b` and stays as history. Since then: the CLI safety
flaw is closed and gone from `audit/registers/known-flaws.md`; Free-launch blockers 5 and 8 (merge
gating, secret scanning) were settled on 2026-12-04 (`main-protection` ruleset, scanning on);
production migrations are recorded through 469 (`scripts/config/production-migrations-applied.json`);
`v-cli-0.0.1` is still the only GitHub release. Open items live in the dashboard
(`README.md`), `audit/registers/known-flaws.md` and `audit/decisions/founder-actions.md`.

## Who did what

| Task  | Role                          | Model (runtime) | Duration | Report                 |
| ----- | ----------------------------- | --------------- | -------- | ---------------------- |
| W1-T1 | Principal Software Architect  | Opus 5.5        | 10 min   | private archive, W1-T1 |
| W1-T2 | Product Manager               | Opus 5.5        | 12 min   | private archive, W1-T2 |
| W1-T3 | Release Manager, six surfaces | Opus 5.5        | 7 min    | private archive, W1-T3 |
| W1-T4 | QA Director                   | Opus 5.5        | 12 min   | private archive, W1-T4 |
| W1-T5 | Security Engineer and SRE     | Opus 5.5        | 9 min    | private archive, W1-T5 |
| W1-T6 | Team Lead                     | Opus 5.5        | n/a      | this file              |

All members worked read-only and made no production calls. Agent Teams was off (see the
dashboard), so members did not message each other; each report carried a Handoffs section and the
lead relayed between them. No discussion between members is recorded because none took place.

## Lead verification

- **Production state (verified).** Public `/api/version` on 2026-12-04 returned commit
  `e41c8a720b`, environment `production`, migration 462 (`0462_free_plan_open_to_every_account`)
  applied 2026-12-03; `/api/health` returned 200.
- **Release workflows (verified, GitHub API).** `deploy-production.yml` and `release-desktop.yml`
  are `disabled_manually`; `release-mobile.yml` and `release-desktop-cloud.yml` have 0 runs. The
  only GitHub release is `v-cli-0.0.1` (2026-11-21).
- **Repository protection (verified).** `main` reports `protected: false`; the only ruleset is
  `release-tags`. Secret scanning and push protection are disabled on the public repository.
- **False-green checks (verified, run logs).** The `Recovery Drills` run of 2026-11-30 passed while
  logging "NOT RUN: Rollback drill. Missing repository secrets"; the weekly live eval run
  `46472849699` passed while logging "NOT RUN: Live model quality. Missing repository secret".
- **CI on main (verified).** Last 25 push runs of `ci.yml`: 6 success, 10 failure, 8 cancelled,
  1 running.
- **Free cost stop (verified).** Migration 0462 sets the shared `public_free_all_day` line and pins the ceiling with a CHECK constraint; the amounts are in
  `apps/web/db/neon/0462_free_plan_open_to_every_account.sql`.
- **Migration guard blind spot (verified).** `scripts/check-migration-dependencies.mjs` parses only
  `create table` and `add column`; `free-usage-program.ts:180,398` call functions created in 0462.
- **CLI safety flaw (verified present in the register).** `CLI-SHELL-OPTION-SKIPS-NEVER-RUN-01`,
  Critical, `apps/cli/src/safety/program.rs`, present in the published `v-cli-0.0.1`.

## Conflict resolved

W1-PM read `scripts/config/production-migrations-applied.json` (applied through 425, last deploy on
record 2026-11-21) and concluded that Free-for-everyone was not live. W1-SURF and W1-SEC cited
release commits recording 462 applied. The lead's production read settles it: production runs the
current code with 0462 applied, so Free is open to every account in production now. The record on
`main` is stale; its correction is in flight on PR #644 (owned by another session).

## Six-surface readiness (2026-12-04)

| Surface            | Level today                                                     | Live version      | Proof a Free user's core journey works  |
| ------------------ | --------------------------------------------------------------- | ----------------- | --------------------------------------- |
| Web                | Deployed (verified); hand-deployed, deploy workflow disabled    | `e41c8a720b`      | None recorded on production or for Free |
| iOS                | Submission to App Review in progress (PR #644, other session)   | 0.0.1, not listed | Simulator only, local server            |
| Android            | Rejected by Play on 2026-11-26; fix on `codex/android-play-v14` | not listed        | Emulator first-run only                 |
| Desktop (Electron) | Implemented; locally signed and notarized; never released       | none              | Login screen only                       |
| CLI                | Published on GitHub Releases, site still says "Coming soon"     | `v-cli-0.0.1`     | None recorded; carries a Critical flaw  |
| Chrome             | Published in the Chrome Web Store, uploaded by hand             | 0.0.5             | Store-identity sign-in never seen       |
| VS Code            | Published as Preview on the Marketplace, uploaded by hand       | 0.0.1             | Paid-plan runs only; Free gets no Cloud |

No surface is "production verified" for a Free user.

## Free-launch blockers

P0, launch-unsafe until closed:

1. **No evidence that the Free journey works anywhere.** None of the 72 evidence records is on the
   Free plan; the only Free pass is web memory on a local build. (T1, T2, T4)
2. **Outage detection is unproven.** No external uptime monitor; the last record (2026-09-16)
   shows no error-tracking DSN, pager webhook or email sender in production; no alert drill.
   Needs founder accounts. (T5)
3. **Production database plan.** Recorded on Neon's Free plan, projected at about 3x its compute
   allowance, and suspended 2026-11-24 to 12-01. Current plan unknown. Founder cost decision. (T3, T5)
4. **CLI never-run safety bypass in a published release.** (T3, T4, T5)

P1:

5. **Nothing gates what reaches `main` or production.** Unprotected `main`, manual deploys, CI red
   or cancelled in 18 of the last 24 completed runs. (T4, T5)
6. **Checks that report green without measuring:** rollback drill, live eval; the env-contract
   check has not completed since 2026-10-15. (T4, T5)
7. **Free cost and capacity:** one shared daily stop with no per-network cap (one actor with many
   accounts can exhaust it for everyone); one Free model with a single managed route; every
   OpenRouter route on one prepaid balance; provider funding unrecorded. (T1, T3)
8. **Secret scanning and push protection off** on a public repository; no history scan runs. (T5)
9. **Public copy and status labels contradict decisions:** mobile says Free resets "every 5 hours"
   (it is 24 hours); the Free pricing card says "Limited access"; "Team is self-serve" while
   nothing is sold before 2027-01-01; the CLI is published but labelled "Coming soon"; VS Code is
   "Available now" but depends on that CLI. (T2, T3)
10. **Live store artifacts did not pass the release pipelines** (Chrome, VS Code, iOS, Android were
    built or uploaded by hand), so the protected release gates have never been exercised. (T3)

## Records that are wrong today

- `production-migrations-applied.json` says 425; production is at 462 (fix in PR #644).
- Blocker 14 and founder actions say no CLI release exists; `v-cli-0.0.1` is published.
- Blocker 35 says there is no Chrome Web Store item; 0.0.5 is live.
- Founder actions F3-F10 say release environments are missing; all exist except `macos-release`.
- `docs/product/definition.md` contradicts the 2026-12-01 decisions on Free projects, usage windows,
  Chrome access and images (W1-T2 C1-C5).
- `docs/work/QA_LEDGER.md` "Resume here" is dated 2026-11-09; the QA stale-check tool marks 4 of
  480 verified web rows fresh at HEAD.
- `ARCHITECTURE.md` (2026-11-17) and `repo-map.json` are stale; there are no database,
  auth-and-authorization, memory-and-context or chat-turn-pipeline pages in `docs/architecture/`.
- The runbooks require a Neon backup branch before a migration; the founder's 2026-12-03
  instruction against backup branches is not recorded in the repository.

## SDLC gap assessment (Phase 2 input)

What exists and works: a tool-neutral agent contract (AGENTS.md), per-kind document homes, a
defect register, an evidence ledger with fingerprints, a large guard chain, CodeQL, dependency and
IaC scanning, protected release environments and a tag ruleset, release runbooks per surface.

What is missing or not followed:

| Area         | Gap                                                                                                                         |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Product      | No single Free Product spec; no surface-by-plan acceptance list; no dated launch scope; feature inventory split three ways  |
| Architecture | Missing database, auth, memory and chat-pipeline pages; one numbered ADR; repo map not checked against code                 |
| Engineering  | Merges not gated by required checks; deploys bypass the deploy workflow                                                     |
| Quality      | No signed-in end-to-end test in CI; no Free journey suite; two evidence stores; flake handling unrecorded; no load evidence |
| Security     | No platform threat model; secret scanning off; 306 critical/high code-scanning dismissals never sampled                     |
| Operations   | No external monitor, pager, on-call or status vendor; no RPO/RTO; rollback never exercised against Vercel                   |
| Release      | Live artifacts not traceable to pipelines; no per-surface release record (tag, digest, store version, evidence, approver)   |

## Founder decisions raised

1. The production database plan (cost).
2. Uptime monitoring, error tracking and paging accounts (cost or accounts).
3. Turning on secret scanning, push protection and required checks on `main` (repository security
   settings).
4. Whether the backup-branch rule in the runbooks is retired (record the 2026-12-03 instruction).
5. Whether managed Free stays open while the billing-ledger verification (CAP-079,
   D-2026-11-28-10) is open; production already serves Free to every account.
6. Whether the EEA is in the Free launch scope.

## Next wave

See the dashboard for Wave 2: it closes the code-side P0 and P1 items that need no founder input
and produces the first Free-plan evidence records.
