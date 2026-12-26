# Documentation program of 2026-12-26

Status: Final report; the checklist at the end stays open
Owner: Documentation program
Last updated: 2026-12-26

What was done to the documentation, what is still missing, and how to continue. Lists and counts were
generated from Git, the audit rows and the matrices on the date above. This page is temporary: move
what is still open to `audit/`, then delete the folder.

## Result

- The audit split the company's documentation into 299 subjects in seventeen groups. Before,
  61 had one complete and correct owner. Now 246 do, 49 are partial with the gap
  named, one is missing (the mission sentence, which is the founder's), and three are private by rule.
- 45 documents are new and 274 were corrected or extended, out of 3862 Markdown files
  in the repository. 356 of the 515 files under `docs/` needed no change.
- The audit found 226 false statements in 107 files. Each was checked against the code before it was
  corrected.
- Seven readers in the role of new employees put 124 job questions to the documents. At first 74
  were fully answered, 44 partly and 6 not at all. After the repairs, fresh readers retried the 52 weak
  ones: 42 were fully answered, 10 partly and none not at all, and what they still missed was then
  corrected too. That last correction was not tested again.
- 66 defects of code, configuration or published text were found on the way and are rows in
  `audit/registers/known-flaws.md`. Application code was not changed, except the entries that list two
  new help articles in `apps/web/lib/support/doc-metadata.ts`.

## Where the deliverables are

| Asked for                                          | Where                                                                                                                                                      |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Documentation inventory                         | [Documentation map](../../company/documentation-map.md), by department; [knowledge base index](../../../knowledge-base/index.md) for its pages             |
| 2. New documents                                   | [Below](#new-documents)                                                                                                                                    |
| 3. Updated documents                               | [Below](#updated-documents)                                                                                                                                |
| 4. Retained documents                              | [Below](#retained-merged-and-retired)                                                                                                                      |
| 5. Consolidated or deprecated                      | [Below](#retained-merged-and-retired)                                                                                                                      |
| 6. Master index                                    | [docs/README.md](../../README.md)                                                                                                                          |
| 7. Coverage report                                 | [Below](#coverage-by-department)                                                                                                                           |
| 8. Branch and development status                   | [branch-awareness-2026-12-26.md](branch-awareness-2026-12-26.md)                                                                                           |
| 9. Branches and pull requests inspected            | [The same](branch-awareness-2026-12-26.md#branches-on-origin)                                                                                              |
| 10. Unmerged improvements                          | [The same](branch-awareness-2026-12-26.md#open-pull-requests); on `main` but not on: [release-architecture.md](../../architecture/release-architecture.md) |
| 11. Claude and Anthropic references                | [documentation-benchmark-2026-12-26.md](../../research/documentation-benchmark-2026-12-26.md)                                                              |
| 12. Other references                               | [The same](../../research/documentation-benchmark-2026-12-26.md); standing list in [research/README.md](../../research/README.md)                          |
| 13. Coverage by department                         | [Below](#coverage-by-department)                                                                                                                           |
| 14. Coverage by surface                            | [Below](#coverage-by-surface)                                                                                                                              |
| 15. Traceability matrix                            | [feature-traceability-matrix.md](../../generated/feature-traceability-matrix.md)                                                                           |
| 16. Missing implementation documentation           | [Below](#links-missing-from-the-chain)                                                                                                                     |
| 17. Features with incomplete requirements or tests | [Below](#links-missing-from-the-chain)                                                                                                                     |
| 18. Planned and partial capabilities               | [surface-feature-matrix.md](../../product/surface-feature-matrix.md), [roadmap.md](../../product/roadmap.md)                                               |
| 19. Security, QA and operations gaps               | [Below](#security-qa-and-operations-gaps)                                                                                                                  |
| 20. Unresolved decisions                           | `audit/decisions/open-questions.md`, items 43 to 87, and `audit/registers/contradictions.md`                                                               |
| 21. Remaining work, in order                       | [Below](#remaining-work-in-order)                                                                                                                          |

## Coverage by department

"Before" is the number of subjects the audit found complete and correct that morning.

| Department                                                                                                                    | Subjects | Before | Complete | Partial | Missing | Private |
| ----------------------------------------------------------------------------------------------------------------------------- | -------- | ------ | -------- | ------- | ------- | ------- |
| [Company strategy and organization](../../company/documentation-map.md#company-strategy-and-organization)                     | 17       | 3      | 12       | 4       | 1       | 0       |
| [Product management](../../company/documentation-map.md#product-management)                                                   | 18       | 3      | 9        | 9       | 0       | 0       |
| [System architecture](../../company/documentation-map.md#system-architecture)                                                 | 21       | 5      | 20       | 1       | 0       | 0       |
| [Backend and API](../../company/documentation-map.md#backend-and-api)                                                         | 17       | 3      | 15       | 2       | 0       | 0       |
| [AI models, providers and inference](../../company/documentation-map.md#ai-models-providers-and-inference)                    | 22       | 1      | 20       | 2       | 0       | 0       |
| [Agents, tools and automation](../../company/documentation-map.md#agents-tools-and-automation)                                | 21       | 0      | 20       | 1       | 0       | 0       |
| [Product surfaces](../../company/documentation-map.md#product-surfaces)                                                       | 9        | 1      | 4        | 5       | 0       | 0       |
| [Subscriptions, billing and monetization](../../company/documentation-map.md#subscriptions-billing-and-monetization)          | 20       | 4      | 16       | 3       | 0       | 1       |
| [Administration and company operations](../../company/documentation-map.md#administration-and-company-operations)             | 20       | 3      | 20       | 0       | 0       | 0       |
| [Quality assurance and testing](../../company/documentation-map.md#quality-assurance-and-testing)                             | 23       | 5      | 21       | 2       | 0       | 0       |
| [Security, privacy and compliance](../../company/documentation-map.md#security-privacy-and-compliance)                        | 21       | 12     | 17       | 4       | 0       | 0       |
| [Infrastructure, deployment and SRE](../../company/documentation-map.md#infrastructure-deployment-and-sre)                    | 18       | 3      | 15       | 3       | 0       | 0       |
| [Data and analytics](../../company/documentation-map.md#data-and-analytics)                                                   | 17       | 0      | 15       | 2       | 0       | 0       |
| [Customer support and customer documentation](../../company/documentation-map.md#customer-support-and-customer-documentation) | 16       | 9      | 11       | 5       | 0       | 0       |
| [Marketing, product marketing and sales](../../company/documentation-map.md#marketing-product-marketing-and-sales)            | 15       | 4      | 13       | 2       | 0       | 0       |
| [Finance, legal and vendor management](../../company/documentation-map.md#finance-legal-and-vendor-management)                | 14       | 5      | 10       | 2       | 0       | 2       |
| [Cross-cutting](../../company/documentation-map.md#cross-cutting)                                                             | 10       | 0      | 8        | 2       | 0       | 0       |
| **All**                                                                                                                       | 299      | 61     | 246      | 49      | 1       | 3       |

## Coverage by surface

Cells of the surface matrix for 62 features. They describe the code on `main`, not a release.

| Surface  | Page                                    | Present | Partial | Switched off | Planned | Not applicable | Absent | Unverified |
| -------- | --------------------------------------- | ------- | ------- | ------------ | ------- | -------------- | ------ | ---------- |
| Website  | `knowledge-base/30-surfaces/web.md`     | 43      | 5       | 4            | 1       | 5              | 3      | 1          |
| Desktop  | `knowledge-base/30-surfaces/desktop.md` | 49      | 5       | 4            | 0       | 1              | 2      | 1          |
| Mobile   | `knowledge-base/30-surfaces/mobile.md`  | 31      | 4       | 3            | 1       | 7              | 10     | 6          |
| CLI      | `knowledge-base/30-surfaces/cli.md`     | 35      | 2       | 2            | 2       | 8              | 10     | 3          |
| VS Code  | `knowledge-base/30-surfaces/vscode.md`  | 31      | 1       | 1            | 2       | 14             | 10     | 3          |
| Chrome   | `knowledge-base/30-surfaces/chrome.md`  | 19      | 3       | 0            | 2       | 16             | 19     | 3          |
| HTTP API | `docs/standards/http-api-surface.md`    | 41      | 1       | 3            | 0       | 14             | 0      | 3          |

## Links missing from the chain

From objective to measurement, for the same features. "Passing run" means at least one recorded pass.

| Link         | Features without it | Which                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requirement  | 8                   | Media model preference; Routing choice under Auto; Suspended or locked account notice; Fast mode; Analyze; Screen sharing; Google account limit before verification; Connected apps in artifacts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Criteria     | 1                   | AGI Code window                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Architecture | 11                  | Library; Settings; Media model preference; Help; Study; Analyze; Camera; Screen sharing; Connected apps in artifacts; Diffs; Sharing restrictions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Contract     | 5                   | Help; Analyze; Camera; Google account limit before verification; Updater                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Code         | 1                   | AGI Code window                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Security     | 13                  | Settings; Support messenger and cases; Sponsored cards; Study; Analyze; Video generation; Camera; Screen sharing; Google account limit before verification; Global voice; SSO; Connector restrictions; Sharing restrictions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| QA steps     | 2                   | Analyze; Google account limit before verification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Tests        | 3                   | Media model preference; Show model name under responses; AGI Code window                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Passing run  | 43                  | Starters on the empty chat home, from the shared registry; Library; Multi-step tasks; Media model preference; Routing choice under Auto; Show model name under responses; Suspended or locked account notice; Help; Support messenger and cases; Fast mode; Deep Research; Study; Video generation; Voice; Camera; Screen sharing; Skills; Connected apps in artifacts; AGI Code window; Repository context; Git; Diffs; Browser verification; Cloud tasks; Local runtime; Global voice; Computer use; Filesystem; Updater; Scheduled tasks; Agents; Hooks; Remote control; Event triggers; SSO; Policy effects; Model restrictions; Connector restrictions; Sharing restrictions; Audit visibility; Managed-compute restrictions; Administration; Operator route override (staff routing control) |
| Runbook      | 7                   | Analyze; Plugins; MCP; Connected apps in artifacts; AGI Code window; Agents; Remote control                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Help article | 26                  | Starters on the empty chat home, from the shared registry; Multi-step tasks; Media model preference; Show model name under responses; Suspended or locked account notice; Sponsored cards; Study; Analyze; Camera; Screen sharing; Plugins; Connected apps in artifacts; AGI Code window; Terminal; Git; Diffs; Cloud tasks; Local runtime; Global voice; Computer use; Filesystem; Scheduled tasks; Hooks; Remote control; Connector restrictions; Sharing restrictions                                                                                                                                                                                                                                                                                                                           |
| Analytics    | 29                  | Starters on the empty chat home, from the shared registry; History; Memory; Settings; Media model preference; Routing choice under Auto; Help; Fast mode; Study; Analyze; Image generation; Video generation; Camera; Screen sharing; MCP; Tool approvals; Connected apps in artifacts; Code sessions; AGI Code window; Repository context; Terminal; Git; Global voice; Filesystem; Updater; Scheduled tasks; Agents; Hooks; Event triggers                                                                                                                                                                                                                                                                                                                                                       |

## Security, QA and operations gaps

Each has a home where it is tracked; none is repeated in detail here.

- **Policies ahead of the move.** Policy pages on `main` describe our own server while production is
  on Vercel and Neon (`POLICY-OWN-SERVER-TEXT-BEFORE-MOVE-01`). No guard stops a deployment that would
  publish them.
- **Restore and erasure.** A restore without the erasure list can bring deleted accounts back
  (`WEB-RESTORE-ERASURE-LIST-MISSING-01`). No recovery target is decided.
- **Scheduled checks that fail.** The rollback drill failed on 2026-12-07, 12-14 and 12-21, and the
  environment drift check has not run clean since October
  (`CI-ENV-DRIFT-UNREVIEWED-CREDENTIAL-MISSING-01`).
- **Rolling back a model.** No family slot can be rolled back with the tool
  (`MODELS-FAMILY-ROLLBACK-IMPOSSIBLE-01`); the way back is the previous deployment.
- **Measurement.** Free turns raise no product event (`ANALYTICS-FREE-TURN-NO-SURFACE-01`), so
  activation cannot be measured for most Free accounts.
- **Evidence.** No load test has run, no whole-task agent evaluation exists, most models in use have no
  measured baseline, and no test step in `docs/qa/` has been marked as watched.
- **Alerts.** No alert channel is confirmed in production (`docs/runbooks/incident-response.md`).

## Remaining work, in order

1. **Decide the order of 2027-01-01.** The launch, the move and the return of the database share a day
   (open question 43). `docs/runbooks/public-launch.md` proposes an order.
2. **Do not deploy `main` to the present hosting** until its policy text and its home agree, and apply
   migrations 0487 and 0488 first (`docs/architecture/release-architecture.md`).
3. **Merge pull request 734**, the update of the code scanning action.
4. **Write the missing requirements** of the features listed under "Requirement" above.
5. **Record watched runs** of the smoke path in `docs/qa/INDEX.md`, so features leave "located" for
   "seen working". Tie each record to a requirement item that belongs to a feature row, or the matrix
   cannot count it.
6. **Give missing features a row.** Signing in, the public website, Sites, Health and Finance have no row
   in `audit/ledger/feature-surface-map.json`, so neither matrix shows them.
7. **Read the four corrected surface pages whole** (web, desktop, CLI, Chrome) and the
   knowledge-base feature pages, which date from 2026-11-24 and still name old plan keys in places.
8. **Repair or drop the commit ids** that the history rewrite of 2026-12-22 broke
   (`DOCS-DEAD-COMMIT-IDS-01`).
9. **Settle the figures and personal paths** that public files still hold
   (`DOCS-ECONOMICS-FIGURES-TRACKED-01`), before the repository goes private or by accepting them.
10. **Give repeated decision ids their own numbers** (`DOCS-DECISION-ID-NOT-UNIQUE-01`).

## Keeping it true

`docs/standards/documentation.md` says what to update when something changes. Three things now hold it
without anybody remembering:

- `pnpm check:doc-registry` refuses a decision record or a specialist role that its index does not list.
- `pnpm check:doc-matrices` refuses a major feature with no entry, or a link to a missing file, in the
  traceability matrix.
- `pnpm check:surface-feature-matrix` proves that a switched-off feature is still off and that a planned
  one is still named by its document.

## Checklist

- [x] Git state, branches and pull requests read
- [x] Existing documentation audited against `main`, 299 subjects
- [x] Official references read
- [x] Company, architecture, model, agent, surface, billing, administration, quality, security,
      operations, data, support, marketing and compliance documents written or corrected
- [x] Each writer's work checked by a second reader against the code
- [x] New-employee test, repairs and retest
- [x] After pull requests 741, 743 and 745 merged, the documents the branch report lists opened again
- [ ] After pull requests 744, 746 to 749 and 751 merge, open the documents listed there again
- [ ] After the next production deployment, and again after the move, refresh the state documents
- [ ] Move what is still open to `audit/` and delete this folder

## New documents

- `apps/web/content/docs/api/errors-and-limits.md`
- `apps/web/content/support/known-limitations.md`
- `apps/web/content/support/managed-settings.md`
- `docs/architecture/administration.md`
- `docs/architecture/agent-runtime.md`
- `docs/architecture/agi-code.md`
- `docs/architecture/background-work-and-events.md`
- `docs/architecture/cost-accounting.md`
- `docs/architecture/data-and-analytics.md`
- `docs/architecture/extensions.md`
- `docs/architecture/infrastructure.md`
- `docs/architecture/model-registry.md`
- `docs/architecture/services-and-dependencies.md`
- `docs/company/README.md`
- `docs/company/decisions-and-approvals.md`
- `docs/company/documentation-map.md`
- `docs/company/organization.md`
- `docs/company/roles/README.md`
- `docs/company/roles/apps.md`
- `docs/company/roles/business.md`
- `docs/company/roles/design.md`
- `docs/company/roles/knowledge.md`
- `docs/company/roles/leadership.md`
- `docs/company/roles/marketing.md`
- `docs/company/roles/platform.md`
- `docs/company/roles/product.md`
- `docs/company/roles/quality.md`
- `docs/company/roles/release.md`
- `docs/company/roles/security-infrastructure.md`
- `docs/company/roles/support.md`
- `docs/compliance/records-of-processing.md`
- `docs/compliance/vendor-register.md`
- `docs/generated/feature-traceability-matrix.md`
- `docs/product/success-metrics.md`
- `docs/research/README.md`
- `docs/research/documentation-benchmark-2026-12-26.md`
- `docs/runbooks/billing-support-and-refunds.md`
- `docs/runbooks/model-lifecycle.md`
- `docs/runbooks/provider-outage.md`
- `docs/security/secrets-and-encryption.md`
- `docs/security/threat-model.md`
- `docs/security/vulnerability-management.md`
- `docs/standards/documentation.md`

## Updated documents

- `.agents/skills/` (2): `SKILL.md`, `roster.md`
- `.claude/agents` (71): role files
- `.github/rulesets/` (1): `README.md`
- `apps/cli/` (1): `README.md`
- `apps/desktop/` (1): `README.md`
- `apps/extension/` (1): `README.md`
- `apps/extension-vscode/` (1): `README.md`
- `apps/mobile/` (1): `README.md`
- `apps/web/` (14): `openai-sdks.md`, `reference.md`, `approvals.md`, `chrome.md`, `cli.md`, `auto-routing.md`, `account-security.md`, `accounts-and-sign-in.md`, `chat-basics.md`, `chrome-extension.md`, `connectors-and-mcp.md`, `mcp-connections.md`, `signing-up.md`, `README.md`
- `audit/` (1): `README.md`
- `audit/blockers/` (4): `30-product-definition-p0-gaps.md`, `31-database-backup-restore-open-gaps.md`, `33-release-rollback-open-gaps.md`, `34-business-continuity-open-gaps.md`
- `audit/decisions/` (2): `founder-actions.md`, `open-questions.md`
- `audit/registers/` (3): `contradictions.md`, `known-flaws.md`, `launch-risks.md`
- `docs/` (2): `MAC_STUDIO_SETUP.md`, `README.md`
- `docs/architecture/` (17): `README.md`, `RETENTION_MATRIX.md`, `auth-and-authorization.md`, `billing-and-pricing.md`, `byok-provider-strategy.md`, `chat-turn-pipeline.md`, `credits.md`, `database.md`, `desktop-local-runtime.md`, `desktop.md`, `execution-plan-contract.md`, `memory-and-context.md`, `model-selection.md`, `overview.md`, `provider-routing.md`, `release-architecture.md`, `trust-boundaries.md`
- `docs/compliance/` (6): `README.md`, `compliance-matrix.md`, `connector-oauth-verification.md`, `enterprise-operations.md`, `enterprise-procurement-standard.md`, `server-operator-checklist.md`
- `docs/decisions/` (8): `2026-09-04-region-neutral-data-residency.md`, `2026-11-28-global-usd-catalog.md`, `2026-11-28-recorded-founder-instructions.md`, `2026-12-02-founder-decisions.md`, `2026-12-08-ads-pilot-built-switched-off.md`, `2026-12-09-one-plugins-entry-and-wider-settings.md`, `2026-12-20-self-registering-connectors-release.md`, `README.md`
- `docs/development/` (6): `README.md`, `add-a-gateway.md`, `agent-workflow.md`, `ci-and-deploys.md`, `local-test-accounts.md`, `troubleshooting.md`
- `docs/generated/` (2): `provider-capability-matrix.md`, `trust-mode-surface-matrix.md`
- `docs/marketing/` (6): `README.md`, `content-calendar.md`, `demo-readiness.md`, `positioning.md`, `brand-facts.md`, `video-briefs.md`
- `docs/product/` (12): `README.md`, `commercial.md`, `competitive-guidance.md`, `definition.md`, `demo-journeys.md`, `enterprise-readiness.md`, `experience-contract.md`, `non-functional-requirements.md`, `requirements.md`, `roadmap.md`, `suite.md`, `surface-feature-matrix.md`
- `docs/qa/` (3): `README.md`, `TEMPLATE.md`, `console-costs-and-operations.md`
- `docs/research/` (2): `claude-chatgpt-comparison-2026-11-18.md`, `omniroute-learnings-2026-09-05.md`
- `docs/runbooks/` (26): `admin-surfaces.md`, `artifact-sandbox-cloudflare.md`, `break-glass-production-access.md`, `business-continuity.md`, `capacity-and-load-testing.md`, `chrome-web-store-publish.md`, `cli-release.md`, `connector-oauth-apps.md`, `database-backup-restore.md`, `desktop-electron-macos-release.md`, `enterprise-billing.md`, `free-quota-models.md`, `incident-communication.md`, `incident-response.md`, `infrastructure-cost-allocation.md`, `mobile-store-first-release.md`, `organization-policy-lockout.md`, `personal-data-breach.md`, `post-launch-maintenance.md`, `private-repository.md`, `public-launch.md`, `release-rollback.md`, `self-host.md`, `support-operations.md`, `vendor-migration.md`, `vscode-marketplace-publish.md`
- `docs/security/` (2): `security.md`, `upload-scanning.md`
- `docs/specs/` (13): `README.md`, `README.md`, `README.md`, `spec.md`, `README.md`, `runtime-routing.md`, `staff-roles.md`, `spec.md`, `README.md`, `tasks.md`, `README.md`, `README.md`, `tasks.md`
- `docs/standards/` (7): `README.md`, `api-rate-limits.md`, `deprecation-policy.md`, `domain-events.md`, `http-api-surface.md`, `product-copy.md`, `qa-governance.md`
- `docs/work/` (5): `README.md`, `README.md`, `wave-01-discovery.md`, `devices.md`, `team-brief.md`
- `knowledge-base/` (1): `README.md`
- `knowledge-base/00-start/` (2): `glossary.md`, `system-architecture.md`
- `knowledge-base/10-requirements/` (1): `README.md`
- `knowledge-base/20-features/` (3): `F092-05-approvals-and-pauses.md`, `F092-07-durable-runs-and-recovery.md`, `F092-10-agent-definitions-and-subagents.md`
- `knowledge-base/30-surfaces/` (6): `chrome.md`, `cli.md`, `desktop.md`, `mobile.md`, `vscode.md`, `web.md`
- `knowledge-base/40-systems/` (16): `agents-tools-and-automation.md`, `api-and-contracts.md`, `authorization-and-workspaces.md`, `chat-turn-pipeline.md`, `connectors-plugins-and-skills.md`, `data-model-and-migrations.md`, `execution-boundaries.md`, `files-artifacts-and-storage.md`, `inference-providers.md`, `memory-projects-and-context.md`, `model-catalog-and-routing.md`, `observability-and-operations.md`, `security-and-privacy.md`, `subscriptions-entitlements-and-usage.md`, `sync-and-continuity.md`, `voice-and-media.md`
- `knowledge-base/60-engineering/` (9): `build-and-test.md`, `configuration.md`, `deployment.md`, `development-setup.md`, `migrations.md`, `monitoring.md`, `recovery.md`, `release-procedures.md`, `troubleshooting.md`
- `knowledge-base/70-qa/` (6): `README.md`, `README.md`, `accounts.md`, `free-launch-readiness.md`, `how-to-test-like-a-human.md`, `rules.md`
- `knowledge-base/90-meta/` (3): `codebase-coverage.md`, `coverage.md`, `outdated-documents.md`
- `packages/ai/` (2): `README.md`, `README.md`
- `repository root` (4): `AGENTS.md`, `ARCHITECTURE.md`, `PLAN.md`, `SECURITY.md`
- `tools/evals/` (1): `README.md`

Documentation tooling changed with them:

- `package.json`
- `scripts/check-doc-registry.mjs`
- `scripts/check-documentation-guards.test.mjs`
- `scripts/check-surface-feature-matrix.mjs`
- `scripts/check-surface-feature-matrix.test.mjs`
- `scripts/generate-doc-matrices.mjs`
- `scripts/generate-surface-feature-matrix.mjs`
- `scripts/lib/feature-traceability.mjs`
- `scripts/lib/feature-traceability.test.mjs`

## Retained, merged and retired

- **Retained:** the tiers of `docs/`, the knowledge base with its build, the audit registers and
  every decision record. 356 files under `docs/` are unchanged. The suggested numbered folders were not
  used, because the existing tiers already map each kind of knowledge to one home (`AGENTS.md`
  section 11); one tier, `docs/company/`, was added.
- **Merged:** the 38-row subject table of `docs/README.md` into the documentation map; the glossary of
  `docs/product/requirements.md` into `knowledge-base/00-start/glossary.md`; the reading order in the
  product definition into `AGENTS.md`; the lasting part of the MCP upgrade spec into
  `docs/architecture/extensions.md`; the knowledge-base page on agents into
  `docs/architecture/agent-runtime.md`, with a short map left behind; the severity scales into
  `docs/standards/qa-governance.md`.
- **Marked historical:** `docs/decisions/2026-11-28-basic-price-8-usd.md` and the superseded clauses named
  in `docs/decisions/README.md`.
- **Deleted:** none.
- **Not touched:** page design and design-system documents, which are separate work and are linked from
  the map.
