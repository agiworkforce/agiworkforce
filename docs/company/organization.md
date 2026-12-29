# Organization

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-26

How the company is structured, who is accountable for each subject, and how a person joins a
structure that today is mostly AI agents.

This page owns the department view, the map between our three sets of role names, the ownership
matrix, and the way a person takes over a role. It does not own:

- the exact files each specialist may write: `.agents/skills/agent-workforce/references/roster.md`;
- who approves what: [decisions-and-approvals.md](decisions-and-approvals.md);
- the detail of one department: its page in [roles/](roles/README.md);
- what a staff member may do in the console: `docs/specs/ceo-dashboard/staff-roles.md`.

## The structure in one minute

There are three layers.

1. **The founder** is one person. The founder sets the direction, decides what
   `AGENTS.md` section 10 reserves, and approves every outward step.
2. **The main agent session** is the Claude Code session the founder talks to. It is the only
   coordinator. It splits the work, briefs the specialists, checks what they return, and commits.
3. **The specialists** are 90 AI roles in twelve departments. Each is one file in
   `.claude/agents/<department>/`. A specialist answers one question, writes only the paths its
   brief grants, and reports back. It never starts another agent, commits, or acts outside the
   repository.

Count them with `ls .claude/agents/*/*.md | wc -l`. Five general profiles sit directly in
`.claude/agents/`. They cover searches, independent review, and files no specialist owns.

A specialist is not a running service. It exists while a session works, and starts each task with
no memory of the last one ([Claude Code subagents](https://code.claude.com/docs/en/sub-agents), read
2026-12-26). That is why knowledge must be in the repository and not in a chat.

**People.** The founder is the only person whose role is recorded. The product already has five
staff roles for future employees ([below](#staff-roles-for-people)). No hiring plan is recorded.

```mermaid
flowchart TD
  F["Founder: direction, approvals, outward steps"]
  M["Main agent session: the only coordinator"]
  F --> M
  subgraph plan["Direction and planning"]
    L["Leadership (5)"]
    P["Product (6)"]
    B["Business (6)"]
  end
  subgraph build["Building"]
    PL["Platform (11)"]
    A["Apps (9)"]
    D["Design (5)"]
  end
  subgraph protect["Protecting and proving"]
    Q["Quality (12)"]
    S["Security and infrastructure (11)"]
    K["Knowledge (5)"]
  end
  subgraph reach["Reaching users"]
    R["Release (6)"]
    MK["Marketing (11)"]
    SU["Support (3)"]
  end
  M --> plan
  M --> build
  M --> protect
  M --> reach
  F -. "grants a staff role" .-> H["Staff: support, finance, operations, engineering, analyst"]
```

## The twelve departments

The number is the count of agent files. Each name links to the department page. A shared path always
goes to the more specific role; the roster settles every overlap.

| Department                                                           | Purpose                                                                | Code it owns                                                                                                                                           | Documents it owns                                                                                                              |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| [Leadership](roles/leadership.md) (5)                                | Ranks work, sets technical direction, keeps the process and the queues | None standing. One role takes cross-owner changes for one wave                                                                                         | `docs/standards/`, `docs/work/`, `audit/decisions/founder-actions.md`, `audit/decisions/founder-decisions.md`, `docs/company/` |
| [Product](roles/product.md) (6)                                      | Decides what the product must do, from evidence and research           | None                                                                                                                                                   | `docs/product/`, `docs/specs/`, `docs/research/`, `audit/registers/capability-gaps.csv`                                        |
| [Design](roles/design.md) (5)                                        | How the product looks, reads and flows, for everyone                   | `packages/ui/ui`, `packages/ui/design-tokens`, `packages/ui/icons`, `packages/ui/i18n`                                                                 | `audit/registers/ui-gaps.csv`                                                                                                  |
| [Knowledge](roles/knowledge.md) (5)                                  | Keeps documentation, decisions and the knowledge base true             | `scripts/dev/`                                                                                                                                         | `ARCHITECTURE.md`, `docs/architecture/`, `docs/decisions/`, `docs/development/`, `knowledge-base/`, `docs/README.md`           |
| [Platform](roles/platform.md) (11)                                   | The server, the data, the models, the agents, connectors and billing   | `apps/web/app/api`, `apps/web/lib` (server side), `apps/web/db/neon`, `packages/ai`, `packages/tools`, `packages/contracts`, `services`, `tools/evals` | `docs/runbooks/enterprise-billing.md` and the other billing, connector and model runbooks                                      |
| [Apps](roles/apps.md) (9)                                            | The six applications and the chat interface they share                 | `apps/web` (pages), `apps/desktop`, `apps/mobile`, `apps/extension`, `apps/extension-vscode`, `apps/cli`, `crates`, `packages/ui/unified-chat`         | `audit/ledger/feature-surface-map.json`                                                                                        |
| [Quality](roles/quality.md) (12)                                     | Finds out whether it works, and proves it                              | `apps/web/e2e`, `apps/web/__tests__/api`, `tools/load-test`, the test folders of each app                                                              | `knowledge-base/70-qa/`, `docs/qa/`, `docs/work/QA_LEDGER.md`                                                                  |
| [Security and infrastructure](roles/security-infrastructure.md) (11) | Keeps the product safe, running and recoverable                        | `.github`, `infrastructure`, `packages/platform/identity`, `packages/platform/observability`, `scripts` (checks)                                       | `docs/security/`, `docs/agent-context/`, the incident, backup, rollback and hosting runbooks                                   |
| [Release](roles/release.md) (6)                                      | Turns verified code into versions people can install                   | `scripts/release`, `public-repos`, onboarding flows                                                                                                    | `CHANGELOG.md`, the release and store runbooks, `docs/runbooks/public-launch.md`                                               |
| [Support](roles/support.md) (3)                                      | Answers users and keeps the help pages true                            | None                                                                                                                                                   | `docs/runbooks/support-operations.md`, `apps/web/content/support/`, `apps/web/content/docs/`                                   |
| [Marketing](roles/marketing.md) (11)                                 | Tells people what the product does, using only proven claims           | `apps/web/lib/marketing-constants.ts`, `apps/web/lib/blog`, `apps/web/lib/seo`                                                                         | `docs/marketing/`, `cookbook/`                                                                                                 |
| [Business](roles/business.md) (6)                                    | Legal text, cost, analysis, vendors, experiments                       | None                                                                                                                                                   | `docs/compliance/`, `docs/runbooks/legal-hold.md`, `docs/runbooks/soc2-evidence.md`                                            |

What goes in, what comes out, and how we see that a department does its job:

| Department                  | Works from                                             | Produces                                                       | Lanes in `docs/agent-context/lanes.json`                                                                                                                                                                   | Measured by                                                                                 |
| --------------------------- | ------------------------------------------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Leadership                  | Blockers, open work, founder answers                   | Ranked priorities, placement decisions, waves, decision briefs | `audit-records` (the founder queues)                                                                                                                                                                       | Open blockers: `node scripts/check-audit-progress.mjs`                                      |
| Product                     | Founder decisions, leader research, feedback, evidence | Requirements with acceptance criteria, specs, a ranked backlog | `audit-records` (the capability gaps)                                                                                                                                                                      | Requirement status in `docs/product/requirements.md`; open gaps in the register             |
| Design                      | Specs, usability findings, the design system           | Designs, components, translations, accessibility fixes         | `audit-records` (the interface gaps)                                                                                                                                                                       | `pnpm check:css-tokens`; accessibility audits on web                                        |
| Knowledge                   | Merged changes, decisions, corrections                 | Architecture and setup documents, decision records             | `repo-operability` (part)                                                                                                                                                                                  | Documentation checks, such as `pnpm check:doc-freshness`                                    |
| Platform                    | Specs, architecture plans, defects                     | Routes, migrations, model routes, connectors, billing          | `web-api-billing`, `enterprise-admin-surface`, `backend-services`, `database-compliance`, `provider-routing`, `contracts-types`                                                                            | Service objectives in `apps/web/lib/server/slo/catalogue.ts`; eval gates in `tools/evals`   |
| Apps                        | Specs, designs, shared contracts                       | Working features on each surface                               | `web-ui`, `desktop-frontend`, `desktop-native`, `mobile-app`, `mobile-native-store`, `chrome-extension`, `vscode-extension`, `cli-app`, `rust-command-registry`, `rust-runtime-protocol`, `chat-artifacts` | Free journeys: `knowledge-base/70-qa/start-here/free-launch-readiness.md`                   |
| Quality                     | Finished changes, journeys, defect reports             | Tests, results, reproduced defects, verdicts                   | `audit-records` (part)                                                                                                                                                                                     | Fresh evidence in `audit/ledger/verification-records.jsonl`                                 |
| Security and infrastructure | High-risk changes, incidents, vendor settings          | Reviews, fixes, checks, workflows, recovery drills             | `release-ci` (part), `repo-operability` (part)                                                                                                                                                             | Security claims backed by a test (`docs/security/security-claims.json`); drill results      |
| Release                     | Verified commits, store rules, blockers                | Versions, release steps, readiness verdicts                    | `release-ci` (part), `repo-operability` (`CHANGELOG.md`)                                                                                                                                                   | Surfaces a person can install today: `apps/web/lib/surface-status.ts` against real releases |
| Support                     | User requests, help articles, known defects            | Answers, article fixes, routed defects                         | None                                                                                                                                                                                                       | Response commitments in `docs/runbooks/support-operations.md`                               |
| Marketing                   | Evidence records, positioning, research                | Drafts the founder publishes                                   | `web-ui` (constants, blog and search code)                                                                                                                                                                 | `docs/product/success-metrics.md`, once there is traffic to measure                         |
| Business                    | Policies of the leaders, cost data, contracts          | Legal text, private cost analysis, vendor records              | `enterprise-admin-surface` (the compliance documents)                                                                                                                                                      | Trust claims reviewed on time: `docs/compliance/trust-claims.json`                          |

No department has a numeric target, and nobody reports these measures on a schedule yet. The
column says where the evidence is, so that a later target has something to stand on.

Lanes are advisory and incomplete. No hook enforces them, and important folders are in none, for
example `apps/desktop/electron` (the public Desktop app), `packages/ai/model-registry` and
`tools/evals`. When no lane fits, the brief names the exact paths.

## One role, three names

You will meet three sets of role names. They were written at different times and mean the same
work. An agent name is exact. A lane role and an `Owner:` line name a group.

| Agent role (exact)                                                                 | Lane role in `lanes.json`                                           | `Owner:` line in documents                                 |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------- |
| principal-software-architect, and the specialist the roster names for the file     | Platform lead                                                       | Platform lead                                              |
| product-manager; product-strategist for commercial scope                           | none                                                                | Product, Product lead, Product (founder)                   |
| market-competitor-researcher                                                       | none                                                                | Product research, Product parity research                  |
| web-frontend-engineer                                                              | Web lead                                                            | Web lead, Web surface maintainers, Web platform            |
| backend-engineer                                                                   | Backend/data owner, Web lead (API routes), Enterprise/platform lead | Web platform (admin), Platform + application maintainers   |
| database-engineer                                                                  | Backend/data owner                                                  | Repository maintainers, on `docs/architecture/database.md` |
| ai-platform-engineer                                                               | Provider/platform owner                                             | Provider/platform, AI platform maintainers                 |
| agent-systems-engineer                                                             | none                                                                | Agent runtime                                              |
| ai-evaluation-engineer                                                             | none                                                                | AI evaluation                                              |
| api-integration-engineer                                                           | none                                                                | Integrations                                               |
| memory-rag-engineer                                                                | none                                                                | Memory and context                                         |
| billing-subscription-engineer                                                      | Billing owner (escalation only)                                     | Founder / billing operator                                 |
| desktop-engineer                                                                   | Desktop lead                                                        | Desktop lead, Desktop and mobile surface maintainers       |
| mobile-engineer, ios-engineer, android-engineer                                    | Mobile lead; Mobile native owner (escalation only)                  | Desktop and mobile surface maintainers                     |
| chrome-extension-engineer, vscode-extension-engineer                               | Extension lead                                                      | Chrome surface                                             |
| cli-engineer                                                                       | CLI lead, Rust platform                                             | Platform lead, on `docs/runbooks/cli-release.md`           |
| cross-platform-integration-engineer                                                | Frontend platform                                                   | Cross-surface parity                                       |
| design-system-engineer                                                             | none                                                                | Design system maintainers                                  |
| application-security-engineer, identity-access-security-engineer, privacy-engineer | Security/privacy lead (escalation only)                             | Security, Platform + security                              |
| devops-engineer, release-manager                                                   | Release owner; Platform lead for `repo-operability`                 | Release owner, Platform/release                            |
| infrastructure-engineer                                                            | none                                                                | Platform/infrastructure                                    |
| legal-compliance-reviewer                                                          | Legal/compliance (escalation only)                                  | Legal/compliance                                           |
| product-marketing-strategist                                                       | none                                                                | Product marketing                                          |
| The Knowledge department and engineering-process-manager                           | Platform lead                                                       | Repository maintainers                                     |

How to use it. For a file, the roster names the role: section "Write-scope precedence". For a
document, the `Owner:` line tells you the group, and this table the role to ask. In GitHub,
`.github/CODEOWNERS` routes every path to the founder. That file says it is provisional until teams
exist, so read it as "who must be able to approve", not "who knows this code".

## Ownership matrix

One subject, one accountable role. That role keeps the subject correct and answers for it.
Supporting roles contribute and are asked before a change. One accountable owner per subject is
common practice; GitLab calls it the
[directly responsible individual](https://handbook.gitlab.com/handbook/people-group/directly-responsible-individuals/)
(read 2026-12-26).

An AI role is never the approver of an irreversible action. Where a founder approval is needed,
[decisions-and-approvals.md](decisions-and-approvals.md) says so.

### Direction and product

| Subject                              | Accountable                  | Supporting                                                   | Document that owns the subject                |
| ------------------------------------ | ---------------------------- | ------------------------------------------------------------ | --------------------------------------------- |
| Company direction and objective      | Founder                      | founder-chief-of-staff, product-strategist                   | `PLAN.md`                                     |
| Weekly priorities and founder queues | founder-chief-of-staff       | technical-program-manager, product-prioritization-specialist | `audit/decisions/founder-actions.md`          |
| Order of open work                   | technical-program-manager    | sprint-planner, test-evidence-analyst                        | `audit/plan/waves.md` (generated)             |
| Requirements and acceptance criteria | product-manager              | product-analyst, qa-lead                                     | `docs/product/requirements.md`                |
| Roadmap                              | product-manager              | product-strategist                                           | `docs/product/roadmap.md`                     |
| Plan scope and commercial model      | product-strategist           | billing-subscription-engineer, finance-cost-analyst          | `docs/product/commercial.md`                  |
| Research on other products           | market-competitor-researcher | product-strategist                                           | `docs/product/competitive-guidance.md`        |
| User experience                      | product-design-engineer      | ux-researcher, user-onboarding-engineer                      | `docs/product/experience-contract.md`         |
| Design system                        | design-system-engineer       | cross-platform-integration-engineer                          | `docs/standards/ui-colour-and-interaction.md` |
| Accessibility                        | accessibility-specialist     | frontend-test-engineer, legal-compliance-reviewer            | `docs/compliance/accessibility.md`            |

### Engineering

| Subject                                    | Accountable                         | Supporting                                                              | Document that owns the subject                    |
| ------------------------------------------ | ----------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------- |
| System architecture                        | principal-software-architect        | technical-documentation-engineer                                        | `ARCHITECTURE.md`                                 |
| HTTP API and server code                   | backend-engineer                    | api-integration-engineer, api-test-engineer                             | `docs/standards/http-api-surface.md`              |
| Scheduled jobs, queue, webhooks and events | backend-engineer                    | api-integration-engineer (webhooks), site-reliability-engineer (alerts) | `docs/architecture/background-work-and-events.md` |
| Database and migrations                    | database-engineer                   | database-administrator, privacy-engineer                                | `docs/architecture/database.md`                   |
| Model catalog and routing                  | ai-platform-engineer                | ai-evaluation-engineer, llm-engineer                                    | `docs/architecture/provider-routing.md`           |
| Model quality                              | ai-evaluation-engineer              | ai-platform-engineer                                                    | `tools/evals/README.md`                           |
| Agent tools, approvals and sandboxes       | agent-systems-engineer              | application-security-engineer                                           | `docs/architecture/agent-runtime.md`              |
| Memory, files and context                  | memory-rag-engineer                 | privacy-engineer                                                        | `docs/architecture/memory-and-context.md`         |
| Connectors                                 | api-integration-engineer            | identity-access-security-engineer                                       | `docs/development/connectors-setup.md`            |
| Billing, credits and usage                 | billing-subscription-engineer       | finance-cost-analyst                                                    | `docs/architecture/billing-and-pricing.md`        |
| Product analytics events                   | data-engineer                       | product-analytics-reporter, privacy-engineer                            | `docs/architecture/data-and-analytics.md`         |
| Web app                                    | web-frontend-engineer               | backend-engineer, frontend-test-engineer                                | `knowledge-base/30-surfaces/web.md`               |
| Desktop app                                | desktop-engineer                    | desktop-test-engineer                                                   | `docs/architecture/desktop.md`                    |
| Mobile app                                 | mobile-engineer                     | ios-engineer, android-engineer, mobile-test-engineer                    | `knowledge-base/30-surfaces/mobile.md`            |
| Chrome extension                           | chrome-extension-engineer           | cross-platform-e2e-engineer                                             | `knowledge-base/30-surfaces/chrome.md`            |
| VS Code extension                          | vscode-extension-engineer           | cli-engineer                                                            | `knowledge-base/30-surfaces/vscode.md`            |
| Command line app                           | cli-engineer                        | release-manager                                                         | `docs/standards/cli-command-surface.md`           |
| Same behaviour on every surface            | cross-platform-integration-engineer | product-analyst                                                         | `audit/ledger/feature-surface-map.json`           |

### Trust, operations and quality

| Subject                            | Accountable                       | Supporting                                    | Document that owns the subject                |
| ---------------------------------- | --------------------------------- | --------------------------------------------- | --------------------------------------------- |
| Application security               | application-security-engineer     | security-auditor, cloud-security-engineer     | `docs/security/security.md`                   |
| Sign-in, sessions and access       | identity-access-security-engineer | backend-engineer                              | `docs/architecture/auth-and-authorization.md` |
| Privacy, retention and deletion    | privacy-engineer                  | database-engineer, legal-compliance-reviewer  | `docs/architecture/RETENTION_MATRIX.md`       |
| Abuse and age rules                | trust-safety-specialist           | billing-subscription-engineer                 | `docs/security/security.md`                   |
| Legal and policy text              | legal-compliance-reviewer         | privacy-engineer, web-frontend-engineer       | `docs/compliance/README.md`                   |
| Checks, CI and agent configuration | devops-engineer                   | developer-experience-engineer                 | `docs/development/ci-and-deploys.md`          |
| Hosting and environments           | infrastructure-engineer           | cloud-security-engineer                       | `docs/architecture/infrastructure.md`         |
| Incidents and monitoring           | site-reliability-engineer         | backend-engineer, customer-support-specialist | `docs/runbooks/incident-response.md`          |
| Backup and recovery                | backup-disaster-recovery-engineer | database-administrator                        | `docs/runbooks/business-continuity.md`        |
| Test strategy                      | qa-lead                           | the test engineer of each surface             | `docs/standards/qa-governance.md`             |
| Evidence that something works      | test-evidence-analyst             | independent-quality-auditor                   | `audit/ledger/verification-records.jsonl`     |

### Release, users and company

| Subject                           | Accountable                  | Supporting                                        | Document that owns the subject                               |
| --------------------------------- | ---------------------------- | ------------------------------------------------- | ------------------------------------------------------------ |
| Versions and releases             | release-manager              | app-store-release-specialist, devops-engineer     | `docs/architecture/release-architecture.md`                  |
| Public launch                     | launch-operations-manager    | release-readiness-auditor, founder-chief-of-staff | `docs/runbooks/public-launch.md`                             |
| Customer support                  | customer-support-specialist  | support-analytics-reporter                        | `docs/runbooks/support-operations.md`                        |
| Help and user documentation       | documentation-specialist     | developer-advocate, for the API pages             | `apps/web/content/support/`                                  |
| Marketing claims and content      | product-marketing-strategist | content-creator, legal-compliance-reviewer        | `docs/marketing/README.md`                                   |
| Search visibility                 | seo-aeo-geo-specialist       | content-creator                                   | `docs/marketing/seo.md`                                      |
| Cost analysis                     | finance-cost-analyst         | ai-platform-engineer, infrastructure-engineer     | `docs/architecture/cost-accounting.md`; figures stay private |
| Vendors                           | business-operations-analyst  | legal-compliance-reviewer, privacy-engineer       | `docs/compliance/vendor-register.md`                         |
| Engineering process and standards | engineering-process-manager  | engineering-standards-auditor                     | `docs/standards/README.md`                                   |
| Decision records                  | technical-decision-recorder  | founder-chief-of-staff                            | `docs/decisions/README.md`                                   |
| Product knowledge base            | project-knowledge-manager    | test-evidence-analyst                             | `knowledge-base/README.md`                                   |

Three more document sets have a writer in the roster ("Write-scope precedence"):

- `docs/company/`: founder-chief-of-staff. The founder stays accountable and approves any change to a
  decision right or an approval. The role a department page names as its owner returns corrections to it.
- `docs/README.md` and `docs/company/documentation-map.md`: project-knowledge-manager.
- `docs/qa/`: qa-lead. Whoever runs a flow returns corrections.

## Staff roles for people

The founder console lets an employee do a defined part of the work without full access. A staff
role is a set of permissions, not a job description. Somebody who works in support gets the support
role, plus the responsibilities on the support department page.

Five roles exist in the code: `STAFF_CONSOLE_ROLES` in
`packages/contracts/cloud-contracts/src/staff-console.ts`. The founder is above them as the platform
administrator, called the CEO in the console, and holds every permission.

| Staff role  | For work such as                                                                   | Department pages to read                                        | Always passes on to the founder                                         |
| ----------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Support     | Answering cases, looking up an account, resetting one account's usage              | [support](roles/support.md)                                     | Escalating a case to engineering, restoring account access              |
| Finance     | Refund reviews, credits, revenue and cost figures                                  | [business](roles/business.md)                                   | Amounts above its limit, changes to the Free programme or to promotions |
| Operations  | Service health, kill switches and platform controls                                | [security and infrastructure](roles/security-infrastructure.md) | Failed jobs that carry customer content                                 |
| Engineering | Feature flags, experiments, kill switches, test accounts, proposing a model change | [platform](roles/platform.md), [apps](roles/apps.md)            | Approving a model change, giving a test account a paid plan             |
| Analyst     | Reading totals and trends, revenue and cost included, never a single account       | [business](roles/business.md), [product](roles/product.md)      | Anything that changes a setting                                         |

- **Permissions.** `apps/web/features/admin/lib/staff-capabilities.ts` maps every admin route to a
  permission. An unmapped route is closed to staff.
- **Limits.** Amounts and daily counts are settings the founder changes. The matrix and its defaults
  are in `docs/specs/ceo-dashboard/staff-roles.md`.
- **Getting in.** A person needs a verified email on the company domain, two-step sign-in, and a role
  the founder granted. The page is `/admin/staff/<role>`; Support also works in `/admin/support`, and
  Finance in `/admin/refunds` and `/admin/support/refunds`. Any other admin page shows "not found".
  The steps are in `docs/runbooks/admin-surfaces.md`, "Give someone a role".
- **Privacy.** No staff role shows chat text (D-2026-12-08-08). Feedback and support messages are
  shown to the roles that answer them.
- **State.** Implemented on `main` and part of the build production serves: PR 682, migration 0470.
  Seen working on a local build only. Whether the company domain setting `AGI_STAFF_EMAIL_DOMAINS` is
  set in production, and whether anybody holds a role there, is not recorded.
- **Planned.** D-2026-12-10-05 replaces the five roles with ten narrower ones, including a read-only
  auditor. That is not built.

The database tables behind this (`staff_roles`, `staff_limits`, `staff_limit_usage`) are registered
under the `roles` domain in `packages/contracts/types/src/domain-registry.json`.

## When a person takes over a role

The structure is ready for people because a role is defined by what it owns, not by who fills it.
A person who takes over a role becomes accountable for its subjects. The agent stays as the
worker that person directs.

### Before the first day (founder)

1. Pick the role or the department, and write its page from the template in
   [roles/README.md](roles/README.md#template-for-a-new-human-role).
2. Decide the smallest access that lets the person work:

   | Access                                                     | How it is given                                                                                        | Default                  |
   | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------ |
   | Read the repository                                        | It is public today. Once it is private, the founder adds the person on GitHub                          | Yes                      |
   | Write to the repository                                    | The founder adds the person as a collaborator. Changes still go through a pull request                 | Engineering roles        |
   | The console                                                | One staff role                                                                                         | Only if the job needs it |
   | Platform administrator                                     | `docs/runbooks/admin-surfaces.md`, "Adding and removing an operator". It reads every account           | No                       |
   | A customer's workspace                                     | A time-limited grant that a second operator approves: `docs/runbooks/break-glass-production-access.md` | No, per case             |
   | Production secrets, the server's own account, signing keys | Held by the founder                                                                                    | No                       |

3. Record who approved the access and why. `docs/runbooks/break-glass-production-access.md` has the
   steps to remove it again. No record exists yet for staff access as a whole.

### First week

| Day | What the person does                                                                                                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Reads the four documents every newcomer reads and the row for the job in [README.md](README.md#what-to-read-first-by-job)                                                                                                                                                                                                                                            |
| 2   | Engineering: sets up the repository with `CONTRIBUTING.md` and `docs/development/local-test-accounts.md`. Others: uses the product as a Free user on the live web app once its database answers (`docs/architecture/infrastructure.md`). Until then, a local build with a seeded Free account, which an engineer sets up (`docs/development/local-test-accounts.md`) |
| 3   | Reads the department page and the agent file of the role, whole. Lists what is unclear or wrong, and corrects it at the owner                                                                                                                                                                                                                                        |
| 4   | Reads the open work of the role: the wave 0 blockers in `audit/plan/waves.md`, the rows of `audit/registers/capability-gaps.csv` and `audit/registers/ui-gaps.csv` whose owner is its area, its defects in `audit/registers/known-flaws.md`, its open questions                                                                                                      |
| 5   | Finishes one small task end to end, with an agent, through a pull request or a support case. Agrees with the founder on what the person now decides alone                                                                                                                                                                                                            |

### What changes and what stays

- **The person decides** what the role page says the role decides alone, and reviews the agent's work
  in that area.
- **The agent keeps** the research, the drafts, the routine checks and the first version of a change.
  The agent file does not change because a person arrived. If the job itself changes, the file does.
- **The founder keeps** everything in "What always needs the founder" until a decision record hands
  part of it over.
- **Update the routing** in the same week: the person's paths in `.github/CODEOWNERS`; the on-call
  setting `AGI_ONCALL_ROTATION` if they answer alerts; and the review count in the branch rules,
  which `.github/rulesets/README.md` raises from zero to one when a second maintainer can review.
- **A second operator closes a real gap.** Access to a customer's workspace needs two people. With
  one operator nobody can approve it, so today that content is not read at all.

## Known gaps

- Lanes miss several folders, as listed above, and nothing enforces them.
- Nobody is recorded as on call. The rotation is a production setting this repository cannot show.
  `docs/runbooks/incident-response.md` explains what an empty one does, and
  `audit/blockers/32-incident-response-open-gaps.md` tracks it.
- The audit log of staff actions is not yet protected against someone who holds the service
  database credential:
  STAFF-AUDIT-OWNER-MUTABLE-01 in `audit/registers/known-flaws.md`.
- Hours, holidays, pay, contracts and leave are not documented anywhere, because no employee is
  recorded.

## Related documents

- `docs/development/agent-workflow.md`: how work is split between people and agents.
- `.agents/skills/orchestrator/SKILL.md`: how the main session chooses and briefs a worker.
- `docs/runbooks/admin-surfaces.md`: every administrative page and who it admits.
- `docs/runbooks/post-launch-maintenance.md`: the recurring work and who owns each part.
