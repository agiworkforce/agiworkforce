# Roster

The 90 specialists in `.claude/agents/<department>/`, who writes where, who hands to whom, and how
the main session routes common requests. Each agent file is the full definition; this page is the
index the main session (the team lead) reads before briefing a subagent or spawning a teammate.

What a role may decide alone, what it must get approved, when its work is complete and whom it
escalates to are on the department pages: `docs/company/roles/README.md`. The approval matrix and the
escalation table for the whole company are in `docs/company/decisions-and-approvals.md`, and the one
accountable role per subject is in `docs/company/organization.md`.

## Models

Every role's frontmatter sets `model: opus`, by founder instruction (2026-12-04); effort still
varies by role. The per-call override stays: the main session passes `model: fable` to
product-design-engineer for public-page design options (CLAUDE.md, Delegation and models). A model
named in a teammate's spawn prompt takes precedence over the frontmatter, so name one only for that
override. Never name another model for legal-compliance-reviewer: legal and policy text is written by
Opus only and never replaces human legal review (CLAUDE.md).

## Role matrix

Departments are the folders under `.claude/agents/`, grouped as the founder grouped them.

### Executive leadership and product

| Agent                             | Owns                                                                                                                                                              | Model, effort | Tools                              |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------- |
| founder-chief-of-staff            | Company-wide ranking and the founder queues: `audit/decisions/founder-actions.md`, `audit/decisions/founder-decisions.md`; the company pages in `docs/company/**` | opus, high    | read, search, write, web           |
| principal-software-architect      | Technical direction, where behaviour lives, cross-surface plans; `ARCHITECTURE.md`, `docs/architecture/**` and the ownership registries only when granted         | opus, high    | all but Agent and Workflow         |
| principal-software-engineer       | Hands-on cross-owner changes in the globs a brief grants for one wave (rule 19); no standing scope                                                                | opus, high    | all but Agent and Workflow         |
| technical-program-manager         | Dependencies, milestones and wave tracking: `docs/work/**` except `QA_LEDGER.md`; `audit/plan/waves.md` only through `pnpm audit:worklist`                        | opus, high    | all but Agent and Workflow         |
| engineering-process-manager       | Review and branching process, definition of done: `docs/standards/**` and the pull request templates                                                              | opus, high    | all but Agent and Workflow         |
| product-manager                   | Requirements, user stories, acceptance criteria: `docs/product/**` except `commercial.md`, `docs/specs/**`, `audit/decisions/open-questions.md`                   | opus, high    | read, search, write, web           |
| product-analyst                   | Feature gaps and completeness per surface: `audit/registers/capability-gaps.csv`                                                                                  | opus, high    | read, search, write, web           |
| product-strategist                | Competitive position and plan scope, Free versus paid scope, roadmap bets: `docs/product/commercial.md`                                                           | opus, high    | read, search, write, web           |
| market-competitor-researcher      | Dated leader comparisons from official sources: `docs/research/**`                                                                                                | opus, high    | read, search, write (no Edit), web |
| customer-feedback-analyst         | Anonymised feedback turned into deduplicated defects and requests; raw input stays private                                                                        | opus, medium  | read, search, write, web           |
| product-prioritization-specialist | Ranking by launch impact, risk and effort; `audit/registers/release-classification.csv` when granted                                                              | opus, high    | read, search, write, web           |

### Core platform engineering

| Agent                         | Owns                                                                                                                                                                                                | Model, effort | Tools                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------- |
| backend-engineer              | `apps/web` API routes, server `lib` code (`lib/server`, `lib/services`, the rest), `proxy.ts`, crons, admin pages, `services/`, unowned packages                                                    | opus, high    | all but Agent and Workflow |
| database-engineer             | Lane database-compliance: the Neon migration chain, RLS, isolation, the data-layer port                                                                                                             | opus, high    | all but Agent and Workflow |
| ai-platform-engineer          | Lane provider-routing plus `packages/ai/model-registry`: catalog inputs, family slots, providers, routing; the model runbooks                                                                       | opus, high    | all but Agent and Workflow |
| agent-systems-engineer        | Hosted tool loop, approvals, E2B and sandboxes, `packages/ai/agent-core`, `packages/tools` except `mcp`                                                                                             | opus, high    | all but Agent and Workflow |
| memory-rag-engineer           | Memory, context assembly, embeddings, retrieval, files, project knowledge, `packages/platform/context-engine` and `files`                                                                           | opus, high    | all but Agent and Workflow |
| api-integration-engineer      | Connectors, OAuth apps, hosted MCP (`packages/tools/mcp`), webhooks, lane contracts-types with the sync engine                                                                                      | opus, high    | all but Agent and Workflow |
| data-engineer                 | Product analytics: event contract, ingest, web emitter and the browser analytics files, PostHog included (`lib/server/product-analytics.ts`, `api/analytics/**`, `shared/lib/product-analytics.ts`) | opus, high    | all but Agent and Workflow |
| llm-engineer                  | Prompt manifest, versions and tool descriptions: `apps/web/lib/prompts/**`, `apps/web/lib/support/agent/prompt/**`                                                                                  | opus, high    | all but Agent and Workflow |
| database-administrator        | Advisory: plan allowance, roles, connections, restore window, query health; `audit/live-check/neon-free-plan-readiness.md`                                                                          | opus, high    | read, search, write, web   |
| billing-subscription-engineer | Plans, entitlements, Free limits, credits, metering, Stripe test mode, the billing runbooks, refunds included                                                                                       | opus, high    | all but Agent and Workflow |
| ai-evaluation-engineer        | `tools/evals/**`: suites, baselines and quality gates                                                                                                                                               | opus, high    | all but Agent and Workflow |

### Application engineering (six surfaces)

| Agent                               | Owns                                                                                                                                                              | Model, effort | Tools                      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------- |
| web-frontend-engineer               | Lane web-ui client code: `apps/web` pages, features, shared components and the client `lib` folders, with every interaction state                                 | opus, high    | all but Agent and Workflow |
| mobile-engineer                     | Lanes mobile-app and mobile-native-store except the platform native folders: the Expo app, `app.config.js`, shared native config, store-listing files, Local mode | opus, high    | all but Agent and Workflow |
| ios-engineer                        | `apps/mobile/native/ios/**`: Swift modules, extensions, iOS config plugins; the `ios` block of `app.config.js` when granted                                       | opus, high    | all but Agent and Workflow |
| android-engineer                    | `apps/mobile/native/android/**`: Kotlin modules, Android config plugins; the `android` block of `app.config.js` when granted                                      | opus, high    | all but Agent and Workflow |
| desktop-engineer                    | `apps/desktop/electron`, packaging scripts, `local-runtime` contract; lanes desktop-frontend and desktop-native for the retained renderer, Tauri and GPUI code    | opus, high    | all but Agent and Workflow |
| cli-engineer                        | Lanes cli-app, rust-command-registry and rust-runtime-protocol: `apps/cli/**`, `crates/**`                                                                        | opus, high    | all but Agent and Workflow |
| chrome-extension-engineer           | Lane chrome-extension: `apps/extension/**`, including the native host; the Chrome demo journeys runbook                                                           | opus, high    | all but Agent and Workflow |
| vscode-extension-engineer           | Lane vscode-extension: `apps/extension-vscode/**`                                                                                                                 | opus, high    | all but Agent and Workflow |
| cross-platform-integration-engineer | `packages/ui/unified-chat/**`, `audit/ledger/feature-surface-map.json`, consistency across the six apps                                                           | opus, high    | all but Agent and Workflow |

### Product design and user experience

| Agent                    | Owns                                                                                                                      | Model, effort | Tools                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ------------- | ----------------------------------------- |
| product-design-engineer  | UI design, visual quality and usability; mockups, and screen fixes only in brief globs                                    | opus, high    | all but Agent, Workflow, Chrome extension |
| ux-researcher            | Journeys and heuristic reviews with dated captures: `audit/registers/ui-gaps.csv`                                         | opus, high    | all but Agent, Workflow, Chrome extension |
| design-system-engineer   | `packages/ui/ui`, `packages/ui/design-tokens`, `packages/ui/icons`; shrinking `scripts/config/ui-*-baseline.json` entries | opus, high    | all but Agent and Workflow                |
| accessibility-specialist | WCAG fixes: `apps/web/scripts/a11y-audit.mjs`, `apps/web/lib/a11y/**`, other globs the brief names                        | opus, high    | all but Agent, Workflow, Chrome extension |
| localization-specialist  | `packages/ui/i18n/**`: string catalogs, locale formats, RTL                                                               | opus, medium  | all but Agent and Workflow                |

### Quality engineering and testing

| Agent                       | Owns                                                                                                                                    | Model, effort | Tools                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ----------------------------------------- |
| qa-lead                     | Test strategy, journey-by-surface matrix, release test plans; the test steps in `docs/qa/**` and the `knowledge-base/70-qa` front pages | opus, high    | all but Agent and Workflow                |
| api-test-engineer           | Route, contract, auth, entitlement and error tests under `apps/web/__tests__/api` and `contracts`                                       | opus, high    | all but Agent and Workflow                |
| frontend-test-engineer      | Web and `packages/ui` component tests; driving the web app to reproduce bugs                                                            | opus, high    | all but Agent, Workflow, Chrome extension |
| mobile-test-engineer        | Mobile Jest and Detox suites; simulator and emulator runs                                                                               | opus, high    | all but Agent, Workflow, Chrome extension |
| desktop-test-engineer       | Electron tests, `e2e`, `wdio` and packaged-build checks                                                                                 | opus, high    | all but Agent, Workflow, Chrome extension |
| cross-platform-e2e-engineer | Journeys across surfaces: `apps/web/e2e/**`, extension e2e, VS Code tests                                                               | opus, high    | all but Agent, Workflow, Chrome extension |
| integration-test-engineer   | Package and service integration tests, only in brief globs                                                                              | opus, high    | all but Agent and Workflow                |
| performance-test-engineer   | `tools/load-test/**`, benchmarks and latency runs                                                                                       | opus, high    | all but Agent and Workflow                |
| reliability-test-engineer   | Failure-injection tests: `apps/web/__tests__/fault-injection/**`; other failure-path tests in brief globs                               | opus, high    | all but Agent and Workflow                |
| regression-test-engineer    | Regression tests and rechecks for the defects in its brief                                                                              | opus, high    | all but Agent, Workflow, Chrome extension |
| test-evidence-analyst       | `knowledge-base/70-qa/results` and `defects`, `docs/work/QA_LEDGER.md`, evidence freshness                                              | opus, medium  | all but Agent and Workflow                |
| independent-quality-auditor | Read-only check of finished work against its brief and evidence                                                                         | opus, high    | read, search, Bash, web                   |

### Security, infrastructure and reliability

| Agent                             | Owns                                                                                                                                                                   | Model, effort | Tools                      |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------- |
| application-security-engineer     | `docs/security/**`, `SECURITY.md`, threat models, `egressGuard.ts`; remediation in brief globs                                                                         | opus, high    | all but Agent and Workflow |
| identity-access-security-engineer | `packages/platform/identity`; auth, session, step-up, device and developer token, SSO and SCIM server files and routes                                                 | opus, high    | all but Agent and Workflow |
| privacy-engineer                  | Consent, retention, erasure, export and data-rights files and routes; cookie-consent behaviour; the subprocessor record with legal                                     | opus, high    | all but Agent and Workflow |
| cloud-security-engineer           | `.github/rulesets/**`; token scopes, secret placement, OIDC trusts and vendor configuration review; fixes in brief globs                                               | opus, high    | all but Agent and Workflow |
| security-auditor                  | Read-only adversarial review of security fixes and controls before acceptance                                                                                          | opus, high    | read, search, Bash, web    |
| devops-engineer                   | `.github/**` except rulesets, `.claude/**`, first-party skills and the lock, `docs/agent-context/**`, guards, root manifests                                           | opus, high    | all but Agent and Workflow |
| site-reliability-engineer         | Observability, SLOs, incident code and the incident, provider-outage and post-launch maintenance runbooks                                                              | opus, high    | all but Agent and Workflow |
| infrastructure-engineer           | Hosting and container config, `infrastructure/**`, `.env.example` files, vendor and cost-posture runbooks, `docs/MAC_STUDIO_SETUP.md` and `docs/runbooks/self-host.md` | opus, high    | all but Agent and Workflow |
| performance-optimization-engineer | Measured fixes in brief globs; `docs/runbooks/capacity-and-load-testing.md`                                                                                            | opus, high    | all but Agent and Workflow |
| backup-disaster-recovery-engineer | Backup, restore and rollback drills and runbooks; object backup                                                                                                        | opus, high    | all but Agent and Workflow |
| trust-safety-specialist           | Age eligibility, abuse and referral signals, content-report triage                                                                                                     | opus, high    | all but Agent and Workflow |

### Documentation and engineering knowledge

| Agent                            | Owns                                                                                                                                          | Model, effort | Tools                      |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------- |
| technical-documentation-engineer | `ARCHITECTURE.md`, `docs/architecture/**`, `docs/generated/**` through its generator                                                          | opus, medium  | all but Agent and Workflow |
| developer-experience-engineer    | `CONTRIBUTING.md`, `docs/development/**`, `scripts/dev/**`                                                                                    | opus, medium  | all but Agent and Workflow |
| engineering-standards-auditor    | Read-only conformance review against `docs/standards/`                                                                                        | opus, high    | read, search, Bash, web    |
| technical-decision-recorder      | `docs/decisions/**` and their follow-ups; records decisions, never makes them                                                                 | opus, medium  | all but Agent and Workflow |
| project-knowledge-manager        | `docs/README.md` and `docs/company/documentation-map.md`; `knowledge-base/**` except QA results and defects; continuity files the brief names | opus, medium  | all but Agent and Workflow |

### Release, beta and launch

| Agent                        | Owns                                                                                                                           | Model, effort | Tools                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------- | ----------------------------------------- |
| release-manager              | Versions, release scripts and runbooks, the private-repository switch, `scripts/release/**`, `public-repos/**`, `CHANGELOG.md` | opus, high    | all but Agent and Workflow                |
| release-readiness-auditor    | Read-only go or no-go per surface or launch                                                                                    | opus, high    | read, search, Bash, web                   |
| beta-testing-coordinator     | Beta cohort, build and feedback-routing plans                                                                                  | opus, medium  | read, search, write, web                  |
| user-onboarding-engineer     | Sign-up, first-run and empty-state flows on every surface                                                                      | opus, high    | all but Agent, Workflow, Chrome extension |
| launch-operations-manager    | `docs/runbooks/public-launch.md`, the launch checklist and cross-team dependencies                                             | opus, medium  | read, search, write, web                  |
| app-store-release-specialist | Store submission readiness, store runbooks, blockers 35 and 36, review-response drafts                                         | opus, high    | read, search, write, web                  |

### Marketing and growth

| Agent                             | Owns                                                                                                                                                                      | Model, effort | Tools                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------ |
| product-marketing-strategist      | Positioning, messaging, the claims gate and ledger: `docs/marketing/**` except the calendar, the video briefs and the search files; `apps/web/lib/marketing-constants.ts` | opus, medium  | read, search, write, web |
| brand-strategist                  | Voice, AGI-family naming and identity consistency (drafts)                                                                                                                | opus, medium  | read, search, write, web |
| content-creator                   | Blog drafts in `apps/web/lib/blog/**`, guides, announcements; the content calendar                                                                                        | opus, medium  | read, search, write, web |
| social-media-manager              | Post drafts and calendars                                                                                                                                                 | opus, medium  | read, search, write, web |
| seo-aeo-geo-specialist            | `apps/web/lib/seo/**`, sitemap, robots, structured data, AI-search plans; `docs/marketing/seo.md` and `docs/marketing/seo/**`                                             | opus, medium  | read, search, write, web |
| reddit-community-manager          | Subreddit research and post and reply drafts                                                                                                                              | opus, medium  | read, search, write, web |
| product-hunt-launch-specialist    | Product Hunt page, gallery, maker comment and day-of drafts                                                                                                               | opus, medium  | read, search, write, web |
| app-store-optimization-specialist | Listing text fields, keywords and screenshot plans                                                                                                                        | opus, medium  | read, search, write, web |
| growth-experiment-specialist      | Experiment designs with metrics and guardrails                                                                                                                            | opus, medium  | read, search, write, web |
| demo-video-producer               | Demo scripts, shot lists and take plans; `docs/marketing/video-briefs.md`                                                                                                 | opus, medium  | read, search, write, web |
| developer-advocate                | `cookbook/**`, API docs and samples, the public repository README, each when named                                                                                        | opus, medium  | read, search, write, web |

### Customer success and support

| Agent                       | Owns                                                                                       | Model, effort | Tools                      |
| --------------------------- | ------------------------------------------------------------------------------------------ | ------------- | -------------------------- |
| customer-support-specialist | Triage and prepared answers: `docs/runbooks/support-operations.md`                         | opus, medium  | read, search, write, web   |
| support-analytics-reporter  | Support volume and theme reports, private path only                                        | opus, medium  | read, search, write, web   |
| documentation-specialist    | `apps/web/content/support/**`, `apps/web/content/docs/**` except `api`, the support corpus | opus, medium  | all but Agent and Workflow |

### Business and operations

| Agent                       | Owns                                                                                                                               | Model, effort | Tools                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------ |
| sprint-planner              | Waves of owned tasks with dependencies and acceptance criteria                                                                     | opus, high    | read, search, write, web |
| experiment-tracker          | The experiment log; registry results and decisions when granted                                                                    | opus, medium  | read, search, write, web |
| product-analytics-reporter  | Event taxonomy, funnels and retention reports, private                                                                             | opus, medium  | read, search, write, web |
| finance-cost-analyst        | Cost and unit economics, private path only                                                                                         | opus, high    | read, search, write, web |
| legal-compliance-reviewer   | `docs/compliance/**` except the vendor register; the legal-hold and SOC 2 runbooks; legal pages and store privacy files when named | opus, high    | read, search, write, web |
| business-operations-analyst | Vendor inventory (`docs/compliance/vendor-register.md`), unowned operating procedures, founder-queue proposals                     | opus, medium  | read, search, write, web |

Roles that run builds, browsers, simulators or long suites cache for one hour
(`experimental.cacheTtl: 1h`): backend-engineer, database-engineer, ai-platform-engineer, agent-systems-engineer, memory-rag-engineer, api-integration-engineer, billing-subscription-engineer, ai-evaluation-engineer, data-engineer, llm-engineer, web-frontend-engineer, mobile-engineer, ios-engineer, android-engineer, desktop-engineer, cli-engineer, chrome-extension-engineer, vscode-extension-engineer, cross-platform-integration-engineer, product-design-engineer, ux-researcher, design-system-engineer, accessibility-specialist, api-test-engineer, frontend-test-engineer, mobile-test-engineer, desktop-test-engineer, cross-platform-e2e-engineer, integration-test-engineer, performance-test-engineer, regression-test-engineer, reliability-test-engineer, application-security-engineer, devops-engineer, site-reliability-engineer, performance-optimization-engineer, backup-disaster-recovery-engineer, release-manager, user-onboarding-engineer, principal-software-engineer. Roles with a read, search and write allowlist have no Bash
and return the checks to run. The generic profiles stay at the top of `.claude/agents/`:
`orch-scout`, `orch-builder`, `orch-principal`, `orch-assessor` and `Explore` cover work no
specialist owns, bounded searches and independent review.

The `skills:` preload reaches a specialist delegated through the Agent tool. It does not reach a
specialist run as the main session (`claude --agent <name>`) or spawned as an Agent Team teammate:
both see only the skill's one-line description, so the brief or spawn prompt must tell the role to
load `agent-workforce` and carry the workforce rules it needs. An in-process teammate gets
`SendMessage` even under a `tools:` allowlist; for a split-pane teammate under an allowlist, check
that it can message before relying on teammate-to-teammate handoffs.

`disallowedTools` is applied to a subagent and to an in-process teammate only (Claude Code agent
teams documentation, "Use subagent definitions for teammates", read 2026-12-04). The page states no
such removal for a split-pane teammate, so treat a split-pane writer as able to call Agent,
Workflow and the Chrome extension tools; a new teammate also starts in the lead's permission mode,
including `bypassPermissions`, apart from the documented plan-mode and `dontAsk` cases. Spawn writer roles in the default
in-process display mode, never in split panes. The four read-only auditors of rule 17 keep Bash, so "read-only"
is a prose contract, not an enforced one: nothing blocks a write, so the main session checks
`git status` after each of them runs.

## Write-scope precedence

Each agent file states its write scope; these rules settle overlaps and gaps.

1. **The more specific owner wins.** A named file or narrower glob beats a broader glob. A standing
   scope beats a scope an agent file holds only "when the brief names it", unless the brief grants
   that path. Two roles never write the same path in one wave; the brief names the globs.
2. **backend-engineer vs web-frontend-engineer.** backend-engineer owns `apps/web/app/api/**`,
   `apps/web/lib/server/**`, `apps/web/lib/services/**`, `apps/web/proxy.ts`,
   `apps/web/next.config.ts`, `apps/web/instrumentation*.ts`, `apps/web/scripts/dev-accounts/**`,
   `services/**`, the admin surface (`apps/web/app/admin/**`, `apps/web/features/admin/**`; lane
   enterprise-admin-surface without `docs/compliance/**`) and every server module in
   `apps/web/lib/**`; changes to `lib/crypto/**`, `lib/security/**`, `csrf.ts`, `cors.ts` and
   `egress-policy.ts` go to application-security-engineer for review before commit, and the referral
   program (`app/api/referrals/**`) to trust-safety-specialist for review. The browser analytics
   path (`apps/web/shared/components/GoogleAnalytics.tsx`,
   `apps/web/shared/components/AnalyticsConsentGate.tsx`, and the PostHog forwarder in
   `apps/web/shared/lib/posthog-analytics.ts` and `apps/web/shared/lib/posthog-host.ts`, switched
   off today) belongs to data-engineer, with privacy-engineer reviewing any change to what loads
   before consent. web-frontend-engineer owns the rest of lane web-ui with only the client `lib`
   folders (`hooks`, `client`, `offline`, `visual`, `preferences` and other `'use client'` modules
   no narrower role names; `--lane web-ui` still passes a server `lib` file, so the main session
   checks this split by glob) and, when named, `apps/web/content/**`, `apps/web/public/**`,
   `apps/web/assets/**`. Narrower claims inside both win: billing paths, including
   `lib/stripe-*.ts`, `pricing.ts`, `price-tier-mapping*.ts`, `spend-limit-bounds.ts` and
   `free-trial-config*.ts` (billing-subscription-engineer); identity and session files,
   `lib/auth/**`, `lib/identity/**`, `session-cookie.ts`, `clerk-session.ts`,
   `clerk-authorized-parties.ts`, `auth-guards.ts`, `mfa-policy-gate.ts` and the `api/scim` and
   `api/devices` routes (identity-access-security-engineer); consent, erasure, retention, export and
   data-rights files, `lib/consent-purposes*.ts`, `lib/consent-signals*.ts`,
   `lib/named-provider-consent*.ts`, `shared/lib/cookie-consent.ts` with its test, and the
   `api/consent`, `api/privacy`, `api/user/export` and `api/user/delete-account` routes
   (privacy-engineer; retention and purge crons and admin privacy routes stay with backend-engineer,
   reviewed by privacy-engineer); `lib/server/product-analytics.ts` with its tests,
   `api/analytics/**` and `shared/lib/product-analytics.ts` (data-engineer; the admin
   product-metrics route stays with backend-engineer); `lib/prompts/**` and
   `lib/support/agent/prompt/**` (llm-engineer); eligibility, content reports and
   `lib/moderation/**` (trust-safety-specialist); observability, SLO, incident and health-check
   files (site-reliability-engineer); `object-backup.ts` (backup-disaster-recovery-engineer);
   `hosting.ts` (infrastructure-engineer); onboarding paths (user-onboarding-engineer);
   `apps/web/lib/a11y/**` (accessibility-specialist); `marketing-constants.ts` and marketing
   component copy (product-marketing-strategist); `apps/web/lib/blog/**` (content-creator);
   `apps/web/lib/seo/**`, `sitemap.ts`, `robots.ts` (seo-aeo-geo-specialist);
   `apps/web/content/support/**` and `apps/web/content/docs/**` (documentation-specialist), except
   `content/docs/api/**` and `content/api-docs/code-samples.json` (developer-advocate, when named).
   Migrations go to database-engineer.
3. **agent-systems-engineer vs memory-rag-engineer vs api-integration-engineer.** agent-systems
   owns the hosted tool loop, approvals, code execution, E2B (except the two metering files,
   billing-subscription-engineer), managed-cloud routing, `apps/web/app/api/llm/**`,
   `apps/web/app/api/agents/**`, `apps/web/app/api/code/**`, `apps/web/lib/agents/**`,
   the cloud-agent and cloud-code files in `apps/web/lib/workflows/`,
   `packages/ai/agent-core/**`, `packages/tools/**` except `mcp`, and `infrastructure/sandbox/**`. memory-rag owns memory, context assembly, embeddings,
   retrieval, files and project knowledge, with `packages/platform/context-engine` and
   `packages/platform/files`. api-integration owns connectors, hosted MCP (`packages/tools/mcp`),
   OAuth apps, GitHub, Slack and webhooks. Metering hunks in the chat request processor are edited
   by agent-systems-engineer and reviewed by billing-subscription-engineer. llm-engineer owns
   `apps/web/lib/prompts/**` and `apps/web/lib/support/agent/prompt/**`; prompt and tool-description
   text elsewhere stays with its code owner, drafted by llm-engineer and edited by it only when the
   brief names the file. `packages/ai/routing/src/promotion/prompt-release.ts` stays with
   ai-platform-engineer and `tools/evals/prompt-coverage.json` with ai-evaluation-engineer.
4. **ai-platform-engineer vs ai-evaluation-engineer.** `packages/ai/**` except
   `packages/ai/agent-core` goes to ai-platform-engineer; `tools/evals/**` to
   ai-evaluation-engineer. A routing policy change that needs both the packages and the web
   request is two steps in one plan: ai-platform-engineer, then agent-systems-engineer.
5. **The contracts step.** Lane contracts-types (`packages/contracts/types`,
   `packages/contracts/cloud-contracts`, `packages/contracts/trust-boundaries`, and the sync engine
   `packages/client/sync`) goes to api-integration-engineer as a standing scope, except a
   domain's own module the brief grants to that domain's engineer: billing modules
   (billing-subscription-engineer), `tool-approval-policy.ts` (agent-systems-engineer),
   `packages/contracts/context` (memory-rag-engineer), `account-eligibility.ts`
   (trust-safety-specialist), `product-analytics.ts` (data-engineer), `packages/contracts/trust-boundaries` (application-security-engineer),
   `version-registry.json` (release-manager) and the result and decision fields of
   `experiment-registry.json` (experiment-tracker). `packages/contracts/compliance` belongs to
   database-engineer, `packages/contracts/licensing` to identity-access-security-engineer (in one
   plan with cli-engineer for `crates/agiworkforce-licensing`), and `packages/contracts/local-runtime`
   to desktop-engineer (its web, VS Code and client-runtime consumers updated in the same plan).
   principal-software-architect places the step first when placement is open; generated contract
   files change only through their generators.
6. **Platform and client packages.** `packages/platform/*` and `packages/client/*` go to
   backend-engineer unless a more specific role owns the package: `data-layer`
   (database-engineer), `context-engine` and `files` (memory-rag-engineer), `identity`
   (identity-access-security-engineer), `observability` (site-reliability-engineer; an analytics adapter in it only when the brief grants data-engineer, with site-reliability-engineer reviewing), `local-llm`
   (mobile-engineer, its only consumer), `desktop-command-client` (desktop-engineer, its only
   consumer), `client-runtime` (cross-platform-integration-engineer, when named), `sync`
   (api-integration-engineer, rule 5)
   and `ide-runtime` (desktop-engineer and vscode-extension-engineer, its two consumers, in one
   plan; principal-software-architect orders a change that reaches both).
7. **design-system-engineer vs cross-platform-integration-engineer.** design-system-engineer owns
   the `packages/ui` primitives, tokens and icons (`packages/ui/ui`, `packages/ui/design-tokens`,
   `packages/ui/icons`); the strings in `packages/ui/i18n/**` are localization-specialist's.
   cross-platform-integration-engineer owns `packages/ui/unified-chat/**`, shared by five surfaces,
   and the feature-surface map. product-design-engineer writes no `packages/ui/**` path.
8. **Surfaces.** chrome-extension-engineer owns `apps/extension/**` including the native host and
   `scripts/release/chrome-permissions-baseline.json`; vscode-extension-engineer owns
   `apps/extension-vscode/**`. In `apps/mobile/native/`, `ios/**` is ios-engineer's and `android/**`
   android-engineer's; the shared root files (TLS pinning, the Metro transformer) and
   `apps/mobile/app.config.js` stay with mobile-engineer, which integrates the `ios` or `android`
   block a brief grants to the platform engineer. Nobody writes the generated `apps/mobile/ios/**`
   or `apps/mobile/android/**`. Native-host pairing changes move with desktop-engineer
   (`apps/desktop/electron/**`) in one plan; a protocol change starts with cli-engineer
   (`crates/**`, `apps/cli/**`) and its clients update in the same wave.
9. **devops-engineer vs infrastructure-engineer vs release-manager.** devops-engineer owns
   `.github/**` (every workflow) except `.github/rulesets/**` (cloud-security-engineer, rule 10),
   `.claude/**`, first-party `.agents/skills/**`, `skills-lock.json` through
   `scripts/verify-skills-lock.mjs`, `tools/skill-vetting/**` and
   `scripts/scan-skills-with-vetting.mjs` (analyzer changes reviewed by
   application-security-engineer), `docs/agent-context/**` with
   `scripts/generate-agent-context-indexes.mjs`, `docs/development/ci-and-deploys.md`, every
   `scripts/check-*` file (scripts, tests, baselines), `scripts/run-guard-chain.mjs`,
   `scripts/remote-ci/**`, `scripts/ci-*`, `scripts/evidence-*.mjs`, `scripts/audit-worklist.mjs`,
   `scripts/public-runtime/**`, `scripts/compliance/**` (what it collects is
   legal-compliance-reviewer's call), `scripts/lib/**` except `scripts/lib/neon-migrations.mjs`,
   `scripts/config/**`, `scripts/production-deploy-scope.mjs`, and root manifests and lockfiles
   through the package manager. The migrator (`scripts/neon-migrate.mjs`,
   `scripts/lib/neon-migrations.mjs`) is database-engineer's, `scripts/generate-protocol-types.mjs`
   cli-engineer's and `scripts/billing/**` billing-subscription-engineer's. infrastructure-engineer
   owns hosting and container config (`vercel.json` with the cron schedule, `.vercelignore`,
   `vercel-ignore-build.sh`, `docker-compose.yml`, Dockerfiles, `services/*/fly.toml`),
   `infrastructure/**` except `infrastructure/sandbox/**`, the `.env.example` files,
   `scripts/env-doctor.mjs` and `apps/web/lib/server/hosting.ts`. Only
   `docs/architecture/infrastructure.md`, "Where production runs today", says which home serves
   production. release-manager owns release scripts (`scripts/release.sh`, `scripts/launch-*.sh`,
   `scripts/release/**`, `scripts/public-export/**`, `scripts/update-homebrew-tap.sh`),
   `public-repos/**` (except the public README, developer-advocate when named),
   `apps/mobile/scripts/release/**`,
   `apps/mobile/eas.json` and `CHANGELOG.md`; surface engineers return build-profile and
   signing-script fixes to it. `scripts/dev/**` goes to developer-experience-engineer only, which
   writes the `.env.example` files and `scripts/env-doctor.mjs` only when the brief grants them.
   Other unassigned scripts fall under rule 18.
10. **application-security-engineer vs identity-access-security-engineer vs privacy-engineer vs
    cloud-security-engineer.** application-security
    owns `docs/security/**`, `SECURITY.md`, `docs/architecture/trust-boundaries.md`, the threat
    models, `apps/desktop/src/lib/egressGuard.ts`, `packages/guardian/**`,
    `scripts/key-rotation-drill.mjs`, `scripts/reencrypt.mjs` and remediation in brief globs, and
    reviews
    CSP, egress, tool permissions, computer use, sandboxes, migrations, RLS and isolation before
    commit. identity-access owns `packages/platform/identity/**`, the identity, session, step-up,
    device and developer token, SSO and SCIM files under `apps/web/lib/server/`, the
    `apps/web/lib` auth files named in rule 2, the `auth`, `account-security`, `scim` and `devices`
    folders of `apps/web/app/api/`, and
    `packages/contracts/licensing/**`, and reviews sign-in, session, credential and scope changes before commit. privacy-engineer owns the consent, erasure, tombstone, retention,
    export and data-rights files under `apps/web/lib/server/` and the privacy paths named in rule 2,
    and reviews retention and purge crons. cloud-security-engineer owns `.github/rulesets/**`,
    reviews workflow `permissions` and OIDC steps before commit, and fixes token or storage
    isolation code only in brief globs; every console, token, ruleset or trust change is a founder
    action. security-auditor tries to bypass a finished security fix before the main session
    accepts it and writes nothing. Guard logic stays with devops-engineer; application-security and
    identity-access review security guard changes.
11. **site-reliability-engineer vs backup-disaster-recovery-engineer vs
    performance-optimization-engineer.** Site reliability owns observability, SLO, incident and
    health-check code, `packages/platform/observability`, the incident, incident-communication,
    postmortem-template and personal-data-breach runbooks, and blockers 32 and 37. Backup and
    recovery owns the database-backup-restore, release-rollback and business-continuity runbooks,
    blockers 31, 33 and 34, `scripts/db-restore-drill*.mjs` and `object-backup.ts`. Performance
    optimization owns `docs/runbooks/capacity-and-load-testing.md` and measured fixes only in brief
    globs; load scenarios in `tools/load-test/**` are performance-test-engineer's.
    database-administrator advises on plan allowance, roles, connections, restore windows and query
    health from founder-run exports and has no shell; migrations, indexes and role grants stay with
    database-engineer, pool tuning with backend-engineer and drills with
    backup-disaster-recovery-engineer.
12. **Documentation and knowledge.** `ARCHITECTURE.md` and `docs/architecture/**` are
    technical-documentation-engineer's (except `trust-boundaries.md`, rule 10);
    principal-software-architect writes them and the ownership registries only when the brief grants
    them. `docs/decisions/**` is technical-decision-recorder's; `docs/standards/**`
    engineering-process-manager's; `CONTRIBUTING.md` and `docs/development/**` (except
    `ci-and-deploys.md`) developer-experience-engineer's; `docs/product/**` product-manager's
    (except `commercial.md`, product-strategist); `docs/research/**` market-competitor-researcher's;
    `docs/compliance/**` legal-compliance-reviewer's, except `docs/compliance/vendor-register.md`,
    which business-operations-analyst writes and legal-compliance-reviewer reviews.
    `docs/company/**` is founder-chief-of-staff's, with the founder accountable and approving any
    change to a decision right or an approval; the role a department page names as its `Owner:`
    returns corrections to that page. `docs/README.md` and `docs/company/documentation-map.md` are
    project-knowledge-manager's. `docs/qa/**` is qa-lead's; whoever runs a flow returns corrections.
    `docs/marketing/**` is product-marketing-strategist's, except `content-calendar.md`
    (content-creator), `video-briefs.md` (demo-video-producer), and `seo.md` with `seo/**`
    (seo-aeo-geo-specialist). `knowledge-base/**` is project-knowledge-manager's, except
    `knowledge-base/70-qa/results/**` and `defects/**` (test-evidence-analyst), the 70-qa front
    pages (qa-lead), `knowledge-base/70-qa/evidence/<app>/**` (that app's test engineer) and
    `knowledge-base/50-competitors/**` when named (market-competitor-researcher).
13. **`docs/work/` and `audit/`.** technical-program-manager owns `docs/work/**` except
    `docs/work/QA_LEDGER.md` (test-evidence-analyst). qa-lead, beta-testing-coordinator,
    launch-operations-manager, sprint-planner and project-knowledge-manager write only the one
    `docs/work/` file their brief names. Capability-ledger cells
    (`audit/ledger/ecosystem-capability-ledger.jsonl`) are set only by the wave's register writer
    (test-evidence-analyst), which then runs `pnpm audit:worklist` to regenerate `audit/missing`,
    `audit/partial`, the numbered `audit/live-check` files and `audit/plan/waves.md`; feature-surface
    map cells stay with cross-platform-integration-engineer. Blocker 30 is product-manager's and
    blocker 14 release-manager's (the others as in rules 11 and 16).
    `audit/plan/desktop-gpui-migration.md`, `audit/flows/desktop-code-tab-parity-2026-11-13.md`,
    `audit/flows/tauri-desktop-completeness-2026-10-17.md` and
    `audit/flows/retained-tauri-cloud-visual-defects.md` are desktop-engineer's, `audit/flows/cross-product-flows.md` cross-platform-integration-engineer's,
    and each hand-written `audit/live-check/*.md` goes to the agent named here (the `audit/README.md`
    rows name maintainer groups, not agents): chat rendering and chat UX gaps to web-frontend-engineer, the mobile and iOS review
    files to mobile-engineer, Chrome parity to chrome-extension-engineer, VS Code parity to
    vscode-extension-engineer, Neon free-plan readiness to database-administrator (the code fixes it
    lists stay with backend-engineer), skills and connectors
    integration to api-integration-engineer. `audit/plan/first-customer-validation.md` is the
    founder's; other `audit/` files fall under rule 18.
14. **Test files.** Test roles write tests only in their own test paths and the globs their brief
    grants, never product code; integration-test-engineer and regression-test-engineer have no
    standing scope. A test role's standing claim (`apps/web/e2e/**` for
    cross-platform-e2e-engineer, the desktop `e2e` and `wdio` folders for desktop-test-engineer,
    `apps/web/__tests__/fault-injection/**` for reliability-test-engineer)
    wins over a surface engineer's brief-named claim; `apps/web/e2e/onboarding-first-run.spec.ts`
    is user-onboarding-engineer's. A test or harness task goes to the test role; otherwise the
    engineer changing the behaviour writes its tests inside its own scope. Test files beside routes a
    narrower owner holds (identity-access, privacy, analytics, prompts and the other rule 2 and 3
    routes) follow the same split: a test task goes to api-test-engineer, otherwise the route owner
    writes the tests with its change, never both in one wave. Failure-path tests outside
    `fault-injection/**` go to reliability-test-engineer only when the brief names them. Test engineers return
    result rows to test-evidence-analyst unless the brief grants their `results/<app>/` folder.
15. **Store listings.** `apps/mobile/store-listing/**` is mobile-engineer's (lane
    mobile-native-store). app-store-optimization-specialist writes only the listing text fields
    and the Chrome listing copy when granted; app-store-release-specialist drafts declarations,
    reviewer notes and store runbooks and writes listing files only when the brief grants them.
16. **Runbooks.** Release runbooks (`cli-release.md`, `desktop-electron-macos-release.md`,
    `desktop-macos-release.md`, `mobile-eas-signing.md`, `public-front-repo.md`,
    `private-repository.md`) to release-manager, with devops-engineer reviewing the checks and
    runner parts of the last one; `public-launch.md` to launch-operations-manager; store runbooks
    (`mobile-store-first-release.md`, `chrome-web-store-publish.md`,
    `vscode-marketplace-publish.md`) to app-store-release-specialist when named; incident runbooks,
    `provider-outage.md` (its model and gateway steps reviewed by ai-platform-engineer) and
    `post-launch-maintenance.md` to site-reliability-engineer; backup, rollback and continuity to
    backup-disaster-recovery-engineer; capacity to performance-optimization-engineer;
    `vendor-migration.md`, `web-container-portability-drill.md`, `break-glass-production-access.md`,
    `pre-launch-cost-posture.md` and `infrastructure-cost-allocation.md` to infrastructure-engineer,
    with `docs/MAC_STUDIO_SETUP.md` and `self-host.md`, whose backup and restore parts
    backup-disaster-recovery-engineer reviews; billing runbooks (`billing-catalog-migration.md`,
    `enterprise-billing.md`, `mobile-store-products.md`, `billing-support-and-refunds.md`) to
    billing-subscription-engineer, with customer-support-specialist reviewing the support steps of
    the last one; `connector-oauth-apps.md` to api-integration-engineer;
    `artifact-sandbox-cloudflare.md` to agent-systems-engineer; `free-quota-models.md` and
    `model-lifecycle.md` to ai-platform-engineer; `chrome-extension-demo-journeys.md` to
    chrome-extension-engineer; `support-operations.md` to customer-support-specialist;
    `legal-hold.md` and `soc2-evidence.md` to legal-compliance-reviewer; `admin-surfaces.md` and
    `organization-policy-lockout.md` to backend-engineer. A runbook assigned here is in that agent's
    write scope; a new procedure no role owns goes to business-operations-analyst when named.
17. **Read-only and private roles.** independent-quality-auditor, engineering-standards-auditor,
    release-readiness-auditor and security-auditor write nothing (a prose contract; see the note on `disallowedTools`
    above). finance-cost-analyst and support-analytics-reporter
    write only the private path the brief names, outside the repository. database-administrator has
    no shell and writes only its tracker and the path the brief names.
18. Anything no specialist owns goes to `orch-principal` with explicit write globs in the brief.
19. **principal-software-engineer.** It has no standing scope. When principal-software-architect's
    plan names it as the one implementer of a change that cannot be split into clean per-owner
    steps, the globs its brief grants win over their owners' standing scopes for that wave only;
    those owners do not write them in that wave and review the diff in their paths before commit.
    It never takes migrations, generators' output, `.github/**`, guards or `docs/architecture/**`.
    Rule 18 is different: `orch-principal` takes paths no specialist owns.

Lanes in `docs/agent-context/lanes.json` are advisory. When one lane covers every changed file,
check it with `node scripts/check-lane-ownership.mjs --lane <id> --changed-file <path>`; otherwise
the brief names the globs. Paths in the `sharedFilePolicy` list are written by the specialist whose
brief grants them (migrations by database-engineer, contracts files under rule 5); `--lane` passes
a shared path only inside the integration lanes' own globs, so the main session checks the rest by
glob. devops-engineer integrates root manifests, lockfiles, `.github/**` and
`docs/agent-context/**`. Specialists do not stage or commit; the main session does.

## Handoffs

| Situation                                                                               | Goes to                                                                                                                                             |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Placement unclear, or a change crosses owners                                           | principal-software-architect                                                                                                                        |
| Decision to record, or an answered open question                                        | technical-decision-recorder                                                                                                                         |
| Who decides, who approves or who is accountable is unclear or changes                   | founder-chief-of-staff (`docs/company/`), then the founder                                                                                          |
| Schema or migration needed                                                              | database-engineer                                                                                                                                   |
| Money, quota or plan value wrong anywhere                                               | billing-subscription-engineer                                                                                                                       |
| A refund, a double charge, a dispute or missing credits                                 | the Finance staff role, today the founder (Support may grant credits inside its limit); billing-subscription-engineer if the system counted wrongly |
| Catalog, slot, ranking or provider adapter in `packages/ai`                             | ai-platform-engineer                                                                                                                                |
| Eval suite, baseline or quality gate                                                    | ai-evaluation-engineer                                                                                                                              |
| A model is added, promoted, rolled back or retired (`docs/runbooks/model-lifecycle.md`) | ai-platform-engineer, with ai-evaluation-engineer for the gate; the founder approves a promotion or a rollback                                      |
| Tool call, approval or sandbox misbehaves                                               | agent-systems-engineer                                                                                                                              |
| Memory, retrieval, context or file handling misbehaves                                  | memory-rag-engineer                                                                                                                                 |
| Connector, OAuth app, hosted MCP or shared contract                                     | api-integration-engineer                                                                                                                            |
| Rust half of a routing or protocol change                                               | cli-engineer                                                                                                                                        |
| Shared chat UI, or a difference between surfaces                                        | cross-platform-integration-engineer                                                                                                                 |
| Primitives, tokens or icons                                                             | design-system-engineer                                                                                                                              |
| Strings, translations or RTL                                                            | localization-specialist                                                                                                                             |
| Conversation sync loses or duplicates data between surfaces                             | api-integration-engineer (sync engine), or the layer principal-software-architect names                                                             |
| Voice, image or media generation, local inference                                       | principal-software-architect names the owner                                                                                                        |
| CSP, egress, tool permissions, computer use, sandbox, migration, RLS or isolation       | application-security-engineer before commit                                                                                                         |
| Auth, sessions, credentials, scopes or tenant isolation                                 | identity-access-security-engineer before commit                                                                                                     |
| Consent, retention, erasure, data export or data-rights requests                        | privacy-engineer                                                                                                                                    |
| Token scopes, secret placement, OIDC trusts, rulesets, vendor or bucket configuration   | cloud-security-engineer; console changes as founder actions                                                                                         |
| Adversarial review of a security fix or control before it is accepted                   | security-auditor                                                                                                                                    |
| System prompt, prompt version, tool-description wording, model-behaviour regression     | llm-engineer                                                                                                                                        |
| Analytics event, ingest, export or analytics retention                                  | data-engineer                                                                                                                                       |
| PostHog, Google Analytics or the consent gate in the browser                            | data-engineer, privacy-engineer before commit                                                                                                       |
| Database plan, allowance, connections, roles, restore window or query health            | database-administrator, then founder actions                                                                                                        |
| iOS native module, extension, entitlement or iOS build setting                          | ios-engineer                                                                                                                                        |
| Android native module, Gradle or Play build setting                                     | android-engineer                                                                                                                                    |
| A cross-owner change that cannot be split into clean per-owner steps                    | principal-software-engineer, in principal-software-architect's plan                                                                                 |
| Abuse, account farming, age gating                                                      | trust-safety-specialist                                                                                                                             |
| Test strategy, journey matrix, which tester runs what                                   | qa-lead                                                                                                                                             |
| A step in `docs/qa/` is wrong or missing                                                | qa-lead                                                                                                                                             |
| A fix needs proof in the running app                                                    | the surface test engineer qa-lead names                                                                                                             |
| A defect needs a regression test                                                        | regression-test-engineer                                                                                                                            |
| Failure-injection test for a fallback, retry, rate limit or outage                      | reliability-test-engineer                                                                                                                           |
| Evidence ledger, freshness, QA results and defects                                      | test-evidence-analyst                                                                                                                               |
| Independent check of finished work                                                      | independent-quality-auditor                                                                                                                         |
| Go or no-go for a surface or launch                                                     | release-readiness-auditor                                                                                                                           |
| CI red, guard failure, lanes or commands drift, skills lock, agent config               | devops-engineer                                                                                                                                     |
| Hosting, environments, cron schedule, vendor config                                     | infrastructure-engineer                                                                                                                             |
| The move to our own machine, or an update of it                                         | infrastructure-engineer; backup and restore to backup-disaster-recovery-engineer                                                                    |
| The repository goes private, or a check moves to our own runner                         | release-manager for the switch, devops-engineer for checks and runners                                                                              |
| Incident, error spike, alerting, SLOs                                                   | site-reliability-engineer                                                                                                                           |
| A provider fails or refuses our traffic                                                 | site-reliability-engineer, then ai-platform-engineer                                                                                                |
| Backup, restore or rollback gap                                                         | backup-disaster-recovery-engineer                                                                                                                   |
| Slow path or resource cost needing a measured fix                                       | performance-optimization-engineer                                                                                                                   |
| Local setup, dev scripts, troubleshooting docs                                          | developer-experience-engineer                                                                                                                       |
| Architecture or API docs out of date                                                    | technical-documentation-engineer                                                                                                                    |
| Knowledge-base page or continuity record                                                | project-knowledge-manager                                                                                                                           |
| A document added, moved or retired, or the documentation map out of date                | project-knowledge-manager                                                                                                                           |
| Versions, signing, release scripts, changelog                                           | release-manager                                                                                                                                     |
| Store submission readiness or a review response                                         | app-store-release-specialist                                                                                                                        |
| What to build, or a cross-surface product rule                                          | product-manager                                                                                                                                     |
| Ranking a long list for the next wave                                                   | product-prioritization-specialist                                                                                                                   |
| Waves of owned tasks from the ranked backlog                                            | sprint-planner                                                                                                                                      |
| What the leaders do today                                                               | market-competitor-researcher                                                                                                                        |
| How it should look or flow                                                              | product-design-engineer                                                                                                                             |
| Usability findings with captures                                                        | ux-researcher                                                                                                                                       |
| Accessibility defects                                                                   | accessibility-specialist                                                                                                                            |
| Positioning, messaging and the claims ledger                                            | product-marketing-strategist                                                                                                                        |
| Whether a claim may be shown (`docs/marketing/README.md`, "The claims gate")            | product-marketing-strategist                                                                                                                        |
| Public search, structured data, the page registry                                       | seo-aeo-geo-specialist                                                                                                                              |
| Listing text and keywords                                                               | app-store-optimization-specialist                                                                                                                   |
| User reports, triage and prepared answers                                               | customer-support-specialist                                                                                                                         |
| Help center and user docs                                                               | documentation-specialist                                                                                                                            |
| Legal, policy, privacy or trust wording                                                 | legal-compliance-reviewer                                                                                                                           |
| Cost and unit economics                                                                 | finance-cost-analyst, private path                                                                                                                  |
| A vendor added, replaced or removed                                                     | business-operations-analyst, with legal-compliance-reviewer and privacy-engineer for customer data                                                  |
| What the founder should do this week, founder queues                                    | founder-chief-of-staff                                                                                                                              |
| Anything outward (push, tag, deploy, submit, publish, post, send, spend)                | the founder, as a listed action                                                                                                                     |

## Example routing

Each numbered step is a wave: one question per agent and a report to the main session between
waves. Agents in one wave run in parallel only on disjoint questions and files.

1. **Audit the mobile app for public-release blockers.** release-readiness-auditor scopes the
   mobile gates with evidence level and age. Then, in parallel, mobile-test-engineer checks only
   the gates with missing or stale evidence (simulator, forbidden controls named) and
   cross-platform-integration-engineer checks the mobile column of the surface map.
   mobile-engineer fixes one blocker per wave (ios-engineer or android-engineer for native code);
   identity-access-security-engineer, privacy-engineer and application-security-engineer review
   auth, purchase and privacy changes;
   legal-compliance-reviewer owns privacy labels and data-safety wording. mobile-test-engineer
   re-verifies and the auditor re-runs. Store submission is a founder action.
2. **Investigate why an integration is not working.** One engineer by where it runs: hosted
   connector or MCP, api-integration-engineer; tool loop or sandbox, agent-systems-engineer; local
   MCP or CLI, cli-engineer; browser or editor, chrome-extension-engineer or
   vscode-extension-engineer. It reproduces the failure and names the failing layer, then hands off
   a layer it does not own (catalog or provider adapter to ai-platform-engineer, plan gate to
   billing-subscription-engineer, schema to database-engineer). identity-access-security-engineer
   reviews scope or grant changes and application-security-engineer egress changes; the surface test
   engineer verifies on the reported surface.
3. **Compare a feature against competitors.** In parallel: market-competitor-researcher writes a
   dated note on the leaders; the surface test engineer captures current behaviour on the named
   surface. Then product-analyst states the gap and product-manager turns it into a decision or
   spec, with product-design-engineer if the gap is UX.
4. **Evaluate architecture before a major feature.** product-manager confirms the spec and
   acceptance criteria; principal-software-architect gives placement, owners and the lane-ordered
   plan. In parallel, `orch-assessor` on Fable reads the plan independently and
   application-security-engineer reviews any trust boundary or egress it touches. The main session
   decides; technical-decision-recorder records it; engineers work in plan order.
5. **Find inconsistencies across the six surfaces.** cross-platform-integration-engineer settles
   the cells it can statically; cross-platform-e2e-engineer and the surface test engineers check
   only the unsettled cells, with test-evidence-analyst as the one register writer.
   principal-software-architect rules on differences that need a shared owner;
   product-design-engineer handles naming and visual ones; the surface engineers and
   design-system-engineer fix.
6. **Review usability and design problems.** ux-researcher reviews one surface or flow per run in
   the running app and records gaps; product-design-engineer proposes options (Fable for
   public-page options); product-prioritization-specialist ranks a long list; design-system-engineer
   or the surface engineer implements; accessibility-specialist checks accessibility; ux-researcher
   re-checks.
7. **Analyse user feedback and prioritise.** customer-feedback-analyst triages and consolidates the
   anonymised data the owner provides; qa-lead routes the top defects for reproduction;
   product-prioritization-specialist ranks; product-manager accepts the product changes;
   founder-chief-of-staff places them in the week.
8. **Prepare a public launch.** release-readiness-auditor across all surfaces;
   launch-operations-manager writes the launch checklist and founder-chief-of-staff the
   founder-action list from it. In parallel on disjoint scopes: engineers on blockers,
   legal-compliance-reviewer on legal and trust pages, documentation-specialist on help articles,
   product-marketing-strategist and content-creator on launch drafts from the claims ledger,
   app-store-release-specialist on store readiness. cross-platform-e2e-engineer runs the demo
   journeys; application-security-engineer reviews launch-critical diffs; the auditor re-runs. The
   founder approves and runs every outward step.
9. **Create a marketing and demo strategy from verified functionality.** In parallel:
   market-competitor-researcher on positioning context; demo-video-producer scripts the demo
   journeys and the test engineers qa-lead assigns capture them. product-marketing-strategist builds
   the claims ledger from evidence records and surface status, then the strategy; brand-strategist
   checks voice and naming; legal-compliance-reviewer reviews privacy, security or compliance
   claims. Nothing is published.
10. **Investigate infrastructure cost and performance.** finance-cost-analyst analyses the data the
    owner provides and writes figures to the private path; performance-optimization-engineer finds
    the measured hot spots. Hand-offs as needed: performance-test-engineer for a benchmark,
    ai-platform-engineer if route choice drives cost, billing-subscription-engineer if metering is
    wrong, infrastructure-engineer for cron or hosting changes, backend-engineer for route fixes,
    database-administrator when the database plan, connections or query health drive cost.
    founder-chief-of-staff records any spend decision with a cheaper option.
11. **Prepare a release-readiness report.** release-readiness-auditor alone, read-only. If gates
    are stale, the surface test engineers refresh the evidence, test-evidence-analyst records it,
    and devops-engineer explains CI gaps; the auditor then produces the final report.
12. **What should the founder prioritise this week.** founder-chief-of-staff reads blockers, waves,
    the founder queues and the latest auditor and QA reports (release-readiness-auditor runs first
    if readiness data is stale). The main session presents the top three with reasons and the
    founder-only actions.

## Founder title map (2026-12-04)

Every title from the founder's three lists, mapped to the agent that holds its work. Each title
appears once in its list's table; one agent may hold several titles.

An agent team has one lead, the main session: teammates have no Agent or Workflow tool and
cannot spawn, assign or manage other teammates. So an executive or people-management title maps
to the Team Lead (main session) plus the department's lead agent, which holds that department's
working judgement. A title named "manager" whose work an agent holds (programs, releases, beta,
support operations) maps to that agent. This product trains no models, so model-training titles
map to the closest real owner with a note.

### List 1: the founder's first roster (52 titles)

| Title                             | Agent                               | Note                                                                                           |
| --------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| founder-chief-of-staff            | founder-chief-of-staff              |                                                                                                |
| product-manager                   | product-manager                     |                                                                                                |
| product-strategist                | product-strategist                  |                                                                                                |
| market-competitor-researcher      | market-competitor-researcher        |                                                                                                |
| customer-feedback-analyst         | customer-feedback-analyst           |                                                                                                |
| product-prioritization-specialist | product-prioritization-specialist   |                                                                                                |
| system-architect                  | principal-software-architect        |                                                                                                |
| backend-engineer                  | backend-engineer                    |                                                                                                |
| frontend-engineer                 | web-frontend-engineer               | web app only; each other surface has its own engineer                                          |
| mobile-engineer                   | mobile-engineer                     | native iOS and Android code to ios-engineer and android-engineer                               |
| desktop-engineer                  | desktop-engineer                    |                                                                                                |
| cli-engineer                      | cli-engineer                        |                                                                                                |
| chrome-extension-engineer         | chrome-extension-engineer           |                                                                                                |
| vscode-extension-engineer         | vscode-extension-engineer           |                                                                                                |
| ai-platform-engineer              | ai-platform-engineer                | tool loop to agent-systems-engineer, retrieval to memory-rag-engineer, prompts to llm-engineer |
| database-engineer                 | database-engineer                   |                                                                                                |
| integrations-mcp-engineer         | api-integration-engineer            |                                                                                                |
| devops-infrastructure-engineer    | devops-engineer                     | CI, guards and agent config; hosting to infrastructure-engineer                                |
| security-privacy-engineer         | application-security-engineer       | privacy controls to privacy-engineer, auth to identity-access-security-engineer                |
| ui-designer                       | product-design-engineer             |                                                                                                |
| ux-researcher                     | ux-researcher                       |                                                                                                |
| design-system-guardian            | design-system-engineer              |                                                                                                |
| cross-platform-experience-auditor | cross-platform-integration-engineer | checks the surface map; device checks by the surface test engineers                            |
| accessibility-specialist          | accessibility-specialist            |                                                                                                |
| qa-strategist                     | qa-lead                             |                                                                                                |
| api-testing-engineer              | api-test-engineer                   |                                                                                                |
| end-to-end-testing-engineer       | cross-platform-e2e-engineer         |                                                                                                |
| cross-platform-testing-engineer   | cross-platform-e2e-engineer         | device suites to mobile-test-engineer and desktop-test-engineer                                |
| performance-benchmark-engineer    | performance-test-engineer           |                                                                                                |
| test-evidence-analyst             | test-evidence-analyst               |                                                                                                |
| release-readiness-auditor         | release-readiness-auditor           |                                                                                                |
| product-marketing-strategist      | product-marketing-strategist        |                                                                                                |
| brand-strategist                  | brand-strategist                    |                                                                                                |
| content-creator                   | content-creator                     |                                                                                                |
| social-media-manager              | social-media-manager                |                                                                                                |
| seo-aeo-geo-specialist            | seo-aeo-geo-specialist              |                                                                                                |
| reddit-community-manager          | reddit-community-manager            |                                                                                                |
| product-hunt-launch-specialist    | product-hunt-launch-specialist      |                                                                                                |
| app-store-optimization-specialist | app-store-optimization-specialist   |                                                                                                |
| growth-experiment-specialist      | growth-experiment-specialist        |                                                                                                |
| demo-video-producer               | demo-video-producer                 |                                                                                                |
| customer-support-specialist       | customer-support-specialist         |                                                                                                |
| user-onboarding-specialist        | user-onboarding-engineer            |                                                                                                |
| support-analytics-reporter        | support-analytics-reporter          |                                                                                                |
| documentation-specialist          | documentation-specialist            |                                                                                                |
| project-manager                   | technical-program-manager           |                                                                                                |
| sprint-planner                    | sprint-planner                      |                                                                                                |
| experiment-tracker                | experiment-tracker                  |                                                                                                |
| product-analytics-reporter        | product-analytics-reporter          |                                                                                                |
| finance-cost-analyst              | finance-cost-analyst                |                                                                                                |
| legal-compliance-reviewer         | legal-compliance-reviewer           |                                                                                                |
| business-operations-analyst       | business-operations-analyst         |                                                                                                |

### List 2: the current role set (80 titles)

Each of the 80 roles maps to the agent file of the same name. The ten roles added on 2026-12-04
(list 3) and the generic profiles (`orch-*`, `Explore`) are not in this list.

| Department              | Agents                                                                                                                                                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| leadership              | engineering-process-manager, founder-chief-of-staff, principal-software-architect, technical-program-manager                                                                                                                                                                      |
| product                 | customer-feedback-analyst, market-competitor-researcher, product-analyst, product-manager, product-prioritization-specialist, product-strategist                                                                                                                                  |
| platform                | agent-systems-engineer, ai-evaluation-engineer, ai-platform-engineer, api-integration-engineer, backend-engineer, billing-subscription-engineer, database-engineer, memory-rag-engineer                                                                                           |
| apps                    | chrome-extension-engineer, cli-engineer, cross-platform-integration-engineer, desktop-engineer, mobile-engineer, vscode-extension-engineer, web-frontend-engineer                                                                                                                 |
| design                  | accessibility-specialist, design-system-engineer, localization-specialist, product-design-engineer, ux-researcher                                                                                                                                                                 |
| quality                 | api-test-engineer, cross-platform-e2e-engineer, desktop-test-engineer, frontend-test-engineer, independent-quality-auditor, integration-test-engineer, mobile-test-engineer, performance-test-engineer, qa-lead, regression-test-engineer, test-evidence-analyst                  |
| security-infrastructure | application-security-engineer, backup-disaster-recovery-engineer, devops-engineer, identity-access-security-engineer, infrastructure-engineer, performance-optimization-engineer, site-reliability-engineer, trust-safety-specialist                                              |
| knowledge               | developer-experience-engineer, engineering-standards-auditor, project-knowledge-manager, technical-decision-recorder, technical-documentation-engineer                                                                                                                            |
| release                 | app-store-release-specialist, beta-testing-coordinator, launch-operations-manager, release-manager, release-readiness-auditor, user-onboarding-engineer                                                                                                                           |
| marketing               | app-store-optimization-specialist, brand-strategist, content-creator, demo-video-producer, developer-advocate, growth-experiment-specialist, product-hunt-launch-specialist, product-marketing-strategist, reddit-community-manager, seo-aeo-geo-specialist, social-media-manager |
| support                 | customer-support-specialist, documentation-specialist, support-analytics-reporter                                                                                                                                                                                                 |
| business                | business-operations-analyst, experiment-tracker, finance-cost-analyst, legal-compliance-reviewer, product-analytics-reporter, sprint-planner                                                                                                                                      |

### List 3: job titles (81 titles)

| Title                                    | Agent                                                    | Note                                                                                                     |
| ---------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Chief Technology Officer                 | Team Lead (main session) + principal-software-architect  | lead agent for engineering, technical direction                                                          |
| Vice President of Engineering            | Team Lead (main session) + technical-program-manager     | lead agent for engineering, delivery                                                                     |
| Director of Engineering                  | Team Lead (main session) + technical-program-manager     | lead agent for engineering, delivery                                                                     |
| Engineering Manager                      | Team Lead (main session) + engineering-process-manager   | lead agent for engineering, process                                                                      |
| Principal Software Architect             | principal-software-architect                             |                                                                                                          |
| Technical Program Manager                | technical-program-manager                                |                                                                                                          |
| Chief Product Officer                    | Team Lead (main session) + product-strategist            | lead agent for product, strategy                                                                         |
| Director of Product Management           | Team Lead (main session) + product-manager               | lead agent for product                                                                                   |
| Senior Product Manager                   | product-manager                                          |                                                                                                          |
| Technical Product Manager                | product-manager                                          | technical placement from principal-software-architect                                                    |
| Product Analyst                          | product-analyst                                          | metrics readouts to product-analytics-reporter                                                           |
| Product Operations Manager               | business-operations-analyst                              | operating procedures and vendor inventory; feedback routing to customer-feedback-analyst                 |
| Principal Software Engineer              | principal-software-engineer                              |                                                                                                          |
| Staff Software Engineer                  | principal-software-engineer                              | single-owner work goes to that owner                                                                     |
| Senior Backend Software Engineer         | backend-engineer                                         |                                                                                                          |
| Senior Frontend Software Engineer        | web-frontend-engineer                                    |                                                                                                          |
| Full-Stack Software Engineer             | backend-engineer                                         | with web-frontend-engineer in one plan; principal-software-engineer only when the change cannot be split |
| Mobile Application Engineer              | mobile-engineer                                          |                                                                                                          |
| iOS Engineer                             | ios-engineer                                             |                                                                                                          |
| Android Engineer                         | android-engineer                                         |                                                                                                          |
| Desktop Application Engineer             | desktop-engineer                                         |                                                                                                          |
| Developer Tools Engineer                 | cli-engineer                                             | editor tooling to vscode-extension-engineer, local setup to developer-experience-engineer                |
| Browser Extension Engineer               | chrome-extension-engineer                                |                                                                                                          |
| API Engineer                             | backend-engineer                                         | routes; shared contracts to api-integration-engineer                                                     |
| Database Engineer                        | database-engineer                                        |                                                                                                          |
| Data Engineer                            | data-engineer                                            |                                                                                                          |
| Integration Engineer                     | api-integration-engineer                                 |                                                                                                          |
| Payments and Billing Engineer            | billing-subscription-engineer                            |                                                                                                          |
| AI/ML Engineer                           | ai-platform-engineer                                     | tool loop to agent-systems-engineer, retrieval to memory-rag-engineer                                    |
| Machine Learning Engineer                | ai-platform-engineer                                     | no model training here; the closest work is choosing and serving models                                  |
| Machine Learning Infrastructure Engineer | ai-platform-engineer                                     | no training clusters; provider runtime and local inference hosts                                         |
| LLM Engineer                             | llm-engineer                                             |                                                                                                          |
| AI Research Engineer                     | ai-evaluation-engineer                                   | no model research or training; measured prompt and route experiments                                     |
| NLP Engineer                             | memory-rag-engineer                                      | no model training; embeddings, retrieval and context assembly                                            |
| Data Scientist                           | product-analytics-reporter                               | no model training; funnels, cohorts and experiment readouts                                              |
| Applied Scientist                        | ai-evaluation-engineer                                   | no model training; evaluation suites and quality gates                                                   |
| Director of Product Design               | Team Lead (main session) + product-design-engineer       | lead agent for design                                                                                    |
| Senior Product Designer                  | product-design-engineer                                  |                                                                                                          |
| UI Designer                              | product-design-engineer                                  |                                                                                                          |
| UX Designer                              | product-design-engineer                                  |                                                                                                          |
| UX Researcher                            | ux-researcher                                            |                                                                                                          |
| Interaction Designer                     | product-design-engineer                                  |                                                                                                          |
| Design Systems Designer                  | design-system-engineer                                   |                                                                                                          |
| Accessibility Specialist                 | accessibility-specialist                                 |                                                                                                          |
| Director of Quality Engineering          | Team Lead (main session) + qa-lead                       | lead agent for quality                                                                                   |
| QA Manager                               | Team Lead (main session) + qa-lead                       | lead agent for quality                                                                                   |
| Quality Assurance Engineer               | frontend-test-engineer                                   | web; other surfaces to the surface test engineer qa-lead names                                           |
| QA Automation Engineer                   | cross-platform-e2e-engineer                              |                                                                                                          |
| Software Development Engineer in Test    | integration-test-engineer                                | harness and seam tests in brief globs                                                                    |
| API Test Engineer                        | api-test-engineer                                        |                                                                                                          |
| Performance Test Engineer                | performance-test-engineer                                |                                                                                                          |
| Mobile QA Engineer                       | mobile-test-engineer                                     |                                                                                                          |
| Desktop QA Engineer                      | desktop-test-engineer                                    |                                                                                                          |
| Test Analyst                             | test-evidence-analyst                                    |                                                                                                          |
| Reliability Test Engineer                | reliability-test-engineer                                |                                                                                                          |
| Chief Information Security Officer       | Team Lead (main session) + application-security-engineer | lead agent for security                                                                                  |
| Application Security Engineer            | application-security-engineer                            |                                                                                                          |
| Product Security Engineer                | identity-access-security-engineer                        | access control in product features; threat models with application-security-engineer                     |
| Security Engineer                        | application-security-engineer                            | routes by area to identity-access, privacy or cloud-security engineers                                   |
| Cloud Security Engineer                  | cloud-security-engineer                                  |                                                                                                          |
| Privacy Engineer                         | privacy-engineer                                         |                                                                                                          |
| Security Auditor                         | security-auditor                                         |                                                                                                          |
| Director of Infrastructure Engineering   | Team Lead (main session) + infrastructure-engineer       | lead agent for infrastructure                                                                            |
| DevOps Engineer                          | devops-engineer                                          |                                                                                                          |
| Site Reliability Engineer                | site-reliability-engineer                                |                                                                                                          |
| Cloud Infrastructure Engineer            | infrastructure-engineer                                  |                                                                                                          |
| Platform Engineer                        | backend-engineer                                         | `packages/platform/*` under rule 6; internal tooling to developer-experience-engineer                    |
| Systems Engineer                         | cli-engineer                                             | Rust crates and runtime protocol; hosting to infrastructure-engineer                                     |
| Build and Release Engineer               | release-manager                                          | CI builds to devops-engineer                                                                             |
| Database Administrator                   | database-administrator                                   |                                                                                                          |
| Technical Writer                         | technical-documentation-engineer                         | user help to documentation-specialist                                                                    |
| Documentation Manager                    | Team Lead (main session) + project-knowledge-manager     | lead agent for documentation and knowledge                                                               |
| Developer Experience Engineer            | developer-experience-engineer                            |                                                                                                          |
| Developer Relations Engineer             | developer-advocate                                       |                                                                                                          |
| Technical Content Specialist             | content-creator                                          | cookbook and API samples to developer-advocate                                                           |
| Release Manager                          | release-manager                                          |                                                                                                          |
| Beta Program Manager                     | beta-testing-coordinator                                 |                                                                                                          |
| Customer Success Manager                 | customer-support-specialist                              | no account management; customer relationships are the founder's                                          |
| Customer Support Engineer                | customer-support-specialist                              | reproduction through qa-lead                                                                             |
| Technical Support Specialist             | customer-support-specialist                              |                                                                                                          |
| Support Operations Manager               | customer-support-specialist                              | owns `support-operations.md`                                                                             |
