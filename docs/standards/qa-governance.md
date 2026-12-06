# QA governance

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-05

How quality is decided in this repository: what a test has to be worth, what
blocks a merge, what a regression obliges, and how a test failure finds its
owner. This is the operating rule behind the guard chain, not a restatement of
it. `docs/development/ci-and-deploys.md` is what CI runs; this is why.

The premise is `AGENTS.md` §4: a guard beats a convention. Anything here that
could be violated silently has an executable check named beside it, and
anything that has no check says so.

## 1. Quality is a property of the architecture, not a phase

A test suite is not where correctness is decided in this repository. Most of
what would otherwise be a test is a shape the code cannot get wrong: a
discriminated union that has no invalid state, a registry every consumer
enumerates, a guard that fails the build when a route joins the tree without
the decision it needs. `scripts/check-org-permissions.mjs` is the clearest
example: it resolves every organization-scoped mutating route through its own
import graph to a call that consults the permission grid, so a new route that
decides by nothing at all fails the build without anybody writing a test for it.

The practical rule that follows: **when the same mistake has been made twice,
the fix is a guard, an abstraction or a type, not a longer review checklist.**
A third occurrence means the first two fixes were prose.

## 2. QA starts before implementation

Before a feature is built, three things are decided, and they are decided in
code rather than in a plan:

1. **Its contract.** The types and the registry entry come first, because a
   contract written after the implementation describes the implementation
   rather than constraining it.
2. **Its governance.** Anything that is not generally available carries a
   `FeatureGovernance` record in
   `packages/contracts/types/src/feature-registry.ts` with its owner, exit
   criteria, kill switch, data migration, rollout ring and support commitment.
   That record is written when the feature is declared, not when it ships,
   because every field is a question somebody asks during an incident.
3. **How it will be falsified.** The assertion that would fail if the feature
   stopped working, named before the feature exists. For a universal claim
   (every, all, never) that assertion has to enumerate from the source of
   truth: the migrations, a registry, the route table or the import graph. A
   hand-written list of what to check is not a proof of a universal.

`docs/specs/<feature>/` is where that work lives while it is in flight.

## 3. What blocks a merge

CI is a fan of lanes with one gate at the end: `ci-complete` in
`.github/workflows/ci.yml` lists every lane in `needs` and fails if any of them
reports failure or cancelled (read from the workflow on 2026-12-05; not a run). There is no lane whose failure is advisory by
accident; an advisory lane is advisory because it is not in that list.

| Lane                                                                         | What it is defending                                                       |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `scope`                                                                      | Selects which lanes a change needs (`scripts/production-deploy-scope.mjs`) |
| `repo-guards`                                                                | The `scripts/check-*` chain: structure, claims, registries                 |
| `database`                                                                   | Migration numbering, dependencies and the ledger                           |
| `js-lint`, `js-typecheck`                                                    | Lint and types                                                             |
| `js-verify`                                                                  | Unit and integration tests, one package group per runner                   |
| `js-build`                                                                   | Deployable builds and release packaging                                    |
| `security`                                                                   | The security guards and scanning                                           |
| `contracts`                                                                  | Generated protocol types and the contract registry                         |
| `rust-desktop-cli`                                                           | The Rust crates and the CLI                                                |
| `desktop-e2e`, `browser-extension-e2e`, `vscode-extension-e2e`, `mobile-e2e` | Each client surface end to end                                             |
| `web-a11y`                                                                   | Accessibility on the web surface                                           |
| `web-renderer-e2e`                                                           | Web renderer fixtures                                                      |
| `clippy-all-features`, `macos-smoke`, `windows-smoke`, `native-gpui`         | Platform-specific breakage and the native desktop build                    |

## 4. What a test may not be

`scripts/check-test-integrity.mjs` enforces this, so it is a build failure
rather than a review comment. A test may not assert a tautology, may not assert
that a mock is defined, may not restate the implementation, and may not be the
only evidence for a behaviour while being a snapshot. `it.only` and a skipped
test are both caught: a suite that silently stopped running is worse than one
that was never written, because it reports green.

Coverage is a floor per project, recorded in `scripts/.coverage-floors.json`
and checked by `scripts/check-coverage-floors.mjs`. A floor may rise and never
fall, and a project with no floor is itself a failure, so a new package cannot
join the tree uncovered. The floor is a ratchet, not a target: nothing in this
repository treats a coverage percentage as evidence that a behaviour works.

## 5. Regression policy

A production bug is process feedback, and the process it feeds back into is
mechanical:

1. **Reproduce it as a failing assertion first.** The fix is not started until
   something in the repository is red for the right reason. A fix landed
   without that has no way of staying fixed.
2. **Put the assertion where the defect was possible, not where it was
   observed.** A bug found in a page whose cause was a shared helper gets its
   test on the helper, because the next consumer of that helper is the next
   occurrence.
3. **Ask whether one guard would cover the whole class.** One data-driven guard
   that enumerates from the source of truth is worth more than forty single
   assertions, and it is the only thing that catches the instance nobody has
   thought of yet.
4. **A jsdom pass is not a browser pass** for anything involving event order,
   focus or competing listeners. Those need a spec under `apps/web/e2e/`.
5. **A live sweep only measures the states the account's data produces.** Empty,
   error and loading states are invisible to it and belong at component level,
   where the state is deterministic.

## 6. Flaky tests

Playwright retries twice on CI and not at all locally
(`apps/web/playwright.config.ts`), with a trace captured on the first retry. A
retry is a diagnostic, not a pass: a spec that only passes on retry is a spec
with a race in it or in the product, and the trace is there to tell which.

There is no quarantine list and no flaky-test registry in this repository, and
no automated owner assignment. Attribution is by workflow:
`.github/workflows/ci-failure-attribution.yml` runs after CI and reports which
change a failure belongs to. Ownership after that is the author of the commit
the attribution names. Deleting or skipping a flaky test to get a merge through
is the one response this document rules out, because it converts a known
intermittent failure into an unknown permanent one.

## 7. Traceability

Three links, each of which is a file rather than a record in a tracker:

- **Feature to owner.** `FeatureGovernance.owner` is a path in this repository,
  so the owner cannot outlive the code it points at.
- **Claim to proof.** Every assertive sentence in `docs/security/security.md` is
  indexed in `docs/security/security-claims.json` to a named test or guard that
  exists, and the same holds for the indexed help-centre articles through
  `apps/web/content/support/support-claims.json`. Both guards fail when the
  document changes without the index.
- **Deployment to state.** The production deploy records the migration state it
  serves, and a rollback writes its reason and both deployment ids to the
  release audit trail.

## 8. Maturity gates

The vocabulary is `FEATURE_MATURITIES` in
`packages/contracts/types/src/model-catalog.ts`: `experimental`, `beta`,
`general_availability`, `deprecated`. The gate between them is the
`FeatureGovernance` record, not a meeting.

| Stage                  | What it must already have                                                              |
| ---------------------- | -------------------------------------------------------------------------------------- |
| `experimental`         | A governance record, a kill switch that works, and a user-visible label                |
| `beta`                 | The above, plus its exit criteria written as something checkable                       |
| `general_availability` | No governance record and no label, so every claim it makes is proved by the chain      |
| `deprecated`           | A label again, and a migration path recorded in `docs/standards/deprecation-policy.md` |

The asymmetry is deliberate. An unfinished feature has to say more about itself
than a finished one, because a finished one is defended by the guards that apply
to everything.

## 9. What this repository does not have

Said here so nobody looks for it:

- No QA sign-off step and no manual script that gates a merge. The merge gate
  is `ci-complete`. Human-style test plans do exist, but as the checklist for
  the person-style runs in section 13, not as a gate
  (`knowledge-base/70-qa/test-plans/`).
- No flaky-test quarantine, no flake dashboard and no per-test owner registry.
- No performance regression gate. Load scenarios exist in `tools/load-test`
  and the targets in `docs/runbooks/capacity-and-load-testing.md`; that
  runbook lists the concurrent-streaming figure as "to be established by a
  run", so no scale claim has a load run behind it yet.
- No staffed QA function. This is a one-person operation, which is the reason
  the checks above are executable rather than procedural.

## 10. Test pyramid per surface

Commands are the keys in `docs/agent-context/commands.json` (surfaces
section); run scoped tests through `scripts/dev/light-job.sh` and full suites
through `scripts/dev/heavy-job.sh` (AGENTS.md section 12).

| Surface        | Unit and component                                                                                                 | End to end                                                                                                                                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web            | `pnpm --filter @agiworkforce/web test` (Vitest, the same major as Desktop and `unified-chat`, newer than the root) | `... web test:e2e` (Playwright, `apps/web/e2e/`, one worker, Chromium only)                                                                                                                                                                                                      |
| Desktop        | `... desktop test` (Vitest), `cargo test -p agiworkforce-desktop --lib`                                            | `test:e2e` (WebdriverIO against the Tauri build), `test:e2e:dom` (Playwright; the `smoke`, `chat` and `v3-locks` projects run in `e2e-tests.yml`), `test:gpui:*`                                                                                                                 |
| Mobile         | `... mobile test`: node tests, then `scripts/run-jest-shards.mjs`                                                  | `test:e2e:ios:ci` in the `mobile-e2e` lane                                                                                                                                                                                                                                       |
| CLI            | `cargo test -p agiworkforce-cli` (unit tests plus the integration tests below)                                     | 11 integration tests in `apps/cli/tests/`, 8 of which spawn the `agi` binary (app server over stdio and WebSocket, JSONL events, broken pipe, trust init); CI runs them in `rust-desktop-cli` (`ci.yml:976`). The binary also runs in the VS Code lane and the person-style runs |
| Chrome         | `... extension test` (Vitest)                                                                                      | `... extension test:e2e:package` in CI: `apps/extension/e2e/smoke.mjs` against the exact store ZIP (`ci.yml:1147`); `test:e2e` runs the same smoke on a local build                                                                                                              |
| VS Code        | `... agi-workforce test`, `test:webview`                                                                           | `test:integration:package` in the `vscode-extension-e2e` lane: the exact VSIX in a clean profile with a debug `agi` build (`ci.yml:1196`); `test:integration` locally                                                                                                            |
| Shared and API | Package Vitest suites; `test:l1` (priority tier) and `test:security`                                               | Contract and conformance suites in the `contracts` lane; no standalone API end-to-end suite                                                                                                                                                                                      |

Layers above those are the guard chain (`pnpm check:llm-operability`, which
lists all failures at its end, so diagnose one guard at a time) and the
person-style runs of section 13. Test-quality guards: `check:test-integrity`,
`check:test-hygiene`, `check:vacuous-e2e`, `check:coverage-floors`; the skipped
test ratchet is `scripts/config/skipped-test-ratchet.json`, enforced by
`check-llm-failure-guardrails`, and only shrinks. The web e2e specs and their
isolation (blank rate-limit credentials) are in `apps/web/e2e/README.md`.

## 11. What runs where

| Moment             | What runs                                                                                                                                                                                                                                                                                                                                                                            | Source                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Commit             | `lint-staged`, `check:audit-inventory`, `check:executable-docs`, `check:structure-conventions`, `check:llm-failures:staged`; commit message check                                                                                                                                                                                                                                    | `.husky/pre-commit`, `.husky/commit-msg`               |
| Push               | A clean detached checkout of HEAD: `check:llm-operability`, then `turbo run lint typecheck --affected` against `origin/main`, then `git diff --check`. No product unit or end-to-end test runs; the chain does run the guards' own `node --test` self-tests (`check:script-tests`). `SKIP_PRE_PUSH=1` skips the hook and `AGI_PREPUSH_ON_TREE=1` runs it on the working tree instead | `.husky/pre-push`, `scripts/prepush-clean-worktree.sh` |
| Pull request, main | The lanes of section 3, scoped by the `scope` job: `pnpm test` or `pnpm test:affected` in `js-verify`, Rust tests, the per-surface end-to-end lanes, `web-a11y`, `web-renderer-e2e`                                                                                                                                                                                                  | `.github/workflows/ci.yml`                             |
| Pull request, main | Priority level 1 tests, scoped by changed paths                                                                                                                                                                                                                                                                                                                                      | `.github/workflows/test-l1.yml`                        |
| Pull request, main | Desktop Playwright end to end (`smoke`, `chat`, `v3-locks`) when `apps/desktop/**` changes, plus a weekly run (Monday 02:00 UTC) as a coverage supplement                                                                                                                                                                                                                            | `.github/workflows/e2e-tests.yml`                      |
| Pull request, main | Evals, when eval, model catalog, provider, routing or prompt paths change: `harness` (offline, no provider call) on pull requests and main; `certification` (new model and route checklist) on pull requests only                                                                                                                                                                    | `.github/workflows/evals.yml`                          |
| Weekly             | Evals `live-quality` (Monday 05:40 UTC, and on manual dispatch): bills real provider tokens on its schedule with nobody asking; `quality-signal` publishes the staged-release gate status on non-pull-request runs                                                                                                                                                                   | `.github/workflows/evals.yml:73-77,187-189`            |

The push hook proves the tree is guard-clean and type-clean, not that tests
pass; tests are proved by CI and by the runs in sections 12 and 13. Whether
`test-l1` is a required check on `main` is a repository setting and is unknown
here.

## 12. Evidence records

A result that must outlive its session is recorded, not remembered
(AGENTS.md section 13).

1. Find prior work first: `pnpm evidence:affected [--base <ref>]` lists the
   tests, ledger items and results a change reaches through imports, a lower
   bound; recheck HTTP, IPC, SQL and config coupling by hand.
2. Run the check at the level the change needs. Name the level reached:
   implemented, statically checked, tested, seen working, deployed.
3. Record it: `pnpm evidence:record --id <ledger id | test:path> --surface <s>
--method <runtime|automated|static|provider-api> --outcome
<pass|fail|partial|blocked|inconclusive> --evidence <path> --by <who>`.
   The record is appended to `audit/ledger/verification-records.jsonl` with
   the build, a clean-worktree flag and a fingerprint of what the result rests
   on; `check:verification-records` guards the file. The status vocabulary and
   the one-writer-per-wave rule are in the agent-workforce skill.
4. A later change to a fingerprinted input makes the record stale; recheck
   before citing it. The Web verification sheet has its own stale tool
   (`knowledge-base/70-qa/tools/stale-verifications.mjs`).
5. A passing record on a local build proves the code path, not the released
   build. Nothing is "seen in production" until it is seen there.

Two ledgers coexist: the JSONL above (from 2026-11-28 on, all six apps) and
`knowledge-base/70-qa/results/web/verifications.csv` (Web only, older).

## 13. Person-style runs and the visual QA program

The owner's rule (`knowledge-base/70-qa/start-here/rules.md`): a feature works
when it was used in the real app on localhost and seen working, and it must
also look right in light and dark at desktop and phone sizes. A green suite is
"tested", never "seen working".

The visual QA program of 2026-12-05 drives each app's screens at fixed
viewports across desktop, tablet, phone and landscape phone sizes (six in the
final web pass) with a capture driver
against a compiled local build, a seeded Free account and a database clone,
with non-Anthropic keys blanked so no spend occurs, then reads the frames
against the first run. Frames and the written record are private
(the private archive); only the verification records and known-flaws rows are
tracked.

- Web: done. Final pass 472 captures, 0 failures, on a build that carried
  uncommitted fixes (so those records name a working tree, not a commit). The
  results are in the records dated 2026-12-05 (Upgrade dialog, product notice,
  phone drawer, Free limit notice, settings, cookie banner, help and sign-in).
  Open: the composer's two controls named Auto
  (`WEB-COMPOSER-AUTO-COLLISION-01`), the phone drawer shows no chats on open
  (`WEB-DRAWER-RECENTS-HIDDEN-01`), and secondary text in some settings
  sections is still 12 px (S4.41 record of 2026-12-05; no known-flaws row yet).
- Desktop, Mobile, Chrome, CLI, VS Code: pending. Their records dated
  2026-12-04 and 2026-12-05 are functional Free runs, not the visual program.
- Known instrument limit: two web browser specs fail on setup in the clone,
  not on the product (`QA-SPEC-ACCOUNT-SEED-01`).

## 14. What has and has not been run

Read from `audit/ledger/verification-records.jsonl` on 2026-12-05 (178 lines,
tested 2026-11-28 to 2026-12-05): 134 pass, 40 partial, 3 fail, 1 blocked.
By surface: Web 80, Desktop 31, CLI 18, Mobile 17, Chrome 16, VS Code 13,
Platform 3. Most are `runtime` records on local builds. Counts shift with
every wave: regenerate them from the file rather than trusting this page.

- Not run: nothing is seen working in production on any app
  (`knowledge-base/70-qa/start-here/free-launch-readiness.md`). The sign-up
  form and email code, outside-app OAuth, cloud coding sessions and voice with
  a real microphone were never seen. Memory has no Free record on any app.
- Failing or blocked records: S10.28 on web (the Free limit notice had no
  reset time on a local build of the then-released commit; a later record
  passes it), S72.18 on the CLI (usage meters and an Add credits link shown to
  Free, against the Upgrade-only decision; the same run was re-graded partial
  on 2026-12-04 and a 0.0.11 release build was partial again on 2026-12-05,
  `CLI-FREE-ACCOUNT-CREDIT-METERS-01`, closed on 2026-12-05 when a local 0.0.11 build showed Free
  only Plan and Upgrade), S10.30 on web (a regression since
  superseded by a pass) and S70.30 on Desktop (blocked: deep-link handling
  needs a packaged, installed build; nothing the item scores was exercised).
- Desktop, Mobile, Chrome, CLI and VS Code have local Free records dated
  2026-12-04 to 2026-12-05 by `tested_on` (Desktop and VS Code on 2026-12-05
  only), partial in places; read the readiness page for each cell.
- Load and scale: no run meets a stated workload (section 9).

Do not cite this section as a result; cite the records.
