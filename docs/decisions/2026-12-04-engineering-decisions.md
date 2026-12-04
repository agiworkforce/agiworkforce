# Engineering decisions of 2026-12-04

Status: Current
Owner: Platform lead
Last updated: 2026-12-04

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
