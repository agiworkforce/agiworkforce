# Engineering decisions of 2026-12-04

Status: Current
Owner: Platform lead
Last updated: 2026-12-05

Decisions the lead settled during the founder's Free launch operation
(`docs/work/engineering-org/README.md`) from research, the leaders' documented practice and
independent review (AGENTS.md section 10). Models are described in words; the catalog owns their
identifiers.

## E33 The CLI's never-run floor is a best-effort tripwire

- **Decision.** The `agi` CLI's never-run floor (`crates/agiworkforce-execpolicy/src/floor.rs`)
  refuses the destructive commands it recognises in every mode, including bypass and full-auto,
  but it does not promise to recognise every spelling. Containment comes from the OS sandbox,
  which is on by default (workspace-write, failing closed when no backend exists), and from
  approval.
- **What the floor matches.** Destructive commands are matched by meaning, not by literal argv:
  `rm` with a recursive flag in any spelling against `/`, `/*`, a top-level directory, the home
  directory in any spelling (`~`, `$HOME`, `/Users/<name>`, `/home/<name>`, `/root`); `dd`
  writing to a device; `mkfs` on a device. Shells, wrappers, `eval`, `xargs` and `find -exec` are
  looked through.
- **Commands the parser cannot read.** A line the shell grammar cannot read with certainty is
  rated Dangerous, so a saved allow rule never waives it, and it is forced to an approval prompt
  only when it will run without the sandbox. Inside the sandbox it runs contained.
- **What remains.** Spellings the floor still misses are one register row,
  CLI-NEVER-RUN-FLOOR-SPELLINGS-01. The `--no-sandbox` help says that without the sandbox the
  checks are best-effort.
- **Basis.** An independent assessment (Fable, 2026-12-04) after three review rounds showed that a
  lexer-based floor cannot be complete: the line runs in the user's own shell with its aliases,
  functions, scripts and run-time values. Claude Code's permissions documentation says a deny rule
  is not a security boundary and points to sandboxing for enforcement; the repository's PowerShell
  tool already states that a denylist cannot be a gate.

## E34 Free keeps five projects

- **Decision.** The Free plan keeps the five projects the billing catalog enforces
  (`packages/contracts/types/src/billing-catalog.ts`); the 2026-07-18 product table that said one
  is superseded for this cell.
- **Basis.** The founder's rule to follow the leaders: Claude's and ChatGPT's free plans both
  include projects (`docs/research/claude-chatgpt-comparison-2026-11-18.md`,
  `docs/research/chatgpt-plans-observed-2026-12-01.md`).

## E35 Chrome cloud chat stays on Free

- **Decision.** Free accounts keep cloud chat in the Chrome extension, as the catalog and the
  pricing page already say; the product table that limited Chrome to Premium and up is superseded
  for this cell.
- **Basis.** The founder's instruction of 2026-12-03 that no surface is held back for paid users.

## E36 Product analytics through PostHog stay consent-first

- **Decision.** The founder chose PostHog (US Cloud) for product analytics and feature flags on
  2026-12-04. Nothing loads and nothing is sent before the person grants analytics consent, with no
  cookieless or anonymous pre-consent capture; only product events are sent, never chat content;
  session replay is off everywhere unless a later record names allowed public pages. PostHog joins
  the subprocessor record before it ships.
- **Basis.** The existing product-analytics gate (`apps/web/lib/server/product-analytics.ts`) and
  the browser analytics consent gate (`apps/web/shared/components/AnalyticsConsentGate.tsx`)
  already require consent first; an AI chat product must not send conversation content or replays
  to a third party.

## E37 Scheduled checks fail when they cannot measure

- **Decision.** A scheduled check whose credential or prerequisite is missing fails with one error
  naming the missing secret and the owner action; it never concludes success while logging NOT
  RUN. Checks that need production read access use a reviewer-free, `main`-only, read-only
  environment (`production-web-readonly`) instead of waiting on the reviewer gate of
  `production-web`.
- **Basis.** AGENTS.md section 9 forbids silent failures; the rollback drill and the weekly live
  eval had concluded success without measuring, and the drift check had not completed since
  2026-10-13.

## E39 Whole-repository agent-context indexes are rendered, not committed

- **Decision.** `docs/agent-context/generated/` (contract registry, dependency graph, module
  summaries and the knowledge graph over every tracked file) is gitignored and rendered on
  demand. `scripts/lib/agent-context-graph.mjs` records in each render's manifest the HEAD, the
  index, the unstaged diff and the untracked entries under `apps`, `crates`, `packages` and
  `services` it rests on; `evidence:affected`, `evidence:record` and
  `scripts/query-knowledge-graph.mjs` render again when that key no longer matches, and a
  checkout from before this decision uses its committed copy. A tracked file deleted without
  `git rm` is a record marked `missing`, not a failed render. `check:agent-context-indexes` no
  longer compares with committed output: it renders in memory and fails when the generator
  breaks, a tracked path is in no shard record or folded count, a record names an untracked
  path, no import resolves, the manifest disagrees with the render, or any of the render is
  tracked again. The canonical graph named by the 2026-11-28 founder decisions is now this
  generator's output.
- **Why.** The render changes with any tracked file, so every update-branch and every merge
  queue group made the committed copy stale and turned CI red until someone regenerated locally
  and reran the 40-minute pre-push hook (#653, 2026-12-05). A committed copy of an index that
  every change invalidates can only be right by coordination, and every reader is a local script
  that can render it itself.
- **Alternatives.** A bot that commits the regeneration: it adds a commit, and a CI rerun, to
  every pull request and queue group, needs a write token in CI, and still races the next
  update. Excluding the check on `merge_group`: the queue would merge a stale copy into main,
  where the next pull request inherits the red.
- **Stays committed.** Input-scoped renders whose guard compares with a fresh render of their own
  inputs: `docs/product/surface-feature-matrix.{json,md}`, `audit/registers/ui-gaps.md`,
  `audit/plan/waves.md` with `audit/{missing,partial,live-check}/`, the model catalog, the
  protocol types and `docs/generated/`. They change only when a pull request changes their
  inputs, which then conflict visibly. The three with totals (the matrix, `ui-gaps.md`,
  `waves.md`) can still merge clean and stale when two pull requests change their inputs and
  make the same edit to a total; that rarer case is fixed by regenerating, as before.
- **Consequences.** A fresh clone or cloud session has no graph until a reader first needs it,
  and that reader pays for the render (8 seconds warm on 2026-12-05, about 100 seconds on the
  first run after an install). The render needs `pnpm install` and `cargo` in the checkout it
  describes, so the three readers fail in a checkout without them, including
  `evidence:record --tested-checkout` pointed at a worktree that was never installed, where the
  committed copy used to answer. `evidence:affected` is no longer write-free: it writes the
  ignored directory, and read-only agent briefs say so. Open pull requests that carry edits under the directory
  hit a modify/delete conflict once and resolve it with `git rm -r --cached`. Model-ID masking
  of the graph in `check:model-id-literals` and the directory's exclusion in
  `check:developer-paths` are removed, since neither guard scans ignored files.
