# docs/specs

One directory per substantial feature or change, named for the feature.

- `spec.md`, what, why, requirements, acceptance criteria, non-goals
- `plan.md`, approach, affected surfaces, migrations, rollout, risks
- `tasks.md`, the executable work

Add `research.md`, `data-model.md` or `contracts/` only when the work needs
them. A cross-platform feature gets one spec, not one per surface. When the work
ships, the spec goes away, git keeps it.

## Current specs

- `agi-agents/`: persistent personal and team agents (identity, thread, memory, schedules,
  inbox, delegation); one `README.md` holding spec and plan, with `tasks.md`
- `agi-code-cloud-parity/`: AGI Code cloud sessions at Claude's level
- `ceo-dashboard/`: the founder console at `/admin`; one `README.md` holding spec, plan and status
  until phase 1 merges
- `cloud-computer-agent/`: a persistent agent with its own cloud computer; one `README.md`
  holding spec, plan and status until Phase 0 merges and it splits into the three files
- `desktop-global-voice/`: desktop global voice
- `desktop-parity/`: desktop parity with Claude and ChatGPT
- `guardian-phase-3/`: Guardian phase 3
- `jev-auto-routing/`: Jev-assisted Auto model selection
- `large-file-uploads/`: large chat file uploads
- `semantic-decisions/`: semantic decision audit and Jev evaluation
- `web-ui-parity/`: web chat rendering
- `website-launch/`: website launch reference index
