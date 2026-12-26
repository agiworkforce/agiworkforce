# Quality department

Status: Current
Owner: QA lead
Last updated: 2026-12-26

The quality department finds out whether the product works, and proves it. It writes tests, uses the
apps like a person, reproduces defects, and keeps the record of what was seen, on which build. It is
measured by fresh evidence in `audit/ledger/verification-records.jsonl`. No target is recorded, and
coverage is a floor that may not drop, not a goal (`docs/standards/qa-governance.md`, section 4).

It has twelve roles. qa-lead leads. [README.md](README.md) explains how to read this page, and
[organization.md](../organization.md) maps the role names. The rules of testing themselves are in
`docs/standards/qa-governance.md`. This page says who does what.

Three points explain most of the department:

- **Quality does not fix product code.** It reports, with steps anybody can repeat. The engineer who
  owns the code fixes it.
- **There is no QA sign-off that gates a merge.** The gate is the check "CI complete". The verdict
  before a release comes from release-readiness-auditor, in [release](release.md).
- **A test that cannot fail is not a test.** Each one must first be seen to fail.

## Roles

| Role                                                                                          | Accountable for                                                                       | Maintains                                                                                                                                                               | Needs from others                                            | Done when                                                                                  |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| [qa-lead](../../../.claude/agents/quality/qa-lead.md)                                         | What is tested, on which app, and to which level                                      | `knowledge-base/70-qa/README.md`, `knowledge-base/70-qa/start-here/`, `knowledge-base/70-qa/test-plans/README.md`                                                       | The journeys and their expected result, from product-manager | Every journey names its app, account, expected result and newest evidence, or says unknown |
| [test-evidence-analyst](../../../.claude/agents/quality/test-evidence-analyst.md)             | The record: what is verified, on which build, and what has gone stale                 | `audit/ledger/verification-records.jsonl`, `audit/registers/known-flaws.md`, `knowledge-base/70-qa/results/`, `knowledge-base/70-qa/defects/`, `docs/work/QA_LEDGER.md` | Results from every tester                                    | Each record points to evidence that exists, and claims no more than its method shows       |
| [independent-quality-auditor](../../../.claude/agents/quality/independent-quality-auditor.md) | A second look at finished work, made from the brief and not from the builder's report | Nothing. It writes no file                                                                                                                                              | The brief, the change and the report                         | Every criterion has a verdict from a check that could have failed                          |
| [frontend-test-engineer](../../../.claude/agents/quality/frontend-test-engineer.md)           | Web screens: component tests, and using the web app like a person                     | The `web` folder in `knowledge-base/70-qa/evidence/`                                                                                                                    | A local build and test accounts                              | A failure was reproduced twice; a pass names build and account                             |
| [desktop-test-engineer](../../../.claude/agents/quality/desktop-test-engineer.md)             | The Desktop app, as run from source and as an installed package                       | The `desktop` folder in `knowledge-base/70-qa/evidence/`                                                                                                                | A packaged build, when the brief asks for one                | The result comes from the Electron app and names the kind of build                         |
| [mobile-test-engineer](../../../.claude/agents/quality/mobile-test-engineer.md)               | The phone app on iOS and Android                                                      | The `mobile` folder in `knowledge-base/70-qa/evidence/`                                                                                                                 | A simulator or emulator, and a build                         | The result names device, system, mode and account                                          |
| [cross-platform-e2e-engineer](../../../.claude/agents/quality/cross-platform-e2e-engineer.md) | Whole journeys, also over two apps; Chrome, VS Code and the command line              | `apps/web/e2e/README.md`, and the `chrome`, `vscode` and `cli` folders of `knowledge-base/70-qa/evidence/`                                                              | Results of the single-app testers                            | Every step names app, build and account                                                    |
| [api-test-engineer](../../../.claude/agents/quality/api-test-engineer.md)                     | HTTP routes: contract, sign-in, plan rights, errors                                   | Tests only, in `apps/web/__tests__/api/` and beside the routes                                                                                                          | The shared contract of the route                             | The test was seen to fail for the right reason                                             |
| [integration-test-engineer](../../../.claude/agents/quality/integration-test-engineer.md)     | The places where two packages or services meet                                        | Tests only, where the brief says                                                                                                                                        | The names of the two owners                                  | The test fails if either side drifts                                                       |
| [regression-test-engineer](../../../.claude/agents/quality/regression-test-engineer.md)       | Fixed defects stay fixed                                                              | Tests only, where the brief says                                                                                                                                        | The defect row and its fix                                   | The test fails on the broken code, and stale results were checked again                    |
| [reliability-test-engineer](../../../.claude/agents/quality/reliability-test-engineer.md)     | What happens when a provider, the database or the network fails                       | `apps/web/__tests__/fault-injection/failure-modes.ts`                                                                                                                   | The list of failures we claim to survive                     | The fault was injected, and the fallback, the message and the recovery were checked        |
| [performance-test-engineer](../../../.claude/agents/quality/performance-test-engineer.md)     | Speed and load, always with the run behind the number                                 | `tools/load-test/README.md`                                                                                                                                             | A target that is not production, and allowed spend           | The run is recorded with workload, place, errors and raw result                            |

Files in the `evidence` folders stay on the tester's computer (`knowledge-base/.gitignore`). A record
names their path, so keep them. `docs/qa/` holds the steps that a person and an agent both follow. The
roster names no owner for that folder yet. Until it does, the founder is accountable, qa-lead proposes
changes and the main session writes them.

## Decisions

Each role decides how to test what it was given. Where no source gives a role a power, it proposes
and the main session decides. The approval matrix is in
[decisions-and-approvals.md](../decisions-and-approvals.md).

| Role                                        | Decides alone                                                                                     | Needs approval from                                                                     | Hands over to                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| qa-lead                                     | Which journeys, apps and level a feature or release needs; severity; when QA calls a journey done | engineering-process-manager: a change to `docs/standards/qa-governance.md`              | release-readiness-auditor, for the verdict           |
| test-evidence-analyst                       | Whether a result is fresh, and if a failure is the product, the test or the setup                 | Main session: who writes the registers in a wave. One role at a time                    | regression-test-engineer, for new checks             |
| independent-quality-auditor                 | Its verdict. The builder cannot change it                                                         | Nobody. It changes nothing                                                              | The engineer who made the change                     |
| frontend, desktop and mobile test engineers | How to reproduce a defect, and which test proves it                                               | Founder: a control that buys, publishes, sends or connects something real               | The engineer of the app                              |
| cross-platform-e2e-engineer                 | The steps of a journey, and which become an automatic test                                        | Founder: the chain that writes to the enterprise test workspace                         | cross-platform-integration-engineer, for sync faults |
| api and integration test engineers          | The cases a route or a contract needs                                                             | Founder: a test that calls a real provider                                              | The owner of the route or package                    |
| regression-test-engineer                    | Where the test for a defect belongs                                                               | engineering-standards-auditor and qa-lead: a new automatic check for a class of defects | devops-engineer, who writes the check                |
| reliability-test-engineer                   | Which fault to inject, locally only                                                               | Founder: anything that touches a real provider or a shared system                       | site-reliability-engineer, for missing alerts        |
| performance-test-engineer                   | How to measure, and when a run is worthless                                                       | Founder: every run against a deployed target, because it costs money                    | performance-optimization-engineer, for the fix       |

No role may waive a defect that blocks a release. A High or Critical row is waived only by the founder,
on a line in `audit/registers/release-classification.csv` that names the accepted risk. A row about
security, privacy, access, money or data cannot be waived by anybody: it is fixed, or shown not to
touch those subjects (`scripts/check-audit-progress.mjs`, D-2026-11-28-31). No role may skip a test, or
lower a baseline, to get a green result.

## Escalation

The general rule is in [decisions-and-approvals.md](../decisions-and-approvals.md). In this
department:

- **A test shows data of another account, a wrong charge or a leaked secret.** Stop the run. Tell
  application-security-engineer and the main session at once. Write no steps for using it in a public
  file.
- **A step would do something real**, such as a purchase, a message to a person, a delete or a real
  account. Do not do it. Report the step as blocked (`docs/qa/README.md`, "Never").
- **The screen shows the live address.** Stop. Journeys run on a local build only. A packaged
  Desktop build always opens the live service, so desktop-test-engineer checks it through its
  acceptance script (`apps/desktop/electron/__tests__/packaged-acceptance.mjs`), never by signing in.
- **You cannot repeat a failure.** Say so, with the number of tries. Do not call it fixed.
- **The builder and the auditor disagree.** Both give their evidence, and the main session decides.
- **The expected result is not written anywhere.** Ask product-manager. Do not take what the app does
  as the rule.

## If a person takes over

[organization.md](../organization.md#when-a-person-takes-over-a-role) has the general steps. No
hiring plan is recorded, so this is a suggestion.

| First hire                      | Takes these roles together                                                                                   | Why they fit                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| QA engineer                     | qa-lead, test-evidence-analyst, and the person-style runs of the frontend, desktop and mobile test engineers | One person who decides what matters, looks at the real app and keeps the record |
| Test automation engineer, later | cross-platform-e2e-engineer and the api, integration, regression, reliability and performance test engineers | All of it is test code                                                          |

Keep independent-quality-auditor apart from whoever built or tested the change. A second look by the
same person is not independent.

**Access.** Read and write access to the repository, a Mac, a phone, and the seeded local accounts
(`docs/development/local-test-accounts.md`). No staff role is needed for local testing. Not needed:
production, real customer accounts, live payment keys. A finding about production comes from support
or from the founder.

**First week, in this order**

1. `docs/standards/qa-governance.md` and `docs/standards/working-method.md`.
2. `knowledge-base/70-qa/start-here/rules.md` and
   `knowledge-base/70-qa/start-here/how-to-test-like-a-human.md`.
3. `docs/qa/README.md` and `docs/qa/INDEX.md`.
4. `docs/product/demo-journeys.md` and `knowledge-base/70-qa/start-here/free-launch-readiness.md`.
5. `knowledge-base/70-qa/README.md`, for how results are recorded. `docs/work/QA_LEDGER.md` is an old
   log, so do not start there.

**First tasks**

1. Follow the 20-minute path in `docs/qa/INDEX.md` on a local build, and write the results the way
   `docs/qa/README.md` says.
2. Reproduce three open rows of one app from `audit/registers/known-flaws.md`. Say which are still
   true.
3. Pick one line in `free-launch-readiness.md` that says "none" and bring the first evidence for it.

**What the agents keep doing.** Test code, repeated runs, checking which results went stale after a
change (`pnpm evidence:affected`), and reading failed CI runs. The person looks at the apps, sets
severity, and recommends whether something is ready to show.

## Known gaps

- No journey is recorded as seen working in production. Test runs are local by rule.
- There is no list of unstable tests and no speed gate (`docs/standards/qa-governance.md`, section 9).
- No load run has been recorded, so there is no capacity figure
  (`docs/runbooks/capacity-and-load-testing.md`).
- `docs/qa/` has no owner in the roster.
