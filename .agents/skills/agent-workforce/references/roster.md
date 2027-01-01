# Roster

The 16 agents in `.claude/agents/`, who writes where and who reviews. Which agent does the work of
each of the 90 company roles is in `docs/company/roles/README.md`; who decides and approves is in
`docs/company/decisions-and-approvals.md`.

## Specialists

Each agent file names its lanes, its traps and its guards. All run on Opus at high effort, by founder
instruction (2026-12-04). Pass `model: fable` to web-frontend-engineer only for public-page design
options, and never another model to content-and-policy-writer for legal text.

| Agent                         | Writes                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| web-frontend-engineer         | `apps/web` outside API, server and billing paths; `packages/ui`; `packages/platform/artifacts`; `audit/ledger/feature-surface-map.json`                                                     |
| backend-engineer              | `apps/web/app/api`, `apps/web/lib`, `apps/web/proxy.ts`, the admin console, `services`, `packages/contracts`, `packages/client`, `packages/platform`, `packages/tools/mcp`, `docs/security` |
| billing-subscription-engineer | Billing, entitlement, credit, usage and Stripe paths, and their modules in `packages/contracts/types`                                                                                       |
| database-engineer             | `apps/web/db/neon`, `packages/platform/data-layer`, the migrator                                                                                                                            |
| ai-platform-engineer          | `packages/ai`, `packages/tools`, `tools/evals`, `apps/web/app/api/llm`, `apps/web/lib/prompts`, memory, files, sandboxes                                                                    |
| mobile-engineer               | `apps/mobile`                                                                                                                                                                               |
| native-engineer               | `apps/desktop`, `apps/cli`, `crates`                                                                                                                                                        |
| extension-engineer            | `apps/extension`, `apps/extension-vscode`                                                                                                                                                   |
| devops-engineer               | `.github`, `.claude`, `scripts`, `infrastructure`, `docs/runbooks`, `docs/development`, `docs/agent-context`, `docs/standards`, `CHANGELOG.md`, root manifests                              |
| qa-engineer                   | Test files and harnesses, `docs/qa`, `knowledge-base/70-qa`, the evidence records                                                                                                           |
| content-and-policy-writer     | `docs/compliance`, `docs/marketing`, `docs/research`, `docs/product`, `apps/web/content`, store listing text; no shell                                                                      |
| security-auditor              | Nothing: read-only review                                                                                                                                                                   |

## General workers

| Agent          | Use                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Explore        | Read-only search and fact finding on Haiku; replaces the built-in search agent                                                 |
| orch-builder   | A scoped task no specialist covers, on Sonnet                                                                                  |
| orch-principal | Judgment across areas: architecture, planning, integration, `docs/architecture`, `docs/decisions`, `docs/company`, `docs/work` |
| orch-assessor  | Independent read-only opinion: finished work, standards, release readiness                                                     |

## Write-scope precedence

1. The more specific owner wins: a named file beats a folder, and a folder beats its parent. So
   billing, prompt, memory and migration paths inside `apps/web` go to their specialist, not to
   backend-engineer.
2. Shared paths (`sharedFilePolicy` in `docs/agent-context/lanes.json`) are written only when the
   brief grants them: migrations by database-engineer, contracts by backend-engineer or the engineer
   whose domain the module is. devops-engineer integrates root manifests and lockfiles.
3. A contract change is its own step before its consumers.
4. A test task goes to qa-engineer; otherwise the engineer who changes behaviour writes its tests.
   qa-engineer never edits product code.
5. A path nobody here owns goes to orch-principal with explicit globs.

## Handoffs

| Situation                                                                                                         | Goes to                                                             |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| CSP, egress, tool permissions, computer use, sandboxes, migrations, isolation, sign-in, consent, erasure or money | security-auditor before commit; the author never passes its own fix |
| Placement unclear, or a change crosses owners                                                                     | orch-principal for the plan, then one step per owner                |
| Rust half of a routing or protocol change                                                                         | native-engineer, in the same plan                                   |
| A fix needs proof in the running app, or a regression test                                                        | qa-engineer                                                         |
| Legal, policy, privacy or trust wording                                                                           | content-and-policy-writer                                           |
| Go or no-go for a surface, or a check of finished work                                                            | orch-assessor                                                       |
| Anything outward: push, tag, deploy, submit, publish, post, send, spend                                           | the founder, as a listed action                                     |
