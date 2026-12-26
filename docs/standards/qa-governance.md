# QA governance

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

How quality is decided in this repository: what a test has to be worth, where each kind of test lives,
what blocks a merge or a release, how a defect is graded and closed, and where a result is kept.

It does not own these, so read them there:

- every command: `docs/agent-context/commands.json`; what CI runs and why it skips a lane:
  `docs/development/ci-and-deploys.md`; a test that fails for a strange reason:
  `docs/development/troubleshooting.md`
- the steps a tester follows on screen: `docs/qa/README.md`
- who does which part: `docs/company/roles/quality.md`
- how to work on any change: `docs/standards/working-method.md`

The premise is `AGENTS.md` section 11: a rule worth never violating belongs in a guard, not in prose.
Anything here that could be violated silently has an executable check named beside it, and anything
that has no check says so.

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

CI is a fan of lanes with one gate at the end. The job `ci-complete` in
`.github/workflows/ci.yml`, shown on GitHub as "CI complete", lists every lane in `needs`. It fails if
a lane failed or was cancelled, or if a lane the change needed did not succeed. "CI complete" is the
only check the `main-protection` ruleset requires (`.github/rulesets/main.json`), on the pull request
and again in the merge queue. Resolved review threads are required too.

| Lane                                                                         | What it is defending                                                       |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `scope`                                                                      | Selects which lanes a change needs (`scripts/production-deploy-scope.mjs`) |
| `repo-guards`                                                                | The `scripts/check-*` chain: structure, claims, registries                 |
| `database`                                                                   | Every migration on an empty Postgres, and row-level access                 |
| `js-lint`, `js-typecheck`                                                    | Lint and types                                                             |
| `js-verify`                                                                  | Unit and integration tests, one package group per runner                   |
| `js-build`                                                                   | Deployable builds and release packaging                                    |
| `security`                                                                   | Dependency audits and Semgrep                                              |
| `contracts`                                                                  | Model registry, provider, API and billing contracts                        |
| `rust-desktop-cli`                                                           | The Rust crates and the CLI                                                |
| `desktop-e2e`, `browser-extension-e2e`, `vscode-extension-e2e`, `mobile-e2e` | Each client surface end to end                                             |
| `web-a11y`                                                                   | Accessibility, search metadata and the signed-out web browser flows        |
| `web-renderer-e2e`                                                           | Web renderer fixtures                                                      |
| `clippy-all-features`, `macos-smoke`, `windows-smoke`                        | Platform-specific breakage                                                 |
| `native-gpui`, `native-gpui-windows`                                         | The native desktop build on Linux and on Windows                           |

Other workflows also run on pull requests: `test-l1.yml`, `repo-operability.yml`,
`security-scanning.yml`, `codeql-analysis.yml`, `cross-version-compatibility.yml`, `e2e-tests.yml` and
`evals.yml`, and a few smaller ones that start only for certain paths. AGI Guardian (`guardian.yml`)
comments in shadow mode and fails nothing. None of them is a required check, so whoever merges reads
them. Three of them stop a later step instead: `deploy-production.yml` refuses a commit without green CodeQL, Priority Level 1 and
security scanning runs, next to `CI` itself (`scripts/config/deploy-gates.json`).

The ruleset and the merge queue exist because the repository is public. When it becomes private on the
Free plan (D-2026-12-24-08, D-2026-12-25-02, not done yet), GitHub stops enforcing both. From then on
"merge only when CI complete is green" is a rule people keep
(`docs/runbooks/private-repository.md`).

## 4. What a test may not be

`scripts/check-test-integrity.mjs` enforces this, so it is a build failure
rather than a review comment. It refuses a test that asserts nothing, an assertion that cannot fail,
a value compared with itself, a mock of the unit under test, and an empty `catch` that hides a failed
assertion. It cannot see a test that restates the implementation, or a behaviour whose only evidence is
a snapshot. Do not write those either; review has to catch them. A focused test (`it.only`) is
caught by `check:test-hygiene`, an unexplained skip by `check:llm-failures`, and a test that waits for
an environment variable no CI job sets by `check:env-gated-tests`: a suite that silently stopped running
is worse than one that was never written, because it reports green.

Coverage is a floor per project, recorded in `scripts/.coverage-floors.json`
and checked by `scripts/check-coverage-floors.mjs`. A floor may rise and never
fall. A new project without a floor fails the check. Older projects without one are counted
as debt, and that count may only shrink. The floor is a ratchet, not a target: nothing in this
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

The Playwright configuration retries twice on CI and not at all locally
(`apps/web/playwright.config.ts`), with a trace captured on the first retry; the signed-out web lane
allows one retry. A retry is a diagnostic, not a pass: a spec that only passes on retry is a spec
with a race in it or in the product, and the trace is there to tell which.

There is no quarantine list and no flaky-test registry in this repository, and
no automated owner assignment. Attribution is by workflow:
`.github/workflows/ci-failure-attribution.yml` runs after a red CI run on `main` and reports which
change the failure belongs to. Ownership after that is the author of the commit
the attribution names. Deleting or skipping a flaky test to get a merge through
is the one response this document rules out, because it converts a known
intermittent failure into an unknown permanent one.

## 7. Traceability

From a requirement to its proof, every link is a file rather than a record in a tracker:

| Link                                     | Where it is kept                                                         | Checked by a machine                             |
| ---------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------ |
| Requirement and its acceptance criterion | `audit/ledger/ecosystem-capability-ledger.jsonl`, items such as `S13.10` | Yes, that the item exists                        |
| Requirement to feature                   | `knowledge-base/20-features/catalog.json`, `requirement_items`           | Yes, by the knowledge base build                 |
| Feature to surfaces                      | `audit/ledger/feature-surface-map.json`                                  | Yes                                              |
| Screen or control to test steps          | `scripts/qa/modules.json`, read by `docs/qa/INDEX.md`                    | Yes, `check:qa-coverage`                         |
| Changed file to its tests and results    | `pnpm evidence:affected`                                                 | Yes, through imports only                        |
| Requirement to result                    | `audit/ledger/verification-records.jsonl`                                | Yes, that the id and the evidence exist          |
| Feature to its automated tests           | Section 9, Verification, of its page in `knowledge-base/20-features/`    | No. Read from the code, not from a run           |
| Requirement to one named test            | Nowhere                                                                  | No. A test does not have to name its requirement |

To follow one requirement, take `S5.10`. It is in the ledger. `catalog.json` lists it under feature
`F005-04`, whose page lists the tests of that feature. This prints its recorded results:

```bash
grep '"id":"S5.10"' audit/ledger/verification-records.jsonl
```

`docs/generated/feature-traceability-matrix.md` joins these per major feature and lists the missing
links. Read it to find a feature without test steps or without a passing run. It says whether a link
exists, not whether the feature is finished.

Three more links protect single statements:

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

- No QA sign-off step and no manual script that gates a merge. The merge gate is `CI complete`. Test
  steps for people exist (section 13) and are read before a release, not before a merge.
- No flaky-test quarantine, no flake dashboard and no per-test owner registry.
- No performance regression gate, and no load run (section 10).
- No automated end-to-end run of a signed-in web account in CI, and none of the Electron app on a pull
  request (section 10).
- No proof in CI for many database suites. `WEB-ENV-GATED-TESTS-UNSET-IN-CI-01` in
  `audit/registers/known-flaws.md` counts the test files that wait for a variable CI never sets.
- No delivery measures. The five that [DORA](https://dora.dev/guides/dora-metrics/) defines (change lead
  time, deployment frequency, failed deployment recovery time, change fail rate, deployment rework rate;
  read 2026-12-26) would say nothing while deployments are switched off.
- No staffed QA function. This is a one-person operation, which is the reason
  the checks above are executable rather than procedural.

## 10. Test levels and where each suite lives

Run scoped tests through `scripts/dev/light-job.sh` and full suites through
`scripts/dev/heavy-job.sh` (`AGENTS.md` section 12). Put a new test at the lowest level that can fail
for the real reason.

### By surface

| Surface                                                      | Unit and component                                                                                                                    | End to end                                                                                                                                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web                                                          | `pnpm --filter @agiworkforce/web test` (Vitest, a newer major than the root)                                                          | `... web test:e2e` (Playwright in `apps/web/e2e/`, Chromium only). CI runs the signed-out specs. The signed-in ones run on a local server (`apps/web/e2e/README.md`)              |
| Desktop, the public Electron app (its pages are the web app) | `... desktop test`, with the main process in `apps/desktop/electron/__tests__/`                                                       | In the same folder: `native-acceptance.mjs` by hand; `packaged-acceptance.mjs` by hand or through `verify-desktop-candidate.yml`. No pull request lane starts the Electron window |
| Desktop, the retained Tauri app                              | The same Vitest run; `cargo test -p agiworkforce-desktop --lib`; `test:gpui:*`                                                        | `test:e2e` (WebdriverIO) by hand; `test:e2e:dom` (Playwright with mocks) in the `desktop-e2e` lane and `e2e-tests.yml`                                                            |
| Mobile                                                       | Once per checkout: `pnpm --filter @agiworkforce/mobile setup:privacy-parser`. Then `... mobile test`: Node tests, then Jest in shards | `test:e2e:ios:ci` (Detox, first run on the iOS simulator) in the `mobile-e2e` lane. Android has no end-to-end run in CI                                                           |
| CLI                                                          | `cargo test -p agiworkforce-cli`                                                                                                      | The files in `apps/cli/tests/`, most of which start the real `agi` program, in the `rust-desktop-cli` lane                                                                        |
| Chrome                                                       | `... extension test`                                                                                                                  | `test:e2e:package`: the exact store ZIP in Chromium, in the `browser-extension-e2e` lane                                                                                          |
| VS Code                                                      | `... agi-workforce test`, `test:webview`                                                                                              | `test:integration:package`: the exact package in a clean profile with a built `agi`, in the `vscode-extension-e2e` lane                                                           |
| Services and shared packages                                 | The Vitest suite of each package under `packages/` and `services/`                                                                    | None of their own. The surfaces above exercise them                                                                                                                               |

### By kind of test

| Kind                      | Where it lives                                                                                                                                           | Runs                                                                                                                     | Limit today                                                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| API                       | `*.test.ts` beside the routes and in `apps/web/__tests__/api/`; `developer-api-contract.test.ts` holds the public API to `apps/web/public/openapi.json`  | `js-verify`; `check:route-tests` fails a route that no test names                                                        | Most replace the database and providers with fakes                                                                                                  |
| Integration and contracts | `*.integration.test.ts`; conformance suites that replay one fixture in TypeScript and Rust; `adapter-contract.test.ts` in `packages/platform/data-layer` | `contracts`, `js-verify`                                                                                                 | Two sides that share no contract have no such test                                                                                                  |
| Database                  | `apps/web/db/neon/*.test.ts`; `test:db-migrate`, `db:rls-probe`, `db:lease-probe`, `test:knowledge-lifecycle`                                            | `database`: every migration on an empty Postgres, applied twice and verified                                             | `*.live.test.ts` needs a real database, and only some have one in CI (`scripts/config/env-gated-tests.json`)                                        |
| Security                  | `apps/web/__tests__/security/`, its `red-team` folder and the `trust-boundary.test.ts` files; the scanners in `.github/security-gate-policy.json`        | Tests: `js-verify`, or `pnpm test:security` by hand. Scanners: the `security` lane, `security-scanning.yml`, CodeQL      | No outside penetration test (`docs/security/vulnerability-management.md`)                                                                           |
| Accessibility             | `apps/web/scripts/a11y-audit.mjs`, axe rules for WCAG 2.1 A and AA                                                                                       | `web-a11y`                                                                                                               | Public pages. A screen reader is a person's check                                                                                                   |
| Reliability               | `apps/web/__tests__/fault-injection/`; drills for restore, rollback and a container start                                                                | `js-verify`; `db-restore-drill.yml`, `rollback-drill.yml`, `web-container-drill.yml` weekly                              | The rollback drill finds the target and never acts                                                                                                  |
| Compatibility             | `.github/cross-version-matrix.json`; `minimum_chrome_version` in `apps/extension/manifest.json`; `engines` in `apps/extension-vscode/package.json`       | `cross-version-compatibility.yml`, weekly and on changes                                                                 | Most old and new pairs are blocked until a first version of the app is released. Safari and Firefox are tried by hand (`docs/qa/INDEX.md`)          |
| Cross-surface             | `.github/cross-surface-e2e-chain.json`, one journey over six apps                                                                                        | The same workflow                                                                                                        | Every step is blocked: no test company account exists, and no step has a test to run yet (`CI-CROSS-SURFACE-TENANT-MISSING-01`, founder action F14) |
| Performance and load      | `tools/load-test/` (k6); targets in `docs/runbooks/capacity-and-load-testing.md`                                                                         | By hand, never against production                                                                                        | No load run is recorded, so no capacity may be claimed                                                                                              |
| Models and agents         | `tools/evals/`: answers, refusals, tool choice, next action, retrieval                                                                                   | `evals.yml` checks the harness and stored results without a provider; `pnpm evals:live` measures a model and costs money | The scheduled live run has no key (`CI-LIVE-EVAL-CREDENTIAL-MISSING-01`). No corpus grades a whole multi-step agent task                            |
| Acceptance                | `docs/qa/` for screens; `docs/product/requirements.md` section 23.4 for the Free launch                                                                  | A person or a computer-use agent                                                                                         | Section 13                                                                                                                                          |

Guards sit above all of these: `pnpm check:llm-operability` runs the chain and lists every failure at
its end, so diagnose one guard at a time. `check:coverage-floors` and `check:vacuous-e2e` belong to it,
like the test guards of section 4.

## 11. What runs where

| Moment       | What runs                                                                                                                                                                                                                                                      | Source                                                 |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Commit       | `lint-staged`, `check:audit-inventory`, `check:executable-docs`, `check:structure-conventions`, `check:llm-failures:staged`; the commit message check                                                                                                          | `.husky/pre-commit`, `.husky/commit-msg`               |
| Push         | A clean checkout of HEAD: the guard chain, then lint and type check of affected packages. No product test runs. `SKIP_PRE_PUSH=1` skips the hook; `AGI_PREPUSH_ON_TREE=1` runs it on the working tree                                                          | `.husky/pre-push`, `scripts/prepush-clean-worktree.sh` |
| Pull request | The lanes of section 3 that the change needs, and the other workflows listed there. A pull request that changes only `docs/` and root Markdown files starts no `ci.yml` run, so it never gets its required check (`.github/rulesets/README.md`, "Merge queue") | `.github/workflows/`                                   |
| Merge queue  | `ci.yml` on the merged result                                                                                                                                                                                                                                  | `ci.yml`, `merge_group`                                |
| `main`       | The same lanes, from the last commit where each passed; the desktop Playwright run                                                                                                                                                                             | `ci.yml`, `e2e-tests.yml`                              |
| Weekly       | Restore, rollback and container drills; model probe and shutdown dates; security scans; the live evaluation, which fails without its key                                                                                                                       | the `schedule` block of each workflow                  |

A green push proves the tree is guard-clean and type-clean, not that tests pass.

## 12. Evidence records

A result that must outlive its session is recorded, not remembered
(`AGENTS.md` section 13).

1. Find prior work first: `pnpm evidence:affected [--base <ref>]` lists the
   tests, ledger items and results a change reaches through imports, a lower
   bound; recheck HTTP, IPC, SQL and config coupling by hand.
2. Run the check at the level the change needs. Name the level reached:
   implemented, statically checked, tested, seen working, deployed, seen in production.
3. Record it: `pnpm evidence:record --id <ledger id | test:path> --surface <s>
--method <runtime|automated|static|provider-api> --outcome
<pass|fail|partial|blocked|inconclusive> --evidence <path> --by <who>`.
   The record is appended to `audit/ledger/verification-records.jsonl` with
   the build, a clean-worktree flag and a fingerprint of what the result rests
   on; `check:verification-records` guards the file. The status vocabulary and
   the one-writer-per-wave rule are in the agent-workforce skill
   (`.agents/skills/agent-workforce/SKILL.md`). The id is a ledger item or a test file; the name of a
   screen part from `docs/qa/` is refused.
4. A later change to a fingerprinted input makes the record stale; recheck
   before citing it. Age does too: `DEFAULT_RECHECK_DAYS` in
   `scripts/lib/verification-records.mjs` gives runs against a live provider or app a short life.
5. A passing record on a local build proves the code path, not the released
   build. Nothing is "seen in production" until it is seen there.

Count results from the file, never from a page. This prints them by surface and outcome:

```bash
node -e 'const c={};for(const l of require("fs").readFileSync("audit/ledger/verification-records.jsonl","utf8").trim().split("\n")){const r=JSON.parse(l);const k=r.surface+" "+r.outcome;c[k]=(c[k]||0)+1}console.table(c)'
```

`knowledge-base/70-qa/results/web/verifications.csv` is the older record of Web only. What Free users
can do today, per app and level, is in `knowledge-base/70-qa/start-here/free-launch-readiness.md`.

## 13. Person-style runs

The owner's rule (`knowledge-base/70-qa/start-here/rules.md`): a feature works
when it was used in the real app on localhost and seen working, and it must
also look right in light and dark at desktop and phone sizes. A green suite is
"tested", never "seen working".

Two folders serve such a run, and they are not copies of each other:

- `docs/qa/` holds the steps: one file for each screen, the same for a person and for an agent that
  uses the screen. `docs/qa/INDEX.md` gives the 20-minute smoke path and the order of a full run. The
  tools are in `scripts/qa/`: a test model that answers for free, a network gate that slows or breaks
  requests, and `new-run.mjs`, which makes the result folder. `check:qa-coverage` fails when a screen
  or a control has no steps.
- `knowledge-base/70-qa/test-plans/` holds the generated checklist of requirements, for finding what
  has no result yet.

The steps were written from the code. Each flow says "First run: to confirm" until somebody has watched
it. On 2026-12-26 no flow is marked as watched (`pnpm check:qa-coverage` prints the number), so expect to
correct words and places on the first run.

A tester never uses the live service, a real person's data, a real payment or a mail key, and stops
before a step that would reach someone outside (`docs/qa/README.md`, "Never").

## 14. Test data

- **Accounts.** `pnpm dev:accounts seed` makes one local account for each plan, app and limit state;
  `reset <name>` puts plan, usage and settings back but keeps chats, projects and files. The list and
  sign-in are in `docs/development/local-test-accounts.md`. Two testers never share an account.
- **Answers.** `scripts/qa/model-server.mjs` gives the same answer to the same words, so a run costs
  nothing and can be repeated. A test that needs a real model names the model, and its cost is approved
  first.
- **Database.** CI builds an empty Postgres from the migrations. A test that writes rows makes up its
  own ids and removes them, or rolls back. It never empties a shared table; one suite still does, so it is kept out of CI
  (`INFRA-FREE-USAGE-LIVE-TEST-TRUNCATES-01`).
- **Fixtures** sit beside the test and hold invented data. A model ID in a fixture is registered as
  `AGENTS.md` section 4 says.
- **Never production data**, not even a cleaned copy. Screenshots and run folders stay on the tester's
  machine, because the repository is public.

## 15. Defects

### One severity scale

A defect has one severity, on this scale. It describes the harm, not how hard the fix is or who asked.

| Severity | Meaning                                                                                                  | Blocks a release                       |
| -------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Critical | The service is down for many people, data is lost or exposed, a security hole, or money is taken wrongly | Yes                                    |
| High     | A main journey (sign-in, chat, files, upgrade) is broken for a group of users with no workaround         | Yes                                    |
| Medium   | Broken with a workaround, or for one account or one browser                                              | Only if it touches a protected subject |
| Low      | Cosmetic, wording, a small extra step                                                                    | Only if it touches a protected subject |

Protected subjects are security, privacy, authorization, billing and data integrity (D-2026-11-28-31).
`scripts/check-audit-progress.mjs` applies the rule. `audit/registers/release-classification.csv`
holds the reviewed exceptions.

Three other scales exist for other questions. Translate them when a defect is recorded:

| Scale                                                                                                                              | What it grades                                                                | How it maps                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tester words (`knowledge-base/70-qa/defects/README.md`)                                                                            | One step of a run                                                             | `blocker` is High on a main journey, otherwise Medium; `major` is Medium; `minor` and `cosmetic` are Low. Harm to a protected subject is graded by the table above, whatever the word |
| Incident severity 1 to 3 (`apps/web/app/status/page.tsx`) and probe `CRITICAL` or `WARNING` (`docs/runbooks/incident-response.md`) | A platform event while it happens                                             | Handle it as an incident first. The defect behind severity 1 is normally Critical, behind 2 High, behind 3 Medium                                                                     |
| Support `p0` to `p3` (`docs/runbooks/support-operations.md`, section 3)                                                            | How fast one customer is answered, from the contract, the plan or the subject | No mapping. Grade the defect behind the request by its harm                                                                                                                           |

How soon a customer's report is looked at is in `docs/runbooks/support-operations.md`, section 9.

### Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Reported
    Reported --> Unconfirmed: cannot be repeated
    Reported --> Reproduced: seen twice
    Reproduced --> OpenRow: new row, or evidence added to the old one
    OpenRow --> Assigned: owner of the code named
    Assigned --> FailingTest: assertion red for the right reason
    FailingTest --> Fixed: root cause fixed, other surfaces searched
    Fixed --> Rechecked: same steps in the rebuilt app
    Rechecked --> Assigned: still fails
    Rechecked --> Closed: row deleted in the fixing commit
    Closed --> [*]
```

1. **Reproduce** twice, on a local build with a seeded account of the same plan. When it does not come
   back, say how many times you tried. Do not call it fixed.
2. **Search** `audit/registers/known-flaws.md` by path and symptom. Add evidence to the row that exists;
   never open a second one.
3. **Record** the ID, severity, symptom, evidence path, date and owner. Name no person, account or
   customer text. How to exploit an unfixed weakness does not go into a public file
   (`docs/security/vulnerability-management.md`).
4. **Assign** it to the engineer who owns the code (`docs/agent-context/lanes.json`). Testers report
   and do not fix product code.
5. **Fix** it by section 5, then repeat the steps in the rebuilt app when behaviour changed, and record
   the result.
6. **Close** by deleting the row in the commit that fixes it. The message names the ID and the
   evidence; the `commit-msg` hook refuses it otherwise, and `git log --grep <ID>` finds it later.

A Critical or High row is waived only by the founder, with the accepted risk as the reason. A row on a
protected subject is never waived: it is fixed, or shown not to touch the subject (`audit/README.md`).

## 16. Release quality gates

Whoever prepares a release does not judge it. release-readiness-auditor gives the verdict, and the
founder starts every release (`docs/company/roles/release.md`).

| Gate                                          | Command or workflow                                                                                                                         | Who reads it                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| The commit is green                           | "CI complete", CodeQL, Priority Level 1 and security scanning on the exact commit                                                           | release-manager                                |
| No release blocker or blocking defect is open | `node scripts/check-audit-progress.mjs`; `--demo` for a demo. Run it by hand; `scripts/launch-readiness-check.sh` calls it before a CLI tag | release-readiness-auditor                      |
| The surface does what its plan promises       | `docs/product/requirements.md` section 23.4 for every surface, and 23.1 for Mobile, each line with an evidence record                       | qa-lead, then release-readiness-auditor        |
| The build was used                            | The smoke path in `docs/qa/INDEX.md`; every file whose parts changed; every file about money or signing in                                  | qa-lead                                        |
| The database is ready                         | `pnpm db:migrate -- status` and `verify`; order in `docs/runbooks/release-rollback.md`                                                      | The person who deploys, with database-engineer |
| A changed model or route holds its quality    | `pnpm evals:gate`, `check:eval-safety-floor`, `certification` in `evals.yml` (`docs/runbooks/model-lifecycle.md`)                           | ai-evaluation-engineer                         |
| The way back is known                         | The rollback section of the surface's runbook                                                                                               | release-manager                                |
| Go or no-go                                   | `docs/runbooks/public-launch.md`                                                                                                            | The founder                                    |

`deploy-production.yml` enforces the first gate and part of the database gate, but it is switched off
on GitHub (read 2026-12-26). A deploy by hand skips what the workflow would have refused, so work
through this table instead.

**Read the first gate** with `gh run list --commit <full commit id> --limit 20`. On 2026-12-26 "CI",
"CodeQL analysis", "Priority Level 1 tests" and "Security scanning" were green on the merge of pull
request 742.

**Read the second gate for one app.** `check-audit-progress.mjs` covers all apps at once, has no filter
by app and prints only the first 20 rows. On 2026-12-26 it fails with 362 release-blocking rows:

| Section of the register                | Rows |
| -------------------------------------- | ---- |
| Web                                    | 144  |
| Infrastructure, release and compliance | 54   |
| Billing                                | 52   |
| Mobile                                 | 27   |
| CLI                                    | 22   |
| Chrome extension                       | 19   |
| Desktop                                | 17   |
| Connectors                             | 11   |
| Models, routing and providers          | 7    |
| VS Code extension                      | 6    |
| Cross-surface parity                   | 2    |
| Documentation                          | 1    |

To count again or list one section, run this from the repository root. Send `--json` to a file outside
the repository, never through a pipe: a pipe cuts it off without an error.

```bash
node scripts/check-audit-progress.mjs --json > /tmp/audit.json
node -e '
const { rows } = JSON.parse(require("fs").readFileSync("/tmp/audit.json", "utf8"));
const open = rows.filter((row) => row.release === "release-blocking");
console.table(Object.fromEntries(Object.entries(Object.groupBy(open, (row) => row.section)).map(([name, list]) => [name, list.length])));
console.log(open.filter((row) => row.section === "Desktop").map((row) => row.id).join("\n"));
'
```

The release runbooks ask for no open row "for this app": read that as the app's own section, at least.
Whether rows of the shared sections, or of another app, also hold a release back is not decided; the
founder answers.

**What no gate covers.** Behaviour in production after the deploy, capacity, Safari and Firefox beyond
the smoke path, and Android end to end. State these as unknown in every verdict.

### A release test plan

Write one for each release, in the `docs/work/` file its brief names. Delete it when the results are
recorded. It holds:

1. The version, the exact commit and how the build was made.
2. The surfaces and plans in scope, and what is out of scope.
3. One line for each journey: surface, seeded account, start, expected result with its owner, evidence
   level needed, tester.
4. The flows from `docs/qa/`: the smoke path, and the files the change touched
   (`node scripts/qa/inventory.mjs --find <source file>`).
5. What stops the run: a failed smoke step, data of another account, a wrong charge.
6. Where results go, and who gives the verdict.

A journey without a fresh record is "unknown" in the plan, never "expected to pass".

## Related documents

- `docs/product/demo-journeys.md`: the journeys that must work first
- `docs/product/non-functional-requirements.md`: targets for speed, availability and recovery
- `docs/architecture/release-architecture.md`: components, order and compatibility of releases
- `audit/README.md`: how open work is stored and closed
- `tools/evals/README.md`: how model answers are graded
