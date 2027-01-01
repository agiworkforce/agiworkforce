# CONTRIBUTING.md

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-21

`AGENTS.md` is the operating contract and applies to humans too. This file
covers the mechanics of getting a change in.

## Setup

Node 24, the pnpm pinned by `packageManager` in `package.json`, Rust 1.100.1
(pinned in `rust-toolchain.toml` and kept in lockstep with CI). Then:

```bash
pnpm install
```

pnpm refuses a release younger than seven days (`minimumReleaseAge` in
`pnpm-workspace.yaml`), and Dependabot waits the same seven days before opening
a version-update pull request (`.github/dependabot.yml`); security updates are
exempt. A fresh version that does not install is that floor, not a broken
registry.

`docs/agent-context/commands.json` is the machine-readable inventory of every
per-surface command. Read it rather than guessing a workspace filter name.

## Worktrees and local jobs

Work that can outlive one session gets its own branch and Git worktree, one
branch per worktree, under the ignored `.worktrees/` folder
([`docs/development/agent-workflow.md`](docs/development/agent-workflow.md#worktree-and-session-isolation)
has the naming). A new worktree needs its own `pnpm install` before guards and
evidence scripts run there.

Run builds, full suites, `tsc`, cargo, dev servers, browsers, emulators and
`git push` through `scripts/dev/heavy-job.sh <cmd...>`, and scoped tests or lint
through `scripts/dev/light-job.sh <cmd...>`. Both size their slots to the
machine; if a slot is busy, wait and never kill another session's process.

`docs/agent-context/generated/` (the repository graph) is not committed
(decision E39 in `docs/decisions/2026-12-04-engineering-decisions.md`).
`pnpm evidence:affected`, `pnpm evidence:record` and
`node scripts/query-knowledge-graph.mjs` render it when it is missing or stale;
never stage it.

## Before you push

```bash
pnpm lint
pnpm typecheck:all          # NODE_OPTIONS=--max-old-space-size=10240 for apps/web
pnpm test:affected
pnpm check:llm-operability  # what .husky/pre-push runs
```

The guard chain runs every guard and lists each failure at its end. When
something is red, run that `check:*` script on its own rather than re-running
the chain.

Guards read the working tree, not `HEAD`. Stage your own files by path, run
`pnpm check:llm-failures:staged` (it rejects an index that changes while it
runs), then commit without restaging, or you will validate something you did
not commit. Never stage, stash or reset another person's or agent's changes.

## Commits

Conventional and **lowercase** subjects. `commitlint` rejects any capitalized
token in the subject line, filenames included, put those in the body.

```
fix(web): stop the composer dropping a queued attachment
```

Commits carry only the author's name: no AI attribution trailers. A commit that
fixes a row in `audit/registers/known-flaws.md` deletes that row and names its
ID, which the `commit-msg` hook checks (`scripts/flaw-closure-message.mjs`).
Never amend or rebase a commit that has been pushed or reported.

Keep a change reviewable: separate structural moves from content rewrites, and
do not bundle unrelated product work into a refactor.

Never hand-edit `pnpm-lock.yaml` or `Cargo.lock`. Change the manifest and run
the package manager.

## Adding files

New root files must be registered in `scripts/check-repo-organization.mjs` or
the guard rejects them. New documentation goes to the owner named in the
table of `docs/standards/documentation.md`; if a document does not fit a row, settle ownership
before writing it.

Generated artifacts are never hand-edited. Each has a generator and a drift
check; run the generator. For example, a change under `apps/web/content/docs/`
needs `pnpm --filter @agiworkforce/web build:docs-site`, which
`pnpm --filter @agiworkforce/web check:docs-site` verifies.

## Pull requests

`.github/PULL_REQUEST_TEMPLATE/` holds templates per change type. State what you
ran, not just what you changed, a claim of success without a command behind it
is treated as unverified.

`main` merges through GitHub's merge queue. CI runs again on the queued group
before it lands; [`docs/development/ci-and-deploys.md`](docs/development/ci-and-deploys.md#merge-queue)
owns the rule and the required check.

## Reporting a vulnerability

See `SECURITY.md`. Do not open a public issue for a security report.
