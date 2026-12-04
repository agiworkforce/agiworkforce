# CLAUDE.md

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-03

Claude Code adapter. `AGENTS.md`, imported below, is the canonical contract for every agent; obey
it. This file adds only what is specific to Claude Code and never restates or weakens it.

@AGENTS.md

## Delegation and models

- Route delegated work with the `orchestrator` skill. It picks the arrangement (direct, fork,
  sub-agents, agent team, workflow) and each worker's model family and effort by complexity,
  capability need and billed cost, using the `orch-*` profiles and the Haiku `Explore` agent in
  `.claude/agents/`. Use the smallest arrangement, model and effort that does the task correctly;
  hard architecture, security and debugging work gets the stronger model. Run a workflow only when
  the owner asks for one, and then in small waves with a report between them, never one long run.
- Repository specialists live in `.claude/agents/<department>/` and share the `agent-workforce`
  skill, whose roster names the specialist for each area. Brief a specialist when the work sits in
  its area and a generic `orch-*` profile otherwise; the main session stays the only coordinator,
  and every brief names a lane or write globs, one question and the wave's register writer.
- Every worker brief carries AGENTS.md §10: the worker owns its task through research, fix,
  verification and documentation, and returns a finding unfixed only with the reason.
- Owner overrides: legal and policy text is written by Opus only, from the published policies
  of ChatGPT, Claude, Gemini and similar products in our own words (no counsel is retained);
  public-page design options run on Fable (`product-design-engineer` with `model: fable`). Unconfigured
  sub-agents default to Sonnet (`CLAUDE_CODE_SUBAGENT_MODEL` in `.claude/settings.json`); agent
  teams are off unless a session turns them on.
- One question per agent. Never give two agents overlapping investigations, repeat one another
  agent finished, or let two agents change the same file or contract at once. Give each a narrow
  scope, the files and contracts it owns, and an expected output. Before deleting a temporary agent
  spec, move its findings, evidence and open issues to their owners (AGENTS.md §11).
- An agent driving the running product through its own Playwright spec works against real data:
  name the controls it must not click and require it to reproduce a finding before reporting it.
  AGENTS.md §1 on verifying the instrument applies to the agent as much as to its harness.

## Resources

Parallel reading, reasoning and disjoint edits are fine when they help. Local jobs go through the
scripts named in AGENTS.md §12, which size themselves to the machine; `.claude/hooks/heavy-job-gate.py`
denies an unwrapped heavy command when the machine has `AGI_SMALL_MACHINE_GB` (default 24) of RAM
or less. Never hardcode a machine or plan in instructions.

## Context

- Load only the skills, documents and tools the task needs. Read `knowledge-base/` and the evidence
  records (AGENTS.md §13) before exploring source.
- No repository workflow may depend on an optional plugin or MCP server. Use Context7 when it is
  connected, otherwise the provider's official documentation; never install a tool because an
  instruction mentions it.
- Claude memory holds discoveries in flight, not the system of record. Promote a durable discovery
  to its owner in AGENTS.md §11 and delete the note.

## Skills, rules and hooks

- Load `.agents/skills/agiworkforce-design` before visible UI work; it names which vendored design
  skill applies at each stage. Use `.agents/skills/` for repeatable procedures.
- `skills-lock.json` pins skill content hashes, so any edit, a reformat included, fails CI until
  `node scripts/verify-skills-lock.mjs --regenerate`. Never `npx skills add`; it bypasses the lock.
- `.claude/skills/` entries are symlinks into `.agents/skills/`; never put a skill's files there.
  `.claude/rules/` holds path-scoped pointers to `docs/standards/`; a rule without `paths:` loads
  into every session and must earn that cost.
- Project hooks live in `.claude/settings.json`. `heavy-job-gate.py` enforces the job locks,
  `block-lock-files.sh` blocks writes to `pnpm-lock.yaml` and `Cargo.lock`, and
  `prettier-format.sh` formats on write (`lint-staged` covers commits, so do not hand-format).

## Shared configuration

A fresh clone or cloud session gets only tracked files: `.claude/settings.json`, `.claude/agents/`,
`.claude/hooks/`, `.claude/rules/` and `.claude/skills/`. Personal permissions, output style and
MCP servers stay in user scope or the ignored `.claude/settings.local.json`; never let a rule depend
on them.
