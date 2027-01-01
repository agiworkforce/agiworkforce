# Agent Workflow

Status: Current
Owner: Platform lead
Last updated: 2026-12-31
Purpose: define how AGI Workforce should be built in a future where humans direct and review work while coding agents perform most exploration, implementation, refactoring, verification, and PR preparation, and how the agent harness and the repository are kept fit for that.

## Operating Assumption

AGI Workforce should assume that implementation work increasingly happens through LLM coding agents. The durable human job is to define the product outcome, architecture boundaries, safety policy, review criteria, and release decision.

This repo therefore needs to be easy for agents to search, split, edit, test, and summarize without relying on private memory or one engineer's habits.

## Human Responsibilities

- Define the desired product behavior and non-goals.
- Lock privacy, billing, safety, and data-retention decisions.
- Decide ownership and review routing.
- Review high-risk diffs before merge.
- Approve releases and customer-impacting changes.

## Agent Responsibilities

- Read scoped files and produce evidence-backed findings.
- Implement bounded changes inside explicit write paths.
- Add focused tests and docs where behavior changes.
- Keep product orchestration in actions/routes/commands and repeated mechanics in service functions as defined by `docs/standards/service-layer.md`.
- Run the smallest useful checks, then broader checks when shared contracts changed.
- Summarize changed files, verification, and remaining risk.

## Standard Task Shape

Every substantial task should be expressible as:

1. Goal.
2. Lane ID from `docs/agent-context/lanes.json`.
3. Owned write paths.
4. Read-only context paths.
5. Explicit non-goals.
6. Required checks.
7. Risk focus from `docs/agent-context/risk-map.json`.
8. Expected final summary.

## Task Templates

Use these when assigning work to Codex, Claude Code, Cursor, opencode, VS Code agents, or future internal agents. Every prompt also carries the goal and the expected output format.

| Task           | The prompt also states                                                                                                                                            | The agent's final output                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Exploration    | Read scope, non-goals, the questions to answer, "Do not edit files."                                                                                              | Paths inspected, findings by importance, unknowns, next tasks, checks run     |
| Implementation | Lane ID, owned write paths, paths it must not edit, the plan or doc to follow, required checks, "You are not alone in the codebase; do not revert others' edits." | Files changed, behavior changed, checks and results, remaining risks          |
| Review         | Scope, risk focus, baseline branch or commit, whether to inspect tests, "Do not edit files."                                                                      | Findings first by severity, with `path:line`, reproduction or reasoning, gaps |
| Verification   | Commands to run, expected environment, known failures, whether it may fix failures                                                                                | Command results, the first failing error, likely files, a fix recommendation  |
| Worktree       | Branch name, worktree path, lane ID, owned write paths, integration target, checks before handoff                                                                 | Branch and worktree used, files changed, checks, integration notes, risks     |

## Parallel Operating Documents

- `docs/agent-context/lanes.json` is the machine-readable lane map for 15+ parallel agents.
- `docs/agent-context/shared-files.md` defines collision rules for manifests, locks, root docs, CI, shared schemas, migrations, and native projects.
- `docs/development/agent-workflow.md` defines the human/integrator workflow for running many agents without overlapping writes.
- `docs/standards/service-layer.md` defines how agents extract repeated operational mechanics without hiding product policy.
- `.github/PULL_REQUEST_TEMPLATE/parallel-agent-change.md` is the PR template for lane-scoped parallel work.
- `docs/research/autonomous-company-roadmap.md` defines the later feedback-to-patch automation loop.

## Parallel Work Rules

- Split by owner path first: app, package, crate, service, docs, audit.
- Assign exactly one `laneId` to every implementation agent.
- Do not assign two implementation agents to the same unresolved files, or to files that share a contract (a schema, type, API shape, protocol or migration). Agents editing different files can still break each other; the contract has one owning agent.
- Do not assign two agents the same investigation, and do not repeat one that is recorded; hand the next agent the finding.
- Keep immediate blockers local to the lead agent or human.
- Delegate sidecar exploration, tests, or disjoint implementation.
- Extract service-layer code only after identifying repeated mechanics or a high-risk boundary; do not turn a single flow into a god service.
- Ask every implementation agent to state the files it changed.
- Integrate subagent work through review, not blind merge.
- Route shared-file edits through `repo-operability`, `release-ci`, or a final integrator task.
- Every broad claim needs evidence: source, repository path, status, and verification.
- Never combine behavior changes with mechanical file moves unless the behavior change is required to keep builds passing.

## Worktree And Session Isolation

Use a separate worktree or branch for any task that can outlive the current working session.

Recommended naming:

- Branch: `work/<area>-<short-goal>-YYYY-MM-DD`
- Worktree path: `.worktrees/<lane-id>-<short-goal>`, where `<lane-id>` is an id from
  `docs/agent-context/lanes.json`, the only lane names `pnpm check:lane-ownership` recognises
- Agent session label: `<area>: <goal>`

Rules:

- One worktree owns one branch.
- Run `pnpm install` in a new worktree before its guards or evidence scripts. The repository graph under `docs/agent-context/generated/` is rendered on demand, not committed (decision E39), and the render needs the checkout's own install and `cargo`; `evidence:record --tested-checkout` pointed at an uninstalled worktree fails.
- `main` merges through GitHub's merge queue; [`ci-and-deploys.md`](./ci-and-deploys.md#merge-queue) owns the rule.
- One branch owns one coherent change set.
- Keep generated outputs under approved report/artifact paths.
- Do not share uncommitted edits between agents by copying files.
- In a shared checkout, never stage, stash, reset, amend or commit another agent's or person's uncommitted changes. Stage your own files by path; `lint-staged` commits a partly staged file whole, so never partially stage a file someone else is editing.
- Never amend, rebase or force-push a commit that has been reported or pushed, and never push a branch that predates a history rewrite ("Commit ids" below).
- Before deleting a task's temporary spec, notes or worktree, move its decisions, evidence and open issues to their owners (`AGENTS.md` section 11).
- Before integration, run `git status --short`, inspect the diff, and rerun the owner-path checks.

## Branch And Pull Request Awareness

Before you write a status, plan work or start in an area, find out what exists outside `main`. A page
that describes only `main` misses work that is nearly done. A page that describes a branch as if it had
shipped is false.

### See what is not merged

```bash
git fetch --prune origin
git branch -r --no-merged origin/main                       # branches with commits main lacks
gh pr list --state open --json number,title,headRefName,isDraft,mergeStateStatus
git log --oneline origin/main..origin/<branch>              # what a branch adds
git diff --stat origin/main...origin/<branch>               # three dots: from the merge base
git merge-tree --write-tree origin/main origin/<branch>     # would it conflict, without touching the tree
```

- **Compare from the merge base.** `git diff A...B` with three dots shows what the branch changed. Two
  dots also shows, as removals, everything `main` gained since the branch started.
- **Read the whole diff**, not the last commit or the pull request text. Look for migrations, routes,
  contracts, switches and permissions first: they decide what else has to change.
- **A branch can be used twice.** One branch name has carried two pull requests here. Identify work by
  pull request number.
- **"Merged" in Git is not "carried over".** A merge can keep one side of a conflict and drop the other.
  If a change matters, look for its code on `main`.
- **Local work.** `git worktree list` and `git status --short` show what other sessions hold and have not
  pushed. Never touch it.

### Merged, migrated, deployed, switched on

These are four separate facts, and a feature reaches a person only when all four are true for its surface.
[`release-architecture.md`](../architecture/release-architecture.md#merged-migrated-deployed-switched-on) owns
them: how to check each one, who opens it, the switch of every feature that is not on for people, and what
production serves now. Use it like this:

1. Find the pull request that carries the change, then answer the four questions there in order.
2. For the web, `/api/version` on the production address gives the commit it serves. Ask whether the commit of the
   feature is an ancestor: `git merge-base --is-ancestor <commit> <served commit>`. A `null` migration level means
   that the database did not answer.
3. For an app, also read `gh release list`, the store and `SURFACE_STATUS` in `apps/web/lib/surface-status.ts`.
4. A production setting usually cannot be read from the repository: write "unknown".
5. Whether anyone has seen it work, and where, is in `audit/ledger/verification-records.jsonl`.

### What to write down

- In a document, use the status words of [`documentation.md`](../standards/documentation.md#status-words)
  and name the pull request: "Implemented on branch (PR `<number>`)".
- Write about a branch only where a reader needs to know that a change is coming. The branch's own pull
  request updates the documents its code makes false.
- A list of all open work is true for a day. If a program needs one, it goes in `docs/work/` with its date
  and with the event that deletes it. It never goes in `docs/product/` or `docs/architecture/`.

### After a merge

The person who merges, or the next session, does this once for each pull request:

1. Search for the pull request number and the branch name: `git grep -nE "(PR|pull request|#) ?<number>|<branch>" -- docs audit knowledge-base`.
2. Change "Implemented on branch" to "Implemented on main", and add "awaiting migration", "not deployed"
   or "switched off" when one is true. Do not write "deployed" because it merged.
   A feature that is not on for people gets a row in "On main and not on for people"
   (`docs/architecture/release-architecture.md`).
3. Give each decision record the change carried its row in `docs/decisions/README.md`.
4. Correct what the change made false: the table "When something changes" in
   [`documentation.md`](../standards/documentation.md#when-something-changes) says where to look.
5. Move a feature's lasting text out of its spec when the feature has shipped (`docs/specs/README.md`).
6. After a deployment, repeat step 2 for everything the deployment carried, and only then.

## Commit Ids

Git history was rewritten on 2026-12-22, when pull request 735 removed public pictures. Every commit made
before that day has a new id. An id written down earlier does not resolve in a clone, and only the
evidence records, the policy register and the policy archive were pointed at the new ids. GitHub may still
show an old commit page from its own copy. Do not rely on that: a clone, a private copy and CI cannot read it.

The production build read on 2026-12-26 was made before the rewrite, so `/api/version` reports an old id.
`publications` in `docs/compliance/policy-versions.json` says which commit on `main` that is. Use that one
when you ask whether production holds a change.

- **Do not cite a commit id in a document.** Cite the pull request number, a decision ID or a path with a
  symbol. Those survive a rewrite.
- **An id that does not resolve** (`git cat-file -e <id>` fails) is a dead citation. In a passage you are
  editing, replace it with the pull request number, or drop it when the sentence is true without it.
- **Find the commit again** by its subject: `git log --all --oneline --grep "<words of the subject>"`. Find
  the pull request that carried a commit with
  `git log --merges --reverse --ancestry-path --grep "Merge pull request" --oneline <commit>..origin/main | head -1`.
- **Machine records are different.** `audit/ledger/verification-records.jsonl` and
  `docs/compliance/policy-versions.json` need commit ids, and guards check them. Write those through
  their own tools, from a commit that is on `main`.
- **Never push a branch started before the rewrite.** It would bring the old history back. Start a new
  branch from `origin/main` and carry the change over as a patch.

A second rewrite would break every id again, so it needs the founder, and a plan to point the machine
records at the new ids in the same step.

## Verification Ladder

0. Evidence that is still valid: `pnpm evidence:affected` lists what a change can invalidate; anything else already verified is not rerun.
1. Smallest owner-path check from the nearest README or `docs/agent-context/commands.json`.
2. Shared contract checks if packages, schemas, crates, or provider adapters changed.
3. `pnpm check:llm-operability` when docs, repo structure, agent context, generated artifacts, or boundaries changed.
4. Full app/surface tests only when the blast radius justifies the cost.

Run local builds, full suites, `tsc`, cargo and dev servers one at a time through `scripts/dev/heavy-job.sh`, and scoped tests or lint through `scripts/dev/light-job.sh`. The heavy lock has one slot per 32 GB of RAM, at least one (`AGI_HEAVY_SLOTS` overrides), and waits for `AGI_HEAVY_MIN_FREE_GB` of free memory (default 3); the light lock has one slot per 4 cores and 8 GB of RAM, at least one (`AGI_LIGHT_SLOTS` overrides). If a lock is held, wait; never kill another session's process. To take a heavy job off the laptop, run it with `scripts/dev/remote-job.sh <cmd...>` in an E2B sandbox (at most two at once, key `E2B_DEV_API_KEY`; [`remote-jobs.md`](./remote-jobs.md#one-command-in-a-sandbox) says which jobs go remote and which stay local). The git pre-push hook always runs locally.

The guard chain (`scripts/run-guard-chain.mjs`) runs every guard and lists each failure at its end. A guard that fails beside others counts as green only if it then passes when re-run alone, so diagnose with the individual guard.

`git push` runs `.husky/pre-push`, which checks a clean worktree of `HEAD` through `scripts/prepush-clean-worktree.sh`, so stage and commit before relying on a local green run.

Git hooks:

- `commit-msg` enforces Conventional Commits through commitlint, then `scripts/flaw-closure-message.mjs` checks that a commit deleting a `known-flaws.md` row names its ID.
- `pre-commit` runs lint-staged, then `check:audit-inventory`, `check:executable-docs`, `check:structure-conventions` and `check:llm-failures:staged`.
- `pre-push` runs `pnpm check:llm-operability` in a clean detached worktree, then turbo lint and typecheck for affected packages, then `git diff --check`, unless explicitly skipped with `SKIP_PRE_PUSH=1`. `AGI_PREPUSH_ON_TREE=1` runs the same steps on the working tree.
- `pnpm check:hooks` must pass after any hook, commitlint, package-script, or repo-operability change.

For docs, repo structure, or agent-context changes run `pnpm check:llm-operability`, `pnpm check:hooks` and `git diff --check`; for surface moves, also the surface typecheck and targeted tests.

## Workspace Task Graph

`turbo.json` is the canonical Node workspace task graph. Packages and apps own
their concrete `lint`, `typecheck`, `test`, and `build` commands; root commands
delegate through Turbo. CI uses `--affected` for change selection and verifies
the static graph with a dry run before relying on it.

Use `pnpm exec turbo run <task> --filter=<owner>` for a bounded owner path and
`pnpm exec turbo run lint typecheck test --affected --dry=json` to inspect CI
selection. Rust remains in the Cargo workspace graph. A Turbo dry run proves
task selection only; it is not evidence that the selected tasks pass.

## High-Risk Merge Gates

Human review is mandatory for changes touching:

- Auth, sessions, RLS, database migrations, billing, credits, refunds, or fraud controls.
- Secrets, BYOK, provider keys, provider routing, provider storage flags, or managed gateways.
- Local/BYOK/Managed transitions.
- File-system writes, shell execution, sandboxing, browser control, native messaging, MCP, plugins, or generated files.
- Release workflows, signing, notarization, mobile store metadata, or production deployment.

## Agent Harness

The model matters, but the harness decides day-to-day performance in a large codebase: the repository structure, context files, hooks, skills, plugins, LSP/MCP integrations, and the subagent lane system that let an agent find the right context without loading the whole monorepo into every session.

| Layer                     | What it is                                   | AGI rule                                                                                                                                                                                                  |
| ------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md` / `CLAUDE.md` | Root operating context, loaded every session | Pointers, non-negotiables and critical gotchas only. `pnpm check:agent-docs` allows no new scoped `AGENTS.md` or `CLAUDE.md`; today only `apps/web/AGENTS.md` exists, and the other apps use their README |
| Hooks                     | Deterministic checks on git and tool events  | Enforce formatting, structure, agent context and operability through scripts, not prompts                                                                                                                 |
| Skills                    | On-demand reusable expertise                 | Keep specialized workflows as skills or docs invoked by task or path, never in root context                                                                                                               |
| Plugins                   | Bundled skills, hooks and MCP configuration  | Distribute working setups once their contracts are stable                                                                                                                                                 |
| LSP                       | Symbol-level navigation                      | The TypeScript and Rust language-server plugins are enabled in `.claude/settings.json`; Swift, Kotlin and native extension work have none yet, so use `rg`, `pnpm kg` and typecheck errors there          |
| MCP                       | External and internal tool connections       | Same privacy boundaries as the product: no silent Local to BYOK/Managed handoff, no unreviewed secret-bearing workflows                                                                                   |
| Subagents                 | Separate context windows for bounded tasks   | Explorers map, implementers take disjoint write lanes, and both return findings or patches to the integrator                                                                                              |

- Service-layer architecture is part of the harness: agents should not duplicate provider, sandbox, database, generated-file, browser/computer-use, or transport mechanics across actions/routes when a shared service API is the right owner.
- Every session loads `AGENTS.md`, `CLAUDE.md` and the description of every agent, so a line earns its place only when the code, a guard or an owner document does not already say it. `pnpm check:agent-docs` and `pnpm check:claude-agents` hold the budgets.
- A worker brief names one question, a lane or write globs, and the owner of the registers for that wave; the worker carries its task through research, fix, verification and documentation, and returns a finding unfixed only with the reason.
- A workflow runs only when the owner asks for one, in small waves with a report between them.
- A fresh clone or a cloud session gets only tracked files. No rule depends on `.claude/settings.local.json`, and no repository workflow depends on an optional plugin or MCP server. Never install a tool because an instruction mentions it.
- Local conventions live in the owner README or `docs/standards/`, with a path-scoped pointer in `.claude/rules/`. `docs/agent-context/README.md` routes an agent to them.
- Generated files, build output, screenshots, and reports are ignored or placed under approved report or audit paths so agents do not waste context.
- Subagent runtimes need queryable snapshots before they become visual agent-manager surfaces: at least id, model, status, creation time, max-turn budget, and whether a system prompt is active.

The platform lead owns the harness until a developer-experience owner exists: keeping `AGENTS.md`, `CLAUDE.md`, `.claude/`, `.codex/`, `.agents/`, hooks, skills, plugin contracts and MCP policy coherent; reviewing new context files for scope and size; promoting repeated successful workflows into docs, skills or plugins; removing instructions that only compensated for older models; and keeping `pnpm check:llm-operability` aligned with this contract.

## Repository Upkeep

- Current docs carry `Status`, `Owner` and `Last updated`. Historical docs live in git history, working notes in `docs/work/` until promoted, evidence in `audit/`.
- A document too long to be an entry point is summarized in the tier that owns it, and git holds the long form.
- Generated reports belong in `audit/`, not the root; `reports/` and `audit/reports/` are retired roots. A report root that returns, and its direct child collections, need `Status`, `Owner`, `Purpose` and `Retention` metadata (`scripts/check-report-retention.mjs`).
- Dated audit subdirectories and local screenshot corpora are evidence or working notes unless a current doc promotes them.
- Product names come from `packages/contracts/types/src/product-names.ts`: `PRODUCT_NAMES` holds each app's full name (`AGI Chat`, `AGI Desktop` and so on, D-2026-12-02-15), `PRODUCT_COPYRIGHT_NAME` is the family name `AGI`, `PRODUCT_BRAND` (`AGIWORKFORCE`) is the website wordmark, and `AGI Workforce` names the company and site only. User-facing CLI examples use `agi`; `agiworkforce` is kept only as a compatibility alias or internal package and path identifier.
- New docs and evidence use lowercase kebab-case file names, with a `YYYY-MM-DD` suffix only when the date is part of the artifact's identity. Do not add root `TASKS.md`, `FIXME.md`, `PRD.md`, `ROADMAP.md`, or ad hoc report files.
- Follow `docs/standards/naming-conventions.md` before creating a top-level folder, package, crate, service, release tag, branch, or root control file, and `docs/standards/service-layer.md` before extracting repeated mechanics from actions, routes, command handlers, or UI workflow handlers.
- Exploration can read broadly; implementation writes narrowly.
- Test and lint commands are surface-scoped first. Run repo-wide checks when shared contracts, root docs, guardrails, boundaries or generated-artifact policy changed.
- Keep `docs/agent-context/repo-map.json`, `risk-map.json` and `commands.json` current with the change that alters them, instead of adding prose to root context.
- Review agent context files after major model or tool releases. Documentation changes when the thing it describes changes, not on a calendar.

## Repo A+ Criteria

The repo is A+ for agent-native development when:

- Every app/package/crate/service has owner, purpose, public API, non-goals, and checks documented locally.
- Root files are few, classified, and enforced by CI.
- Current docs carry status/owner/update metadata.
- Stale plans are archived instead of competing with current truth.
- Generated artifacts are either ignored or in approved report paths.
- Import boundaries fail fast before drift becomes architecture debt.
- Repeated operational mechanics are centralized behind explicit service APIs while product policy remains reviewable in orchestration.
- PR templates route risk and verification without relying on memory.
- Structural conventions, report retention and the CI baseline (lint, typecheck, test, audit, release operability) are checked by guards.
- Provisional CODEOWNERS covers every high-risk path until real teams exist, and high-risk areas route to their owners.
- Parallel-agent lanes are explicit.

## 15+ Parallel Agents

AGI Workforce should support many parallel agents, but parallelism is useful only when work is split by ownership lane.

Recommended default for a large initiative:

| Role            | Count | Responsibility                                                               |
| --------------- | ----: | ---------------------------------------------------------------------------- |
| Lead/integrator |     1 | Owns decomposition, shared files, final merge, changelog, and release notes. |
| Explorers       |   3-5 | Read-only investigation, risk discovery, reproduction, source mapping.       |
| Implementers    |  6-10 | One lane each, one worktree each, one coherent patch each.                   |
| Reviewers       |     2 | Security/privacy review and product/parity review.                           |
| Verifiers       |     2 | Run checks, reproduce fixes, capture evidence.                               |
| Release/docs    |     1 | Release notes, docs, installer/update implications.                          |

This gives 15-21 active agents without making two agents edit the same path.

## Required Inputs

Before starting a parallel wave, the lead creates a task list with:

- Lane ID from `docs/agent-context/lanes.json`.
- Goal.
- Owned write paths.
- Blocked paths.
- Required checks.
- Integration owner.
- Expected handoff summary.

Use `docs/agent-context/task-manifest.schema.json` for machine-shaped task manifests.

## Integration Order

1. Explorers finish and publish findings.
2. Implementers finish lane patches.
3. Integrator reviews each diff for lane compliance.
4. Shared contract changes land before app consumers.
5. Lockfiles and root docs update once.
6. Reviewers inspect high-risk diffs.
7. Verifiers run targeted checks, then repo-wide guardrails.
8. Integrator commits and records `CHANGELOG.md`.

## Collision Protocol

If two agents need the same path:

1. Stop the lower-priority agent.
2. Pick one owning lane.
3. Convert the second task to read-only review or move it to a different lane.
4. Merge the owner lane first.
5. Rebase/restart the second task from the new base.

## What To Automate First

- Lane validation in CI with `pnpm check:lane-ownership`.
- Lane-scoped preflight with `node scripts/check-lane-ownership.mjs --lane <lane-id> --staged` or `--changed-file <path>` before assigning or merging an agent task.
- Task manifests for agent-created branches.
- GitHub issue labels that map to lane IDs.
- PR template checks for lane ID, owned paths, shared files, and verification.
- A dashboard showing active lanes, worktrees, PRs, blocked paths, and check status.

## What Not To Automate Yet

- Direct merge to `main` from an agent without human approval.
- Release publishing from a feedback item without a signed release gate.
- Billing, refund, provider-routing, or privacy-boundary changes without human review.
- Secret-bearing workflows in untrusted PR contexts.
