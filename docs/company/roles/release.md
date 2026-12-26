# Release department

Status: Current
Owner: release-manager
Last updated: 2026-12-26

This department turns verified code into versions that people can install, and prepares the public launch. Its six roles keep versions, signing steps, store submissions, beta plans, first-run screens and the launch checklist ready. The founder starts every release.

The measure that exists is a comparison: what `apps/web/lib/surface-status.ts` says is available, against what a person can really install. The two do not match yet. The file calls Web, CLI, VS Code and Chrome available. The only release on GitHub is `v-cli-0.0.1`, which blocker 14 calls not safe to announce. Chrome and VS Code have older store versions that were uploaded by hand. No release frequency, failure rate or target is recorded.

[roles/README.md](README.md) explains how to read this page. No source names a head of the department, so the page is held by the role that answers for versions and releases. For management titles, see "Founder title map" in `.agents/skills/agent-workforce/references/roster.md`.

## Roles

Each name links to the full definition. "Done when" adds to the general meaning of done in `AGENTS.md` section 13.

| Role                                                                                            | Accountable for                                                                              | Documents it maintains                                                                                                                                                                                                                                                      | Needs from others                                                                                         | Done when                                                                                                          |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [release-manager](../../../.claude/agents/release/release-manager.md)                           | Versions, release rules, signing steps, release records                                      | `CHANGELOG.md`, `docs/runbooks/cli-release.md`, `docs/runbooks/desktop-electron-macos-release.md`, `docs/runbooks/desktop-macos-release.md`, `docs/runbooks/mobile-eas-signing.md`, `docs/runbooks/public-front-repo.md`, `docs/runbooks/private-repository.md`, blocker 14 | A finished change from the app engineers; working workflows from devops-engineer; evidence from quality   | Each release check passes alone on the release commit, and the founder has the commands in order with their effect |
| [app-store-release-specialist](../../../.claude/agents/release/app-store-release-specialist.md) | Being ready for the App Store, Google Play, the Chrome Web Store and the VS Code Marketplace | `docs/runbooks/mobile-store-first-release.md`, `docs/runbooks/chrome-web-store-publish.md`, `docs/runbooks/vscode-marketplace-publish.md`, `audit/registers/mobile-store-feature-justification.md`, blockers 35 and 36                                                      | Listing text from marketing; privacy facts from privacy-engineer; the reviewer's message from the founder | Every store rule has a dated source and a file that meets it, or is marked unknown                                 |
| [release-readiness-auditor](../../../.claude/agents/release/release-readiness-auditor.md)       | The go or no-go for a surface or the launch                                                  | None. It writes nothing                                                                                                                                                                                                                                                     | Fresh evidence records; the release rules; open blockers                                                  | Every condition shows its evidence and its age, and the verdict follows from them                                  |
| [launch-operations-manager](../../../.claude/agents/release/launch-operations-manager.md)       | The public launch checklist across all departments                                           | `docs/runbooks/public-launch.md`; one checklist file in `docs/work/`, when the brief names it                                                                                                                                                                               | A status and an owner from every department                                                               | Each item has an owner, proof and a blocker ID, and the critical path is marked                                    |
| [beta-testing-coordinator](../../../.claude/agents/release/beta-testing-coordinator.md)         | Who tests which build, and where each finding goes                                           | One plan file in `docs/work/`, when the brief names it                                                                                                                                                                                                                      | A test build from release-manager; a private place for tester data from the founder                       | Each group has a build and an end rule, each finding has an owner, and nobody is named                             |
| [user-onboarding-engineer](../../../.claude/agents/release/user-onboarding-engineer.md)         | Sign-up, first run and empty screens on every surface                                        | None of its own; returns changes to the pages in `knowledge-base/30-surfaces/`                                                                                                                                                                                              | Session logic from identity-access-security-engineer; components from design-system-engineer              | The flow was driven in the running app on every surface that changed                                               |

## Decisions

"Decides alone" means inside the paths its brief grants. Where the sources give no power, the role proposes and the main session decides. Who approves a merge, a deploy, a tag, a store submission or a message is in [decisions-and-approvals.md](../decisions-and-approvals.md#code-and-releases).

| Role                         | Decides alone                                                                               | Needs approval from                                                                                                                          | Hands over to                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| release-manager              | The next version number, the conditions a surface must meet, the order of the release steps | Founder, to create a tag, sign with real keys, publish, or name the public front repository                                                  | devops-engineer for workflows; backup-disaster-recovery-engineer for the rollback runbook |
| app-store-release-specialist | Whether a store requirement is met, failed or unknown                                       | Founder, to submit, reply to a reviewer, or change a live listing; legal-compliance-reviewer for policy wording                              | mobile-engineer and the two extension engineers for files in their apps                   |
| release-readiness-auditor    | Its verdict and the shortest path to "go"                                                   | Nobody. It cannot release, and it cannot close a blocker                                                                                     | qa-lead for missing evidence; founder-chief-of-staff for founder steps                    |
| launch-operations-manager    | The order of the checklist and its critical path                                            | Founder, for the launch date and every public step                                                                                           | The owner of each item; release-readiness-auditor for the verdict                         |
| beta-testing-coordinator     | The rules for a test group and the questions it answers                                     | Founder, to invite, message or upload to a test channel                                                                                      | qa-lead to reproduce; customer-feedback-analyst for themes                                |
| user-onboarding-engineer     | The smallest change that makes a first-run step work                                        | identity-access-security-engineer, before any sign-in or session change is committed; product-manager, for a change in what the product does | accessibility-specialist, localization-specialist, the test engineer of the surface       |

Three limits follow from the sources:

- **Preparing a release and judging it are separate.** release-manager prepares and release-readiness-auditor judges.
- **A web deploy is not this department's to start.** Hosting belongs to the security and infrastructure department, and infrastructure-engineer or devops-engineer prepares the deploy. In a launch, release-manager keeps the order of the steps, and the web part follows R-03: build first, then migrate, then promote (`docs/runbooks/release-rollback.md`).
- **A label is a claim.** An entry in `apps/web/lib/surface-status.ts` changes when a person can install the version and its record exists (`docs/runbooks/public-launch.md`, "Go or no-go: every surface"), not when the code is ready. For the CLI, D-2026-12-01-11 set a different rule, and the difference is one of the "Open decisions" in that runbook.

## Escalation

The general table is in [decisions-and-approvals.md](../decisions-and-approvals.md#escalation-by-situation). This department differs in these cases.

- **A bad version is already public.** Go to the "pull" or "rollback" section of the surface's runbook, and give the founder the exact step. A published version number is never used again.
- **A store refuses a submission.** Stop. app-store-release-specialist quotes the finding and drafts the answer. The founder sends it.
- **The verdict is "no-go" and the date is close.** The date moves or the scope shrinks, and the founder decides which. The conditions do not change.
- **A tester reports lost data, wrong charges or another person's content.** Skip the beta route: use the severity table in `docs/runbooks/support-operations.md`, section 9.
- **Evidence was made on another build.** Treat the condition as unknown and ask qa-lead for a new run.

## If a person takes over

[organization.md](../organization.md#when-a-person-takes-over-a-role) has the general steps. No hiring plan is recorded, so what follows is a suggestion.

**Combine the roles into one job.** A first release manager can hold versions, stores, the beta and the launch checklist. Two roles stay out: release-readiness-auditor, because nobody judges their own release, and user-onboarding-engineer, which is product engineering and fits an app engineer.

**Access.**

| Access                                                           | Given                                                                                                                               |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Repository, with pull requests                                   | Yes                                                                                                                                 |
| Console role                                                     | None by default. No role is meant for releases, and an account holds only one. Operations or Engineering would add kill switches    |
| Signing keys, store accounts, the release environments on GitHub | Held by the founder. `docs/architecture/release-architecture.md`, section 7, lists each credential. No rule for sharing them exists |
| Tester data                                                      | The private place the founder names, never the repository                                                                           |

**First week, in order.** Start with the release manager row in [the company page](../README.md#what-to-read-first-by-job). Then read:

1. `docs/runbooks/public-launch.md`, whole. It holds the launch process, the go or no-go tables and the open decisions.
2. Blockers 14, 35, 36 and 38 in `audit/blockers/`: the published CLI, Chrome, Android screenshots, and Desktop, which has never been released.
3. `docs/development/ci-and-deploys.md`, for the workflows that exist and which are switched off.
4. `docs/runbooks/private-repository.md`. When the repository becomes private, releases are to be signed on our own Mac. That is decided and not done.
5. The entries marked "[Release]" in `audit/decisions/founder-actions.md`.

**First tasks.**

- Refresh the "every surface" table in the launch runbook. Its cells were read in the repository only, so open each store page and release yourself.
- Prepare the next CLI release up to the tag, following `docs/runbooks/cli-release.md`. Blocker 14 holds back Desktop and VS Code as well.
- Settle RELEASE-TAG-PROBE-RUNBOOK-CONFLICT-01 in `audit/registers/known-flaws.md` with devops-engineer: the check and the runbook ask for different tag rules.

**What the agents keep doing.** Version and changelog edits, release checks, store policy research, the checklist, draft replies to reviewers, and an independent verdict before every release. The person talks to stores and testers once the founder hands that over in writing, and decides the release calendar with the founder.

## Known gaps

- No Free journey is recorded as seen working in production on any surface (`docs/runbooks/public-launch.md`, "What is true today"). Closing that needs the founder's word, because Free checks were limited to local builds.
- The in-product release notes have no December entry yet (`docs/runbooks/public-launch.md`, "Release communications").

## Related documents

- `docs/architecture/release-architecture.md`: what is deployed how, release order and rollback order.
- `docs/runbooks/release-rollback.md`: how production goes back to an earlier version.
- [quality.md](quality.md): who produces the evidence a release rests on.
- [marketing.md](marketing.md): who writes the listings and the launch copy.
