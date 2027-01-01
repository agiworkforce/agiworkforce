# The company

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-26

Start here if you have just joined AGI Workforce. This page says what we build, what we are working
towards now, which principles bind everybody, and which documents to open first for your job. It is
an entry page: each fact it mentions has another owner, and that owner wins when the two disagree.

What this folder owns:

| Page                                                     | Answers                                                                            |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [organization.md](organization.md)                       | Who does what: the founder, the agent departments, the staff roles, subject owners |
| [decisions-and-approvals.md](decisions-and-approvals.md) | Who decides, what always needs the founder, how to escalate and how to hand over   |
| [roles/README.md](roles/README.md)                       | How a role is described, and one page per department                               |
| [documentation-map.md](documentation-map.md)             | Every subject and the one document that holds it                                   |

What it does not own: what the product is (`docs/product/definition.md`), how the system is built
(`ARCHITECTURE.md`), how to work in the repository (`CONTRIBUTING.md`), and how a task is carried
out (`docs/runbooks/`). The contract every coding agent and every person follows is `AGENTS.md`.

These pages hold no person's name, no account and no business figure. The repository is public
today. Costs, margins, revenue and partners live in a private archive outside it (D-2026-12-02-18,
`docs/decisions/2026-12-02-founder-decisions.md`).

## What the company is for

AGI Workforce builds AGI, one AI application suite on six surfaces: web, desktop, mobile, Chrome,
VS Code and the command line. We do not train models. We build the application around them: chat,
tools, memory, files, code, browser work, permissions and recovery, working the same way for
whichever model a person picks. People also choose where a model runs: on their own device, with
their own provider key, or on our Managed Cloud. Nothing moves between those three without their
say. The full statement is the Vision section of `docs/product/definition.md`.

**There is no recorded mission statement.** The about page has a section with the id `mission`
(`apps/web/app/about/page.tsx`), but it lists three product rules, not a purpose. A one-sentence
mission is the founder's to write. Until it exists, use the Vision and do not make one up.

## What we are working towards now

**The current objective is the public Free launch**: the Free product, public on all six surfaces.
`PLAN.md`, Current phase, owns it. One conflict is still open there: older records say one
surface at a time, web first, while the 2026-12-04 charter works on all six. The order of work
inside the launch is fixed (`AGENTS.md` section 13):

1. Release blockers: `audit/blockers/`.
2. The demo journeys: `docs/product/demo-journeys.md`.
3. Parity with the leading products, then polish.

`audit/plan/waves.md` is the generated order of the blocker files and the capability ledger. Defects
are ranked by `node scripts/check-audit-progress.mjs`, and capability and interface gaps are in `audit/registers/`. 2027-01-01 is an internal
target for the launch. No decision record sets it and it has not been announced, so never name it in
public text.

Four facts prevent common mistakes:

- **The live product cannot serve accounts now.** The production database is recorded as paused until about
  2027-01-01. Public pages answer; sign-in, chat, support cases and the staff console cannot be relied on. Current
  state: `docs/architecture/infrastructure.md`, "Where production runs today".

- **On `main` is not in production.** Production web serves an older merge than `main`, and database
  changes reach it only by hand. Read `scripts/config/production-migrations-applied.json` and
  `docs/architecture/release-architecture.md` before saying that something is live.
- **Nothing is sold yet.** No paid plan is sold before 2027-01-01 (R-07,
  `docs/decisions/2026-11-28-recorded-founder-instructions.md`).
- **A move is decided, not done.** The live product is to run on our own Mac Studio and the
  repository is to become private (D-2026-12-24-08, D-2026-12-25-02). Today production still runs on
  Vercel and Neon, and the repository is still public.

### Objectives without a recorded target

These matter to every company, and ours has no recorded number or date for them. Do not infer one.

| Objective                    | What exists today                                                                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Users, activation, retention | Definitions and data sources: `docs/product/success-metrics.md`. No target                                                                          |
| Revenue and first customers  | Conditions, not targets: `docs/product/commercial.md`; proposed first-customer experiments, none started: `audit/plan/first-customer-validation.md` |
| Public launch date           | Open question in `docs/product/definition.md`, Open founder questions                                                                               |
| Speed and availability       | Targets do exist: `docs/product/non-functional-requirements.md` names the owner of each and marks the gaps                                          |
| Capacity                     | A design target in `AGENTS.md` section 8. No load test has been run                                                                                 |
| Hiring                       | None. Only the staff roles of the console are defined ([organization.md](organization.md#staff-roles-for-people))                                   |

What comes after the launch is in `docs/product/roadmap.md`. It is a planning view, not a promise.

## Operating principles

One line each. The owner holds the rule itself.

| Principle                                                                                   | Owner                                                          |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Never invent a fact, a result or a status. Mark what you could not verify                   | `AGENTS.md` section 1                                          |
| One owner per fact. When two sources disagree, find the wrong one and fix it                | `AGENTS.md` sections 2 and 3                                   |
| The founder gives direction; the agents own the engineering                                 | `AGENTS.md` section 10, D-2026-12-02-02                        |
| The harness is the product: it works alike for any model, on every surface                  | `AGENTS.md` section 10, D-2026-12-02-03                        |
| Follow what ChatGPT, Claude and Gemini have settled, from the principle and never the code  | `docs/product/competitive-guidance.md`                         |
| Any model, any provider, one subscription, free local use, clear execution boundaries       | `knowledge-base/10-requirements/principles.md`, PR-1 to PR-5   |
| Local, own-key and Managed Cloud data stay apart. Security fails closed                     | `AGENTS.md` section 6, `docs/architecture/trust-boundaries.md` |
| Nothing irreversible happens to a user's data without a question that names the consequence | `AGENTS.md` section 9                                          |
| "Done" names the level reached, from implemented to seen in production                      | `AGENTS.md` section 13                                         |
| A rule that matters becomes an automatic check, not a paragraph                             | `docs/standards/README.md`                                     |

## Business model

Free is open to every signed-in account. Paid plans, purchased credits and business contracts are
the planned income. `docs/product/commercial.md` owns the model and its conditions. Plan names,
prices and allowances live in code only: `packages/contracts/types/src/billing-catalog.ts` and
`packages/contracts/types/src/managed-usage-limits.ts`. Use that costs us nothing, such as a local
model, is never charged for (D-2026-11-30-28).

Buying credits without a plan is implemented on `main`, switched off and awaiting a production
migration (D-2026-12-24-06, `docs/runbooks/release-rollback.md`).

## How company knowledge is organised

- **`docs/`** holds what is true and meant to last, in tiers. `docs/README.md` lists the tiers and
  [documentation-map.md](documentation-map.md) finds a subject.
- **`audit/`** holds what is not finished: blockers, defects, gaps, open questions, founder actions.
  `audit/README.md` is its index. A file there is deleted when its work is done.
- **`knowledge-base/`** is the product reference: every feature, surface and system, with the
  evidence for it. Many pages are generated, so read `knowledge-base/README.md` before editing one.
- **`docs/decisions/`** holds what was decided and why, each with an ID such as `D-2026-12-25-02`.
- **`docs/work/`** is temporary. Never cite it as the only source of a fact.
- **Git** holds history. Documents describe the present.

`docs/standards/documentation.md` says where each kind of knowledge goes. If two documents contradict each
other, do not pick the convenient one: tell the owner of the subject, or record it in
`audit/registers/contradictions.md`.

Two words need care. A document that says **implemented** means the code exists. **Seen working**
means somebody ran it like a user and recorded that. `knowledge-base/00-start/evidence-and-status.md`
explains the evidence words, and `knowledge-base/00-start/glossary.md` the product words.

## What to read first, by job

Everybody reads four things on the first day: this page,
[decisions-and-approvals.md](decisions-and-approvals.md), `AGENTS.md`, and
`knowledge-base/00-start/product-overview.md`. Then follow your row, in order. The department page
in [roles/](roles/README.md) says what the role owns.

| If you are a ...   | Read these first, in this order                                                                                                                                                                                                                                                                                                                                       | Department page                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Product manager    | `docs/product/definition.md`; `docs/product/requirements.md` (sections 1 to 5, then your area); `docs/specs/README.md` (how to write a spec, or PRD); `docs/product/roadmap.md`; `docs/product/success-metrics.md`; `audit/decisions/open-questions.md`                                                                                                               | [product](roles/product.md)                                     |
| Designer           | `docs/product/experience-contract.md`; `docs/standards/ui-colour-and-interaction.md`; `docs/standards/product-copy.md`; `.agents/skills/agiworkforce-design/SKILL.md`; `audit/registers/ui-gaps.md`                                                                                                                                                                   | [design](roles/design.md)                                       |
| Architect          | `ARCHITECTURE.md`; `docs/architecture/overview.md`; `docs/architecture/trust-boundaries.md`; `docs/architecture/services-and-dependencies.md`; `docs/decisions/README.md`                                                                                                                                                                                             | [leadership](roles/leadership.md)                               |
| Backend engineer   | `CONTRIBUTING.md`; `knowledge-base/60-engineering/development-setup.md`; `knowledge-base/30-surfaces/web.md`; `docs/architecture/chat-turn-pipeline.md`; `docs/architecture/auth-and-authorization.md`; `docs/standards/http-api-surface.md`; `docs/architecture/database.md`; `docs/architecture/background-work-and-events.md`; `docs/standards/service-layer.md`   | [platform](roles/platform.md)                                   |
| App engineer       | `CONTRIBUTING.md`; the page of your app in `knowledge-base/30-surfaces/` and its README under `apps/` where it has one; `docs/development/local-test-accounts.md`; `docs/development/troubleshooting.md`                                                                                                                                                              | [apps](roles/apps.md)                                           |
| AI engineer        | `docs/architecture/model-registry.md`; `docs/architecture/provider-routing.md`; `docs/architecture/agent-runtime.md`; `docs/architecture/memory-and-context.md`; `docs/security/security.md` (section 1.1, tool approvals); `docs/architecture/extensions.md` (MCP and skills); `tools/evals/README.md`; `docs/runbooks/model-lifecycle.md`                           | [platform](roles/platform.md)                                   |
| QA engineer        | `docs/standards/qa-governance.md`; `knowledge-base/70-qa/start-here/rules.md`; `docs/qa/README.md`; `knowledge-base/70-qa/start-here/free-launch-readiness.md`; the evidence records in `audit/ledger/verification-records.jsonl`                                                                                                                                     | [quality](roles/quality.md)                                     |
| Security engineer  | `docs/security/threat-model.md`; `docs/security/security.md` (section 1 first); `docs/security/secrets-and-encryption.md`; `docs/security/vulnerability-management.md`; `docs/architecture/trust-boundaries.md`; `docs/architecture/auth-and-authorization.md`; `docs/runbooks/break-glass-production-access.md`                                                      | [security and infrastructure](roles/security-infrastructure.md) |
| SRE                | `docs/architecture/infrastructure.md`; `docs/runbooks/incident-response.md`; `docs/runbooks/provider-outage.md`; `docs/architecture/release-architecture.md` ("Current state" and section 12); `docs/runbooks/release-rollback.md`; `docs/runbooks/database-backup-restore.md`; `docs/runbooks/business-continuity.md`; `knowledge-base/60-engineering/monitoring.md` | [security and infrastructure](roles/security-infrastructure.md) |
| Data analyst       | `docs/product/success-metrics.md`; `docs/architecture/data-and-analytics.md`; `docs/runbooks/admin-surfaces.md`; `docs/architecture/administration.md`                                                                                                                                                                                                                | [business](roles/business.md)                                   |
| Support specialist | `docs/runbooks/support-operations.md`; `apps/web/content/support/`; `apps/web/content/support/known-limitations.md`; `docs/runbooks/billing-support-and-refunds.md`; `docs/runbooks/incident-communication.md`; `docs/standards/product-copy.md`                                                                                                                      | [support](roles/support.md)                                     |
| Finance operations | `docs/product/commercial.md`; `docs/architecture/billing-and-pricing.md`; `docs/architecture/cost-accounting.md`; `docs/runbooks/billing-support-and-refunds.md`; `docs/runbooks/infrastructure-cost-allocation.md`                                                                                                                                                   | [business](roles/business.md)                                   |
| Product marketer   | `docs/marketing/README.md` (the claims gate first); `docs/marketing/demo-readiness.md`; `docs/marketing/positioning.md`; `docs/product/definition.md` ("Company And Go-To-Market Strategy"); `docs/runbooks/public-launch.md`; `docs/standards/product-copy.md`                                                                                                       | [marketing](roles/marketing.md)                                 |
| Release manager    | `docs/architecture/release-architecture.md`; `docs/runbooks/public-launch.md`; `audit/blockers/`; the runbook of the surface, such as `docs/runbooks/cli-release.md`; `docs/runbooks/release-rollback.md`                                                                                                                                                             | [release](roles/release.md)                                     |

## Related documents

- `docs/README.md`: the root documentation index and its tiers.
- `docs/agent-context/README.md`: the same routing for coding agents.
- `docs/standards/working-method.md`: how to carry out any task here.
