# CLAUDE.md

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-31

Claude Code adapter for the contract below; it never weakens it.

@AGENTS.md

- Delegate only when it helps. The `orchestrator` skill chooses arrangement, model and effort; run a
  workflow only when the owner asks. The main session is the only coordinator, and two agents never
  change the same file at once.
- Repository specialists are in `.claude/agents/`; `agent-workforce` holds their shared rules and
  roster. Without a specialist for the area, use an `orch-*` profile.
- Owner overrides: legal and policy text is written by Opus only. Public-page design options run on
  Fable (`web-frontend-engineer` with `model: fable`).
- An agent that drives the running product gets a list of controls it must not click.
- Load `agiworkforce-design` before visible UI work. Other skills stay in `.agents/skills/`; read one
  from there when the task needs it. Never `npx skills add`: it bypasses the lock.
- Claude memory holds discoveries in flight; move a durable one to its owner.
