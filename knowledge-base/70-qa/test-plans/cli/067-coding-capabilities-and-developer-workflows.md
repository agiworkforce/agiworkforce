---
id: "PLAN-cli-067"
type: "test-plan"
title: "CLI · 67. Coding capabilities and developer workflows"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "67"
---
# CLI · 67. Coding capabilities and developer workflows

32 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S67.01 Explain repository structure.

- **Expected:** The agent reads the repository and explains its structure: main parts, entry points, how they fit.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder

## S67.02 Find implementations.

- **Expected:** Asked where something is implemented, the agent finds the defining code and cites file and line.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:436; apps/cli/src/features/exec/tools/mod.rs:640 (quoted code not found in the file now)
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder

## S67.03 Find references.

- **Expected:** Asked where a symbol is used, the agent finds its references across the repository.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder

## S67.04 Trace call paths.

- **Expected:** The agent traces how a call flows through the code from entry point to effect.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:436; apps/cli/src/features/exec/tools/mod.rs:640 (quoted code not found in the file now)
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder

## S67.05 Answer repository questions.

- **Expected:** The agent answers free-form questions about the repository by reading its files.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder

## S67.06 Implement a feature.

- **Expected:** Given a feature request, the agent edits and creates files in the repository to implement it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:1104; apps/cli/src/features/exec/tools/mod.rs:1125
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a copy of a git project to change

## S67.07 Fix a defect.

- **Expected:** Given a defect, the agent finds the cause and edits the code to fix it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:1104; apps/cli/src/features/exec/tools/mod.rs:1125
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a copy of a git project that has a known defect

## S67.08 Refactor code.

- **Expected:** The agent restructures existing code across files without changing behaviour.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:1104; apps/cli/src/features/exec/tools/mod.rs:1125
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a copy of a git project to change

## S67.09 Generate tests.

- **Expected:** The agent writes new test files or cases for existing code.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:1104; apps/cli/src/features/exec/tools/mod.rs:1125
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a copy of a git project with an existing test file

## S67.10 Run tests.

- **Expected:** The agent runs the project's test suite and reports the result.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder with a test suite

## S67.11 Interpret test failures.

- **Expected:** After a test run fails, the agent reads the failure output and explains or fixes the cause.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a copy of a project with a failing test

## S67.12 Run type checking.

- **Expected:** The agent runs the project's type checker and reports errors.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder with a type checker

## S67.13 Run linting.

- **Expected:** The agent runs the project's linter and reports findings.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder with a linter

## S67.14 Build applications.

- **Expected:** The agent builds the application with the project's build command.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder with a build step

## S67.15 Start development servers.

- **Expected:** The agent starts a development server and keeps it running while it continues working.
- **Code:** done. Evidence present: apps/cli/src/features/exec/tools/bash/mod.rs:74
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands"; then /tasks (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder with a development server

## S67.16 Inspect browser behavior.

- **Expected:** The agent opens the app in a browser and inspects how it behaves (navigate, click, read, screenshot).
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:1756; apps/cli/src/browser_bridge.rs:151
- **Where to find it:** agi, then /chrome (labels found in the code)
- **Needs:** A paired AGI Desktop with the AGI Chrome extension

## S67.20 Review code changes.

- **Expected:** The agent reviews the current code changes and reports issues with file/line references.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6430; apps/cli/src/review.rs:44
- **Where to find it:** agi, then /review (labels found in the code)
- **Needs:** An AGI CLI signed in; a git project with uncommitted changes

## S67.21 Review pull requests.

- **Expected:** The agent reviews a pull request (fetches its diff) and posts or shows review findings.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:788; apps/cli/src/review.rs:227; apps/cli/src/review.rs:174
- **Where to find it:** agi review --pr <number> (in a terminal) (labels found in the code)
- **Needs:** GitHub CLI signed in with access to a test pull request; --post writes a real comment, so use a test pull request only

## S67.22 Scan for security problems.

- **Expected:** The agent scans the code for security problems and reports them.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:301; apps/cli/src/claude_parity.rs:1964
- **Where to find it:** agi, then /security-review (labels found in the code)
- **Needs:** An AGI CLI signed in; a project folder

## S67.23 Explain findings.

- **Expected:** After a review or scan, the agent explains each finding in plain language with its location.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:781; apps/cli/src/review.rs:44
- **Where to find it:** agi, then /security-review (or /review) (labels found in the code)
- **Needs:** An AGI CLI signed in; a project with a known issue

## S67.24 Propose patches.

- **Expected:** The agent proposes a change as a reviewable patch before or as it applies it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6582; apps/cli/src/features/exec/tools/mod.rs:1125
- **Where to find it:** agi, then /diff-review (review the agent's changed files before they are kept) (labels found in the code)
- **Needs:** An AGI CLI signed in; a throwaway copy of a git project (the discard key is destructive)

## S67.25 Apply selected patches.

- **Expected:** The user picks which of the agent's proposed patches to apply, and only those are applied.
- **Code:** done. Evidence present: apps/cli/src/diff_model.rs:154; apps/cli/src/tui/widgets/diff_review.rs:355; apps/cli/src/tui/tui_app.rs:1298
- **Where to find it:** agi, then /diff-review (labels found in the code)
- **Needs:** An AGI CLI signed in; a throwaway copy of a git project (d twice discards an unstaged hunk and cannot be undone)

## S67.26 Generate documentation.

- **Expected:** The agent writes or updates documentation (README, doc comments) from the code.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:1104; apps/cli/src/features/exec/tools/mod.rs:1125
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands"; /init makes AGENTS.md (labels found in the code)
- **Needs:** An AGI CLI signed in; a copy of a project folder to change

## S67.27 Perform migrations.

- **Expected:** The agent performs a code or schema migration across the repository.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:1104; apps/cli/src/features/exec/tools/mod.rs:1125
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a copy of a project with migrations (do not run against a real database)

## S67.28 Upgrade dependencies.

- **Expected:** The agent upgrades dependencies and adjusts code to the new versions.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/features/exec/tools/mod.rs:1104; apps/cli/src/features/exec/tools/mod.rs:1125
- **Where to find it:** agi, then type in the box "Message AGI...  / for commands" (labels found in the code)
- **Needs:** An AGI CLI signed in; a copy of a project with a dependency to upgrade

## S67.29 Create commits.

- **Expected:** The agent (or user from the coding surface) commits the session's changes with a message.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/platform/runtime/git_tools.rs:135; apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** agi, then ask the agent in the chat to commit the staged changes (there is no /commit command; the agent runs its git_commit tool) (labels found in the code)
- **Needs:** a git repository with a staged change, and a signed-in account that can run the agent

## S67.30 Create branches.

- **Expected:** The agent creates a git branch for its work.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/platform/runtime/git_tools.rs:168
- **Where to find it:** agi, then ask the agent in the chat to create a branch (there is no branch slash command; the agent runs its git_branch_create tool) (labels found in the code)
- **Needs:** a git repository, and a signed-in account that can run the agent

## S67.32 Respond to review feedback.

- **Expected:** The agent reads review comments on a pull request and changes the code to address them.
- **Code:** done. Evidence moved: apps/cli/src/pr_feedback.rs:212; apps/cli/src/pr_feedback.rs:338; apps/cli/src/claude_parity.rs:312 (quoted code not found in the file now)
- **Where to find it:** agi, then type /pr-comments <number> to read review comments, or /autofix-pr <number> to have the agent change the code (labels found in the code)
- **Needs:** GitHub CLI signed in, a pull request with review comments, and its branch checked out

## S67.36 Run bounded goal/completion loops.

- **Expected:** The user sets a goal and a bound (turns/time) and the agent loops until done or the bound is hit.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:304; apps/cli/src/agent/chat.rs:1447
- **Where to find it:** agi --max-turns 5, then type /workflow <goal> in the chat; the turn bound also comes from agi --effort low|medium|high|max and /budget <credits> (labels found in the code)
- **Needs:** a signed-in account and a project folder

## S67.37 Persist useful repository-specific Memory.

- **Expected:** The agent saves useful repository-specific facts to memory and reuses them in later sessions on that repository.
- **Code:** done. Evidence moved: apps/cli/src/memory.rs:243; apps/cli/src/agent/prompt.rs:399 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:6330; apps/cli/src/repl/registry.rs:1990
- **Where to find it:** Type /memory add project <text> in the chat, then start agi again in the same folder and ask about it (labels found in the code)
- **Needs:** a project folder (a project root is required for the project tier)

## S67.38 Load repository instruction files.

- **Expected:** The agent loads the repository's instruction files (AGENTS.md, CLAUDE.md) and follows them.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:7799; apps/cli/src/agent/prompt.rs:396 (quoted code not found in the file now); apps/cli/src/app_server/surfaces.rs:64
- **Where to find it:** no screen of its own. Instruction files are loaded by compaction::load_instructions and the app_server surfaces code; no screen lists the loaded files was found.
- **Needs:** a test folder you create yourself, outside the project folder, and a signed-in account

## S67.39 Use project-specific Skills and Plugins.

- **Expected:** The agent uses skills and plugins defined in the project and the user can see or toggle them.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6198; apps/cli/src/skills.rs:144
- **Where to find it:** agi, then type /skills to list skills, /skills-toggle to turn them on or off, and /plugin to see plugins (labels found in the code)
- **Needs:** a test folder you create, and a signed-in account
