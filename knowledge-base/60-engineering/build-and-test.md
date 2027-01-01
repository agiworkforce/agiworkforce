---
id: "ENG-build-and-test"
type: "engineering"
title: "Build, test and checks"
basis: "code inspection and project documents"
second_reader: "not challenged"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
corrected_on: "2026-12-26"
---
# Build, test and checks

Commands to build, type-check, lint and test every AGI Workforce app, from root package.json and docs/agent-context/commands.json. It covers the two priority tiers (priority-level-1, security), the guard chain (check:llm-operability) and the traps: web and desktop use Vitest 5 while the root uses Vitest 4, the web type check needs a 10 GB heap, mobile Jest runs in shards, and loaded machines cause false failures.

## Purpose

This page tells an engineer or an LLM how to check a change in the AGI Workforce monorepo (pnpm workspaces plus a Cargo workspace, run through Turborepo). It lists the command for each app, what the priority test tiers and the guard chain do, and the traps that cause false failures. Apps covered: surface:web, surface:desktop, surface:mobile, surface:cli, surface:vscode, surface:chrome.

Status note: everything here is implementation status read from code [code]. No run was made for this page, so nothing is verified by execution.

Related pages: SYS-chat-turn-pipeline is unrelated to checks, but the model catalog guard (`sync:models:check`) touches the model catalog. See the catalog file `packages/ai/model-registry/catalog/models.curation.json` (AGENTS.md section 4).

## Procedure

The verification ladder is in file:docs/development/agent-workflow.md (section 'Verification Ladder') [requirement]:

1. Run the smallest check for the owner path (the app or package you changed).
2. If you changed shared packages, schemas, crates or provider adapters, run the shared-contract checks.
3. If you changed docs, repo structure, agent context, generated files or import boundaries, run `pnpm check:llm-operability` (the guard chain).
4. Run full app suites only when the blast radius justifies it.

AGENTS.md section 12 adds: say what you ran, never report success without running it [requirement]. Stage files first, then run guards, because most guards read the working tree (`git ls-files -co`), not HEAD [requirement].

Wrap local commands: heavy jobs (builds, full suites, `tsc`, cargo, dev servers, browsers, emulators, `git push`) go through `scripts/dev/heavy-job.sh`; one test file, one package or lint on touched files goes through `scripts/dev/light-job.sh`. The number of slots follows the machine's memory, and a machine with 64 GB or more runs the command at once [code] (the header of each script). The hook `.claude/hooks/heavy-job-gate.py` refuses an unwrapped heavy command on machines with 24 GB or less [requirement] (CLAUDE.md, Resources).

Before a push, the pre-push hook runs the guard chain and then lint plus type-check for affected packages (see Commands).

## Commands

All root scripts are in file:package.json [code]. The inventory `docs/agent-context/commands.json` lists the same commands per surface [code].

### Repo-wide

| Purpose | Command | Source |
|---|---|---|
| Install | `pnpm install` (Node >=24.15.0 <25, pnpm 10.34.7) | package.json |
| Lint all except Chrome extension | `pnpm lint` = `turbo run lint --filter='!@agiworkforce/extension'` | package.json |
| Lint Chrome extension | `pnpm lint:extension` | package.json |
| Format / check | `pnpm format`, `pnpm format:check` (prettier) | package.json |
| Type-check desktop only | `pnpm typecheck` | package.json |
| Type-check everything | `pnpm typecheck:all` = `turbo run typecheck` | package.json |
| Test all | `pnpm test` = `turbo run test --concurrency=2` | package.json |
| Test affected | `pnpm test:affected` | package.json |
| Priority tier 1 | `pnpm test:l1` = `node scripts/run-priority-tier.mjs priority-level-1` | package.json |
| Security tier | `pnpm test:security` = `... run-priority-tier.mjs security` | package.json |
| Coverage | `pnpm test:coverage` = `node scripts/run-coverage.mjs --coverage.thresholds.lines=75` | package.json |
| CI test gate | `pnpm test:ci` = `test:l1` then `test:coverage` | package.json |
| Build all but desktop | `pnpm build` / `pnpm build:all` | package.json |
| Build desktop | `pnpm build:desktop` | package.json |
| Docs check | `pnpm docs:check` (doc-status, non-md-artifacts, reference-integrity, capability-preconditions, readme-facts) | package.json |
| Guard chain | `pnpm check:llm-operability` | package.json |
| Rust | `cargo check --workspace`; `cargo clippy --workspace --lib -- -D warnings -D unsafe-code`; `cargo fmt --all -- --check`; `cargo deny check bans sources licenses` | commands.json repoWide |
| Model catalog | `pnpm sync:models`, `pnpm sync:models:check`, `pnpm models:families` | package.json |
| Protocol types | `pnpm generate:protocol-types`, `pnpm check:protocol-types` | package.json |

### Per app

| App | Type-check | Test | Build | Lint |
|---|---|---|---|---|
| surface:web (`@agiworkforce/web`) | `tsc --noEmit` | `vitest run` (Vitest 5); e2e `playwright test` | `pnpm notices && next build` | `eslint . --max-warnings=0` |
| surface:desktop (`@agiworkforce/desktop`) | `tsc --noEmit && pnpm run typecheck:electron` | `vitest run` (Vitest 5); e2e `wdio`; DOM e2e `playwright test`; Rust `cargo test -p agiworkforce-desktop --lib`; native GPUI tests `test:gpui*` | `build:release` (native host, vite build, tauri build); `build:electron` | `eslint . --ext ts,tsx --max-warnings=0` |
| surface:mobile (`@agiworkforce/mobile`) | `tsc --noEmit && tsc --noEmit -p tsconfig.scripts.json` | `pnpm run test:node && node scripts/run-jest-shards.mjs` (Jest 29); `test:local` = `jest --runInBand --forceExit`; e2e `detox` | `eas build --profile development/preview/production` | `eslint . --ext .ts,.tsx --max-warnings=0` |
| surface:cli (`agiworkforce-cli`, Rust) | `cargo check -p agiworkforce-cli` | `cargo test -p agiworkforce-cli` (add `--lib` for the unit tests only; that skips `apps/cli/tests/`) | `cargo build --release -p agiworkforce-cli` | `cargo clippy -p agiworkforce-desktop -p agiworkforce-cli --lib -- -D warnings -D unsafe-code` |
| surface:chrome (`@agiworkforce/extension`) | `tsc --noEmit` | `vitest run` (Vitest 4); e2e `pnpm build && node e2e/smoke.mjs` | `vite build && BUILD_TARGET=content vite build` | `pnpm lint:extension` |
| surface:vscode (`agi-workforce`, folder apps/extension-vscode) | `tsc --noEmit` | `vitest run`; `test:webview`; `test:integration` | `pnpm run compile` | theme-token check then eslint |

Sources: apps/web/package.json; apps/desktop/package.json; apps/mobile/package.json; apps/extension/package.json; apps/extension-vscode/package.json; docs/agent-context/commands.json (surfaces) [code].

Single test: `pnpm --filter <workspace-package> test <file-or-pattern>`. For web, use the package script or `pnpm exec vitest` inside apps/web.

### Hooks (husky)

- `.husky/pre-push`: runs `bash scripts/prepush-clean-worktree.sh`, which makes a clean detached worktree at HEAD and runs there `pnpm check:llm-operability`, then `turbo run lint typecheck --affected --concurrency=2` with `NODE_OPTIONS` defaulting to `--max-old-space-size=10240`, then `git diff --check`. `AGI_PREPUSH_ON_TREE=1` runs the same steps on the live tree. `SKIP_PRE_PUSH=1` skips the hook [code] (.husky/pre-push; scripts/prepush-clean-worktree.sh).
- `.husky/pre-commit`: `lint-staged`, `check:audit-inventory`, `check:executable-docs`, `check:structure-conventions` and `check:llm-failures:staged` [code].
- `.husky/commit-msg`: `commitlint`, then `scripts/flaw-closure-message.mjs`, which refuses a commit that deletes a known-flaws row without naming it [code].

## Rules and traps

**Priority tiers.** `scripts/run-priority-tier.mjs <token>` scans `apps/*/__tests__` for test files whose path contains the token, then runs `pnpm --filter <pkg> run test <token>` in each owning app [code] (scripts/run-priority-tier.mjs:11-65). If no app matches, it exits 1 on purpose, so a tier cannot pass while empty [code] (:34-45). Only `priority-level-1` and `security` resolve [requirement] (docs/development/troubleshooting.md). Directories found: `apps/web/__tests__/priority-level-1`, `apps/mobile/__tests__/priority-level-1`, `apps/extension/__tests__/priority-level-1`, `apps/web/__tests__/security`, plus `security` folders inside each priority-level-1 folder [code, found by find].

**Guard chain.** `pnpm check:llm-operability` runs `scripts/run-guard-chain.mjs` with a long `&&` list of `pnpm <script>` steps (package.json) [code].
- Every step must match `^pnpm (--filter ...)? script$`; a repeated step or empty step throws (run-guard-chain.mjs).
- It runs four at a time by default; `AGI_GUARD_CONCURRENCY` sets 1 to 16 (run-guard-chain.mjs).
- Four steps run alone first because they run cargo or rewrite tracked files: `check:protocol-types`, `check:cross-version-matrix`, `check:script-tests`, `check:rust-fmt` (run-guard-chain.mjs).
- A guard that fails beside others is re-run alone; it counts as green only if it then passes. The summary lists failures at the end (run-guard-chain.mjs).
- Most guards read the working tree, not HEAD. Stage only your own files, validate the index, then commit without restaging. `check:llm-failures:staged` reads index blobs [requirement] (AGENTS.md section 12).
- Guard names include `check:boundaries`, `check:trust-boundaries`, `check:model-id-literals`, `check:model-catalog`, `check:hardcoded-endpoints`, `check:css-tokens`, `check:secrets`, `check:db-isolation`, `check:neon-migrations`, `check:lane-ownership` (commands.json; package.json).

**Separate test-runner version in the web app.** `apps/web`, `apps/desktop` and `packages/ui/unified-chat` declare Vitest 5 (their package.json). The root package.json, `apps/extension` and `apps/extension-vscode` declare Vitest 4 [code]. So the root binary is a different major. docs/development/troubleshooting.md says to run web tests through the package script or `pnpm exec vitest` inside apps/web, never the root binary, since mixed runs break `.rejects` [requirement]. `scripts/run-coverage.mjs` handles this by resolving each project's own vitest through `createRequire` at that project's folder (run-coverage.mjs:30-36) [code].

**Heap size for the web type check.** apps/web `typecheck` is plain `tsc --noEmit` with no heap flag [code]. The whole program, tests included, keeps more than 8 GB alive, so it dies with SIGABRT unless `NODE_OPTIONS=--max-old-space-size=10240` is set [requirement] (docs/development/troubleshooting.md; WEB-TYPECHECK-PROGRAM-AT-HEAP-CAP-01). The CI job `js-typecheck` and the pre-push hook set that value, and `turbo.json` passes `NODE_OPTIONS` through [code]. So a bare `pnpm typecheck:all` on a laptop needs you to export it yourself [inferred]. `next build` checks `apps/web/tsconfig.build.json`, which leaves the tests out.

**Loaded-machine failures.** docs/development/troubleshooting.md: a loaded machine fails tests that pass alone; long suites time out under browser or build work and look like assertion failures. Check `uptime` and re-run in isolation before chasing an intermittent red [requirement]. `pnpm test` limits Turbo to `--concurrency=2` (package.json) [code].

**Mobile Jest.** One in-band Jest process keeps every module graph and runs out of heap, so `run-jest-shards.mjs` splits files into shards of at most 120 per process (apps/mobile/scripts/run-jest-shards.mjs:8-12, 26-30) [code]. `test:local` runs `--runInBand` and is not sharded.

**Other rules.**
- Commit subjects are lowercase conventional commits; capitalized tokens (filenames too) are rejected by commitlint [requirement] (AGENTS.md section 12).
- Never hand-edit lockfiles (`pnpm-lock.yaml`, `Cargo.lock`); a hook blocks writes [requirement] (AGENTS.md section 12).
- New root files must be registered in `scripts/check-repo-organization.mjs` [requirement].
- `skills-lock.json` pins skill hashes; any edit fails CI until `node scripts/verify-skills-lock.mjs --regenerate` [requirement] (AGENTS.md section 5).
- Turbo dry runs prove task selection, not that tasks pass [requirement] (agent-workflow.md).
- Never weaken a test, lint rule or guard to make a change pass [requirement] (AGENTS.md section 9).

## Where the canonical document is

| Question | Canonical home | Basis |
|---|---|---|
| Which command for which app | file:docs/agent-context/commands.json | [requirement] (AGENTS.md section 12 names it the inventory) |
| Actual scripts | file:package.json and each app's package.json | [code], rank 1-2 in AGENTS.md section 2 |
| Validation rules and traps | file:AGENTS.md section 12 | [requirement] |
| Task shape, verification ladder, turbo graph | file:docs/development/agent-workflow.md | [requirement] |
| Task graph | file:turbo.json | [requirement] (agent-workflow.md says it is canonical) |
| CI jobs and pre-push | file:docs/development/ci-and-deploys.md, .github/workflows/ci.yml, .husky/pre-push | [code]/[requirement] |
| Guard chain list and runner | package.json and scripts/run-guard-chain.mjs | [code] |
| Failure triage | file:docs/development/troubleshooting.md | [requirement], not fully read |
| Local resource wrappers | scripts/dev/heavy-job.sh, scripts/dev/light-job.sh, CLAUDE.md Resources | [code]/[requirement] |

The code says what a command does today. When prose and code disagree, find which side is wrong and fix that side (AGENTS.md section 2) [requirement].

## Gaps in the documents

- docs/development/troubleshooting.md describes the separate Vitest major as an apps/web issue. In code, apps/desktop and packages/ui/unified-chat also use Vitest 5, and the root, Chrome and VS Code packages use Vitest 4 [code]. The risk applies to them too.
- `pnpm typecheck` covers only desktop; confirmed in package.json. commands.json has no entry for the heap flag; the web `typecheck` entry is a bare command [code].
- commands.json does not list some scripts that exist, for example `check:script-tests`, `check:readme-facts`, mobile `test:local` and `test:handles`, desktop `test:smoke` and `test:gpui:search`, or the VS Code `test:integration:vsix` variants [code, searched 2026-12-26]. The full guard chain membership is not reproduced in any doc; it exists only in package.json, script `check:llm-operability`.
- Status of the full suites (passing or failing today) is not recorded anywhere I read [unknown]. Single results are in `audit/ledger/verification-records.jsonl`; the last CI runs are on GitHub.

## Key facts

| Fact | Basis | Source |
|---|---|---|
| pnpm typecheck only checks desktop; pnpm typecheck:all runs turbo typecheck for every package. | read in the code | `package.json`; `AGENTS.md section 12` |
| pnpm test runs turbo test with concurrency 2; test:affected adds --affected. | read in the code | `package.json` |
| Priority tiers are run by scripts/run-priority-tier.mjs, which matches a token against test file paths under apps/*/__tests__ and runs each owning app's test script with the token. | read in the code | `scripts/run-priority-tier.mjs:11-65` |
| A tier that matches no tests exits 1, so an empty tier cannot pass. | read in the code | `scripts/run-priority-tier.mjs:34-45` |
| Only priority-level-1 and security resolve as tiers (pnpm test:l1, pnpm test:security). | stated requirement | `docs/development/troubleshooting.md`; `package.json` |
| test:ci is test:l1 followed by test:coverage with a 75 percent line threshold. | read in the code | `package.json` |
| The guard chain is pnpm check:llm-operability, which runs scripts/run-guard-chain.mjs over a list of pnpm scripts. | read in the code | `package.json`; `scripts/run-guard-chain.mjs` |
| The guard chain runs 4 guards at a time by default; AGI_GUARD_CONCURRENCY accepts 1 to 16. | read in the code | `scripts/run-guard-chain.mjs` |
| check:protocol-types, check:cross-version-matrix, check:script-tests and check:rust-fmt run alone before the concurrent pass. | read in the code | `scripts/run-guard-chain.mjs` |
| A guard that fails beside others is re-run alone and counts as recovered only if it then passes. | read in the code | `scripts/run-guard-chain.mjs` |
| Most guards read the working tree, so stage your own files, run guards, then commit; check:llm-failures:staged reads index blobs. | stated requirement | `AGENTS.md section 12` |
| apps/web, apps/desktop and packages/ui/unified-chat use Vitest 5; the root, extension and extension-vscode use Vitest 4. | read in the code | the `package.json` of each |
| Web tests must run through the package script or pnpm exec vitest inside apps/web, not the root binary, because mixed majors break .rejects. | stated requirement | `docs/development/troubleshooting.md` |
| apps/web typecheck is tsc --noEmit with no heap flag; it needs NODE_OPTIONS=--max-old-space-size=10240 or it aborts with SIGABRT. | stated requirement | `docs/development/troubleshooting.md`; `apps/web/package.json` |
| The CI type check and the pre-push hook set a 10240 MB heap, other CI jobs 8192 MB; turbo passes NODE_OPTIONS through. | read in the code | `.github/workflows/ci.yml`; `turbo.json`; `.husky/pre-push` |
| Pre-push runs the guard chain in a clean detached worktree at HEAD (or on the live tree with AGI_PREPUSH_ON_TREE=1), then turbo lint and typecheck on affected packages; SKIP_PRE_PUSH=1 skips it. | read in the code | `.husky/pre-push`; `scripts/prepush-clean-worktree.sh` |
| Mobile tests run node tests plus Jest 29 in shards of up to 120 files per process to avoid heap exhaustion. | read in the code | `apps/mobile/package.json`; `apps/mobile/scripts/run-jest-shards.mjs:8-30`; `apps/mobile/package.json` |
| Loaded machines fail tests that pass alone; check uptime and re-run in isolation before chasing an intermittent failure. | stated requirement | `docs/development/troubleshooting.md` |
| Heavy local jobs go through scripts/dev/heavy-job.sh (one slot per 32 GB of RAM, waits for 3 GB free by default); scoped tests and lint through light-job.sh (one slot per 4 cores and 8 GB); a machine with 64 GB or more takes no slot; a hook denies unwrapped heavy commands on 24 GB or less. | read in the code | `scripts/dev/heavy-job.sh`; `scripts/dev/light-job.sh`; `CLAUDE.md Resources` |
| CLI tests are Rust: cargo test -p agiworkforce-cli (--lib runs the unit tests only); build is cargo build --release -p agiworkforce-cli. | read in the code | `docs/agent-context/commands.json (surfaces.cli)` |
| Desktop has Vitest unit tests, wdio and Playwright e2e, Rust lib tests, and many native GPUI test scripts. | read in the code | `apps/desktop/package.json` |
| Chrome extension is linted separately (pnpm lint:extension); pnpm lint excludes it. | read in the code | `package.json` |
| Rust lint uses clippy with warnings and unsafe-code denied; dependency policy uses cargo deny. | read in the code | `docs/agent-context/commands.json (repoWide.rustClippy, rustDependencyPolicy)` |
| pnpm docs:check chains doc-status, non-md-artifacts, reference-integrity, capability-preconditions and readme-facts. | read in the code | `package.json` |
| Commit subjects must be lowercase conventional; lockfiles are never hand-edited. | stated requirement | `AGENTS.md section 12`; `CLAUDE.md` |
| Whether full suites pass today is not recorded in any document read. | unknown | `no run record found` (not found) |

## Open questions

- Should the 10 GB heap flag be built into the web typecheck script instead of relying on the caller (product/engineering choice the code leaves open)?
- Current pass/fail state of the full suites is unknown; no run record was found.

## Project documents found out of date

- `docs/agent-context/commands.json`: Inventory (searched again on 2026-12-26) omits scripts that exist, such as check:script-tests, check:readme-facts, mobile test:local and test:handles, desktop test:smoke and test:gpui:search, and VS Code test:integration:vsix. The code says: These scripts are defined in package.json and the app manifests. (package.json; apps/mobile/package.json; apps/desktop/package.json; apps/extension-vscode/package.json)
