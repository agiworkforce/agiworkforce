---
id: "PLAN-desktop-067"
type: "test-plan"
title: "Desktop · 67. Coding capabilities and developer workflows"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "67"
---
# Desktop · 67. Coding capabilities and developer workflows

34 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S67.01 Explain repository structure.

- **Expected:** The agent reads the repository and explains its structure: main parts, entry points, how they fit.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** Code > On this device > Add a folder, then New session in that folder > Start a coding task > Explore the project (labels found in the code)
- **Needs:** Desktop app with a folder on this computer added

## S67.02 Find implementations.

- **Expected:** Asked where something is implemented, the agent finds the defining code and cites file and line.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** Code > On this device > open a session > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session

## S67.03 Find references.

- **Expected:** Asked where a symbol is used, the agent finds its references across the repository.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** Code > On this device > open a session > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session

## S67.04 Trace call paths.

- **Expected:** The agent traces how a call flows through the code from entry point to effect.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** Code > On this device > open a session > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session

## S67.05 Answer repository questions.

- **Expected:** The agent answers free-form questions about the repository by reading its files.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:436
- **Where to find it:** Code > On this device > open a session > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session

## S67.06 Implement a feature.

- **Expected:** Given a feature request, the agent edits and creates files in the repository to implement it.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:1104
- **Where to find it:** Code > On this device > open a session > Permissions (set to Auto) > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session; a writable test folder

## S67.07 Fix a defect.

- **Expected:** Given a defect, the agent finds the cause and edits the code to fix it.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:1104
- **Where to find it:** Code > On this device > open a session > Permissions (set to Auto) > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session; a test folder with a known bug

## S67.08 Refactor code.

- **Expected:** The agent restructures existing code across files without changing behaviour.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:1104
- **Where to find it:** Code > On this device > open a session > Permissions (set to Auto) > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session

## S67.09 Generate tests.

- **Expected:** The agent writes new test files or cases for existing code.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:1104
- **Where to find it:** Code > On this device > open a session > Permissions (set to Auto) > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session

## S67.10 Run tests.

- **Expected:** The agent runs the project's test suite and reports the result.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:564; apps/web/features/code/components/LocalSessionPanel.tsx:1135
- **Where to find it:** Code > On this device > open a session > Run tests (header button) (labels found in the code)
- **Needs:** Desktop app with a local folder session; a folder with a test script

## S67.11 Interpret test failures.

- **Expected:** After a test run fails, the agent reads the failure output and explains or fixes the cause.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** Code > On this device > open a session > Run tests (header button) > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app; a folder with a failing test

## S67.12 Run type checking.

- **Expected:** The agent runs the project's type checker and reports errors.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** Code > On this device > open a session > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session; a folder with a type checker

## S67.13 Run linting.

- **Expected:** The agent runs the project's linter and reports findings.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** Code > On this device > open a session > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session; a folder with a linter

## S67.14 Build applications.

- **Expected:** The agent builds the application with the project's build command.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:564
- **Where to find it:** Code > On this device > open a session > Terminal panel > New terminal (labels found in the code)
- **Needs:** Desktop app with a local folder session; a folder with a build command

## S67.15 Start development servers.

- **Expected:** The agent starts a development server and keeps it running while it continues working.
- **Code:** done. Evidence present: packages/contracts/local-runtime/src/device-steps.ts:179; apps/desktop/electron/runtime/dispatcher.ts:2397
- **Where to find it:** Code > On this device > open a session > Terminal panel > New terminal (labels found in the code)
- **Needs:** Desktop app with a local folder session; a folder with a dev server command

## S67.16 Inspect browser behavior.

- **Expected:** The agent opens the app in a browser and inspects how it behaves (navigate, click, read, screenshot).
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:1459
- **Where to find it:** Code > On this device > open a session > Browser (header button) (labels found in the code)
- **Needs:** Desktop app with a local folder session; a running local web app for the URL

## S67.17 Inspect console errors.

- **Expected:** The agent reads the browser console errors of the app under test.
- **Code:** done. Evidence present: packages/contracts/local-runtime/src/device-steps.ts:289; packages/contracts/local-runtime/src/device-steps.ts:294; apps/web/features/desktop-host/lib/device-steps.ts:216; apps/desktop/electron/browser/browserSteps.ts:53
- **Where to find it:** not found in the code. No console panel found in apps/web/features/code/components/LocalBrowserPanel.tsx. The console step exists as device_browser_console in packages/contracts/local-runtime/src/device-steps.ts:289 for the paired Chrome browser, and the user is asked before it runs. Not confirmed as a visible control.
- **Needs:** a paired Chrome browser for the agent step

## S67.18 Inspect network failures.

- **Expected:** The agent inspects failed network requests of the app under test.
- **Code:** done. Evidence present: packages/contracts/local-runtime/src/device-steps.ts:289; packages/contracts/local-runtime/src/device-steps.ts:294; apps/web/features/desktop-host/lib/device-steps.ts:216; apps/desktop/electron/browser/browserSteps.ts:53
- **Where to find it:** not found in the code. The network step exists as device_browser_network in packages/contracts/local-runtime/src/device-steps.ts:294 for the paired Chrome browser. No network panel found in LocalBrowserPanel.tsx.
- **Needs:** a paired Chrome browser for the agent step

## S67.20 Review code changes.

- **Expected:** The agent reviews the current code changes and reports issues with file/line references.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/platform/runtime/git_tools.rs:100
- **Where to find it:** Code > On this device > open a session > Continue this session (composer) > type /review (labels found in the code)
- **Needs:** Desktop app with a local folder session that has uncommitted changes

## S67.21 Review pull requests.

- **Expected:** The agent reviews a pull request (fetches its diff) and posts or shows review findings.
- **Code:** done. Evidence present: apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:987; apps/web/app/api/github/webhook/route.ts:299
- **Where to find it:** Settings > Plugins > Connectors > GitHub > Review pull requests (labels found in the code)
- **Needs:** A GitHub account with the AGI GitHub App installed on a repository, and a pull request

## S67.22 Scan for security problems.

- **Expected:** The agent scans the code for security problems and reports them.
- **Code:** done. Evidence moved: apps/cli/src/app_server/surfaces.rs:1116 (quoted code not found in the file now); apps/cli/src/app_server/developer_host.rs:1665
- **Where to find it:** Code > Cloud sessions > open a session > Continue (composer) > type /security-review (some labels not found in the code; trust the screen)
- **Needs:** A paid plan with Code, and a cloud session with a repository

## S67.23 Explain findings.

- **Expected:** After a review or scan, the agent explains each finding in plain language with its location.
- **Code:** done. Evidence present: apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:987; apps/web/app/api/github/webhook/route.ts:447
- **Where to find it:** Code > open the session after a review or scan > read the reply in the transcript (labels found in the code)
- **Needs:** A session that has run /review or /security-review

## S67.24 Propose patches.

- **Expected:** The agent proposes a change as a reviewable patch before or as it applies it.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:230 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:3011; apps/web/features/code/local-code.ts:447 (quoted code not found in the file now)
- **Where to find it:** Code > On this device > open a session > Permissions (set to Plan) > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session

## S67.25 Apply selected patches.

- **Expected:** The user picks which of the agent's proposed patches to apply, and only those are applied.
- **Code:** done. Evidence present: apps/web/features/code/components/LocalChangesPanel.tsx:76; apps/web/features/code/components/LocalChangesPanel.tsx:187; apps/desktop/electron/runtime/dispatcher.ts:3103; apps/desktop/electron/runtime/gitService.ts:623
- **Where to find it:** Code > On this device > open a session > Review changes > Stage file or Revert file (labels found in the code)
- **Needs:** Desktop app with a local folder session that has several changed files

## S67.26 Generate documentation.

- **Expected:** The agent writes or updates documentation (README, doc comments) from the code.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:1104
- **Where to find it:** Code > On this device > open a session > Continue this session (composer) (labels found in the code)
- **Needs:** Desktop app with a local folder session

## S67.27 Perform migrations.

- **Expected:** The agent performs a code or schema migration across the repository.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:1104
- **Where to find it:** Code > Add a folder (if none is open) > New session in [folder name] > type the migration task and send (labels found in the code)
- **Needs:** the desktop app and a git repository folder on this Mac

## S67.28 Upgrade dependencies.

- **Expected:** The agent upgrades dependencies and adjusts code to the new versions.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/features/exec/tools/mod.rs:1104
- **Where to find it:** Code > Add a folder (if none is open) > New session in [folder name] > type the upgrade task and send (labels found in the code)
- **Needs:** the desktop app, a folder on this Mac with a package manifest, and network access for the package registry

## S67.29 Create commits.

- **Expected:** The agent (or user from the coding surface) commits the session's changes with a message.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/platform/runtime/git_tools.rs:135
- **Where to find it:** Code > New session in [folder name] > type a commit request in the message box and send (labels found in the code)
- **Needs:** the desktop app and a git repository folder on this Mac

## S67.30 Create branches.

- **Expected:** The agent creates a git branch for its work.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/platform/runtime/git_tools.rs:168
- **Where to find it:** Code > New session in [folder name] > type a branch request in the message box and send (labels found in the code)
- **Needs:** the desktop app and a git repository folder on this Mac

## S67.31 Create pull requests.

- **Expected:** The agent opens a pull request for its branch on the code host.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalPullRequest.tsx:115; apps/web/features/code/components/LocalPullRequest.tsx:63 (quoted code not found in the file now); apps/desktop/electron/runtime/gitService.ts:241 (quoted code not found in the file now); apps/web/app/api/code/local-pull-requests/route.ts:44
- **Where to find it:** Code > [session in a folder] > Changes > Push and open a pull request (labels found in the code)
- **Needs:** a GitHub account connected to AGI, and a git folder with a GitHub remote; without the AGI GitHub App on that repository, the button opens the GitHub compare page instead

## S67.34 Work from issues or team mentions.

- **Expected:** Work starts from an issue or a team mention (e.g. @agent on GitHub or Slack) and the agent does the coding task.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** not found in the code. Code line says partial: the switch-on is an E2B sandbox gate (apps/web/lib/e2b/gate.ts). I searched apps/web for issue_comment, app_mention and mention triggers and found no UI path that starts coding from a GitHub issue or team mention.

## S67.37 Persist useful repository-specific Memory.

- **Expected:** The agent saves useful repository-specific facts to memory and reuses them in later sessions on that repository.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalMemoryControl.tsx:49; apps/web/features/code/components/LocalSessionPanel.tsx:1068; apps/desktop/electron/runtime/dispatcher.ts:3087; apps/desktop/electron/runtime/developerSessionService.ts:3429; apps/cli/src/app_server/surfaces.rs:1646; apps/cli/src/agent/prompt.rs:401 (quoted code not found in the file now)
- **Where to find it:** Code > [session in a folder] > Memory button (brain icon, tooltip Memory) > What to remember > Save to memory (labels found in the code)
- **Needs:** a folder on this computer, and memory turned on for the account (the Memory button is hidden otherwise and in remote SSH sessions)

## S67.38 Load repository instruction files.

- **Expected:** The agent loads the repository's instruction files (AGENTS.md, CLAUDE.md) and follows them.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:160 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2943; apps/cli/src/agent/prompt.rs:396 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The instruction files are loaded by the CLI loader (apps/cli/src/compaction.rs load_instructions); the desktop app path was not confirmed in the cited dispatcher lines.
- **Needs:** a folder on this computer with an AGENTS.md or CLAUDE.md file

## S67.39 Use project-specific Skills and Plugins.

- **Expected:** The agent uses skills and plugins defined in the project and the user can see or toggle them.
- **Code:** done. Evidence present: apps/web/features/code/components/LocalExtensionsControl.tsx:143; apps/web/features/code/components/LocalExtensionsControl.tsx (text found, layout changed); apps/desktop/electron/runtime/dispatcher.ts:3077; crates/agiworkforce-protocol/src/developer_session.rs:177
- **Where to find it:** Code > [session in a folder] > Skills and plugins button (sparkle icon, tooltip Skills and plugins) > turn a switch on or off (labels found in the code)
- **Needs:** the desktop app, a folder open in a local session, and a folder or account that has at least one skill or plugin
