# Security and infrastructure department

Status: Current
Owner: application-security-engineer
Last updated: 2026-12-26

This department keeps the product safe, running and recoverable. Its eleven roles review risky changes, fix security and privacy faults, run the automatic checks and hosting configuration, watch for incidents, and make sure that data can be restored.

No target or regular report is recorded for it. Two things can be read today: whether each security statement has a proof (`pnpm check:security-claims`), and what the restore drills returned (`docs/runbooks/database-backup-restore.md`, "Restore drill log"). The weekly rollback drill has no result to read yet, because it lacks its credentials (`docs/runbooks/release-rollback.md`, "The drill").

[roles/README.md](README.md) explains how to read this page. The department has two lead roles: application-security-engineer for security and infrastructure-engineer for infrastructure. Both stand beside the main session, and the first one holds this page. Management titles have no agent of their own: see "Founder title map" in `.agents/skills/agent-workforce/references/roster.md`.

## Roles

Each name links to the full definition. "Done when" adds to the general meaning of done in `AGENTS.md` section 13.

| Role                                                                                                                      | Accountable for                                                                           | Documents it maintains                                                                                                                                                                                                                   | Needs from others                                                                                     | Done when                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [application-security-engineer](../../../.claude/agents/security-infrastructure/application-security-engineer.md)         | Vulnerabilities, outbound traffic, secrets in code, tool permissions, threat models       | `docs/security/`, `SECURITY.md`, `docs/architecture/trust-boundaries.md`, `apps/extension/docs/threat-model.md`                                                                                                                          | The change or report to review, before it is committed; policy wording from legal-compliance-reviewer | Every finding has a path and a trigger, and every fix has a test that failed before it        |
| [identity-access-security-engineer](../../../.claude/agents/security-infrastructure/identity-access-security-engineer.md) | Who can sign in, for how long, and what they reach                                        | None of its own; returns changes to `docs/architecture/auth-and-authorization.md`                                                                                                                                                        | Row access rules from database-engineer; sign-in screens from the app engineers                       | A test shows both the allowed and the refused request, including one from another workspace   |
| [privacy-engineer](../../../.claude/agents/security-infrastructure/privacy-engineer.md)                                   | What we keep about people, how long, with whose consent, and how it is exported or erased | None of its own; returns changes to `docs/architecture/RETENTION_MATRIX.md`                                                                                                                                                              | Every new data field or provider, before it ships; page wording from legal-compliance-reviewer        | The data is shown kept, refused or gone in every copy, backups included                       |
| [cloud-security-engineer](../../../.claude/agents/security-infrastructure/cloud-security-engineer.md)                     | Vendor accounts, token scopes, where secrets live, repository settings                    | `.github/rulesets/README.md`                                                                                                                                                                                                             | The live settings, which only the founder can read                                                    | Each credential has a holder, a scope and one reader, and unknown settings are marked unknown |
| [devops-engineer](../../../.claude/agents/security-infrastructure/devops-engineer.md)                                     | CI, the automatic checks, workflows, agent configuration, lockfiles                       | `docs/development/ci-and-deploys.md`, `docs/agent-context/`                                                                                                                                                                              | A product fix from the owner of the code when a check finds a real fault                              | The check fails without the fix and passes with it, run alone, and no exception list grew     |
| [infrastructure-engineer](../../../.claude/agents/security-infrastructure/infrastructure-engineer.md)                     | Hosting, environments, settings, the cron schedule, vendor seams                          | `docs/runbooks/vendor-migration.md`, `docs/runbooks/web-container-portability-drill.md`, `docs/runbooks/break-glass-production-access.md`, `docs/runbooks/pre-launch-cost-posture.md`, `docs/runbooks/infrastructure-cost-allocation.md` | Schedule needs from the reliability and performance roles                                             | The settings check passes, the service started locally, and the founder steps are listed      |
| [site-reliability-engineer](../../../.claude/agents/security-infrastructure/site-reliability-engineer.md)                 | Monitoring, alerts, service objectives, incidents                                         | `docs/runbooks/incident-response.md`, `docs/runbooks/incident-communication.md`, `docs/runbooks/incident-postmortem-template.md`, `docs/runbooks/personal-data-breach.md`, blockers 32 and 37                                            | Logs and figures from production, which the founder supplies                                          | The cause is shown with data or a reproduction, and the new alert was seen firing             |
| [backup-disaster-recovery-engineer](../../../.claude/agents/security-infrastructure/backup-disaster-recovery-engineer.md) | Backups, restores, rollbacks, continuity                                                  | `docs/runbooks/database-backup-restore.md`, `docs/runbooks/release-rollback.md`, `docs/runbooks/business-continuity.md`, blockers 31, 33 and 34                                                                                          | The provider's retention setting; a founder who runs the live drill                                   | The restore was drilled and dated. An undrilled step stays "never verified"                   |
| [performance-optimization-engineer](../../../.claude/agents/security-infrastructure/performance-optimization-engineer.md) | Slow paths, heavy queries, page weight, wasteful jobs                                     | `docs/runbooks/capacity-and-load-testing.md`                                                                                                                                                                                             | Load scenarios from performance-test-engineer; indexes from database-engineer                         | The same measurement, taken before and after, shows the gain                                  |
| [trust-safety-specialist](../../../.claude/agents/security-infrastructure/trust-safety-specialist.md)                     | Abuse of the Free plan, the age rule, content reports                                     | None of its own; returns changes to `docs/security/security.md`                                                                                                                                                                          | Limit values from billing-subscription-engineer; support answers for refused users                    | The server refuses the abusive case and still serves the honest one                           |
| [security-auditor](../../../.claude/agents/security-infrastructure/security-auditor.md)                                   | Trying to break a finished security fix                                                   | None. It writes nothing                                                                                                                                                                                                                  | The finished change and the policy it must meet                                                       | Every claim has a verdict and a real attempt to get around it                                 |

## Decisions

"Decides alone" means inside the paths its brief grants. Where the sources give no power, the role proposes and the main session decides. Merges, deploys, production changes, spending and messages follow [decisions-and-approvals.md](../decisions-and-approvals.md) and are not repeated here.

| Role                              | Decides alone                                                    | Needs approval from                                                                                                                                                         | Hands over to                                                                             |
| --------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| application-security-engineer     | How severe a finding is and how to fix it                        | legal-compliance-reviewer, when a fix changes a sentence on a public page                                                                                                   | devops-engineer for the logic of a check; the owning engineer for a fix outside its paths |
| identity-access-security-engineer | How sessions, tokens and access checks are built                 | Founder, to raise a session lifetime (R-10), buy an identity feature or alter the provider's settings                                                                       | database-engineer for access rules in the database                                        |
| privacy-engineer                  | What a piece of data needs and how erasure reaches each copy     | Founder, to turn on a deletion job in production; legal-compliance-reviewer for wording and the list of subprocessors                                                       | technical-documentation-engineer for the retention table                                  |
| cloud-security-engineer           | Whether a scope is wider than its reader needs                   | Founder, for every token, console, ruleset and trust change                                                                                                                 | devops-engineer for workflow steps, which it then reviews                                 |
| devops-engineer                   | The cause of a failing check and its repair                      | application-security-engineer or identity-access-security-engineer, for a security check; cloud-security-engineer, for workflow permissions; founder, for a paid remote run | The owning engineer when the product is wrong                                             |
| infrastructure-engineer           | Configuration kept in the repository                             | Founder, for vendor settings, plans, accounts and the relay (R-02)                                                                                                          | backend-engineer for the code of a job                                                    |
| site-reliability-engineer         | The cause of an incident, and which signal should have caught it | Founder, to page users, post a status notice or buy a pager; legal-compliance-reviewer for breach notices                                                                   | infrastructure-engineer for a schedule; backup-disaster-recovery-engineer for recovery    |
| backup-disaster-recovery-engineer | Whether a recovery step counts as proven                         | Founder, to run a drill on a hosted database, restore, or publish a recovery objective                                                                                      | application-security-engineer for restoring keys                                          |
| performance-optimization-engineer | Which bottleneck to fix first, from the measurement              | The owner of the code, for a fix outside the brief                                                                                                                          | infrastructure-engineer, database-engineer, ai-platform-engineer                          |
| trust-safety-specialist           | The abuse case and the control against it                        | Founder, to ban, suspend or message a real account, or to change a limit                                                                                                    | billing-subscription-engineer for quota code                                              |
| security-auditor                  | Its verdict per claim: holds, bypassed, partly holds, unknown    | Nobody. It has no power to accept a change: the main session does                                                                                                           | The engineer who made the fix                                                             |

Two rules shape these rows. The person or role that made a security fix never passes it: security-auditor tries to break it first (roster, rule 10). And nobody in this department makes a check easier so that a change passes (`AGENTS.md` section 2).

## Escalation

The general table is in [decisions-and-approvals.md](../decisions-and-approvals.md#escalation-by-situation). This department differs in these cases.

- **A secret was printed, committed or shown.** Treat it as known to others. Do not copy the value. cloud-security-engineer lists who holds it and what it reaches, and the founder rotates it.
- **The auditor gets around a fix.** The fix is not accepted. It returns to its author and is tried again. The finding stays open until then.
- **A local environment can reach production.** Stop that test and use a fake store. Storage now refuses this in code, but DEV-LOCAL-ENV-PRODUCTION-STORAGE-01 in `audit/registers/known-flaws.md` stays open until the refusal is seen in a real run.
- **The alarm itself is broken.** Alerts inside the product fail together with the product (INFRA-58). Tell the lead at once, because nobody else will notice.
- **A drill cannot run.** Say so and keep the recovery figure unknown. The scheduled rollback drill waits for a credential today (CI-ROLLBACK-DRILL-CONFIG-MISSING-01).

## If a person takes over

[organization.md](../organization.md#when-a-person-takes-over-a-role) has the general steps. No hiring plan is recorded, so what follows is a suggestion based on which roles share documents.

**Combine the roles into two jobs.**

1. A security and privacy engineer: application security, identity, privacy, cloud security, trust and safety.
2. A reliability engineer: devops, infrastructure, site reliability, backup, performance.

Keep security-auditor apart from both. If one person holds the first job, the agent keeps auditing that person's fixes.

**Access.**

| Access                                                        | Security and privacy                                                                                   | Reliability                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Repository, with pull requests                                | Yes                                                                                                    | Yes                                                          |
| Console role                                                  | None fits: only the founder reads the full audit log. A read-only auditor is planned (D-2026-12-10-05) | Operations: service health, kill switches, platform controls |
| Alerts                                                        | No                                                                                                     | Yes, by an entry in `AGI_ONCALL_ROTATION`                    |
| Vendor consoles, production secrets, the server's own account | Held by the founder. No rule for sharing them exists                                                   | The same                                                     |

**First week, in order.** Start with the row for your job in [the company page](../README.md#what-to-read-first-by-job). Then read:

1. Blockers 31, 32, 33, 34 and 37 in `audit/blockers/`.
2. `docs/MAC_STUDIO_SETUP.md` and `docs/runbooks/self-host.md`. The move to our own machine is decided (D-2026-12-25-02) and prepared, and not done. Production still runs on Vercel and Neon.
3. `docs/runbooks/post-launch-maintenance.md`, for the weekly and yearly work.
4. The security, privacy and infrastructure rows of `audit/registers/known-flaws.md`, searched by path.

**First tasks.**

- Read the last run of every scheduled workflow and record each failure. The maintenance runbook has the steps.
- Security: compare `SECURITY.md` with D-2026-12-02-22, which says that no page promises a reply time for security reports.
- Reliability: write the founder a dated list of what is still missing for one alert to arrive from outside the deployment. Start from `docs/runbooks/incident-response.md`, "Setup (founder)".

**What the agents keep doing.** First review of every risky change, the search for the same fault on other surfaces, guard repairs, drafts of runbooks and incident reports, and the audit of each fix. The person decides severity and priority, and reviews high-risk changes. That last point needs a second maintainer in the branch rules (`.github/rulesets/README.md`, "One maintainer").

## Known gaps

- None of the eleven role files names `docs/MAC_STUDIO_SETUP.md` or `docs/runbooks/self-host.md`, and the roster gives neither to a role. Until it does, a brief about the server must name them. By subject they are infrastructure-engineer's, and the restore part is backup-disaster-recovery-engineer's.
- No on-call rotation is confirmed (`audit/blockers/32-incident-response-open-gaps.md`), and no document names a substitute for the founder.
- Who reviews an appeal against a suspension is not written down (`docs/runbooks/admin-surfaces.md`, "Suspending an account, and answering an appeal").

## Related documents

- `docs/security/security.md` and `docs/security/vulnerability-management.md`: the rules and the path of a finding.
- `docs/architecture/infrastructure.md`: what runs where.
- `docs/runbooks/incident-response.md`: what to do when the product is down.
