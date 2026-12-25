---
id: "PLAN-vscode-007"
type: "test-plan"
title: "VS Code · 7. Layout systems"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "7"
---
# VS Code · 7. Layout systems

14 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S7.01 Centered new-chat layout.

- **Expected:** An empty new chat shows its start view (greeting, prompt entry or suggestions) centred in the available area rather than an empty transcript.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2147; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2369 (quoted code not found in the file now); apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code (sidebar) > New chat (+) button in the header (labels found in the code)

## S7.02 Reading-width conversation layout.

- **Expected:** Message text is constrained to a readable column width that stays centred when the window is wide.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:520 (quoted code not found in the file now)
- **Where to find it:** AGI Code (sidebar) > Sessions (clock icon in the header) > open a conversation that has replies (labels found in the code)
- **Needs:** a conversation with at least one reply

## S7.04 Conversation plus artifact split view.

- **Expected:** An artifact opens in its own pane beside the conversation so both are visible and usable at once.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/artifacts/artifactActions.ts:135; apps/extension-vscode/src/core/commandSetup.ts:2645
- **Where to find it:** Command Palette > Code: Show Artifacts > choose an artifact under 'Open an artifact…' (labels found in the code)
- **Needs:** a conversation that has produced an artifact

## S7.07 Conversation plus code workspace.

- **Expected:** A coding session shows the conversation alongside the code workspace (changes, diffs, terminal or editor) in one view.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/chatSetup.ts:62; apps/extension-vscode/src/core/commandSetup.ts:1130
- **Where to find it:** AGI Code (sidebar) beside the editor, or Command Palette > Code: Open Chat in Editor, with Code: Git Diff for changes (labels found in the code)
- **Needs:** a project folder open in VS Code, optionally a git repository with changes

## S7.08 Multi-session tiled layout.

- **Expected:** Two or more live sessions are visible side by side in one window, each independently usable.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1130; apps/extension-vscode/src/providers/chatEditorPanel.ts:68
- **Where to find it:** Command Palette > Code: Open Chat in Editor (run twice), then drag one 'AGI Chat' tab to the side of the other (labels found in the code)
- **Needs:** a signed-in account to send messages

## S7.09 Stacked-session layout.

- **Expected:** Several live sessions can be stacked one above another in one window, each independently usable.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1130; apps/extension-vscode/src/providers/chatEditorPanel.ts:68
- **Where to find it:** Command Palette > Code: Open Chat in Editor (run twice), then drag one 'AGI Chat' tab to the bottom edge of the editor area (labels found in the code)
- **Needs:** a signed-in account to send messages

## S7.12 Collapsible secondary navigation.

- **Expected:** Secondary navigation (conversation list, menus) can be collapsed out of the way and reopened.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2928; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3005; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6455
- **Where to find it:** AGI Code (sidebar) > Sessions (clock icon in the header) > Close (labels found in the code)

## S7.13 Dockable panels.

- **Expected:** Panels can be moved to a different edge or region of the window (docked) and stay there.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/chatSetup.ts:62; apps/extension-vscode/package.json:953; apps/extension-vscode/src/core/commandSetup.ts:1130
- **Where to find it:** AGI Code in the Activity Bar > drag the AGI Code panel to the right side bar or the bottom panel (labels found in the code)

## S7.14 Detachable desktop panels.

- **Expected:** A panel of the desktop app can be torn off into its own OS window and used there.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/chatSetup.ts:62; apps/extension-vscode/package.json:953; apps/extension-vscode/src/core/commandSetup.ts:1130
- **Where to find it:** Command Palette > Code: Open Chat in Editor, then right-click the 'AGI Chat' tab and move it to a new window using VS Code's tab menu (labels found in the code)
- **Needs:** a signed-in account to send messages

## S7.15 Full-screen editor.

- **Expected:** An editor (prompt, document or source) can take over the whole screen for focused editing and return to the chat.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/artifacts/artifactActions.ts:135; apps/extension-vscode/src/core/commandSetup.ts:2645
- **Where to find it:** not found in the code. Searched apps/extension-vscode for 'Full screen', 'Fullscreen', 'Maximi' and 'Expand' in package.json and src; no extension command or control for a full-screen editor was found, only VS Code's own window or Zen Mode.

## S7.20 Persistent bottom composer.

- **Expected:** The composer stays anchored at the bottom of the chat while the transcript scrolls above it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:592; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3292; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code (sidebar) > the 'Describe a task…' box at the bottom (labels found in the code)
- **Needs:** a conversation with enough messages to scroll

## S7.21 Composer expansion for long prompts.

- **Expected:** The composer grows (or opens a larger editor) as a long prompt is typed, instead of staying one line.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5140; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3344
- **Where to find it:** AGI Code (sidebar) > the 'Describe a task…' box at the bottom (labels found in the code)

## S7.22 Scrollable transcript independent from side panels.

- **Expected:** The transcript scrolls in its own region, so scrolling it does not move side panels, header or composer (and vice versa).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:592; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5140
- **Where to find it:** AGI Code (sidebar) > open a conversation with many messages > scroll the transcript (labels found in the code)
- **Needs:** a conversation with many messages

## S7.30 Layout restoration between visits.

- **Expected:** Layout choices the user made (sidebar collapsed, panel widths, open panels) come back on the next visit.
- **Code:** done. Evidence present: apps/extension-vscode/src/providers/chatEditorPanel.ts:143; apps/extension-vscode/src/extension.ts:366; apps/extension-vscode/src/providers/chatEditorPanel.ts:69
- **Where to find it:** AGI Code (sidebar) > the usage banner's 'Collapse meter' button (×), then reload VS Code (labels found in the code)
- **Needs:** a signed-in account that shows the usage banner
