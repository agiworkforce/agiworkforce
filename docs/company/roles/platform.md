# Platform department

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

The platform department builds everything behind the screens: the server and its API, the database,
the models and how a request reaches one, the agent that uses tools, memory and files, connectors,
billing, and product analytics. Two things measure it: the service objectives in
`apps/web/lib/server/slo/catalogue.ts`, and the model quality gate in `tools/evals/gate-policy.json`.
No target is recorded for the department as a whole.

It has eleven roles and no lead agent. principal-software-architect ([leadership](leadership.md))
settles where a change belongs. [README.md](README.md) explains how to read this page.
[organization.md](../organization.md) maps the role names. Job titles such as Data Scientist or
Platform Engineer are in the roster, "Founder title map"
(`.agents/skills/agent-workforce/references/roster.md`).

## Roles

"Maintains" lists what the role may write. The pages of `docs/architecture/` belong to
technical-documentation-engineer, so a platform role sends its corrections there. The exact paths of
every role are in its agent file.

| Role                                                                                               | Accountable for                                                                            | Maintains                                                                                                                                                                     | Needs from others                                     | Done when                                                                                              |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [backend-engineer](../../../.claude/agents/platform/backend-engineer.md)                           | HTTP routes, server libraries, the web proxy, crons, `services/`, admin pages              | `docs/runbooks/admin-surfaces.md`, `docs/runbooks/organization-policy-lockout.md`                                                                                             | A contract, a migration, and the behaviour wanted     | The route was called in the running app and the route checks pass                                      |
| [api-integration-engineer](../../../.claude/agents/platform/api-integration-engineer.md)           | Shared contracts, sync, connectors, OAuth apps, hosted MCP, webhooks                       | `docs/runbooks/connector-oauth-apps.md`, `audit/live-check/skills-connectors-plugins-integration.md`                                                                          | An OAuth app the founder registered                   | A test covers the layer that failed, and every consumer of a changed contract still compiles           |
| [database-engineer](../../../.claude/agents/platform/database-engineer.md)                         | Schema, migrations, access rules between accounts, data integrity                          | `apps/web/db/neon/` with `CORRECTIONS.md`                                                                                                                                     | The data a feature must keep, and for how long        | The migration and its test pass on a local database, and the order against the code is written down    |
| [database-administrator](../../../.claude/agents/platform/database-administrator.md)               | Advice on the hosted database: allowance, connections, roles, restore window, slow queries | `audit/live-check/neon-free-plan-readiness.md`                                                                                                                                | Statistics exports the founder runs                   | Every figure names its export and the provider page it is measured against                             |
| [billing-subscription-engineer](../../../.claude/agents/platform/billing-subscription-engineer.md) | Plans, entitlements, limits, credits, usage counting, Stripe                               | `docs/runbooks/billing-catalog-migration.md`, `docs/runbooks/enterprise-billing.md`, `docs/runbooks/mobile-store-products.md`, `docs/runbooks/billing-support-and-refunds.md` | A recorded decision on the price, plan or limit       | A test failed before the fix, a Stripe test-mode run passed, and every surface shows the owner's value |
| [ai-platform-engineer](../../../.claude/agents/platform/ai-platform-engineer.md)                   | The model catalog, routing, provider adapters, local models                                | `docs/runbooks/free-quota-models.md`, `docs/runbooks/model-lifecycle.md`, `packages/ai/routing/README.md`                                                                     | Gate evidence, and an account or key at the provider  | The generated copies match, and the TypeScript and Rust resolvers agree                                |
| [ai-evaluation-engineer](../../../.claude/agents/platform/ai-evaluation-engineer.md)               | Test sets, baselines, and the gate a model or prompt must pass                             | `tools/evals/README.md`, `tools/evals/gate-policy.json`                                                                                                                       | A paid run the founder allowed                        | The verdict names its run report and its baseline                                                      |
| [llm-engineer](../../../.claude/agents/platform/llm-engineer.md)                                   | System prompts, their versions, tool descriptions                                          | `apps/web/lib/prompts/prompt-manifest.ts`, `published-prompt-versions.json` beside it                                                                                         | A comparison run from ai-evaluation-engineer          | The new version has its digest, the comparison holds, and the version to go back to is named           |
| [agent-systems-engineer](../../../.claude/agents/platform/agent-systems-engineer.md)               | The tool loop, tool approvals, sandboxes, cloud agent runs, failover of a web request      | `docs/runbooks/artifact-sandbox-cloudflare.md`                                                                                                                                | A security review, context from memory-rag-engineer   | A test covers the layer that failed, and the flow ran in the app                                       |
| [memory-rag-engineer](../../../.claude/agents/platform/memory-rag-engineer.md)                     | Memory, context, search over a person's content, files, project knowledge                  | No document of its own                                                                                                                                                        | A schema, and rules for keeping and deleting          | The flow ran in the app, and export, deletion and separation of accounts still hold                    |
| [data-engineer](../../../.claude/agents/platform/data-engineer.md)                                 | Product events: contract, consent check, storage, export                                   | `packages/contracts/types/src/product-analytics.ts`, when granted                                                                                                             | The question the event must answer, the consent rules | One event with consent was stored, one without was dropped, and neither held free text                 |

A role that changes behaviour also corrects its page in `knowledge-base/40-systems/`, when the brief
grants it. Otherwise it returns the correction. customer-support-specialist reviews the support steps of
`docs/runbooks/billing-support-and-refunds.md`. ai-platform-engineer reviews the model and gateway steps
of `docs/runbooks/provider-outage.md`, which site-reliability-engineer writes.

## Decisions

Each role decides, inside its own paths, how to build what was asked, once research settles it
(`AGENTS.md` section 10). Where no source gives a role a power, it proposes and the main session
decides. The approval matrix is in [decisions-and-approvals.md](../decisions-and-approvals.md). This
table adds what is particular to each role.

| Role                          | Decides alone                                                                               | Needs approval from                                                                                                                                                        | Hands over to                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| backend-engineer              | How a route or cron is built, within `docs/standards/http-api-surface.md`                   | application-security-engineer: the proxy's security headers, encryption, outbound traffic. identity-access-security-engineer: sessions                                     | api-test-engineer for route tests                                      |
| api-integration-engineer      | Which layer of an integration is at fault and how to fix it; the shape of a shared contract | identity-access-security-engineer: scopes and credentials. Founder: registering an app, releasing a connector                                                              | cross-platform-integration-engineer, for the surfaces that follow      |
| database-engineer             | The form of a table, index or constraint                                                    | application-security-engineer: every migration and access rule. privacy-engineer and legal-compliance-reviewer: retention and deletion. Founder: applying it to production | The engineer whose code needs the new schema                           |
| database-administrator        | Nothing that changes a system. It has no shell                                              | Founder: every command, plan change or role change                                                                                                                         | database-engineer (migrations), backend-engineer (pool size)           |
| billing-subscription-engineer | How a charge, ledger or limit is made correct and safe to retry                             | application-security-engineer: money paths. Founder: every price, plan, limit, refund term and live Stripe step                                                            | The surface engineers, who only show the values                        |
| ai-platform-engineer          | Catalog inputs, ranking rules and adapter code                                              | application-security-engineer: a new provider route. Founder: promoting or rolling back a model (D-2026-12-08-06)                                                          | cli-engineer, for the Rust copy of the rules                           |
| ai-evaluation-engineer        | Which test set answers the question, and whether the gate passed                            | Founder: any live run that costs money, and any exemption from the gate                                                                                                    | ai-platform-engineer, with the evidence                                |
| llm-engineer                  | The words of a new prompt version. A shipped version is never edited                        | application-security-engineer: how untrusted content is framed. Main session: which version is pinned. Founder: moving the chat prompt customers get                       | agent-systems-engineer, for text inside its files                      |
| agent-systems-engineer        | How the loop, a run or a retry works                                                        | application-security-engineer: sandbox and approval changes, always before commit                                                                                          | desktop-engineer and cli-engineer, for the same fault in their harness |
| memory-rag-engineer           | How content is read, indexed and chosen for an answer                                       | application-security-engineer: separation of accounts. privacy-engineer and legal-compliance-reviewer: keeping and deleting                                                | ai-evaluation-engineer, for search quality                             |
| data-engineer                 | Event names and allowed properties. Never free text                                         | privacy-engineer: consent. legal-compliance-reviewer: how long to keep. Founder: a new analytics vendor                                                                    | product-analytics-reporter, who reads the results                      |

The founder's approval to move the chat prompt is asked for in `audit/decisions/founder-actions.md`,
"[Prompts]". The release of a connector is in the same file, "[Connectors] Release switch".

## Escalation

The general rule is in [decisions-and-approvals.md](../decisions-and-approvals.md). These cases stop
work at once in this department:

- **A value about money has no recorded decision.** Do not pick one. product-strategist writes the
  proposal, and the founder decides.
- **A change would move a Local or own-key item to our cloud.** Stop and go to
  application-security-engineer. The three stay apart (`docs/architecture/trust-boundaries.md`).
- **Production shows a wrong charge, or data from another account.** Go to the founder at once,
  through the main session. Follow `docs/runbooks/incident-response.md`, or
  `docs/runbooks/personal-data-breach.md` for personal data.
- **A migration that was already applied is wrong.** Never edit it. database-engineer adds the next
  numbered file and records the correction in `apps/web/db/neon/CORRECTIONS.md`.
- **A model that people use will be switched off by its maker.** ai-platform-engineer proposes the
  successor at once (`docs/runbooks/model-lifecycle.md`).

## If a person takes over

[organization.md](../organization.md#when-a-person-takes-over-a-role) has the general steps. No
hiring plan is recorded, so the groups below are a suggestion. They follow which roles share code and
reviewers.

| First hire       | Takes these roles together                                                            | Why they fit                                        |
| ---------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Backend engineer | backend-engineer, api-integration-engineer, database-engineer, database-administrator | The same server, contracts and schema               |
| AI engineer      | ai-platform-engineer, ai-evaluation-engineer, llm-engineer, agent-systems-engineer    | One chain, from the choice of a model to the answer |
| Billing engineer | billing-subscription-engineer                                                         | Keep it apart from the person who approves refunds  |

memory-rag-engineer fits either of the first two. data-engineer fits the backend engineer.

**Access.** Write access to the repository, and the Engineering staff role: health, routing
statistics, feature flags, kill switches, test accounts, and proposing a model change. That role
cannot promote a model, grant a plan or see a customer's account
(`docs/specs/ceo-dashboard/staff-roles.md`), and it does not open the background jobs panel: ask the founder to read or
retry a job. Not needed: platform administrator, the production
database, live Stripe keys, provider keys.

**First week, in this order**

1. `AGENTS.md`, then `ARCHITECTURE.md` and `docs/architecture/overview.md`.
2. `docs/architecture/chat-turn-pipeline.md`: the path most of this code serves.
3. `docs/architecture/trust-boundaries.md`, `docs/architecture/auth-and-authorization.md`,
   `docs/architecture/database.md` and `docs/architecture/background-work-and-events.md`.
4. For the AI engineer: the AI engineer row in [docs/company/README.md](../README.md), in order, then
   `docs/security/security.md` section 1.1 and `docs/architecture/extensions.md`. For the
   billing engineer: `docs/architecture/billing-and-pricing.md` and `docs/architecture/credits.md`.
5. The agent file of each role taken over, and its rows in `audit/registers/known-flaws.md`.

**First tasks**

1. Set up and run the web app locally (`knowledge-base/60-engineering/development-setup.md`, steps 1 to 7) with
   a seeded account (`docs/development/local-test-accounts.md`), send one message, and follow it through the code.
2. Close one Low or Medium row of your area, with a test that failed first. The sections are "Web",
   "Billing", "Connectors", and "Models, routing and providers".
3. Read the waiting founder steps of your area in `audit/decisions/founder-actions.md`, and check that
   each command in them is still right.

**What the agents keep doing.** Reproducing defects, writing the failing test and the first version of
a change, running the checks, searching the other surfaces for the same fault, and preparing
production steps as exact commands. The person reviews every change to money, access rules,
migrations and routing before it goes to the founder.

## Known gaps

- Several folders of this department are in no lane, for example `packages/ai/model-registry` and
  `tools/evals`, so a brief must name them (`docs/agent-context/lanes.json`).
- Many family slots serve a model that has not passed the gate. A few were refused by it. Each has a
  dated founder exemption, the `ownerExemption` entry in
  `packages/ai/model-registry/catalog/model-families.json` (D-2026-12-02-13, D-2026-12-23-02).
- Sending events to PostHog is implemented on `main` and switched off:
  `FIRST_COOKIE_NOTICE_WITH_POSTHOG` in `apps/web/lib/legal-constants.ts` is `null`.
- No load run has measured capacity (`docs/runbooks/capacity-and-load-testing.md`).
