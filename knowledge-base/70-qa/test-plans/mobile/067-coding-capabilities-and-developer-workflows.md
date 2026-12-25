---
id: "PLAN-mobile-067"
type: "test-plan"
title: "Mobile · 67. Coding capabilities and developer workflows"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "67"
---
# Mobile · 67. Coding capabilities and developer workflows

30 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S67.01 Explain repository structure.

- **Expected:** The agent reads the repository and explains its structure: main parts, entry points, how they fit.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.02 Find implementations.

- **Expected:** Asked where something is implemented, the agent finds the defining code and cites file and line.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.03 Find references.

- **Expected:** Asked where a symbol is used, the agent finds its references across the repository.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.04 Trace call paths.

- **Expected:** The agent traces how a call flows through the code from entry point to effect.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.05 Answer repository questions.

- **Expected:** The agent answers free-form questions about the repository by reading its files.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.06 Implement a feature.

- **Expected:** Given a feature request, the agent edits and creates files in the repository to implement it.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.07 Fix a defect.

- **Expected:** Given a defect, the agent finds the cause and edits the code to fix it.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.08 Refactor code.

- **Expected:** The agent restructures existing code across files without changing behaviour.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.09 Generate tests.

- **Expected:** The agent writes new test files or cases for existing code.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.10 Run tests.

- **Expected:** The agent runs the project's test suite and reports the result.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > open a cloud session > Changes > Commands > Run a command (labels found in the code)
- **Needs:** a cloud session with a repository and a plan that includes managed environments

## S67.11 Interpret test failures.

- **Expected:** After a test run fails, the agent reads the failure output and explains or fixes the cause.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > open a cloud session > Describe a task or ask a question (labels found in the code)
- **Needs:** a cloud session with a repository and a plan that includes managed environments

## S67.12 Run type checking.

- **Expected:** The agent runs the project's type checker and reports errors.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > open a cloud session > Changes > Commands > Run a command (labels found in the code)
- **Needs:** a cloud session with a repository and a plan that includes managed environments

## S67.13 Run linting.

- **Expected:** The agent runs the project's linter and reports findings.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > open a cloud session > Changes > Commands > Run a command (labels found in the code)
- **Needs:** a cloud session with a repository and a plan that includes managed environments

## S67.14 Build applications.

- **Expected:** The agent builds the application with the project's build command.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > open a cloud session > Changes > Commands > Run a command (labels found in the code)
- **Needs:** a cloud session with a repository and a plan that includes managed environments

## S67.16 Inspect browser behavior.

- **Expected:** The agent opens the app in a browser and inspects how it behaves (navigate, click, read, screenshot).
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** not found in the code. Searched apps/mobile for browser control in cloud-code, companion and settings/code: found only opening a pull request link in an in-app browser, no way to navigate, click or screenshot a running app.

## S67.20 Review code changes.

- **Expected:** The agent reviews the current code changes and reports issues with file/line references.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > open a cloud session > Changes, then Describe a task or ask a question (labels found in the code)
- **Needs:** a cloud session with changes and a plan that includes managed environments

## S67.22 Scan for security problems.

- **Expected:** The agent scans the code for security problems and reports them.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > open a cloud session > Describe a task or ask a question (labels found in the code)
- **Needs:** a cloud session with a repository and a plan that includes managed environments

## S67.23 Explain findings.

- **Expected:** After a review or scan, the agent explains each finding in plain language with its location.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > open a cloud session > Describe a task or ask a question (labels found in the code)
- **Needs:** a cloud session that already has a review or scan reply

## S67.24 Propose patches.

- **Expected:** The agent proposes a change as a reviewable patch before or as it applies it.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionView.tsx:446 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); apps/mobile/src/features/cloud-code/components/CloudCodeChangesSheet.tsx:148
- **Where to find it:** AGI Code > open a cloud session > Task options and usage > Mode > Plan (labels found in the code)
- **Needs:** a cloud session where the phone sets the mode, and a plan that includes managed environments

## S67.25 Apply selected patches.

- **Expected:** The user picks which of the agent's proposed patches to apply, and only those are applied.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionView.tsx:269 (quoted code not found in the file now); apps/mobile/src/features/cloud-code/components/CloudCodeChangesSheet.tsx:148; apps/mobile/src/features/cloud-code/components/CloudCodeChangesSheet.tsx:381
- **Where to find it:** AGI Code > open a cloud session > Changes > Include in the commit: > Commit and push (labels found in the code)
- **Needs:** a cloud session with a repository and changed files

## S67.26 Generate documentation.

- **Expected:** The agent writes or updates documentation (README, doc comments) from the code.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.27 Perform migrations.

- **Expected:** The agent performs a code or schema migration across the repository.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.28 Upgrade dependencies.

- **Expected:** The agent upgrades dependencies and adjusts code to the new versions.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > New session > Describe a task or ask a question (labels found in the code)
- **Needs:** a plan that includes managed environments, a GitHub account with a connected repository

## S67.29 Create commits.

- **Expected:** The agent (or user from the coding surface) commits the session's changes with a message.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** AGI Code > open a cloud session > Changes > Commit message > Commit and push (labels found in the code)
- **Needs:** a cloud session with a repository and changed files

## S67.30 Create branches.

- **Expected:** The agent creates a git branch for its work.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** not found in the code. Agent-side. The phone shows the working branch name (cloudCodeWorkspaceLabel in apps/mobile/src/features/cloud-code/presentation.ts) and lets you pick a start branch in New session (Branch heading), but I found no control to ask for a new branch and could not confirm where an agent-created branch is shown.
- **Needs:** a cloud session with a repository

## S67.31 Create pull requests.

- **Expected:** The agent opens a pull request for its branch on the code host.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** Side menu > AGI Code > open a session > Changes (branch icon, top right) > Create pull request (labels found in the code)
- **Needs:** a signed-in AGI Cloud account, and an open AGI Code session with a repository and working branch

## S67.36 Run bounded goal/completion loops.

- **Expected:** The user sets a goal and a bound (turns/time) and the agent loops until done or the bound is hit.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No turn, step or time bound control was found in apps/mobile (searched for max steps, turn limit, budget, maxTurns and time bound in src/features/cloud-code and src/features/companion/components). A goal is sent from the AGI Code session composer and can be stopped with the Stop the task control (packages/contracts/types/src/cloud-code.ts), but no bound is set on the phone.

## S67.37 Persist useful repository-specific Memory.

- **Expected:** The agent saves useful repository-specific facts to memory and reuses them in later sessions on that repository.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No repository-specific memory was found in apps/mobile. Searched for memory in src/features/cloud-code, src/features/companion, src/features/settings/code, src/features/skills and src/features/plugins, and found nothing.

## S67.38 Load repository instruction files.

- **Expected:** The agent loads the repository's instruction files (AGENTS.md, CLAUDE.md) and follows them.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No reference to AGENTS.md or CLAUDE.md, or to loading repository instruction files, was found in apps/mobile (searched the whole app folder for AGENTS, CLAUDE.md and instruction).

## S67.39 Use project-specific Skills and Plugins.

- **Expected:** The agent uses skills and plugins defined in the project and the user can see or toggle them.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionsCard.tsx:57 (quoted code not found in the file now); packages/platform/utils/src/remoteControl/codeRemoteController.ts:651; packages/platform/utils/src/remoteControl/codeRemoteController.ts:700; apps/mobile/src/features/companion/components/CodeSessionView.tsx:493 (quoted code not found in the file now); apps/mobile/src/features/companion/components/CodeSessionView.tsx:377 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Skills (or Plugins) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account; the Customize row only appears when the skills feature is switched on
