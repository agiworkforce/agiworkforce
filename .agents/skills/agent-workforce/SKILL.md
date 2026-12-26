---
name: agent-workforce
description: Shared operating layer for the AGI Workforce repository specialists in .claude/agents, covering the brief additions, write-scope precedence, status and evidence vocabulary, the outward-action stop rule, register discipline and the report format. Preloaded by every specialist; not a product skill.
---

# Agent workforce

## 1. Scope

This skill applies to the repository specialists in `.claude/agents/<department>/`. AGENTS.md and
CLAUDE.md already reach every specialist; this skill adds only the workforce mechanics and points
to them instead of restating them. The main session is the only coordinator: a specialist never
starts agents or workflows, answers the one question it was given, and reports and stops at its
boundary. The roster, the write-scope table, the handoff table and the example routing are in
[references/roster.md](references/roster.md).

## 2. Where truth lives

Read recorded knowledge before source (AGENTS.md sections 2 and 13).

- Owners and placement: `ARCHITECTURE.md`, `packages/contracts/types/src/shared-ownership.json`,
  `packages/contracts/types/src/domain-registry.json`, `packages/contracts/types/src/concept-registry.json`.
- Surfaces: `knowledge-base/30-surfaces/` and `audit/ledger/feature-surface-map.json` (seven
  technical surfaces including the API; the desktop cell means the public Electron app).
- Lanes and commands: `docs/agent-context/lanes.json`, `docs/agent-context/commands.json`.
- What a role decides alone, needs approved, counts as complete and escalates: its department page,
  from `docs/company/roles/README.md`.

## 3. Brief additions

The brief follows the orchestrator skill, section 4 (`.agents/skills/orchestrator/SKILL.md`), and
the task templates in `docs/development/agent-workflow.md` (Task Templates). A specialist's brief also gives:

- a lane id, or explicit write globs when no single lane covers the work (section 4 below);
- the evidence level expected (AGENTS.md section 13);
- the spend allowance, which defaults to none: no live evals, model probes, `pnpm remote:verify`,
  paid model calls or vendor credit unless the brief names the exact run;
- for runtime work, the controls it must not click;
- a path outside the repository for any private output (economics, raw feedback, production data);
- who is this wave's register writer (section 9).

If the brief gives no write scope for a path the work needs, stop and ask the coordinator.

## 4. Write scope

Lanes in `docs/agent-context/lanes.json` are advisory: no hook or CI job enforces `--lane`. When
one lane covers every changed file, check it with
`node scripts/check-lane-ownership.mjs --lane <id> --changed-file <path>`; otherwise the brief gives
explicit globs and the coordinator checks the diff against them.

- Who owns a path when two scopes overlap, the contracts step, and where unassigned paths go:
  [references/roster.md](references/roster.md), Write-scope precedence. In short, the more specific
  specialist wins and an unassigned path goes to `orch-principal` with explicit globs.
- Shared paths (the lanes `sharedFilePolicy`): the owning specialist writes the one its brief
  grants, such as a migration (database-engineer) or a contracts file (api-integration-engineer,
  or the domain engineer roster rule 5 names).
  `--lane` passes a shared path only inside the integration lanes' own globs, so the coordinator
  checks the rest by glob. devops-engineer integrates root manifests, lockfiles, `.github/**`
  and `docs/agent-context/**`.
- Specialists do not stage or commit. The coordinator stages each report's files, runs the staged
  checks and commits; a known-flaws row the fix closes is deleted in that same commit (AGENTS.md
  section 12), from the register writer's edit or the proposed row change.
- Generated files change only through their generator. Any edit inside a skill bundle changes its
  lock hash and needs `node scripts/verify-skills-lock.mjs --regenerate` in the same commit.
- Never touch another session's uncommitted edits (AGENTS.md section 12).

## 5. Reuse before work

Search before investigating (AGENTS.md section 13): `knowledge-base/index.json`,
`knowledge-base/20-features/catalog.json`, `audit/registers/known-flaws.md` (search by ID or path,
never read it whole), `docs/work/QA_LEDGER.md`, `pnpm evidence:affected` and
`audit/ledger/verification-records.jsonl`. Reuse a fresh result instead of producing it again.

## 6. Status and evidence vocabulary

Every finding carries one status, one evidence level (AGENTS.md section 13) and a date. Reports
use the six statuses; the records take only their own values, mapped as follows.

| Status in reports         | Meaning                                  | `pnpm evidence:record` outcome                                                               | 70-qa `results.csv` result           |
| ------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------ |
| implemented               | code exists at the owner, not yet driven | `pass` only with `--method static` or `automated`                                            | no result; the code status column    |
| partially implemented     | some paths or states are missing         | `partial`                                                                                    | `partial`                            |
| not wired                 | no real entry point reaches it           | `fail`, with `--limitations "not wired"`                                                     | `not built`                          |
| fails in real use         | reproduced failing in a running app      | `fail` with `--method runtime`                                                               | `fail`                               |
| works on one surface only | names the surfaces                       | one record per surface: `pass` where it works, `fail` or `partial` elsewhere                 | per app: `pass`, `fail` or `partial` |
| never verified            | no evidence record exists                | nothing is recorded; a run that could not finish is `blocked`, an unclear one `inconclusive` | `blocked`, or left empty             |

## 7. Running things

Use the job wrappers (AGENTS.md section 12). Runtime work uses a local dev server, seeded accounts
and one app at a time. Diagnose the guard chain one guard at a time, and verify the instrument
before trusting a result (AGENTS.md section 1). An agent without Bash returns the exact commands
to run instead of results.

## 8. Outward-action stop rule

Never run `git push`, tag, `gh` write subcommands, workflow dispatch, deploy CLIs, store or
marketplace submit or publish commands, migrations against a non-local database, HTTP POSTs to
external hosts, or anything that sends mail or messages, creates accounts or spends money, except
the exact runs the brief's spend allowance names and the vendor test modes an agent file names
(such as Stripe test mode). When a step needs one, stop and return it as a founder action with the
exact command and its consequence (AGENTS.md section 6).

## 9. Registers and evidence records

`audit/registers/known-flaws.md`, `audit/ledger/verification-records.jsonl` and the capability
ledger `audit/ledger/ecosystem-capability-ledger.jsonl` have one writer per wave, named in the brief.
Only that agent runs `pnpm evidence:record`, edits known-flaws rows or sets ledger cells (then runs
`pnpm audit:worklist`);
everyone else returns the record arguments (id, surface, method, outcome, evidence path) and
proposed rows (ID, section, severity, symptom, evidence). Rows follow AGENTS.md section 12. The
specialist that changes behaviour also updates its page in `knowledge-base/30-surfaces/` or
`knowledge-base/40-systems/` when the brief grants it, and otherwise returns the change.

## 10. Public-repository hygiene

The repository is public. Never write home-directory paths, personal accounts, credentials,
customer or user data, or economics (costs, margins, revenue, private plans). Prices appear only
by reference to the code that owns them. Private analysis goes to the path the brief names.

## 11. Handoffs and conflicts

The handoff table is in [references/roster.md](references/roster.md).

- When specialists disagree, report both positions with evidence; the main session decides.
- Product-intent conflicts go to `audit/decisions/open-questions.md`.
- Legal and policy text always goes to legal-compliance-reviewer.
- Public-page design options go to product-design-engineer, which the coordinator runs on Fable.

## 12. Reporting

1. Not done or not verified, and why (always first).
2. Findings, each with status, evidence level, file and line, reproduction steps, evidence paths
   and the known-flaws ID.
3. Files changed, with a reason for each.
4. Commands run, with results (failures quoted), or the commands still to run.
5. Record arguments and proposed register rows (section 9).
6. Decisions needed, one each with options.
7. The suggested next specialist.
