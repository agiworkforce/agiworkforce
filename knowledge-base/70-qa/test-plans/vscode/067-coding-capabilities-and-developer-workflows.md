---
id: "PLAN-vscode-067"
type: "test-plan"
title: "VS Code · 67. Coding capabilities and developer workflows"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "67"
---
# VS Code · 67. Coding capabilities and developer workflows

31 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S67.01 Explain repository structure.

- **Expected:** The agent reads the repository and explains its structure: main parts, entry points, how they fit.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.02 Find implementations.

- **Expected:** Asked where something is implemented, the agent finds the defining code and cites file and line.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.03 Find references.

- **Expected:** Asked where a symbol is used, the agent finds its references across the repository.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.04 Trace call paths.

- **Expected:** The agent traces how a call flows through the code from entry point to effect.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.05 Answer repository questions.

- **Expected:** The agent answers free-form questions about the repository by reading its files.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.06 Implement a feature.

- **Expected:** Given a feature request, the agent edits and creates files in the repository to implement it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:1104
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.07 Fix a defect.

- **Expected:** Given a defect, the agent finds the cause and edits the code to fix it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:1104; apps/extension-vscode/src/core/commandSetup.ts:1149
- **Where to find it:** Select code in an editor, then Command Palette > "AGI Code: Fix Issue" (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up, and a file with a defect

## S67.08 Refactor code.

- **Expected:** The agent restructures existing code across files without changing behaviour.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:1104; apps/extension-vscode/src/core/commandSetup.ts:1153
- **Where to find it:** Select code in an editor, then Command Palette > "AGI Code: Refactor Code" (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.09 Generate tests.

- **Expected:** The agent writes new test files or cases for existing code.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:1104; apps/extension-vscode/src/core/commandSetup.ts:1157
- **Where to find it:** Select code in an editor, then Command Palette > "AGI Code: Generate Tests" (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.10 Run tests.

- **Expected:** The agent runs the project's test suite and reports the result.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:564; apps/extension-vscode/src/core/commandSetup.ts:1694
- **Where to find it:** Command Palette > "AGI Code: Run Tests" (labels found in the code)
- **Needs:** a trusted workspace folder with a test suite

## S67.11 Interpret test failures.

- **Expected:** After a test run fails, the agent reads the failure output and explains or fixes the cause.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder with a failing test

## S67.12 Run type checking.

- **Expected:** The agent runs the project's type checker and reports errors.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.13 Run linting.

- **Expected:** The agent runs the project's linter and reports findings.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.14 Build applications.

- **Expected:** The agent builds the application with the project's build command.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.15 Start development servers.

- **Expected:** The agent starts a development server and keeps it running while it continues working.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:544
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder with a dev server script, with the developer runtime set up

## S67.16 Inspect browser behavior.

- **Expected:** The agent opens the app in a browser and inspects how it behaves (navigate, click, read, screenshot).
- **Code:** partial. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:1459
- **Known to be unfinished:** Needs a CLI-side browser pairing without AGI Desktop (c-cli lane); VS Code has nothing of its own to add.
- **Where to find it:** not found in the code. Searched apps/extension-vscode/src for "browser" and for "Inspect browser" and browser pairing; no control for agent browser inspection was found. The plan says it needs CLI-side browser pairing outside AGI Desktop.
- **Needs:** a browser-driven app to inspect

## S67.20 Review code changes.

- **Expected:** The agent reviews the current code changes and reports issues with file/line references.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:985 (quoted code not found in the file now); apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now)
- **Where to find it:** Command Palette > "AGI Code: Code Review" with a file open; with no file open the same command offers to review the local changes (labels found in the code)
- **Needs:** an open file for the first part; a repository with uncommitted changes for the last part

## S67.21 Review pull requests.

- **Expected:** The agent reviews a pull request (fetches its diff) and posts or shows review findings.
- **Code:** done. Evidence present: apps/extension-vscode/src/extension.ts:292; apps/extension-vscode/src/features/editor-utilities/editorUtilities.ts:171
- **Where to find it:** Command Palette > "AGI Code: Review a Pull Request" (labels found in the code)
- **Needs:** a repository with a pull request or branch, and GitHub access

## S67.22 Scan for security problems.

- **Expected:** The agent scans the code for security problems and reports them.
- **Code:** done. Evidence present: apps/extension-vscode/src/extension.ts:302; apps/extension-vscode/src/features/editor-utilities/editorUtilities.ts:187
- **Where to find it:** Command Palette > "AGI Code: Security Review of Pending Changes" (labels found in the code)
- **Needs:** a repository with pending changes

## S67.23 Explain findings.

- **Expected:** After a review or scan, the agent explains each finding in plain language with its location.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:985 (quoted code not found in the file now); apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now)
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a repository with changes to review

## S67.24 Propose patches.

- **Expected:** The agent proposes a change as a reviewable patch before or as it applies it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2250; apps/extension-vscode/src/providers/diffDecorationProvider.ts:294
- **Where to find it:** AGI Code chat > mode "Ask first", then ask for an edit; the proposal shows in the question above the message box and, with one press, in the editor (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.25 Apply selected patches.

- **Expected:** The user picks which of the agent's proposed patches to apply, and only those are applied.
- **Code:** done. Evidence present: apps/extension-vscode/src/providers/diffDecorationProvider.ts:175; apps/extension-vscode/src/core/commandSetup.ts:1086
- **Where to find it:** In the editor, above a change: "Keep" or "Undo" for lines a reply wrote, "Accept" or "Reject" for a proposed change; or Command Palette > "AGI Code: Accept Current Diff" (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up, and proposed changes

## S67.26 Generate documentation.

- **Expected:** The agent writes or updates documentation (README, doc comments) from the code.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:1104; apps/extension-vscode/src/core/commandSetup.ts:1161
- **Where to find it:** Select code in an editor, then Command Palette > "AGI Code: Generate Docs" (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.27 Perform migrations.

- **Expected:** The agent performs a code or schema migration across the repository.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:1104
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.28 Upgrade dependencies.

- **Expected:** The agent upgrades dependencies and adjusts code to the new versions.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/features/exec/tools/mod.rs:1104
- **Where to find it:** Command Palette > "AGI Code: Open Chat", then the message box (labels found in the code)
- **Needs:** a trusted workspace folder open, with the developer runtime set up

## S67.29 Create commits.

- **Expected:** The agent (or user from the coding surface) commits the session's changes with a message.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1634; apps/extension-vscode/src/core/commandSetup.ts:1649
- **Where to find it:** Command Palette > AGI Code: Git Commit (labels found in the code)
- **Needs:** a git repository open in VS Code with uncommitted changes

## S67.30 Create branches.

- **Expected:** The agent creates a git branch for its work.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/cli/src/platform/runtime/git_tools.rs:168
- **Where to find it:** Command Palette > AGI Code: New Session in a Worktree (or AGI Code: Session Worktrees, then a name) (labels found in the code)
- **Needs:** a git repository open in VS Code

## S67.31 Create pull requests.

- **Expected:** The agent opens a pull request for its branch on the code host.
- **Code:** done. Evidence present: apps/cli/src/app_server/pull_request.rs:188; apps/extension-vscode/src/features/surfaces/pullRequest.ts:54
- **Where to find it:** Command Palette > AGI Code: Create Pull Request (labels found in the code)
- **Needs:** a branch with commits and an account on the code host (the exact account requirement was not checked)

## S67.37 Persist useful repository-specific Memory.

- **Expected:** The agent saves useful repository-specific facts to memory and reuses them in later sessions on that repository.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/repositoryMemory.ts:9
- **Where to find it:** Command Palette > AGI Code: Remember for This Repository (labels found in the code)
- **Needs:** a trusted workspace folder that is a repository

## S67.38 Load repository instruction files.

- **Expected:** The agent loads the repository's instruction files (AGENTS.md, CLAUDE.md) and follows them.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1523; apps/extension-vscode/src/integrations/localRuntimeClient.ts:950 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2690; apps/extension-vscode/src/integrations/localRuntimeClient.ts:2122; apps/cli/src/agent/prompt.rs:396 (quoted code not found in the file now)
- **Where to find it:** More actions (the "..." button at the top of the sidebar) > Customize > Instructions (labels found in the code)
- **Needs:** a workspace folder with AGENTS.md or CLAUDE.md

## S67.39 Use project-specific Skills and Plugins.

- **Expected:** The agent uses skills and plugins defined in the project and the user can see or toggle them.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:2309 (quoted code not found in the file now); apps/extension-vscode/src/integrations/localRuntimeClient.ts:2136
- **Where to find it:** Command Palette > AGI Code: Show Skills (or More actions > Customize > Skills, or type /skills in the chat box) (labels found in the code)
- **Needs:** a workspace folder with project skills; a second check needs a chat question
