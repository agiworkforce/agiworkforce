# Agent And Repo Operability

Status: Current
Owner: Platform lead
Last updated: 2026-12-05

## Goal

The repo must be easy for humans and LLM coding agents to navigate, split, audit, fix, and release. A+ means the repo structure itself reduces coordination cost.

## Source Of Truth

- `AGENTS.md` is the canonical, tool-neutral coding-agent contract.
- `CLAUDE.md` is a thin Claude Code adapter over it and may not weaken it.
- `docs/product/definition.md` is the first product definition and parity/gap read.
- `docs/product/requirements.md` is the long-form PRD for decision-complete product and Mobile v1 requirements.
- `audit/prior-audits/parity-implementation-matrix.md` is the first feature/component implementation read.
- `docs/architecture/byok-provider-strategy.md` is the first BYOK/open-model provider read.
- `PLAN.md` is the active strategy and transition plan.
- `docs/work/` holds temporary operational material; open work lives in `audit/` (`audit/README.md` indexes it).
- `CHANGELOG.md` records completed work.
- `docs/README.md` maps the documentation taxonomy; every tier is current by default.
- `docs/agent-context/` is the machine-readable agent map.
- `docs/standards/naming-conventions.md` locks product, CLI, file, folder, package, branch, commit, version, and docs naming rules.
- `docs/standards/service-layer.md` locks the action/route orchestration vs reusable service mechanics rule.
- `scripts/check-hooks.mjs` locks Husky hook wiring and commitlint policy.
- `scripts/check-report-retention.mjs` locks the retired report roots and the retention metadata a returning root must carry.
- `scripts/check-ci-guardrails.mjs` locks the CI baseline and makes advisory security gates explicit.
- `scripts/check-codeowners-contract.mjs` locks provisional ownership coverage until real GitHub teams exist.

## Parallel-Agent Rules

- Use `docs/agent-context/lanes.json` to assign write ownership.
- Exploration can read broadly; implementation writes narrowly.
- Shared files such as root docs, package manifests, migrations, CI, and lockfiles need an integrator.
- Every broad claim needs evidence: source, repo path, status, and verification.
- Never combine behavior changes with mechanical file moves unless the behavior change is required to keep builds passing.

## Documentation Rules

- Current docs need `Status`, `Owner`, and `Last updated`.
- Historical docs belong in git history, not in the live tree.
- Working notes belong in `docs/work` until promoted.
- Evidence belongs in `audit`.
- Generated reports belong in `audit`, not root. `reports/` and `audit/reports/` are retired roots.
- If a report root returns, it and its direct child collections need `Status`, `Owner`, `Purpose`, and `Retention` metadata (`scripts/check-report-retention.mjs`).
- If a doc is too long to be an entry point, summarize it in the tier that owns it and let git hold the long form.
- Treat dated audit subdirectories and local screenshot corpora as evidence or working notes unless promoted by a current doc.

## Naming Rules

- Product names come from `packages/contracts/types/src/product-names.ts`: `PRODUCT_NAMES` holds each app's full name (`AGI Chat`, `AGI Desktop` and so on, D-2026-12-02-15), `PRODUCT_COPYRIGHT_NAME` is the family name `AGI`, `PRODUCT_BRAND` (`AGIWORKFORCE`) is the website wordmark, and `AGI Workforce` names the company and site only.
- User-facing CLI examples use `agi`; `agiworkforce` is kept only as a compatibility alias or internal package/path identifier.
- New docs and evidence use lowercase kebab-case filenames, with `YYYY-MM-DD` suffixes only when the date is part of the artifact identity.
- Do not add new root `TASKS.md`, `FIXME.md`, `PRD.md`, `ROADMAP.md`, or ad hoc report files.
- Follow `docs/standards/naming-conventions.md` before creating a new top-level folder, package, crate, service, release tag, branch, or root control file.
- Follow `docs/standards/service-layer.md` before extracting repeated mechanics from actions, routes, command handlers, or UI workflow handlers.

## Hook Rules

- `commit-msg` enforces Conventional Commits through commitlint, then `scripts/flaw-closure-message.mjs` checks that a commit deleting a `known-flaws.md` row names its ID.
- `pre-commit` runs lint-staged, then `check:audit-inventory`, `check:executable-docs`, `check:structure-conventions` and `check:llm-failures:staged`.
- `pre-push` runs `pnpm check:llm-operability` in a clean detached worktree, then turbo lint and typecheck for affected packages, then `git diff --check`, unless explicitly skipped with `SKIP_PRE_PUSH=1`. `AGI_PREPUSH_ON_TREE=1` runs the same steps on the working tree.
- `pnpm check:hooks` must pass after any hook, commitlint, package-script, or repo-operability change.

## A+ Criteria

The repo is A+ when:

- root files are short, intentional, and enforced,
- every app/package/crate/service has local ownership docs,
- current docs are compact and conflict-free,
- stale docs are archived or deleted from active paths,
- structural conventions are checked by CI,
- service-layer extraction rules are documented and checked,
- import boundaries fail fast,
- generated artifacts are ignored or classified,
- report collections are owned and retention-scoped,
- CI guardrails prove lint/typecheck/test/audit/release-operability baselines,
- provisional CODEOWNERS covers all high-risk paths until real teams are created,
- parallel-agent lanes are explicit,
- high-risk areas route to owners.

## Required Checks

For docs, repo structure, or agent-context changes:

```bash
pnpm check:llm-operability
pnpm check:hooks
git diff --check
```

For surface moves, also run the surface typecheck and targeted tests.
