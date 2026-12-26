# docs/specs

One directory per substantial feature or change, named for the feature.

- `spec.md`, what, why, requirements, acceptance criteria, non-goals
- `plan.md`, approach, affected surfaces, migrations, rollout, risks
- `tasks.md`, the executable work

Add `research.md`, `data-model.md` or `contracts/` only when the work needs
them. A cross-platform feature gets one spec, not one per surface. When the work
ships, the spec goes away, git keeps it.

## Current specs

Checked 2026-12-12 against origin/main `241fadb64b` for the folders listed here as checked.

- `ads-pilot/`: the sponsored-card pilot; built and merged to main with every switch off, the
  switch-on list in `build-plan.md` is the open work

- `agi-agents/`: persistent personal and team agents (identity, thread, memory, schedules,
  inbox, delegation); one `README.md` holding spec and plan, with `tasks.md`. Phase 1 is merged
  except the mobile package; Phases 2 to 4 are open
- `agi-code-cloud-parity/`: AGI Code cloud sessions at Claude's level; most items still open
- `chrome-leader-parity/`: AGI Extension at the level of Claude, ChatGPT, Perplexity, Gemini and
  Merlin in Chrome; one `spec.md` with the side-by-side task and requirements R1 to R14
- `ceo-dashboard/`: the founder console at `/admin`; one `README.md` holding spec, plan and status
  until phase 1 merges
- `chat-home-starters/`: starters, Upgrade and the composer row on the chat home; one `README.md` until it merges
- `cloud-computer-agent/`: a persistent agent with its own cloud computer; one `README.md`
  holding spec, plan and status; Phase 0 is merged to main with the flag off, and the split into
  three files is still to do, as the later phases are open
- `desktop-global-voice/`: desktop global voice; the Electron app dictates into other apps on macOS,
  the Tauri shell still refuses
- `desktop-parity/`: desktop parity with Claude and ChatGPT
- `guardian-phase-3/`: Guardian phase 3
- `jev-auto-routing/`: Jev-assisted Auto model selection
- `large-file-uploads/`: large chat file uploads
- `mcp-runtime-upgrade/`: MCP Tasks, Skills over MCP and Code Mode on the hosted runtime; one
  `README.md` holding sources, audit, design and per-surface state; wave 1 (Tasks) built on a
  branch, waves 2 and 3 open
- `semantic-decisions/`: semantic decision audit and Jev evaluation
- `web-ui-parity/`: web chat rendering

## Historical, pending removal

- `website-launch/`: record of the September 2026 website launch preparation, not a feature in
  progress. It stays until its live citers point elsewhere: `audit/prior-audits/website-launch/`,
  `audit/README.md`, `docs/README.md`, `.claude/agents/release/launch-operations-manager.md`,
  `audit/live-check/codex-live-verification-queue.md` and
  `docs/work/public-readiness-audit-2026-11-22.md`. Its index names the current owners.
