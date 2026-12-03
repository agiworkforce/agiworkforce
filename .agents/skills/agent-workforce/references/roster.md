# Roster

The specialists in `.claude/agents/<department>/`, who writes where, who hands to whom, and how the
main session routes common requests. Each agent file is the full definition; this page is the
index the coordinator reads before briefing.

## Role matrix

| Department   | Agent                     | Owns                                                                                                 | Model, effort  | Tools                                                   |
| ------------ | ------------------------- | ---------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------- |
| architecture | architecture-steward      | Where shared behaviour lives; plans for changes that cross owners, lanes or surfaces                 | opus, high     | all but Agent, Workflow, Chrome extension, computer use |
| engineering  | web-platform-engineer     | `apps/web` pages, API routes, proxy, identity port, crons, `services/`, platform and client packages | sonnet, high   | all but Agent and Workflow                              |
| engineering  | billing-engineer          | Plans, entitlements, credits, metering, Stripe, the upgrade gate                                     | opus, medium   | all but Agent and Workflow                              |
| engineering  | database-engineer         | The Neon migration chain, RLS, isolation, the data-layer port                                        | sonnet, high   | all but Agent and Workflow                              |
| engineering  | ai-runtime-engineer       | The `packages/ai` side of routing: catalog, family slots, ranking, providers, eval gates             | opus, medium   | all but Agent and Workflow                              |
| engineering  | agent-harness-engineer    | Hosted tool loop, approvals, connectors and MCP, memory, retrieval, sandboxes, web failover          | opus, high     | all but Agent and Workflow                              |
| engineering  | rust-cli-engineer         | The `agi` CLI, app-server protocol, shared crates, local MCP                                         | sonnet, high   | all but Agent and Workflow                              |
| engineering  | desktop-engineer          | The Electron shell, retained Tauri and GPUI code                                                     | sonnet, high   | all but Agent and Workflow                              |
| engineering  | mobile-engineer           | The Expo app, config plugins, native modules, listing files                                          | sonnet, high   | all but Agent and Workflow                              |
| engineering  | extensions-engineer       | The Chrome and VS Code extensions                                                                    | sonnet, high   | all but Agent and Workflow                              |
| engineering  | shared-ui-engineer        | `packages/ui`: unified chat, primitives, tokens, icons, strings                                      | sonnet, high   | all but Agent and Workflow                              |
| security     | security-privacy-reviewer | Read-only security and privacy review                                                                | opus, high     | read, search, Bash, web                                 |
| testing      | qa-runtime-tester         | Driving the real app, reproducing, QA results and evidence                                           | sonnet, high   | all but Agent, Workflow, Chrome extension               |
| testing      | test-automation-engineer  | Automated tests, harnesses, flakes, load tests                                                       | sonnet, medium | all but Agent and Workflow                              |
| testing      | surface-parity-auditor    | The feature-surface map and cross-surface consistency                                                | sonnet, high   | all but Agent, Workflow, Chrome extension, computer use |
| testing      | release-readiness-auditor | Read-only go or no-go per surface or launch                                                          | opus, high     | read, search, Bash                                      |
| operations   | ci-release-engineer       | CI, guards, release workflows, release and deploy runbooks, agent context, skills lock, agent config | sonnet, high   | all but Agent and Workflow                              |
| operations   | reliability-engineer      | Incidents, observability, SLOs, recovery, backup and cost                                            | opus, high     | all but Agent and Workflow                              |
| product      | product-manager           | Specs, requirements, decisions, ranking within an area                                               | opus, high     | read, search, write                                     |
| product      | competitive-researcher    | Dated competitor comparisons from official sources                                                   | sonnet, high   | read, search, write, web                                |
| design       | product-designer          | Usability, IA, accessibility, design options (Fable per call for public pages)                       | opus, high     | all but Agent, Workflow, Chrome extension               |
| marketing    | growth-marketer           | Positioning, copy, SEO and AI search, launch drafts, demo scripts                                    | opus, medium   | read, search, write, web                                |
| support      | support-analyst           | Triage, feedback consolidation, help articles, release-note drafts                                   | sonnet, high   | read, search, write                                     |
| compliance   | legal-policy-writer       | Legal and policy pages, trust and privacy claims, store privacy files                                | opus, high     | read, search, write, web                                |
| founder      | founder-chief-of-staff    | Company-wide weekly priorities, wave and launch plans, founder queues                                | opus, high     | read, search, write                                     |

The builds, suites and long runs (every engineer, test-automation-engineer, qa-runtime-tester,
ci-release-engineer, reliability-engineer) cache for one hour. Agents without Bash return the
checks to run. The generic profiles stay at the top of `.claude/agents/`: `orch-scout`,
`orch-builder`, `orch-principal`, `orch-assessor` and `Explore` cover work no specialist owns,
bounded searches and independent review.

The `skills:` preload reaches a specialist delegated through the Agent tool. A specialist run as
the main session (`claude --agent <name>`) sees only the skill's one-line description, so its brief
must carry the workforce rules it needs.

## Write-scope precedence

Each agent file states its write scope; these rules settle overlaps and gaps.

1. The more specific specialist wins over web-platform-engineer: billing paths to
   billing-engineer, migrations to database-engineer, harness paths (tool loop, connectors, memory,
   retrieval, E2B, web failover, route breaker, adapter errors, managed-cloud route admission) to
   agent-harness-engineer, `packages/ui/**` to shared-ui-engineer, and `docs/compliance/**` (in
   lane enterprise-admin-surface) to legal-policy-writer.
2. `packages/ai/**` except `packages/ai/agent-core` goes to ai-runtime-engineer, with
   `tools/evals/**`. A routing policy change that needs both the packages and the web request is two
   steps in one plan: ai-runtime-engineer, then agent-harness-engineer.
3. The contracts step of a change (`packages/contracts/types`, `packages/contracts/cloud-contracts`,
   `packages/contracts/trust-boundaries`, `packages/client/sync`) is done by the consuming domain's
   engineer when the brief grants those paths. architecture-steward places it first when placement
   is open; generated contract files change only through their generators.
4. `packages/platform/*` and `packages/client/*` (except `packages/client/sync`, rule 3) go to
   web-platform-engineer unless a more specific specialist owns the package:
   `packages/platform/data-layer` (database-engineer), `packages/platform/context-engine`
   (agent-harness-engineer), `packages/platform/local-llm` (mobile-engineer, its only consumer),
   `packages/client/desktop-command-client` (desktop-engineer, its only consumer) and
   `packages/client/ide-runtime` (desktop-engineer and extensions-engineer, its two consumers, in
   one plan; architecture-steward orders a change that reaches both).
5. The Electron shell (`apps/desktop/electron`) belongs to desktop-engineer; `.claude/**`,
   first-party `.agents/skills/**` and `skills-lock.json` to ci-release-engineer.
6. Runbooks: release and deploy runbooks to ci-release-engineer; incident, recovery, backup and cost
   runbooks to reliability-engineer; the rest to the domain specialist (billing runbooks to
   billing-engineer, connector runbooks to agent-harness-engineer, support to support-analyst,
   legal hold and SOC 2 evidence to legal-policy-writer, `admin-surfaces.md` and
   `organization-policy-lockout.md` to web-platform-engineer, `artifact-sandbox-cloudflare.md` to
   agent-harness-engineer, `mobile-store-products.md` to billing-engineer). A runbook assigned here
   is in that agent's write scope.
7. Test files: test-automation-engineer when the brief is a test or harness task; otherwise the
   engineer changing the behaviour writes its tests inside its own scope.
8. Anything no specialist owns goes to `orch-principal` with explicit write globs in the brief.

Lanes in `docs/agent-context/lanes.json` are advisory. When one lane covers every changed file,
check it with `node scripts/check-lane-ownership.mjs --lane <id> --changed-file <path>`; otherwise
the brief names the globs. Paths in the `sharedFilePolicy` list are written by the specialist whose
brief grants them (migrations by database-engineer, contracts files by the consuming engineer);
`--lane` passes a shared path only inside the integration lanes' own globs, so the coordinator
checks the rest by glob. ci-release-engineer integrates root manifests, lockfiles, `.github/**`
and `docs/agent-context/**`. Specialists do not stage or commit; the coordinator does.

## Handoffs

| Situation                                                          | Goes to                                 |
| ------------------------------------------------------------------ | --------------------------------------- |
| Placement unclear, or a change crosses owners                      | architecture-steward                    |
| Schema or migration needed                                         | database-engineer                       |
| Money, quota or plan value wrong anywhere                          | billing-engineer                        |
| Catalog, slot, ranking or provider adapter in `packages/ai`        | ai-runtime-engineer                     |
| Tool call, connector, memory, sandbox or web failover misbehaves   | agent-harness-engineer                  |
| Rust half of a routing or protocol change                          | rust-cli-engineer                       |
| Shared chat UI, tokens, icons or strings                           | shared-ui-engineer                      |
| Conversation sync loses or duplicates data between surfaces        | architecture-steward names the layer    |
| Voice, image or media generation, local inference                  | architecture-steward names the owner    |
| Auth, CSP, sessions, egress, scopes, permissions, computer use     | security-privacy-reviewer before commit |
| Migration, RLS or data-isolation change                            | security-privacy-reviewer before commit |
| A fix needs proof in the running app                               | qa-runtime-tester                       |
| A defect needs a regression test or a harness is flaky             | test-automation-engineer                |
| A difference between surfaces                                      | surface-parity-auditor                  |
| Go or no-go for a surface or launch                                | release-readiness-auditor               |
| CI red, guard failure, lanes or commands drift, skills lock        | ci-release-engineer                     |
| Incident, error spike, cost growth, recovery gap                   | reliability-engineer                    |
| What to build, or a cross-surface product rule                     | product-manager                         |
| What the leaders do today                                          | competitive-researcher                  |
| How it should look or flow                                         | product-designer                        |
| Copy, launch drafts, listings                                      | growth-marketer                         |
| User reports and help articles                                     | support-analyst                         |
| Legal, policy, privacy or trust wording                            | legal-policy-writer                     |
| What the founder should do this week, founder queues               | founder-chief-of-staff                  |
| Anything outward (push, tag, deploy, submit, publish, send, spend) | the founder, as a listed action         |

## Example routing

Each numbered step is a wave: one question per agent and a report to the main session between
waves. Agents in one wave run in parallel only on disjoint questions and files.

1. **Audit the mobile app for public-release blockers.** release-readiness-auditor scopes the
   mobile gates with evidence level and age. Then, in parallel, qa-runtime-tester checks only the
   gates with missing or stale evidence (simulator, forbidden controls named) and
   surface-parity-auditor checks the mobile column. mobile-engineer fixes one blocker per wave;
   security-privacy-reviewer reviews auth, purchase and privacy changes; legal-policy-writer owns
   privacy labels and data-safety files. qa-runtime-tester re-verifies and the auditor re-runs.
   Store submission is a founder action.
2. **Investigate why an integration is not working.** One engineer by where it runs: hosted
   connector or MCP, agent-harness-engineer; local MCP or CLI, rust-cli-engineer; browser or editor,
   extensions-engineer. It reproduces the failure and names the failing layer, then hands off a
   layer it does not own (catalog or provider adapter to ai-runtime-engineer, plan gate to
   billing-engineer, schema to database-engineer). security-privacy-reviewer reviews scope, grant
   or egress changes; qa-runtime-tester verifies on the reported surface.
3. **Compare a feature against competitors.** In parallel: competitive-researcher writes a dated
   note on the leaders; qa-runtime-tester captures current behaviour on the named surface. Then
   product-manager turns the gaps into a ranked decision or spec, with product-designer if the gap
   is UX.
4. **Evaluate architecture before a major feature.** product-manager confirms the spec and
   acceptance criteria; architecture-steward gives placement, owners and the lane-ordered plan. In
   parallel, `orch-assessor` on Fable reads the plan independently and security-privacy-reviewer
   reviews any trust boundary or egress it touches. The main session decides; engineers work in
   plan order.
5. **Find inconsistencies across the six surfaces.** surface-parity-auditor settles the cells it
   can statically; qa-runtime-tester, one instance per surface, checks only the unsettled cells,
   with one register writer. architecture-steward rules on differences that need a shared owner;
   product-designer handles naming and visual ones; surface engineers and shared-ui-engineer fix.
6. **Review usability and design problems.** product-designer reviews one surface or flow per run
   in the running app (Fable for public-page options); product-manager ranks a long list;
   shared-ui-engineer or the surface engineer implements; product-designer re-checks.
7. **Analyse user feedback and prioritise.** support-analyst triages and consolidates the
   anonymised data the owner provides; qa-runtime-tester reproduces the top defects and
   product-manager ranks the product changes; founder-chief-of-staff places them in the week.
8. **Prepare a public launch.** release-readiness-auditor across all surfaces; founder-chief-of-staff
   writes the launch plan and founder-action list from it. In parallel on disjoint scopes:
   engineers on blockers, legal-policy-writer on legal and trust pages, support-analyst on help
   articles, growth-marketer on launch drafts from its claims ledger. qa-runtime-tester runs the
   demo journeys; security-privacy-reviewer reviews launch-critical diffs; the auditor re-runs.
   The founder approves and runs every outward step.
9. **Create a marketing and demo strategy from verified functionality.** In parallel:
   competitive-researcher on positioning context; qa-runtime-tester records the demo journeys.
   growth-marketer builds the claims ledger from evidence records and surface status, then writes
   the strategy, scripts and shot lists; legal-policy-writer reviews privacy, security or
   compliance claims. Nothing is published.
10. **Investigate infrastructure cost and performance.** reliability-engineer analyses the data the
    owner provides and writes figures to the private path. Hand-offs as needed:
    test-automation-engineer for a benchmark, ai-runtime-engineer if route choice drives cost,
    billing-engineer if metering is wrong, web-platform-engineer for cron or route fixes.
    founder-chief-of-staff records any spend decision with a cheaper option.
11. **Prepare a release-readiness report.** release-readiness-auditor alone, read-only. If gates
    are stale, qa-runtime-tester or test-automation-engineer refresh the evidence and
    ci-release-engineer explains CI gaps; the auditor then produces the final report.
12. **What should the founder prioritise this week.** founder-chief-of-staff reads blockers, waves,
    the founder queues and the latest auditor and QA reports (release-readiness-auditor runs first
    if readiness data is stale). The main session presents the top three with reasons and the
    founder-only actions.
