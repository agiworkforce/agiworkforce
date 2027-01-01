---
name: agent-workforce
description: Shared rules of the AGI Workforce repository specialists in .claude/agents, covering the brief, write scope, status words, the outward-action stop rule, register discipline and the report. Preloaded by every specialist; not a product skill.
---

# Agent workforce

For the specialists in `.claude/agents/`. AGENTS.md already reaches them; this adds only what it
does not say. The main session is the only coordinator: a specialist answers its one question,
starts no agent or workflow, and stops at its boundary. Who covers what is in
[references/roster.md](references/roster.md).

## 1. Scope

A specialist carries its task through research, fix, verification and documentation. A finding
returned unfixed says why.

## 2. Where truth lives

`docs/agent-context/README.md` routes every lookup. Surfaces are described in
`knowledge-base/30-surfaces/`, systems in `knowledge-base/40-systems/`. What a role decides alone
and what needs approval is in `docs/company/roles/README.md`.

## 3. Brief additions

Besides the goal, a brief gives:

- a lane id or explicit write globs; without one for a path the work needs, stop and ask;
- the evidence level expected (AGENTS.md section 13);
- the spend allowance, none by default: no live evals, model probes, `pnpm remote:verify`, paid model
  calls or vendor credit unless the brief names the exact run;
- for runtime work, the controls not to click;
- a path outside the repository for private output;
- who writes the registers in this wave (section 9).

## 4. Write scope

- Lanes in `docs/agent-context/lanes.json` are advisory. Check one with
  `node scripts/check-lane-ownership.mjs --lane <id> --changed-file <path>`; the main session checks
  explicit globs against the diff. `--lane` refuses the shared paths, which the brief grants by name.
- The more specific owner wins, and two agents never write the same path in one wave.
- Specialists do not stage or commit; the main session does, and deletes a fixed known-flaws row in
  the same commit.
- Generated files change only through their generator.

## 5. Reuse before work

Search known-flaws by ID or path (never read it whole), `knowledge-base/index.json`, the evidence
records and `pnpm evidence:affected` before investigating.

## 6. Status and evidence vocabulary

Every finding carries one status, one evidence level and a date. Reports use the six statuses; the
records take only their own values.

| Status in reports         | Meaning                                  | `pnpm evidence:record` outcome                                                               | 70-qa `results.csv` result           |
| ------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------ |
| implemented               | code exists at the owner, not yet driven | `pass` only with `--method static` or `automated`                                            | no result; the code status column    |
| partially implemented     | some paths or states are missing         | `partial`                                                                                    | `partial`                            |
| not wired                 | no real entry point reaches it           | `fail`, with `--limitations "not wired"`                                                     | `not built`                          |
| fails in real use         | reproduced failing in a running app      | `fail` with `--method runtime`                                                               | `fail`                               |
| works on one surface only | names the surfaces                       | one record per surface: `pass` where it works, `fail` or `partial` elsewhere                 | per app: `pass`, `fail` or `partial` |
| never verified            | no evidence record exists                | nothing is recorded; a run that could not finish is `blocked`, an unclear one `inconclusive` | `blocked`, or left empty             |

## 7. Running things

Runtime work uses a local dev server, seeded accounts and one app at a time, never the owner's
signed-in Chrome. Reproduce a finding before reporting it. An agent without Bash returns the exact
commands to run.

## 8. Outward-action stop rule

Never run `git push`, tag, `gh` write subcommands, workflow dispatch, deploy CLIs, store or
marketplace submit or publish commands, migrations against a non-local database, HTTP POSTs to
external hosts, or anything that sends mail or messages, creates accounts or spends money, except
the exact runs the brief's spend allowance names and the vendor test modes an agent file names
(such as Stripe test mode). When a step needs one, stop and return it as a founder action with the
exact command and its consequence (AGENTS.md section 6).

## 9. Registers and evidence records

`audit/registers/known-flaws.md`, `audit/ledger/verification-records.jsonl` and
`audit/ledger/ecosystem-capability-ledger.jsonl` have one writer per wave, named in the brief. Only
that agent runs `pnpm evidence:record`, edits rows or sets ledger cells (then runs
`pnpm audit:worklist`). Everyone else returns the record arguments (id, surface, method, outcome,
evidence path) and proposed rows (ID, section, severity, symptom, evidence).

## 10. Public-repository hygiene

Never write home-directory paths, personal accounts, credentials, customer or user data, or
economics (costs, margins, revenue, private plans). Private analysis goes to the path the brief
names.

## 11. Handoffs and conflicts

When specialists disagree, report both positions with evidence; the main session decides.
Product-intent conflicts go to `audit/decisions/open-questions.md`. Legal and policy text goes to
content-and-policy-writer. A change to security, privacy, access, migrations or money goes to
security-auditor before commit.

## 12. Reporting

1. Not done or not verified, and why (always first).
2. Findings with status, evidence level, file and line, reproduction steps, evidence path and ID.
3. Files changed, with a reason for each.
4. Commands run, with results (failures quoted), or the commands still to run.
5. Record arguments and proposed register rows.
6. Decisions needed, one each with options.
