---
id: "PLAN-vscode-008"
type: "test-plan"
title: "VS Code · 8. Basic interactive elements"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "8"
---
# VS Code · 8. Basic interactive elements

31 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S8.01 Primary buttons.

- **Expected:** The main action in a view uses a visually emphasised primary button style, applied in shipped UI, whose label meets contrast on its fill.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1163; apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1581; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Open Settings (gear) in the title bar of the AGI Code view > Runtime > Open config.toml (labels found in the code)

## S8.02 Secondary buttons.

- **Expected:** A less prominent secondary (outline/ghost) button style exists and is used beside primary actions in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:627; apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1360; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Open Settings (gear) in the title bar of the AGI Code view > General > Model preference > Choose (labels found in the code)

## S8.03 Destructive buttons.

- **Expected:** Irreversible actions use a distinct destructive button style (danger colour before hover) whose label meets contrast.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:982
- **Where to find it:** Chat > send a task that needs a permission > "Deny" in the question above the message box (labels found in the code)
- **Needs:** a workspace folder open; an AGI runtime that is set up so the agent asks for approval

## S8.04 Icon-only buttons.

- **Expected:** Icon-only buttons exist in shipped UI and each carries an accessible name (aria-label or equivalent).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2934; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2928; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:6455
- **Where to find it:** Chat header, top right: the icon buttons Chats (clock), New chat (plus) and More actions (three dots) (labels found in the code)
- **Needs:** none; VoiceOver for the name check

## S8.07 Button groups.

- **Expected:** Related buttons are grouped into a labelled button group in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1273; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Open Settings (gear) in the title bar of the AGI Code view > left list with the group labels Workspace, Integrations and Account (labels found in the code)

## S8.08 Text links.

- **Expected:** Links in text are visibly styled as links and open their destination when activated.
- **Code:** done. Evidence present: apps/extension-vscode/src/webview/render.ts:18; apps/extension-vscode/src/webview/render.ts:166
- **Where to find it:** Chat > a reply that contains a web address shown as a link (path not confirmed in the code; trust the screen)
- **Needs:** a reply that contains a link (the agent decides this)

## S8.09 Text inputs.

- **Expected:** Single-line text inputs with a visible label or accessible name are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3041; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Open Settings (gear) in the title bar of the AGI Code view > General > Model preference (text box beside the Choose button) (labels found in the code)

## S8.10 Multiline inputs.

- **Expected:** A multi-line text area that accepts newlines is used in shipped UI (e.g. the composer).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3344; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:5140
- **Where to find it:** Chat > message box at the bottom (placeholder Describe a task. @ adds files, / runs commands) (labels found in the code)

## S8.11 Search fields.

- **Expected:** A search field (search semantics, placeholder or label, filters as typed or on submit) is used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3041; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3043; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Chat header > Chats (clock) > search box Search chats (labels found in the code)
- **Needs:** a few saved chats

## S8.12 Password fields.

- **Expected:** Secret entry (passwords, API keys, tokens) uses a masked field in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1267; apps/extension-vscode/src/core/commandSetup.ts:1259
- **Where to find it:** Command Palette (Cmd+Shift+P) > AGI Code: Set API Key (labels found in the code)
- **Needs:** none; use a test string, not a real key

## S8.16 Switches.

- **Expected:** Switches (immediate on/off settings with switch semantics) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1407; apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1411
- **Where to find it:** Open Settings (gear) in the title bar of the AGI Code view > General > Extended thinking (labels found in the code)

## S8.17 Segmented controls.

- **Expected:** A segmented control (a small set of mutually exclusive options shown as joined segments) is used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3036; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2376; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Chat header > Chats (clock) > Local | Cloud at the top of the sheet (labels found in the code)
- **Needs:** a Cloud account to see Cloud sessions (I did not check what the Cloud list shows without one)

## S8.18 Single-select menus.

- **Expected:** A single-select menu (choose one value from a list) is used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1375; apps/extension-vscode/src/core/commandSetup.ts:816
- **Where to find it:** Open Settings (gear) in the title bar of the AGI Code view > General > Approval mode (labels found in the code)

## S8.19 Searchable comboboxes.

- **Expected:** A searchable combobox (type to filter a list, then pick one, with listbox semantics or keyboard navigation) is used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:816; apps/extension-vscode/src/core/commandSetup.ts:839
- **Where to find it:** Chat > message box at the bottom > type @ (labels found in the code)
- **Needs:** a workspace folder open

## S8.22 Numeric steppers.

- **Expected:** A numeric stepper (number field with increment/decrement) is used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1491; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Open Settings (gear) in the title bar of the AGI Code view > General > Context lines (labels found in the code)

## S8.29 File inputs.

- **Expected:** A file input (choose files from the device) is used in shipped UI.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1243 (quoted code not found in the file now); apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Chat > + (Attach or use tools) at the bottom left of the message box > Attach workspace files (labels found in the code)
- **Needs:** a workspace folder open; a file to attach

## S8.30 Upload dropzones.

- **Expected:** An upload drop zone accepts files dragged onto it and shows a drag-over state.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7720; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2817
- **Where to find it:** Chat > drag a file from Finder onto the message box at the bottom (placeholder Describe a task. @ adds files, / runs commands) (labels found in the code)
- **Needs:** a file to upload; a workspace folder open

## S8.31 Tabs.

- **Expected:** Tabs (a tablist switching between panels, with the selected tab exposed) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3037; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Chat header > Chats (clock) > Local and Cloud tabs (labels found in the code)
- **Needs:** a Cloud account for the Cloud list to have content

## S8.33 Disclosure controls.

- **Expected:** A disclosure control (a toggle that shows or hides one block of detail, exposing its expanded state) is used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4573; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Chat > a message that shows an error > Details (labels found in the code)
- **Needs:** an error message in the chat (I did not find a fixed way to cause one)

## S8.34 Dropdown menus.

- **Expected:** Dropdown menus (a button that opens a list of actions with menu keyboard behaviour) are used in shipped UI.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2210 (quoted code not found in the file now); apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Chat > + (Attach or use tools) at the bottom left of the message box (labels found in the code)
- **Needs:** a workspace folder open

## S8.35 Context menus.

- **Expected:** A context menu (right-click or long-press opens actions for the item under the pointer) is used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/package.json:980; apps/extension-vscode/src/core/commandSetup.ts:1145; apps/extension-vscode/package.json:137
- **Where to find it:** Editor > select some code > right-click the selection > AGI Code > Explain Selection (labels found in the code)
- **Needs:** a code file open with text selected; an AGI runtime set up for a real answer

## S8.37 Tooltips.

- **Expected:** Tooltips (short labels shown on hover or focus for controls) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2934; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Chat header > hover over the icon buttons Chats, New chat and More (labels found in the code)
- **Needs:** a mouse or trackpad

## S8.38 Popovers.

- **Expected:** Popovers (anchored floating panels that open from a trigger and dismiss on Escape or outside click) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3289; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1250; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Message box, bottom row > the model button (default Auto) and the mode button beside it (labels found in the code)

## S8.40 Badges.

- **Expected:** Badges (small status or count markers attached to an item) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:188; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** Activity Bar (left edge of VS Code) > the AGI chat icon, which can show a count badge (path not confirmed in the code; trust the screen)
- **Needs:** a running task that sets the attention state

## S8.42 Avatars.

- **Expected:** Message authors are distinguished visually and for assistive technology (R-n: avatar or equivalent marker plus an accessible label).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4934
- **Where to find it:** no screen of its own. I found no visible avatar in the code. The only author marker is visually hidden text (prependAuthor, webviewContent.ts line 4934), so Expected's visual part may not be met.
- **Needs:** VoiceOver turned on

## S8.43 Progress indicators.

- **Expected:** Progress indicators (determinate bars or indeterminate spinners with an accessible name) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:1175; apps/extension-vscode/src/core/commandSetup.ts:1179
- **Where to find it:** Select code in an editor, right-click the selection > AGI Code > Code Review (also in the Command Palette as AGI Code: Code Review). While it runs, a notification titled AGI Code: Running Code Review… shows progress. A second progress bar is at AGI Code: Open Settings > Usage & billing > Plan usage (role progressbar, aria-label "AGI Cloud plan usage"). (labels found in the code)
- **Needs:** none; the review may ask for sign-in first (not checked in code)

## S8.45 Toasts.

- **Expected:** Toasts (transient, non-blocking notifications that dismiss themselves) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:254; apps/extension-vscode/src/core/commandSetup.ts:410
- **Where to find it:** Command Palette > AGI Code: Reject All Diffs (All Files), then confirm; a notification with a Restore discarded button appears. (labels found in the code)
- **Needs:** a pending change from the assistant

## S8.46 Inline alerts.

- **Expected:** Inline alerts (a message block inside the content, with alert or status semantics, for warnings or errors) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4569; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code (Activity Bar icon) > Chat > the note above the message box, once a chat is long. (labels found in the code)
- **Needs:** a long chat that reaches the context warning level

## S8.47 Banners.

- **Expected:** Banners (a full-width strip at the top or bottom of a view for system or account messages) are used in shipped UI.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2338 (quoted code not found in the file now); apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code (Activity Bar icon) > Chat > the usage strip with the cloud icon, meter text and an Upgrade button. (labels found in the code)
- **Needs:** an account at its Managed Cloud limit or on a plan without Cloud access

## S8.49 Empty states.

- **Expected:** Empty states (a message and next step shown when a list or view has no content) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3168; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code (Activity Bar icon) > Chat, with no messages in a new chat. (labels found in the code)

## S8.50 Error states.

- **Expected:** Error states (a view-level message with a recovery action when content fails to load or a request fails) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4572; apps/extension-vscode/src/core/chatSetup.ts:62
- **Where to find it:** AGI Code (Activity Bar icon) > Chat > send a message while the connection is down; an error block appears in the transcript with a Retry button. (labels found in the code)
- **Needs:** a way to switch off the network connection
