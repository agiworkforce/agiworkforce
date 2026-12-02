# Agent Context

Status: Current
Owner: Platform lead
Last updated: 2026-12-02

The router for every coding agent, after root `AGENTS.md`. Find the row for what you need, run
that query or open that one file, and stop. Do not read this folder end to end.

## You need, you run

| You need                                   | Run or open                                                                       |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| Where a unit lives, its owner and checks   | `pnpm kg unit <name>`; `pnpm kg files <prefix>`                                   |
| A file's imports, importers and lanes      | `pnpm kg file <path>`; `pnpm kg importers <path>`; `pnpm kg deps <unit>`          |
| A symbol, route or migration               | `pnpm kg symbol <name>`; `pnpm kg route <path>`; `pnpm kg migration <number>`     |
| Anything else in the code graph            | `pnpm kg search <term>`; `pnpm kg stats` lists the commands                       |
| Who may write a path                       | `pnpm kg lane <id>`; `node scripts/check-lane-ownership.mjs --lane <id> --staged` |
| A command, and how to run it               | `commands.json`; `wrappers` names heavy or light, `spendsMoney` the paid ones     |
| Risk areas and their checks                | `risk-map.json`                                                                   |
| Whether a defect is already known          | `git grep -n <term> audit/registers/known-flaws.md`                               |
| What a change invalidates                  | `pnpm evidence:affected`                                                          |
| What is current, historical or a note      | `doc-status.json`                                                                 |
| A product or architecture decision         | `../decisions/README.md`, then the record it names                                |
| Open work and its order                    | `../../audit/plan/waves.md`; blockers in `../../audit/blockers/`                  |
| Parallel agents, worktrees, task templates | `../development/agent-workflow.md`                                                |
| Shared-file collisions                     | `shared-files.md`                                                                 |
| Orchestration versus service mechanics     | `../standards/service-layer.md`                                                   |
| Names for files, folders, branches         | `../standards/naming-conventions.md`                                              |
| Hunting a bug                              | `bug-finding-guide.md`; failure taxonomy in `llm-failure-taxonomy.json`           |
| Traps whose cause is not where it points   | `../development/troubleshooting.md`                                               |
| Non-Markdown artifacts kept active         | `non-md-artifact-status.json`                                                     |

`generated/` holds the code graph and indexes the `kg` queries read. Regenerate with
`scripts/dev/heavy-job.sh pnpm generate:agent-context-indexes`; `pnpm check:agent-context-indexes`
fails on drift.

## Never open whole

Search these with `git grep`, `jq` or `pnpm kg`, and read only the lines you need:

- `audit/ledger/ecosystem-capability-ledger.jsonl`, the capability ledger
- `knowledge-base/index.json`, `knowledge-base/20-features/catalog.json` and `registry.json`
- every shard under `generated/knowledge-graph/files/`, and `generated/knowledge-graph/symbols.json`
- `docs/decisions/wire-or-cut.md`

Over 40 KB, so read a section rather than the file: `repo-map.json` (query it with `pnpm kg`),
`docs/product/definition.md`, `docs/product/competitive-guidance.md`,
`audit/registers/known-flaws.md` and `audit/ledger/feature-surface-map.json`.

## Rules

- `AGENTS.md` is canonical; tool-specific files such as `CLAUDE.md` point back to it. A conflict
  between sources is settled by its section 2: each question has its own owner, and existing code
  is not correct because it exists.
- Do not add a scoped `AGENTS.md` or `CLAUDE.md`; `pnpm check:agent-docs` allows only the
  `apps/web` pair. Local conventions go in the owner README or `docs/standards/`.
- Heavy commands (builds, full suites, `tsc`, cargo, dev servers, browsers, emulators, `git push`)
  run through `scripts/dev/heavy-job.sh`; single guards and scoped tests through
  `scripts/dev/light-job.sh`.
- A bug that is already a row in `audit/registers/known-flaws.md` is updated there, not filed
  again. A fixed row is deleted in the commit that fixes it, never annotated and left behind.
- Keep JSON files here parseable without comments.
- Split parallel work by disjoint write paths from `lanes.json`; route shared files through the
  integrator or a lane that owns them.
- Run `pnpm check:hooks` after editing Husky hooks, commit rules, package scripts or
  repo-operability checks, and `pnpm check:llm-operability` after editing report retention, CI,
  CODEOWNERS, structure, ownership or agent-context rules. The chain does not run
  `check:trust-boundaries`, `check:rust-egress-boundary`, `check:hardcoded-arrays` or the
  skills-lock check; CI runs them.
