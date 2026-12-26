---
id: "PLAN-vscode-073"
type: "test-plan"
title: "VS Code · 73. VS Code and IDE extension"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "73"
---
# VS Code · 73. VS Code and IDE extension

30 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S73.01 Sidebar chat view.

- **Expected:** An AGI Workforce view in the VS Code sidebar hosts a chat that sends turns and streams replies.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:966; apps/extension-vscode/src/core/chatSetup.ts:62; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5386
- **Where to find it:** Activity Bar > AGI Code icon, then the message box (labels found in the code)
- **Needs:** a signed-in AGI account or an API key (the code does not state this as a prerequisite; not verified)

## S73.02 Editor-adjacent chat.

- **Expected:** Chat can open as an editor tab beside code (and @agi in VS Code native Chat).
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1130; apps/extension-vscode/src/providers/chatEditorPanel.ts:69; apps/extension-vscode/src/features/chat-participant/chatParticipant.ts:669
- **Where to find it:** Command Palette > AGI Code: Open Chat in Editor (also the editor title bar on a file tab) (labels found in the code)

## S73.03 Session picker.

- **Expected:** The user can list previous sessions (local and cloud) and reopen one.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1628; apps/extension-vscode/src/features/trees/conversationTreeProvider.ts:100 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:1498
- **Where to find it:** AGI Code header > Chats (clock icon) > Local tab; or Command Palette > AGI Code: Show Sessions History (labels found in the code)
- **Needs:** at least one earlier local session and, for cloud, a signed-in account

## S73.04 Repository/workspace association.

- **Expected:** Sessions are tied to the open workspace folder: the runtime runs in that folder and history is listed per folder.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2442 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5051
- **Where to find it:** no screen of its own. The code lists threads from every open workspace folder (conversationTreeProvider), so the check is that each row names its own folder.
- **Needs:** two local folders open in one window, with a session in each

## S73.05 Active-file context.

- **Expected:** The active editor file is attached to each turn as context (shown as a removable chip).
- **Code:** done. Evidence present: apps/extension-vscode/src/data/composerContext.ts:459; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5401
- **Where to find it:** Message box: a file-name chip appears by itself when a file is open (labels found in the code)

## S73.06 Selected-code context.

- **Expected:** Selected code in the editor is attached to the turn (chip) and selection commands (Explain, Send Selection) exist.
- **Code:** done. Evidence present: apps/extension-vscode/src/data/composerContext.ts:587; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5393; apps/extension-vscode/src/core/commandSetup.ts:1145; apps/extension-vscode/src/data/contextExclusion.ts:89; apps/extension-vscode/src/__tests__/contextExclusion.test.ts:19
- **Where to find it:** Editor right-click > AGI Code > Explain Selection (and AGI Code > Send Selection to a New Chat) (labels found in the code)

## S73.07 Unsaved-buffer context.

- **Expected:** Unsaved edits in open buffers (including untitled files) reach the model rather than the stale saved file.
- **Code:** done. Evidence moved: apps/extension-vscode/src/data/composerContext.ts:163 (quoted code not found in the file now); apps/extension-vscode/src/data/composerContext.ts:572
- **Where to find it:** no screen of its own. Attaching a dirty or untitled buffer is automatic; the setting to save before send defaults to off, so the unsaved text is what is sent.
- **Needs:** a code file you can edit

## S73.08 File mentions.

- **Expected:** Typing @ in the composer searches workspace files and attaches the chosen file content to the turn.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8545; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1554; apps/extension-vscode/src/features/chat-participant/promptReferences.ts:209
- **Where to find it:** Chat composer: type @ followed by a file name; the list is titled "Workspace files and symbols" (labels found in the code)
- **Needs:** a workspace with files

## S73.09 Symbol mentions.

- **Expected:** @ search also offers workspace symbols, attaching only the symbol's file range.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:8545; apps/extension-vscode/src/data/mentionSearch.ts:106
- **Where to find it:** Chat composer: type @ then a function or class name; list items read "<name> · <kind> · <path>" (labels found in the code)
- **Needs:** a workspace whose language has a VS Code symbol provider (for example TypeScript); without one only files appear (per the code comment)

## S73.10 Diagnostics context.

- **Expected:** Editor diagnostics (problems) for the active file are attached as context, and errors can be explained or fixed from the editor.
- **Code:** done. Evidence present: apps/extension-vscode/src/data/composerContext.ts:333; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5393
- **Where to find it:** Chat composer chip "{count} problems" (appears by itself); editor right-click > AGI Code > Explain Error (labels found in the code)
- **Needs:** a file with at least one error or warning

## S73.11 Inline suggestions.

- **Expected:** Ghost-text inline code suggestions appear while typing and can be accepted with Tab.
- **Code:** done. Evidence moved: apps/extension-vscode/package.json:66; apps/extension-vscode/src/core/providerSetup.ts:106; apps/extension-vscode/src/features/inline-completions/inlineCompletionProvider.ts:193 (quoted code not found in the file now)
- **Where to find it:** VS Code Settings (Cmd+,) > search "ghost-text inline completions" > turn on AGI Code inline completions (off by default); then type in any code file (labels found in the code)
- **Needs:** the setting turned on in your user settings, a signed-in account or AGI API key, and a trusted workspace

## S73.12 Inline edits.

- **Expected:** Selecting code and running Fix/Refactor rewrites that code in place in the editor.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1150; apps/extension-vscode/src/platform/applyEdit.ts:50 (quoted code not found in the file now)
- **Where to find it:** Select code > right-click > AGI Code > Fix Issue or Refactor Code; then "Accept" above the change in the file (labels found in the code)
- **Needs:** a trusted workspace and a signed-in account or key

## S73.13 Native diff review.

- **Expected:** Proposed or applied changes can be reviewed in VS Code's own diff editor.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1928; apps/extension-vscode/src/features/path-links/index.ts:95
- **Where to find it:** The question above the message box > the comparison button (opens VS Code's diff editor); after a turn, "Review" on the list of changed files (labels found in the code)
- **Needs:** a file the agent can edit, in a trusted workspace

## S73.14 Hunk acceptance.

- **Expected:** Individual hunks of a proposed change can be accepted or rejected separately.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7188; apps/extension-vscode/src/features/permissions/proposedChangeReview.ts:90; apps/extension-vscode/src/features/permissions/proposedChangeReview.ts:142; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3460
- **Where to find it:** The question above the message box > the comparison button, then revert parts in VS Code's diff editor and allow (labels found in the code)
- **Needs:** an edit that has more than one separate block

## S73.15 Apply patch.

- **Expected:** A suggested code block can be applied to the file as a reviewable patch and accepted.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2281; apps/extension-vscode/src/providers/diffDecorationProvider.ts:375
- **Where to find it:** Chat code block > "Apply" button (shows on hover); then the editor's "Accept" link above the change (labels found in the code)
- **Needs:** an open file in the editor (without one the chat shows a warning to open a file)

## S73.16 Terminal integration.

- **Expected:** The extension works with the integrated terminal: run/suggest/explain commands and continue a session in a terminal.
- **Code:** done. Evidence present: apps/extension-vscode/src/providers/terminalProvider.ts:357; apps/extension-vscode/src/providers/terminalProvider.ts:144; apps/extension-vscode/src/core/commandSetup.ts:494
- **Where to find it:** Command Palette > AGI Code: Run Terminal Command; terminal right-click > AGI Code: Add Terminal Output to Chat; AGI Code: Continue This Session in the Terminal (labels found in the code)
- **Needs:** a shell terminal (shell integration helps capture output)

## S73.17 Command-palette actions.

- **Expected:** Extension actions are available from the Command Palette.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:93; apps/extension-vscode/src/core/commandSetup.ts:1130
- **Where to find it:** Command Palette (Cmd+Shift+P) > type "AGI Code:" (labels found in the code)

## S73.18 Keyboard bindings.

- **Expected:** Key actions have default keyboard shortcuts.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:1485; apps/extension-vscode/src/core/commandSetup.ts:1145
- **Where to find it:** Keyboard shortcuts: Cmd+K Cmd+S and search "AGI Code"; defaults include Cmd+Shift+A (AGI Code: Open Chat), Cmd+Shift+Alt+E (AGI Code: Explain Selection) and Alt+F5 (AGI Code: Next Change) (labels found in the code)
- **Needs:** none (Explain needs a selection)

## S73.19 Status-bar indicators.

- **Expected:** A status-bar item shows the current model and agent mode and opens the model picker.
- **Code:** done. Evidence present: apps/extension-vscode/src/extension.ts:404; apps/extension-vscode/src/core/statusBar.ts:3
- **Where to find it:** Status bar, bottom right: the AGI item showing the model and mode; click it to open the model picker (AGI Code: Select Model) (labels found in the code)

## S73.20 Model and permission controls.

- **Expected:** The user can pick the model and the agent permission mode (and effort) from the extension.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1302; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1037 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5398
- **Where to find it:** Message box: the mode button and, beside it, the model button "Auto" with Reasoning effort at the bottom of its menu; palette: AGI Code: Choose Agent Mode, AGI Code: Set Reasoning Effort, AGI Code: Select Model (labels found in the code)
- **Needs:** a plan that allows the model choice; the effort list appears only for models that take it

## S73.21 Task and approval notifications.

- **Expected:** Pending approvals and finished tasks are signalled even when the chat view is hidden, and approvals can be answered.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:166; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:973 (quoted code not found in the file now)
- **Where to find it:** Switch to another app while a task runs; a VS Code notification appears with "Allow once", "Deny" and "Open chat"; the Activity Bar icon also shows a badge (labels found in the code)
- **Needs:** a task that needs approval, and the VS Code window not focused

## S73.22 Project instructions.

- **Expected:** Project instruction files (AGENTS.md, CLAUDE.md, .agiworkforce/instructions.md) apply to turns in the session folder and can be viewed from the extension.
- **Code:** done. Evidence present: apps/extension-vscode/src/data/projectInstructions.ts:14; apps/extension-vscode/src/features/trees/contextPanelProvider.ts:149
- **Where to find it:** Command Palette > AGI Code: Show Instructions; or AGI Code: Open Settings > "Instructions & editor" (labels found in the code)
- **Needs:** a folder you can edit with AGENTS.md, CLAUDE.md or .agiworkforce/instructions.md

## S73.23 MCP/Skill/Plugin settings.

- **Expected:** The user can view and manage MCP servers, skills and plugins from the extension.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:793; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:841; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:470
- **Where to find it:** More actions (…) in the AGI Code header > Customize > MCP servers / Skills / Plugins / Hooks; or Command Palette > AGI Code: Show MCP Servers, AGI Code: Show Skills, AGI Code: Show Plugins, AGI Code: Show Hooks (labels found in the code)
- **Needs:** none to view; adding a server, skill or plugin runs code, so only view it in testing

## S73.24 Shared session with CLI/desktop.

- **Expected:** A session can move between VS Code and the terminal CLI (continue a CLI session here; continue this chat in the terminal).
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1482; apps/extension-vscode/src/core/commandSetup.ts:608
- **Where to find it:** Command Palette > AGI Code: Continue CLI Session Here (CLI session into VS Code); Command Palette > AGI Code: Continue This Session in the Terminal (chat session into a terminal) (labels found in the code)
- **Needs:** the AGI CLI installed (AGI Code: Install AGI CLI) and a session already started

## S73.25 Remote workspace support.

- **Expected:** The extension works in Remote-SSH/tunnel workspaces by running on the remote host.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:19; apps/extension-vscode/src/platform/remoteEnvironment.ts:18; apps/extension-vscode/src/extension.ts:120; apps/extension-vscode/src/core/commandSetup.ts:959
- **Where to find it:** no screen of its own. extensionKind is workspace, so the extension runs on the remote host; the Remote-SSH connect step is VS Code's own and not verified here.
- **Needs:** an SSH host you can reach with Remote-SSH, with the AGI CLI installed there

## S73.26 Container/WSL support where offered.

- **Expected:** The extension works in dev containers and WSL windows.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:19; apps/extension-vscode/src/platform/remoteEnvironment.ts:19; apps/extension-vscode/src/core/commandSetup.ts:959
- **Where to find it:** In a dev container window, Command Palette (Cmd+Shift+P) > AGI Code: Check the CLI in This Environment. WSL is Windows only, so on a Mac only the dev container case applies. (labels found in the code)
- **Needs:** a dev container set up on this Mac (Docker or a container host) and the AGI CLI installed inside it

## S73.27 Workspace-trust experience.

- **Expected:** In an untrusted workspace the extension limits risky features, explains why, and links to Manage Trust.
- **Code:** done. Evidence moved: apps/extension-vscode/package.json:54; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3760; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:744 (quoted code not found in the file now)
- **Where to find it:** Open a folder in VS Code and choose Don't Trust in VS Code's Restricted Mode prompt (VS Code's own dialog). Then AGI Code sidebar view > Review this workspace first. > Manage trust. (labels found in the code)
- **Needs:** a folder opened as untrusted (Restricted Mode)

## S73.28 Webview error and loading states.

- **Expected:** The chat webview shows loading, setup-needed and error states with a retry.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3123; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1509
- **Where to find it:** AGI Code sidebar view > Developer runtime needs setup (runtime status panel) > Open setup / Try again. The loading text is Checking the workspace developer runtime… (labels found in the code)
- **Needs:** no AGI CLI available for the folder, to reach the setup state; a network drop or sign-in failure is needed for an error state

## S73.29 Extension update flow.

- **Expected:** The extension tells users when an update is needed or available and what changed, and lets them update.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/errorPresentation.ts:174; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1913; apps/extension-vscode/src/core/hostNotices.ts:9
- **Where to find it:** VS Code Extensions view > AGI Code > Update (VS Code's own control), then reload the window. The notice reads as product name was updated to version, with a button What’s new. A required update appears as a chat error in AGI Code sidebar. (labels found in the code)
- **Needs:** an earlier AGI Code version installed before the newer one, and a browser for What’s new; the required-update case needs the server to reject the current client version

## S73.30 IDE-version compatibility messaging.

- **Expected:** Users on an unsupported VS Code version (or a fork without needed APIs) are told what is incompatible.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/hostNotices.ts:28; apps/extension-vscode/src/extension.ts:427
- **Where to find it:** Shown once on startup in a VS Code build that has no native Chat view. The notice reads AGI Code: [app name] [version] has no native Chat view, so @agi is not available here. Chat runs in the AGI Code sidebar instead. Button: Open chat. (labels found in the code)
- **Needs:** a VS Code build or fork without the native Chat view; the notice shows only once per install
