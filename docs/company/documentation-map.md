# Documentation map

Status: Current
Owner: Documentation manager (repository maintainers)
Last updated: 2026-12-27

Every subject the company needs written down, by department, with the document that owns it. Find your
department, find the subject, open the first document in the row: that one is the owner, and the others
add to it. `docs/README.md` lists the tiers; `docs/standards/documentation.md` says how a document is
written, checked and kept true.

The state is that of the documentation, not of the product:

- **Complete:** one current owner covers the subject and says where it stops.
- **Partial:** an owner exists, and the last column says what it does not hold yet.
- **Missing:** nobody has written it, and the last column says what it waits for.
- **Private:** the subject has figures or personal facts that stay out of this public repository
  (D-2026-12-02-18). Only the method or a pointer is here.

A complete document can describe an unfinished feature. What exists on each app is in
`docs/product/surface-feature-matrix.md`, what is on `main` but not switched on is in
`docs/architecture/release-architecture.md`, and the chain from requirement to measurement of each
feature is in `docs/generated/feature-traceability-matrix.md`.

When you add, move or retire a document, change its row here in the same commit. The states were set on
2026-12-26 from the audit and the checks of that day, the rows about the web frontend on 2026-12-27; the header of each document says what was read
again and when.

## Summary

302 subjects: 248 complete, 50 partial, 1 missing, 3 private.

| Department                                                                                  | Subjects | Complete | Partial | Missing | Private |
| ------------------------------------------------------------------------------------------- | -------- | -------- | ------- | ------- | ------- |
| [Company strategy and organization](#company-strategy-and-organization)                     | 17       | 12       | 4       | 1       | 0       |
| [Product management](#product-management)                                                   | 18       | 9        | 9       | 0       | 0       |
| [System architecture](#system-architecture)                                                 | 21       | 20       | 1       | 0       | 0       |
| [Backend and API](#backend-and-api)                                                         | 17       | 15       | 2       | 0       | 0       |
| [AI models, providers and inference](#ai-models-providers-and-inference)                    | 22       | 20       | 2       | 0       | 0       |
| [Agents, tools and automation](#agents-tools-and-automation)                                | 21       | 20       | 1       | 0       | 0       |
| [Product surfaces](#product-surfaces)                                                       | 11       | 5        | 6       | 0       | 0       |
| [Subscriptions, billing and monetization](#subscriptions-billing-and-monetization)          | 20       | 16       | 3       | 0       | 1       |
| [Administration and company operations](#administration-and-company-operations)             | 21       | 21       | 0       | 0       | 0       |
| [Quality assurance and testing](#quality-assurance-and-testing)                             | 23       | 21       | 2       | 0       | 0       |
| [Security, privacy and compliance](#security-privacy-and-compliance)                        | 21       | 17       | 4       | 0       | 0       |
| [Infrastructure, deployment and SRE](#infrastructure-deployment-and-sre)                    | 18       | 15       | 3       | 0       | 0       |
| [Data and analytics](#data-and-analytics)                                                   | 17       | 15       | 2       | 0       | 0       |
| [Customer support and customer documentation](#customer-support-and-customer-documentation) | 16       | 11       | 5       | 0       | 0       |
| [Marketing, product marketing and sales](#marketing-product-marketing-and-sales)            | 15       | 13       | 2       | 0       | 0       |
| [Finance, legal and vendor management](#finance-legal-and-vendor-management)                | 14       | 10       | 2       | 0       | 2       |
| [Cross-cutting](#cross-cutting)                                                             | 10       | 8        | 2       | 0       | 0       |
| **All**                                                                                     | 302      | 248      | 50      | 1       | 3       |

## Company strategy and organization

The mission sentence and the measurable objectives are the founder's to write; nothing here invents them.

| Subject                     | Where it is written                                                                                                    | State    | What is missing                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------ |
| Company vision              | `docs/product/definition.md`                                                                                           | Complete |                                                                                      |
| Company mission             | `docs/company/README.md`                                                                                               | Missing  | The one sentence. The page says what we build; the mission is the founder's to write |
| Company strategy            | `docs/product/definition.md`, `PLAN.md`, `docs/product/competitive-guidance.md`                                        | Complete |                                                                                      |
| Business model              | `docs/product/commercial.md`, `docs/product/definition.md`                                                             | Partial  | Figures are private. The public part is complete                                     |
| Product positioning         | `docs/marketing/positioning.md`                                                                                        | Complete |                                                                                      |
| Target customer profiles    | `docs/product/requirements.md`, `audit/plan/first-customer-validation.md`                                              | Complete |                                                                                      |
| Competitive landscape       | `docs/product/competitive-guidance.md`, `knowledge-base/50-competitors/README.md`                                      | Complete |                                                                                      |
| Company objectives          | `docs/company/README.md`, `PLAN.md`                                                                                    | Partial  | No objective has a number and a date beyond the public Free launch                   |
| Operating principles        | `docs/company/README.md`, `AGENTS.md`, `knowledge-base/10-requirements/principles.md`                                  | Complete |                                                                                      |
| Organizational structure    | `docs/company/organization.md`                                                                                         | Complete |                                                                                      |
| Department responsibilities | `docs/company/organization.md`, `docs/company/roles/README.md`                                                         | Complete |                                                                                      |
| Employee role descriptions  | `docs/company/roles/README.md`, `docs/company/roles/titles.md`, `.claude/agents`, `docs/company/organization.md`       | Complete |                                                                                      |
| Ownership matrix            | `docs/company/organization.md`                                                                                         | Complete |                                                                                      |
| Decision-making authority   | `docs/company/decisions-and-approvals.md`, `docs/company/roles/README.md`                                              | Complete |                                                                                      |
| Approval processes          | `docs/company/decisions-and-approvals.md`                                                                              | Partial  | What replaces the merge and tag rules once the repository is private is not decided  |
| Escalation procedures       | `docs/company/decisions-and-approvals.md`, `docs/runbooks/support-operations.md`, `docs/runbooks/incident-response.md` | Partial  | Nobody is named to act when the founder cannot be reached                            |
| Company decision log        | `docs/decisions/README.md`, `audit/decisions/open-questions.md`                                                        | Complete |                                                                                      |

## Product management

| Subject                     | Where it is written                                                                                                         | State    | What is missing                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| Master product vision       | `docs/product/definition.md`                                                                                                | Complete |                                                                                                                   |
| Product strategy            | `docs/product/definition.md`, `PLAN.md`, `docs/product/suite.md`                                                            | Partial  | One surface at a time, or one launch on six, is open (CX-009, question 87 in `audit/decisions/open-questions.md`) |
| Product roadmap             | `docs/product/roadmap.md`, `audit/plan/waves.md`                                                                            | Complete |                                                                                                                   |
| Complete feature inventory  | `knowledge-base/20-features/README.md`, `knowledge-base/20-features/catalog.json`, `docs/product/surface-feature-matrix.md` | Partial  | Feature pages were read from the code on 2026-11-24 and only corrected in places since                            |
| Product capability catalog  | `audit/ledger/ecosystem-capability-ledger.jsonl`, `docs/product/surface-feature-matrix.md`                                  | Complete |                                                                                                                   |
| Product requirements        | `docs/product/requirements.md`, `knowledge-base/10-requirements/README.md`                                                  | Partial  | Requirement IDs are not joined to feature IDs; sections 6 to 22 were last checked as a whole on 2026-12-05        |
| Feature briefs              | `docs/specs/README.md`                                                                                                      | Complete |                                                                                                                   |
| PRDs for major features     | `docs/specs/README.md`, `docs/product/requirements.md`                                                                      | Partial  | Features built before the spec template have requirements but no PRD of their own                                 |
| User stories                | `docs/product/requirements.md`, `docs/specs/README.md`                                                                      | Partial  | Written for the mobile app; other surfaces have personas and journeys only                                        |
| Functional requirements     | `docs/product/requirements.md`                                                                                              | Partial  | Same as product requirements                                                                                      |
| Non-functional requirements | `docs/product/non-functional-requirements.md`                                                                               | Complete |                                                                                                                   |
| Acceptance criteria         | `audit/ledger/ecosystem-capability-ledger.jsonl`, `docs/product/requirements.md`                                            | Complete |                                                                                                                   |
| Feature dependencies        | `knowledge-base/graph/README.md`, `knowledge-base/20-features/README.md`                                                    | Complete |                                                                                                                   |
| Prioritization framework    | `docs/product/roadmap.md`, `audit/registers/release-classification.csv`                                                     | Complete |                                                                                                                   |
| Product success metrics     | `docs/product/success-metrics.md`                                                                                           | Partial  | Every metric is defined; no target and no main measure is decided                                                 |
| Product decision log        | `docs/decisions/README.md`                                                                                                  | Complete |                                                                                                                   |
| Release plans               | `docs/runbooks/public-launch.md`, `docs/architecture/release-architecture.md`                                               | Partial  | Four events share 2027-01-01 and their order is not decided                                                       |
| Feature deprecation policy  | `docs/standards/deprecation-policy.md`                                                                                      | Partial  | No minimum notice is set for a feature people pay for                                                             |

## System architecture

| Subject                          | Where it is written                                                                                                                     | State    | What is missing                                                          |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------ |
| Complete system architecture     | `ARCHITECTURE.md`, `docs/architecture/overview.md`                                                                                      | Complete |                                                                          |
| High-level architecture diagrams | `docs/architecture/services-and-dependencies.md`                                                                                        | Complete |                                                                          |
| Detailed subsystem architecture  | `docs/architecture/README.md`, `knowledge-base/40-systems`                                                                              | Partial  | The built knowledge-base pages date from 2026-11-24, corrected in places |
| Service catalog                  | `docs/architecture/services-and-dependencies.md`, `docs/architecture/release-architecture.md`, `docs/MAC_STUDIO_SETUP.md`               | Complete |                                                                          |
| Service dependency map           | `docs/architecture/services-and-dependencies.md`                                                                                        | Complete |                                                                          |
| Data flow diagrams               | `docs/architecture/services-and-dependencies.md`                                                                                        | Complete |                                                                          |
| Request lifecycle documentation  | `docs/architecture/chat-turn-pipeline.md`, `docs/architecture/auth-and-authorization.md`, `docs/standards/http-api-surface.md`          | Complete |                                                                          |
| Authentication architecture      | `docs/architecture/auth-and-authorization.md`, `knowledge-base/40-systems/authentication-and-identity.md`                               | Complete |                                                                          |
| Authorization architecture       | `docs/architecture/auth-and-authorization.md`, `knowledge-base/40-systems/authorization-and-workspaces.md`                              | Complete |                                                                          |
| API architecture                 | `docs/standards/http-api-surface.md`, `knowledge-base/40-systems/api-and-contracts.md`                                                  | Complete |                                                                          |
| Database architecture            | `docs/architecture/database.md`, `knowledge-base/40-systems/data-model-and-migrations.md`                                               | Complete |                                                                          |
| Storage architecture             | `knowledge-base/40-systems/files-artifacts-and-storage.md`, `docs/architecture/infrastructure.md`                                       | Complete |                                                                          |
| Caching architecture             | `docs/architecture/cache-rules.md`                                                                                                      | Complete |                                                                          |
| Event and messaging architecture | `docs/architecture/background-work-and-events.md`, `docs/standards/domain-events.md`                                                    | Complete |                                                                          |
| Streaming architecture           | `docs/architecture/chat-turn-pipeline.md`                                                                                               | Complete |                                                                          |
| Background processing            | `docs/architecture/background-work-and-events.md`                                                                                       | Complete |                                                                          |
| Integration architecture         | `docs/architecture/extensions.md`, `knowledge-base/40-systems/connectors-plugins-and-skills.md`, `docs/development/connectors-setup.md` | Complete |                                                                          |
| Error handling and recovery      | `docs/architecture/background-work-and-events.md`, `docs/architecture/chat-turn-pipeline.md`                                            | Complete |                                                                          |
| Architecture decision records    | `docs/decisions/README.md`                                                                                                              | Complete |                                                                          |
| Technical RFCs                   | `docs/specs/README.md`                                                                                                                  | Complete |                                                                          |
| Technical debt inventory         | `audit/README.md`, `audit/registers/known-flaws.md`, `audit/registers/capability-gaps.csv`                                              | Complete |                                                                          |

## Backend and API

| Subject                                       | Where it is written                                                                                                            | State    | What is missing                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------- | ----------------------------------------------------------------------------------------------------- |
| Backend service catalog                       | `docs/architecture/services-and-dependencies.md`, `docs/architecture/release-architecture.md`, `docs/MAC_STUDIO_SETUP.md`      | Complete |                                                                                                       |
| API endpoint inventory                        | `docs/standards/http-api-surface.md`, `apps/web/public/openapi.json`, `packages/contracts/types/src/route-authentication.json` | Partial  | The public operations are complete; first-party routes have no generated list                         |
| API specifications                            | `apps/web/public/openapi.json`, `docs/standards/http-api-surface.md`, `apps/web/content/docs/api/reference.md`                 | Complete |                                                                                                       |
| Request and response contracts                | `knowledge-base/40-systems/api-and-contracts.md`, `apps/web/public/openapi.json`                                               | Complete |                                                                                                       |
| Authentication and authorization requirements | `docs/standards/http-api-surface.md`, `packages/contracts/types/src/route-authentication.json`                                 | Complete |                                                                                                       |
| Error codes                                   | `docs/standards/http-api-surface.md`, `apps/web/content/docs/api/errors-and-limits.md`                                         | Complete |                                                                                                       |
| Rate limits                                   | `docs/standards/api-rate-limits.md`                                                                                            | Complete |                                                                                                       |
| Webhooks                                      | `docs/architecture/background-work-and-events.md`, `docs/architecture/billing-and-pricing.md`                                  | Complete |                                                                                                       |
| Internal service communication                | `docs/architecture/services-and-dependencies.md`                                                                               | Complete |                                                                                                       |
| Database schemas                              | `docs/architecture/database.md`, `knowledge-base/40-systems/data-model-and-migrations.md`                                      | Complete |                                                                                                       |
| Table relationships                           | `docs/architecture/database.md`                                                                                                | Complete |                                                                                                       |
| Data ownership                                | `docs/architecture/database.md`, `packages/contracts/types/src/domain-registry.json`                                           | Complete |                                                                                                       |
| Migration procedures                          | `knowledge-base/60-engineering/migrations.md`, `docs/runbooks/release-rollback.md`                                             | Complete |                                                                                                       |
| Transaction consistency                       | `docs/architecture/database.md`                                                                                                | Complete |                                                                                                       |
| Retry and idempotency behavior                | `docs/architecture/background-work-and-events.md`, `docs/standards/http-api-surface.md`                                        | Complete |                                                                                                       |
| API versioning                                | `docs/standards/http-api-surface.md`, `docs/standards/deprecation-policy.md`                                                   | Partial  | What would open a second version, and whether first-party routes carry the same promise, is undecided |
| Deprecation procedures                        | `docs/standards/deprecation-policy.md`                                                                                         | Complete |                                                                                                       |

## AI models, providers and inference

A model, its developer, the provider that answers, the host and the plan that allows it are separate facts. `docs/architecture/model-registry.md` explains the separation first.

| Subject                                   | Where it is written                                                                                                | State    | What is missing                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------- | --------------------------------------------- |
| Master model registry documentation       | `docs/architecture/model-registry.md`                                                                              | Complete |                                               |
| Model family and version catalog          | `packages/ai/model-registry/catalog/model-families.json`, `docs/architecture/model-registry.md`                    | Complete |                                               |
| Provider catalog                          | `knowledge-base/40-systems/inference-providers.md`, `docs/architecture/model-registry.md`                          | Complete |                                               |
| Provider integration specifications       | `packages/ai/providers/README.md`, `docs/development/add-a-gateway.md`                                             | Complete |                                               |
| Inference routing architecture            | `docs/architecture/provider-routing.md`, `docs/architecture/model-selection.md`, `packages/ai/routing/README.md`   | Complete |                                               |
| Regional routing architecture             | `docs/architecture/provider-routing.md`                                                                            | Complete |                                               |
| Model availability management             | `docs/architecture/model-registry.md`, `docs/runbooks/model-lifecycle.md`, `docs/runbooks/free-quota-models.md`    | Complete |                                               |
| Model capability definitions              | `docs/architecture/model-registry.md`, `docs/generated/provider-capability-matrix.md`                              | Complete |                                               |
| Model pricing and cost metadata           | `docs/architecture/model-registry.md`, `docs/architecture/cost-accounting.md`                                      | Complete |                                               |
| Context limit documentation               | `docs/architecture/model-registry.md`, `docs/specs/plan-context-window/spec.md`                                    | Complete |                                               |
| Tool-calling compatibility                | `docs/generated/provider-capability-matrix.md`, `docs/architecture/model-registry.md`                              | Complete |                                               |
| Structured output compatibility           | `docs/architecture/model-registry.md`, `docs/generated/provider-capability-matrix.md`                              | Complete |                                               |
| Multimodal capability support             | `docs/architecture/model-registry.md`, `docs/generated/provider-capability-matrix.md`                              | Complete |                                               |
| Rate limit handling                       | `docs/architecture/provider-routing.md`                                                                            | Complete |                                               |
| Provider fallback policies                | `docs/architecture/provider-routing.md`, `docs/runbooks/provider-outage.md`                                        | Complete |                                               |
| Provider outage procedures                | `docs/runbooks/provider-outage.md`                                                                                 | Complete |                                               |
| Model evaluation methodology              | `tools/evals/README.md`, `tools/evals/gate-policy.json`                                                            | Complete |                                               |
| Model benchmarking reports                | `tools/evals/README.md`                                                                                            | Partial  | Most models in use have no measured baseline  |
| Model updates and deprecation procedures  | `docs/runbooks/model-lifecycle.md`, `docs/standards/deprecation-policy.md`                                         | Partial  | The notice owed to API customers is undecided |
| Model security and privacy considerations | `docs/architecture/trust-boundaries.md`, `docs/architecture/provider-routing.md`                                   | Complete |                                               |
| Model observability                       | `docs/architecture/provider-routing.md`, `docs/architecture/data-and-analytics.md`                                 | Complete |                                               |
| Model usage accounting                    | `docs/architecture/billing-and-pricing.md`, `docs/architecture/credits.md`, `docs/architecture/cost-accounting.md` | Complete |                                               |

## Agents, tools and automation

| Subject                         | Where it is written                                                                                                                                          | State    | What is missing                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------------ |
| Agent runtime architecture      | `docs/architecture/agent-runtime.md`, `docs/architecture/chat-turn-pipeline.md`, `knowledge-base/40-systems/agents-tools-and-automation.md`                  | Complete |                                            |
| Agent lifecycle                 | `docs/architecture/agent-runtime.md`                                                                                                                         | Complete |                                            |
| Planning and execution          | `docs/architecture/agent-runtime.md`, `knowledge-base/40-systems/agents-tools-and-automation.md`, `knowledge-base/20-features/060-agentic-work-product/`     | Complete |                                            |
| Tool discovery and invocation   | `docs/architecture/agent-runtime.md`, `docs/architecture/extensions.md`                                                                                      | Complete |                                            |
| Tool permission architecture    | `docs/security/security.md`, `docs/architecture/agent-runtime.md`, `docs/architecture/agi-code.md`                                                           | Complete |                                            |
| Agent memory                    | `docs/architecture/memory-and-context.md`                                                                                                                    | Complete |                                            |
| Context management              | `docs/architecture/memory-and-context.md`, `docs/specs/plan-context-window/spec.md`                                                                          | Complete |                                            |
| Subagent orchestration          | `docs/architecture/agent-runtime.md`, `knowledge-base/20-features/092-tool-calling-and-agent-loop-components/F092-10-agent-definitions-and-subagents.md`     | Complete |                                            |
| Multi-agent execution           | `docs/architecture/agent-runtime.md`, `knowledge-base/20-features/061-persistent-agents-and-agent-rosters/F061-06-agent-teams-delegation-and-coordinator.md` | Complete |                                            |
| Background tasks                | `docs/architecture/agent-runtime.md`, `knowledge-base/40-systems/agents-tools-and-automation.md`, `docs/specs/mcp-runtime-upgrade/README.md`                 | Complete |                                            |
| Task persistence and recovery   | `docs/architecture/agent-runtime.md`, `knowledge-base/20-features/092-tool-calling-and-agent-loop-components/F092-07-durable-runs-and-recovery.md`           | Complete |                                            |
| Browser automation              | `docs/architecture/agent-runtime.md`, `apps/extension/docs/threat-model.md`, `knowledge-base/30-surfaces/chrome.md`                                          | Complete |                                            |
| Computer-use functionality      | `docs/architecture/agent-runtime.md`, `docs/architecture/desktop-local-runtime.md`, `docs/specs/cloud-computer-agent/README.md`                              | Complete |                                            |
| MCP architecture                | `docs/architecture/extensions.md`, `ARCHITECTURE.md`, `knowledge-base/40-systems/connectors-plugins-and-skills.md`                                           | Complete |                                            |
| Plugin architecture             | `docs/architecture/extensions.md`, `docs/development/plugins-directory.md`                                                                                   | Complete |                                            |
| Skills architecture             | `docs/architecture/extensions.md`, `knowledge-base/40-systems/connectors-plugins-and-skills.md`, `docs/standards/document-skill-runtime.md`                  | Complete |                                            |
| Workflow execution              | `docs/architecture/agent-runtime.md`, `docs/architecture/chat-turn-pipeline.md`                                                                              | Complete |                                            |
| Human approval and intervention | `docs/architecture/agent-runtime.md`, `docs/security/security.md`, `apps/web/content/docs/code/approvals.md`                                                 | Complete |                                            |
| Agent safety and isolation      | `docs/security/security.md`, `docs/architecture/trust-boundaries.md`, `docs/security/threat-model.md`                                                        | Complete |                                            |
| Agent observability             | `docs/architecture/agent-runtime.md`, `knowledge-base/40-systems/observability-and-operations.md`                                                            | Complete |                                            |
| Agent evaluations               | `tools/evals/README.md`, `docs/architecture/agent-runtime.md`                                                                                                | Partial  | No test set covers a whole multi-step task |

## Product surfaces

The rules of the look belong to `docs/standards/public-site-design.md`, `docs/standards/ui-colour-and-interaction.md`, `docs/product/experience-contract.md` and the design skill. What the web app draws today is documented under `docs/architecture/web-frontend/`, written from the code and the running app on 2026-12-27.

| Subject                               | Where it is written                                                                                                                            | State    | What is missing                                                                                       |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------- |
| Website                               | `docs/architecture/web-frontend/README.md`, `knowledge-base/30-surfaces/web.md`                                                                | Partial  | The screens were read in full on 2026-12-27; the knowledge-base page was only corrected on 2026-12-26 |
| Web pages, navigation and screens     | `docs/architecture/web-frontend/README.md`, `docs/generated/web-frontend/routes.md`                                                            | Complete |                                                                                                       |
| Design system and components as built | `docs/architecture/web-frontend/design-system.md`, `docs/architecture/web-frontend/components.md`, `docs/generated/web-frontend/components.md` | Partial  | Most exported components have no sentence that says what they are for                                 |
| Desktop                               | `knowledge-base/30-surfaces/desktop.md`, `docs/architecture/desktop.md`, `apps/desktop/README.md`                                              | Partial  | Corrected on 2026-12-26; a full reading against the code is due                                       |
| Mobile                                | `knowledge-base/30-surfaces/mobile.md`, `apps/mobile/README.md`                                                                                | Complete |                                                                                                       |
| CLI                                   | `knowledge-base/30-surfaces/cli.md`, `apps/cli/README.md`, `docs/standards/cli-command-surface.md`                                             | Partial  | Corrected on 2026-12-26; a full reading against the code is due                                       |
| Chrome extension                      | `knowledge-base/30-surfaces/chrome.md`, `apps/extension/README.md`                                                                             | Partial  | Corrected on 2026-12-26; a full reading against the code is due                                       |
| VS Code extension                     | `knowledge-base/30-surfaces/vscode.md`, `apps/extension-vscode/docs`                                                                           | Complete |                                                                                                       |
| AGI Code and other developer tools    | `docs/architecture/agi-code.md`                                                                                                                | Partial  | The separate AGI Code project is outside this repository and is described only from this side         |
| Any other existing applications       | `docs/architecture/services-and-dependencies.md`, `ARCHITECTURE.md`                                                                            | Complete |                                                                                                       |
| Cross-surface capability matrix       | `docs/product/surface-feature-matrix.md`, `audit/ledger/feature-surface-map.json`                                                              | Complete |                                                                                                       |

## Subscriptions, billing and monetization

| Subject                                | Where it is written                                                                                                         | State    | What is missing                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------ |
| Master subscription plan specification | `docs/product/commercial.md`, `docs/architecture/billing-and-pricing.md`                                                    | Complete |                                                                                |
| Pricing configuration documentation    | `docs/architecture/billing-and-pricing.md`, `docs/runbooks/billing-catalog-migration.md`                                    | Complete |                                                                                |
| Plan entitlements                      | `knowledge-base/40-systems/subscriptions-entitlements-and-usage.md`, `docs/product/commercial.md`                           | Complete |                                                                                |
| Usage allowances                       | `docs/architecture/credits.md`, `docs/decisions/2026-12-24-basic-plan-removed.md`                                           | Complete |                                                                                |
| Usage accounting architecture          | `docs/architecture/billing-and-pricing.md`, `knowledge-base/40-systems/subscriptions-entitlements-and-usage.md`             | Complete |                                                                                |
| Credit and quota architecture          | `docs/architecture/credits.md`                                                                                              | Complete |                                                                                |
| Billing lifecycle                      | `docs/architecture/billing-and-pricing.md`, `docs/product/commercial.md`, `docs/runbooks/enterprise-billing.md`             | Complete |                                                                                |
| Payment provider integration           | `docs/architecture/billing-and-pricing.md`, `docs/runbooks/mobile-store-products.md`                                        | Complete |                                                                                |
| Upgrade and downgrade behavior         | `docs/product/commercial.md`, `docs/architecture/billing-and-pricing.md`                                                    | Complete |                                                                                |
| Subscription cancellation              | `docs/architecture/billing-and-pricing.md`, `docs/product/commercial.md`, `apps/web/content/support/billing-and-plans.md`   | Complete |                                                                                |
| Failed payment handling                | `docs/architecture/billing-and-pricing.md`, `docs/runbooks/enterprise-billing.md`, `docs/runbooks/mobile-store-products.md` | Partial  | The retry schedule is set at Stripe and not recorded here                      |
| Refund procedures                      | `docs/runbooks/billing-support-and-refunds.md`                                                                              | Complete |                                                                                |
| Tax handling                           | `docs/architecture/billing-and-pricing.md`, `audit/decisions/founder-actions.md`                                            | Partial  | Where the company has to register for tax before the first sale is not decided |
| Payment webhooks                       | `docs/architecture/billing-and-pricing.md`, `docs/architecture/background-work-and-events.md`                               | Partial  | Which events the live address receives is set at Stripe and not recorded here  |
| Revenue and billing analytics          | `docs/architecture/cost-accounting.md`, `docs/product/commercial.md`, `docs/specs/ceo-dashboard/README.md`                  | Complete |                                                                                |
| Model provider cost accounting         | `docs/architecture/cost-accounting.md`, `docs/product/commercial.md`                                                        | Complete |                                                                                |
| Unit economics                         | `docs/architecture/cost-accounting.md`                                                                                      | Private  | Method here, figures in the private archive                                    |
| Gross margin methodology               | `docs/architecture/cost-accounting.md`, `docs/product/commercial.md`                                                        | Complete |                                                                                |
| Cost allocation                        | `docs/architecture/cost-accounting.md`, `docs/runbooks/infrastructure-cost-allocation.md`                                   | Complete |                                                                                |
| Abuse and usage protection             | `knowledge-base/40-systems/subscriptions-entitlements-and-usage.md`, `docs/architecture/credits.md`                         | Complete |                                                                                |

## Administration and company operations

| Subject                                 | Where it is written                                                                                                              | State    | What is missing |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------- |
| User administration                     | `docs/architecture/administration.md`, `docs/runbooks/admin-surfaces.md`                                                         | Complete |                 |
| Organization and team administration    | `docs/architecture/administration.md`, `docs/compliance/enterprise-operations.md`                                                | Complete |                 |
| Employee and administrator roles        | `docs/architecture/administration.md`, `docs/specs/ceo-dashboard/staff-roles.md`, `docs/company/organization.md`                 | Complete |                 |
| Model management                        | `docs/architecture/administration.md`, `docs/runbooks/model-lifecycle.md`                                                        | Complete |                 |
| Provider management                     | `docs/architecture/provider-routing.md`, `docs/architecture/administration.md`                                                   | Complete |                 |
| Inference configuration                 | `docs/architecture/provider-routing.md`, `docs/architecture/administration.md`                                                   | Complete |                 |
| Subscription management                 | `docs/architecture/administration.md`, `docs/runbooks/enterprise-billing.md`                                                     | Complete |                 |
| Billing operations                      | `docs/runbooks/billing-support-and-refunds.md`, `docs/runbooks/admin-surfaces.md`, `docs/runbooks/enterprise-billing.md`         | Complete |                 |
| Credits                                 | `docs/architecture/administration.md`, `docs/runbooks/billing-support-and-refunds.md`                                            | Complete |                 |
| Refunds                                 | `docs/runbooks/billing-support-and-refunds.md`                                                                                   | Complete |                 |
| Usage management                        | `docs/architecture/administration.md`, `docs/runbooks/admin-surfaces.md`                                                         | Complete |                 |
| Feature flags                           | `docs/architecture/administration.md`, `docs/architecture/release-architecture.md`                                               | Complete |                 |
| Configuration management                | `docs/architecture/administration.md`, `knowledge-base/60-engineering/configuration.md`                                          | Complete |                 |
| Support operations                      | `docs/runbooks/support-operations.md`                                                                                            | Complete |                 |
| Product improvement engine              | `docs/specs/product-improvement-engine/README.md`, `docs/runbooks/product-improvement.md`, `tools/improvement-runner/README.md`  | Complete |                 |
| Monitoring                              | `docs/runbooks/incident-response.md`, `knowledge-base/40-systems/observability-and-operations.md`                                | Complete |                 |
| Incident management                     | `docs/runbooks/incident-response.md`, `docs/runbooks/incident-communication.md`, `docs/runbooks/incident-postmortem-template.md` | Complete |                 |
| Release management                      | `docs/architecture/release-architecture.md`, `docs/runbooks/release-rollback.md`                                                 | Complete |                 |
| Audit logs                              | `docs/architecture/administration.md`, `docs/compliance/siem-event-schema.md`, `docs/architecture/RETENTION_MATRIX.md`           | Complete |                 |
| Permission management                   | `docs/architecture/auth-and-authorization.md`, `knowledge-base/40-systems/authorization-and-workspaces.md`                       | Complete |                 |
| Centralized administration architecture | `docs/architecture/administration.md`                                                                                            | Complete |                 |

## Quality assurance and testing

| Subject                          | Where it is written                                                                         | State    | What is missing                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------- |
| Master QA strategy               | `docs/standards/qa-governance.md`                                                           | Complete |                                                      |
| Testing architecture             | `docs/standards/qa-governance.md`, `knowledge-base/60-engineering/build-and-test.md`        | Complete |                                                      |
| Test plan templates              | `docs/qa/TEMPLATE.md`, `docs/standards/qa-governance.md`                                    | Complete |                                                      |
| Feature test plans               | `docs/qa/INDEX.md`, `knowledge-base/70-qa/test-plans/README.md`                             | Complete |                                                      |
| Functional test cases            | `docs/qa/README.md`, `docs/qa/INDEX.md`                                                     | Complete |                                                      |
| API testing                      | `docs/standards/qa-governance.md`                                                           | Complete |                                                      |
| Integration testing              | `docs/standards/qa-governance.md`                                                           | Complete |                                                      |
| Database testing                 | `docs/standards/qa-governance.md`                                                           | Complete |                                                      |
| AI model evaluation              | `tools/evals/README.md`                                                                     | Complete |                                                      |
| Agent behavior evaluation        | `tools/evals/README.md`                                                                     | Partial  | No test set covers a whole multi-step task           |
| Regression testing               | `docs/standards/qa-governance.md`                                                           | Complete |                                                      |
| Cross-surface testing            | `docs/standards/qa-governance.md`, `.github/cross-surface-e2e-chain.json`                   | Complete |                                                      |
| Compatibility testing            | `docs/standards/qa-governance.md`                                                           | Complete |                                                      |
| Security testing                 | `docs/security/vulnerability-management.md`, `docs/standards/qa-governance.md`              | Complete |                                                      |
| Performance testing              | `docs/runbooks/capacity-and-load-testing.md`, `docs/product/non-functional-requirements.md` | Complete |                                                      |
| Load testing                     | `docs/runbooks/capacity-and-load-testing.md`, `tools/load-test/README.md`                   | Complete |                                                      |
| Reliability testing              | `docs/standards/qa-governance.md`, `docs/runbooks/business-continuity.md`                   | Complete |                                                      |
| Acceptance testing               | `docs/standards/qa-governance.md`, `docs/qa/INDEX.md`                                       | Complete |                                                      |
| Test data management             | `docs/standards/qa-governance.md`, `docs/development/local-test-accounts.md`                | Complete |                                                      |
| Bug severity classification      | `docs/standards/qa-governance.md`                                                           | Complete |                                                      |
| Defect lifecycle                 | `docs/standards/qa-governance.md`, `audit/registers/known-flaws.md`                         | Complete |                                                      |
| Release quality gates            | `docs/standards/qa-governance.md`, `scripts/check-audit-progress.mjs`                       | Complete |                                                      |
| Requirement-to-test traceability | `docs/standards/qa-governance.md`, `docs/generated/feature-traceability-matrix.md`          | Partial  | No machine link from a requirement to one named test |

## Security, privacy and compliance

| Subject                                   | Where it is written                                                                                                                         | State    | What is missing                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------- |
| Security architecture                     | `docs/security/threat-model.md`, `docs/security/security.md`, `docs/architecture/trust-boundaries.md`                                       | Complete |                                                                                    |
| Threat models                             | `docs/security/threat-model.md`, `apps/extension/docs/threat-model.md`                                                                      | Complete |                                                                                    |
| Risk register                             | `audit/registers/launch-risks.md`, `audit/registers/known-flaws.md`                                                                         | Complete |                                                                                    |
| Authentication and authorization policies | `docs/architecture/auth-and-authorization.md`                                                                                               | Complete |                                                                                    |
| Tenant and data isolation                 | `docs/architecture/database.md`, `docs/architecture/auth-and-authorization.md`                                                              | Complete |                                                                                    |
| Secrets management                        | `docs/security/secrets-and-encryption.md`                                                                                                   | Complete |                                                                                    |
| Encryption standards                      | `docs/security/secrets-and-encryption.md`                                                                                                   | Partial  | Encryption at rest of the hosted database is stated by the vendor and not verified |
| File and storage security                 | `docs/security/upload-scanning.md`, `knowledge-base/40-systems/files-artifacts-and-storage.md`                                              | Complete |                                                                                    |
| Agent tool permissions                    | `docs/security/security.md`, `docs/architecture/agi-code.md`                                                                                | Complete |                                                                                    |
| API security                              | `docs/standards/http-api-surface.md`, `docs/standards/api-rate-limits.md`                                                                   | Complete |                                                                                    |
| Integration security                      | `docs/security/security.md`, `docs/development/connectors-setup.md`                                                                         | Complete |                                                                                    |
| User data handling                        | `docs/compliance/records-of-processing.md`, `docs/architecture/RETENTION_MATRIX.md`                                                         | Partial  | Draft, not reviewed by counsel; some activities have no published basis            |
| Data retention                            | `docs/architecture/RETENTION_MATRIX.md`, `docs/security/security.md`                                                                        | Complete |                                                                                    |
| Data deletion                             | `docs/security/security.md`, `docs/compliance/legal-hold-and-ediscovery.md`                                                                 | Complete |                                                                                    |
| Privacy requirements                      | `docs/compliance/compliance-matrix.md`, `docs/compliance/README.md`                                                                         | Complete |                                                                                    |
| Provider data handling                    | `docs/architecture/trust-boundaries.md`, `docs/decisions/2026-09-04-region-neutral-data-residency.md`, `docs/compliance/vendor-register.md` | Complete |                                                                                    |
| Incident response                         | `docs/runbooks/incident-response.md`, `docs/runbooks/personal-data-breach.md`                                                               | Complete |                                                                                    |
| Vulnerability management                  | `docs/security/vulnerability-management.md`, `SECURITY.md`                                                                                  | Partial  | No internal time to fix per severity and no advisory rule is decided               |
| Dependency security                       | `docs/security/vulnerability-management.md`, `docs/security/dependency-patches.md`                                                          | Complete |                                                                                    |
| Licensing inventory                       | `THIRD_PARTY_LICENSES.md`, `docs/compliance/guardian-third-party-licensing.md`                                                              | Complete |                                                                                    |
| Compliance requirements                   | `docs/compliance/compliance-matrix.md`, `docs/compliance/server-operator-checklist.md`, `docs/compliance/soc2-controls.json`                | Partial  | Not reviewed by counsel; no certification is held or claimed                       |

## Infrastructure, deployment and SRE

| Subject                                          | Where it is written                                                                                                              | State    | What is missing                                                |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------- |
| Infrastructure architecture                      | `docs/architecture/infrastructure.md`                                                                                            | Complete |                                                                |
| Environment definitions                          | `docs/architecture/infrastructure.md`                                                                                            | Complete |                                                                |
| Local development setup                          | `knowledge-base/60-engineering/development-setup.md`, `CONTRIBUTING.md`, `docs/development/local-test-accounts.md`               | Complete |                                                                |
| Development, staging and production environments | `docs/architecture/infrastructure.md`, `docs/development/ci-and-deploys.md`                                                      | Complete |                                                                |
| Build and deployment processes                   | `docs/architecture/release-architecture.md`, `docs/development/ci-and-deploys.md`                                                | Complete |                                                                |
| CI/CD pipelines                                  | `docs/development/ci-and-deploys.md`, `docs/development/remote-jobs.md`, `docs/runbooks/private-repository.md`                   | Complete |                                                                |
| Release and rollback procedures                  | `docs/runbooks/release-rollback.md`, `docs/runbooks/self-host.md`                                                                | Complete |                                                                |
| Monitoring and observability                     | `docs/runbooks/incident-response.md`, `knowledge-base/60-engineering/monitoring.md`                                              | Complete |                                                                |
| Logging architecture                             | `knowledge-base/60-engineering/monitoring.md`                                                                                    | Complete |                                                                |
| Alerting rules                                   | `docs/runbooks/incident-response.md`                                                                                             | Complete |                                                                |
| Service-level indicators                         | `apps/web/lib/server/slo/catalogue.ts`, `docs/product/non-functional-requirements.md`                                            | Complete |                                                                |
| Service-level objectives                         | `docs/product/non-functional-requirements.md`, `apps/web/lib/server/slo/catalogue.ts`                                            | Partial  | What happens when an objective is missed is not decided        |
| Incident management                              | `docs/runbooks/incident-response.md`, `docs/runbooks/incident-communication.md`, `docs/runbooks/incident-postmortem-template.md` | Complete |                                                                |
| Disaster recovery                                | `docs/runbooks/business-continuity.md`, `docs/runbooks/database-backup-restore.md`                                               | Partial  | Recovery time and recovery point targets are not decided       |
| Backup and restoration                           | `docs/runbooks/database-backup-restore.md`                                                                                       | Complete |                                                                |
| Capacity planning                                | `docs/runbooks/capacity-and-load-testing.md`                                                                                     | Partial  | No load test has been run, so no capacity figure can be stated |
| Provider outage runbooks                         | `docs/runbooks/provider-outage.md`                                                                                               | Complete |                                                                |
| Production troubleshooting                       | `docs/runbooks/incident-response.md`, `knowledge-base/60-engineering/monitoring.md`, `docs/runbooks/provider-outage.md`          | Complete |                                                                |

## Data and analytics

Two documents share this department: how data is collected is in the architecture page, and what each number means is in the metrics page.

| Subject                  | Where it is written                                                                | State    | What is missing                                             |
| ------------------------ | ---------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------- |
| Analytics strategy       | `docs/architecture/data-and-analytics.md`                                          | Complete |                                                             |
| Event taxonomy           | `docs/architecture/data-and-analytics.md`                                          | Complete |                                                             |
| Event naming standards   | `docs/architecture/data-and-analytics.md`                                          | Complete |                                                             |
| Metric definitions       | `docs/product/success-metrics.md`                                                  | Complete |                                                             |
| Product adoption metrics | `docs/product/success-metrics.md`                                                  | Complete |                                                             |
| Engagement metrics       | `docs/product/success-metrics.md`                                                  | Complete |                                                             |
| Retention metrics        | `docs/product/success-metrics.md`                                                  | Complete |                                                             |
| Revenue metrics          | `docs/product/success-metrics.md`, `docs/architecture/cost-accounting.md`          | Complete |                                                             |
| Subscription conversion  | `docs/product/success-metrics.md`                                                  | Complete |                                                             |
| Usage analytics          | `docs/product/success-metrics.md`, `docs/architecture/data-and-analytics.md`       | Complete |                                                             |
| Model usage analytics    | `docs/architecture/data-and-analytics.md`, `docs/product/success-metrics.md`       | Complete |                                                             |
| Cost analytics           | `docs/architecture/cost-accounting.md`, `docs/architecture/data-and-analytics.md`  | Partial  | The console figures are estimates; no month has been closed |
| Provider reliability     | `docs/architecture/data-and-analytics.md`, `docs/architecture/provider-routing.md` | Partial  | No history is kept beyond the routing trace period          |
| Data pipelines           | `docs/architecture/data-and-analytics.md`                                          | Complete |                                                             |
| Data quality             | `docs/architecture/data-and-analytics.md`                                          | Complete |                                                             |
| Dashboard specifications | `docs/architecture/data-and-analytics.md`, `docs/runbooks/admin-surfaces.md`       | Complete |                                                             |
| Data access and privacy  | `docs/architecture/data-and-analytics.md`, `docs/architecture/RETENTION_MATRIX.md` | Complete |                                                             |

## Customer support and customer documentation

| Subject                               | Where it is written                                                                      | State    | What is missing                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------- |
| Customer support procedures           | `docs/runbooks/support-operations.md`                                                    | Partial  | What proves that a locked-out person owns an account is undecided |
| Support escalation matrix             | `docs/runbooks/support-operations.md`, `docs/company/decisions-and-approvals.md`         | Complete |                                                                   |
| Support issue categories              | `docs/runbooks/support-operations.md`                                                    | Complete |                                                                   |
| Troubleshooting documentation         | `apps/web/content/support/troubleshooting.md`                                            | Complete |                                                                   |
| Refund and billing support procedures | `docs/runbooks/billing-support-and-refunds.md`, `apps/web/app/refund-policy/page.tsx`    | Complete |                                                                   |
| Account management                    | `docs/runbooks/support-operations.md`                                                    | Complete |                                                                   |
| Incident communications               | `docs/runbooks/incident-communication.md`                                                | Complete |                                                                   |
| Customer-facing feature guides        | `apps/web/content/support`, `apps/web/lib/support/doc-metadata.ts`                       | Complete |                                                                   |
| Getting-started documentation         | `apps/web/content/docs/get-started`, `apps/web/content/support/getting-started.md`       | Complete |                                                                   |
| Product usage guides                  | `apps/web/content/support`, `apps/web/content/docs/playbooks`                            | Complete |                                                                   |
| Integration guides                    | `apps/web/content/support/connectors-and-mcp.md`, `docs/development/connectors-setup.md` | Complete |                                                                   |
| Developer documentation               | `apps/web/content/docs/api`, `cookbook/README.md`, `docs/development/README.md`          | Partial  | The cookbook has not been run against the live API                |
| FAQs                                  | `apps/web/lib/support/static-data.ts`, `apps/web/app/faq/page.tsx`                       | Complete |                                                                   |
| Known limitations                     | `apps/web/content/support/known-limitations.md`                                          | Partial  | Written and on main; not published until the next web deployment  |
| Release notes                         | `docs/runbooks/public-launch.md`, `apps/web/lib/changelog-entries.ts`, `CHANGELOG.md`    | Partial  | The newest public note is dated 2026-11-30                        |
| Changelogs                            | `CHANGELOG.md`                                                                           | Partial  | The end of the Basic plan has no entry yet                        |

## Marketing, product marketing and sales

| Subject                           | Where it is written                                                                                          | State    | What is missing                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------- | -------------------------------------------------------------------------- |
| Product positioning               | `docs/marketing/positioning.md`, `docs/product/definition.md`                                                | Complete |                                                                            |
| Messaging guidelines              | `docs/marketing/README.md`, `docs/standards/product-copy.md`, `docs/marketing/seo/brand-facts.md`            | Complete |                                                                            |
| Feature messaging                 | `docs/marketing/positioning.md`                                                                              | Complete |                                                                            |
| Product capability descriptions   | `docs/marketing/positioning.md`, `knowledge-base/20-features/README.md`                                      | Complete |                                                                            |
| Competitor analysis               | `docs/product/competitive-guidance.md`, `knowledge-base/50-competitors/README.md`, `docs/research/README.md` | Complete |                                                                            |
| Product comparison framework      | `docs/product/competitive-guidance.md`, `docs/marketing/seo/competitor-research.md`                          | Complete |                                                                            |
| Launch process                    | `docs/runbooks/public-launch.md`                                                                             | Complete |                                                                            |
| Launch briefs                     | `docs/runbooks/public-launch.md`, `docs/marketing/video-briefs.md`                                           | Complete |                                                                            |
| Release communications            | `docs/runbooks/public-launch.md`                                                                             | Complete |                                                                            |
| Website content requirements      | `docs/marketing/seo.md`, `docs/standards/public-site-design.md`                                              | Complete |                                                                            |
| Sales enablement                  | `docs/marketing/positioning.md`                                                                              | Partial  | Held back until sales open and an enterprise control has been seen working |
| Enterprise product specifications | `docs/product/enterprise-readiness.md`                                                                       | Complete |                                                                            |
| Enterprise onboarding             | `docs/compliance/enterprise-operations.md`                                                                   | Complete |                                                                            |
| Customer implementation guides    | `docs/compliance/enterprise-operations.md`                                                                   | Complete |                                                                            |
| Customer success processes        | `docs/compliance/enterprise-operations.md`                                                                   | Partial  | A proposal: no customer has been through it                                |

## Finance, legal and vendor management

Bookkeeping, tax, payroll, contracts and every figure are private. The repository holds methods, inventories and public policies.

| Subject                                        | Where it is written                                                                                 | State    | What is missing                                                                                      |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| Finance operations documentation               | `docs/architecture/cost-accounting.md`                                                              | Private  | The monthly routine is here; bookkeeping, tax, payroll and insurance have no owner in the repository |
| Unit economics methodology                     | `docs/architecture/cost-accounting.md`                                                              | Complete |                                                                                                      |
| Vendor inventory                               | `docs/compliance/vendor-register.md`                                                                | Partial  | Which accounts the company owns and which data contracts are accepted is not recorded                |
| Third-party service inventory                  | `docs/compliance/vendor-register.md`, `docs/architecture/services-and-dependencies.md`              | Complete |                                                                                                      |
| Model provider agreements and terms references | `docs/compliance/vendor-register.md`, `packages/ai/model-registry/catalog/provider-governance.json` | Partial  | Accepted contracts are not recorded                                                                  |
| Software licensing inventory                   | `THIRD_PARTY_LICENSES.md`                                                                           | Complete |                                                                                                      |
| Payment processing dependencies                | `docs/compliance/vendor-register.md`, `docs/architecture/billing-and-pricing.md`                    | Complete |                                                                                                      |
| Legal document inventory                       | `docs/compliance/README.md`                                                                         | Complete |                                                                                                      |
| Privacy and data processing requirements       | `docs/compliance/compliance-matrix.md`, `docs/compliance/records-of-processing.md`                  | Complete |                                                                                                      |
| Terms of service requirements                  | `apps/web/app/terms/page.tsx`, `docs/compliance/README.md`                                          | Complete |                                                                                                      |
| Acceptable use policy requirements             | `apps/web/app/acceptable-use/page.tsx`, `docs/compliance/README.md`                                 | Complete |                                                                                                      |
| Refund and cancellation policies               | `apps/web/app/refund-policy/page.tsx`, `docs/product/commercial.md`                                 | Complete |                                                                                                      |
| Intellectual property records                  | `docs/compliance/vendor-register.md`, `LICENSE`                                                     | Private  | Whether trademark, domain and assignment records exist is not recorded                               |
| Third-party dependency ownership               | `docs/compliance/vendor-register.md`, `docs/security/dependency-patches.md`                         | Complete |                                                                                                      |

## Cross-cutting

| Subject                                           | Where it is written                                                                                                          | State    | What is missing                                                                                        |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------ |
| Master documentation index                        | `docs/README.md`, `docs/company/documentation-map.md`                                                                        | Complete |                                                                                                        |
| Glossary                                          | `knowledge-base/00-start/glossary.md`                                                                                        | Complete |                                                                                                        |
| Requirement-to-implementation traceability matrix | `docs/generated/feature-traceability-matrix.md`, `docs/agent-context/feature-documents.json`                                 | Partial  | Covers the 62 mapped features; requirement items outside them are only in the ledger and the catalogue |
| Branch-awareness and development report           | `docs/work/documentation-program/branch-awareness-2026-12-26.md`, `docs/development/agent-workflow.md`                       | Complete |                                                                                                        |
| Documentation synchronization procedure           | `docs/standards/documentation.md`, `knowledge-base/90-meta/maintenance-guide.md`, `docs/runbooks/post-launch-maintenance.md` | Complete |                                                                                                        |
| Role definitions for AI and human employees       | `docs/company/roles/README.md`, `docs/company/organization.md`                                                               | Complete |                                                                                                        |
| Handoff expectations                              | `docs/company/decisions-and-approvals.md`, `.agents/skills/agent-workforce/references/roster.md`                             | Complete |                                                                                                        |
| External reference register                       | `docs/research/README.md`                                                                                                    | Complete |                                                                                                        |
| Documentation quality standard                    | `docs/standards/documentation.md`                                                                                            | Complete |                                                                                                        |
| Historical decisions                              | `docs/decisions/README.md`, `docs/decisions/wire-or-cut.md`                                                                  | Partial  | Fourteen decision IDs name more than one decision                                                      |
