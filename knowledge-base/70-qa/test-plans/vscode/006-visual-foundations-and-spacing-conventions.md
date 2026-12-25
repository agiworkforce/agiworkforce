---
id: "PLAN-vscode-006"
type: "test-plan"
title: "VS Code · 6. Visual foundations and spacing conventions"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "6"
---
# VS Code · 6. Visual foundations and spacing conventions

35 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S6.01 Semantic background colors.

- **Expected:** The surface paints page and panel backgrounds from named semantic background tokens, per theme, not per-component literals.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:192; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:254
- **Where to find it:** no screen of its own. No in-app colour control was found; the colours come from the editor theme.

## S6.02 Surface and elevated-surface colors.

- **Expected:** Raised surfaces (cards, menus, popovers, dialogs) use a named elevated-surface token distinct from the page ground in each theme.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:193; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:773
- **Where to find it:** no screen of its own.

## S6.03 Text and muted-text colors.

- **Expected:** Primary and muted text use named text tokens that meet 4.5:1 on every surface they land on, without opacity dilution.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:200; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:312
- **Where to find it:** no screen of its own.

## S6.04 Border and divider colors.

- **Expected:** Borders and dividers use named border/rule tokens (subtle and strong) per theme.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:201; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:276
- **Where to find it:** no screen of its own.

## S6.05 Accent and selection colors.

- **Expected:** Accent and selection colours have separate fill, text and on-fill roles that each meet contrast on the backgrounds they are drawn on.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:196; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:211; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1295
- **Where to find it:** no screen of its own. The highlight is set by the arrow keys in the slash menu code.

## S6.06 Success, warning, error, and information colors.

- **Expected:** Success, warning, error and info each have text and fill roles, and status text meets 4.5:1 on its background in both themes.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:204; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:687
- **Where to find it:** no screen of its own. No single fixed control was found that always shows a status message; the tester needs an action that produces one.

## S6.07 Typography families.

- **Expected:** The surface declares its UI (sans), editorial and monospace font families once and loads the faces it names.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:260; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1073 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** no screen of its own. The font comes from the editor setting; the app has no font control of its own.

## S6.08 Heading scale.

- **Expected:** Headings use one defined heading scale (named levels pairing size, weight and line-height) applied across the surface.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1079 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** Settings button at the top of the AGI Code panel > General (labels found in the code)

## S6.09 Body-text scale.

- **Expected:** Body text uses a defined base size (and small variant) applied consistently, respecting the user's text-size preference where offered.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:136 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** no screen of its own. The app reads the editor font size and offers no text-size control of its own; no in-app text-size preference was found.

## S6.10 Caption and metadata scale.

- **Expected:** Captions and metadata use a named small-text role no smaller than 12px that keeps AA contrast.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:242; apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:160
- **Where to find it:** + button (Attach or use tools) > Attach workspace files (labels found in the code)

## S6.11 Monospace typography.

- **Expected:** Code and technical text use a declared monospace family and size distinct from body text.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:244; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1418
- **Where to find it:** Message box (Describe a task…) > send a request that gets a code reply (labels found in the code)
- **Needs:** a signed-in AGI Cloud account or an API key (the reply needs one)

## S6.12 Line-height rules.

- **Expected:** Line height is defined per text role (paired with size) rather than set ad hoc per element.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:237; apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:161
- **Where to find it:** no screen of its own.
- **Needs:** a signed-in AGI Cloud account or an API key (the reply needs one)

## S6.13 Paragraph spacing.

- **Expected:** Rendered paragraphs in responses are separated by a defined vertical gap set in one rule.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:613; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** Message box (Describe a task…) > send a message that gets a reply with two paragraphs (labels found in the code)
- **Needs:** a signed-in AGI Cloud account or an API key (the reply needs one)

## S6.14 List indentation.

- **Expected:** Lists in rendered content use a defined indentation (and nesting step).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1438; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** Message box (Describe a task…) > send a message that gets a bulleted list reply (labels found in the code)
- **Needs:** a signed-in AGI Cloud account or an API key (the reply needs one)

## S6.15 Code-block padding.

- **Expected:** Code blocks have defined internal padding set in one shared rule.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1072 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** Message box (Describe a task…) > send a message that gets a code block reply (labels found in the code)
- **Needs:** a signed-in AGI Cloud account or an API key (the reply needs one)

## S6.16 Table-cell padding.

- **Expected:** Table cells (in rendered content and data tables) have defined, consistent padding.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1180 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1436
- **Where to find it:** Message box (Describe a task…) > send a message that gets a table reply (labels found in the code)
- **Needs:** a signed-in AGI Cloud account or an API key (the reply needs one)

## S6.17 Conversation-turn spacing.

- **Expected:** Consecutive conversation turns are separated by one defined vertical spacing value.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:598; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** Message box (Describe a task…) > send two messages in a row (labels found in the code)
- **Needs:** a signed-in AGI Cloud account or an API key (the reply needs one)

## S6.18 Message-to-toolbar spacing.

- **Expected:** The per-message action toolbar sits a defined distance below the message it belongs to.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:698; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4793; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:3590 (quoted code not found in the file now)
- **Where to find it:** Under a finished reply > Regenerate button (appears on hover) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account or an API key (the reply needs one)

## S6.19 Composer internal padding.

- **Expected:** The composer has defined internal padding around the input and its controls.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1038; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** no screen of its own.

## S6.20 Page-edge gutters.

- **Expected:** Pages use defined page-edge gutters that step with viewport width.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:468 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** no screen of its own. The panel width drag is done with the mouse on the VS Code sidebar border.

## S6.21 Sidebar row height.

- **Expected:** Sidebar/history list rows have one defined row height.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1884 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** Sessions button at the top of the AGI Code panel > session list (labels found in the code)
- **Needs:** at least two saved sessions

## S6.22 Menu-item height.

- **Expected:** Menu items share one defined item height/padding across menus.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:945; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** + button (Attach or use tools) > menu items; also / button (Commands) (labels found in the code)

## S6.23 Dialog padding.

- **Expected:** Dialogs and sheets share one defined inner padding.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:1407; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** not found in the code. The only dialog found is the onboarding dialog titled Work with your code (apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts), opened by sidebarProvider.showOnboarding; I did not find the user action that calls it, so its trigger is unverified.

## S6.24 Form-field spacing.

- **Expected:** Form fields share a defined label-to-input and field-to-field spacing.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:143
- **Where to find it:** Settings button at the top of the AGI Code panel > Runtime (labels found in the code)

## S6.25 Icon sizes and stroke conventions.

- **Expected:** Icons come from one family with a fixed grid and stroke width, sized from a small set.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:187; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** Header icon buttons at the top of the AGI Code panel: Sessions, Settings, New chat (labels found in the code)

## S6.26 Button sizes and density variants.

- **Expected:** Buttons come in a defined set of sizes/densities from one component.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:225; apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:140
- **Where to find it:** AGI Code side panel > header buttons Sessions, Settings, New chat (28px squares); then Sessions > hover a session row for its small icon buttons (labels found in the code)
- **Needs:** a signed-in account with at least one session

## S6.27 Border-radius scale.

- **Expected:** Corner radii come from one named radius ladder.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:214; apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:136
- **Where to find it:** no screen of its own. Radius tokens are defined in the shared design-tokens package (agiCornerCssVars), applied in webviewContent.ts (line 214) and settingsWebviewContent.ts (line 136). No control sets them.

## S6.28 Shadow and elevation scale.

- **Expected:** Shadows come from a small named elevation scale per theme.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:218
- **Where to find it:** AGI Code side panel > Attach or use tools (+ button, bottom left of the composer) (labels found in the code)
- **Needs:** a signed-in account

## S6.29 Layering and z-index rules.

- **Expected:** Stacking order uses one named z-index ladder; components never invent numeric layers.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:220
- **Where to find it:** no screen of its own. The layer ladder is the z-content, z-dropdown, z-popover, z-overlay and z-sheet tokens at webviewContent.ts lines 220-224.
- **Needs:** a conversation with several messages

## S6.30 Motion durations and easing.

- **Expected:** Animations and transitions use named durations and easing curves.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:215; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:382
- **Where to find it:** no screen of its own. Durations and curves are tokens (duration-spin 1000ms, duration-pulse 1200ms, webviewContent.ts lines 215 and 382). Exact timing was not measured on screen.
- **Needs:** a signed-in account that can send a message

## S6.31 Reduced-motion alternatives.

- **Expected:** When the user asks for reduced motion (OS setting or in-app), looping and travelling animation stops or is replaced with a gentle equivalent.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2774; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** no screen of its own. There is no in-app motion setting; the only control is the macOS Reduce motion switch, which the webview reads through the prefers-reduced-motion media query (webviewContent.ts line 2774; settingsWebviewContent.ts line 1254).
- **Needs:** a Mac with the Reduce motion setting available

## S6.32 Light, dark, and system themes.

- **Expected:** The user can use light, dark, or follow-the-system appearance, and the whole surface (including code) follows it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:190; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:254
- **Where to find it:** no screen of its own. The app has no light, dark or system choice of its own: the surface uses VS Code's theme tokens with AGI fallbacks (webviewContent.ts lines 190 and 254). The follow-the-system option is VS Code's own theme setting and was not checked. Code block colours were not verified on screen.
- **Needs:** a signed-in account with a chat that includes a code block

## S6.33 High-contrast treatment.

- **Expected:** A high-contrast treatment exists (OS setting and/or in-app) that strengthens text, borders and focus.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2783; apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** no screen of its own. A forced-colors block exists at webviewContent.ts line 2783, but forced colours are a Windows high-contrast mode and may not switch on for a Mac tester. The in-app effect is reached only through VS Code's theme.
- **Needs:** VS Code with a high contrast theme available

## S6.34 Selected, focused, hovered, pressed, and disabled states.

- **Expected:** Interactive controls show distinct selected, focused, hovered, pressed and disabled states.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:553; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:213
- **Where to find it:** AGI Code side panel > header button Settings (hover, press), and the composer Send button (disabled when empty) (labels found in the code)
- **Needs:** a signed-in account

## S6.35 Brand assets and application icons.

- **Expected:** The surface ships its brand mark and application icons at the sizes the platform needs.
- **Code:** done. Evidence moved: apps/extension-vscode/package.json:84; apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:163 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/sidebarProvider.ts:80
- **Where to find it:** VS Code left activity bar > AGI Code icon (title AGI Code); the extension icon is in the Extensions view (labels found in the code)
