---
id: "PLAN-chrome-008"
type: "test-plan"
title: "Chrome · 8. Basic interactive elements"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "8"
---
# Chrome · 8. Basic interactive elements

34 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S8.01 Primary buttons.

- **Expected:** The main action in a view uses a visually emphasised primary button style, applied in shipped UI, whose label meets contrast on its fill.
- **Code:** done. Evidence moved: packages/ui/design-tokens/src/index.ts:535 (quoted code not found in the file now); apps/extension/src/side_panel.ts:3165
- **Where to find it:** Chat tab > More (the icon button labelled More, top right) > Extension settings > Account > open Autofill profile (optional) > Save profile (labels found in the code)

## S8.02 Secondary buttons.

- **Expected:** A less prominent secondary (outline/ghost) button style exists and is used beside primary actions in shipped UI.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:2512 (quoted code not found in the file now); apps/extension/src/side_panel.ts:8850 (quoted code not found in the file now); apps/extension/src/side_panel.ts:8860 (quoted code not found in the file now)
- **Where to find it:** Extension settings > Options > Keyboard shortcuts > Configure (labels found in the code)

## S8.03 Destructive buttons.

- **Expected:** Irreversible actions use a distinct destructive button style (danger colour before hover) whose label meets contrast.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:3825 (quoted code not found in the file now); apps/extension/src/side_panel.ts:3839 (quoted code not found in the file now)
- **Where to find it:** Extension settings > Account > Autofill profile (optional) > Delete profile (labels found in the code)

## S8.04 Icon-only buttons.

- **Expected:** Icon-only buttons exist in shipped UI and each carries an accessible name (aria-label or equivalent).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6379 (quoted code not found in the file now); apps/extension/src/side_panel.ts:6590 (quoted code not found in the file now)
- **Where to find it:** Chat tab header (top right): the clock icon (Recent chats), the pen icon (New chat), and the More icon (labels found in the code)

## S8.06 Toggle buttons.

- **Expected:** A toggle button (a button with an on/off pressed state announced to assistive tech) is used in shipped UI.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat tab header > clock icon (Recent chats) > Archived (labels found in the code)
- **Needs:** an account with at least one archived chat

## S8.07 Button groups.

- **Expected:** Related buttons are grouped into a labelled button group in shipped UI.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat tab header > Outputs > open a runnable output > Artifact view buttons Preview and Code (labels found in the code)
- **Needs:** a reply that produced a runnable artifact

## S8.08 Text links.

- **Expected:** Links in text are visibly styled as links and open their destination when activated.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2932
- **Where to find it:** Chat tab > a reply that contains a web link (path not confirmed in the code; trust the screen)

## S8.09 Text inputs.

- **Expected:** Single-line text inputs with a visible label or accessible name are used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:11269; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Extension settings > Account > Autofill profile (optional) > Email (labels found in the code)

## S8.10 Multiline inputs.

- **Expected:** A multi-line text area that accepts newlines is used in shipped UI (e.g. the composer).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:3853; apps/extension/src/side_panel.ts:5406 (quoted code not found in the file now)
- **Where to find it:** Chat tab > the composer box with the placeholder How can I help you today? (labels found in the code)

## S8.11 Search fields.

- **Expected:** A search field (search semantics, placeholder or label, filters as typed or on submit) is used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:11269; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Chat tab header > clock icon (Recent chats) > Search recent chats (labels found in the code)
- **Needs:** more than 10 recent chats (the search field is hidden below that)

## S8.12 Password fields.

- **Expected:** Secret entry (passwords, API keys, tokens) uses a masked field in shipped UI.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:7213 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5518
- **Where to find it:** not found in the code. Searched for password input types in the app code. The only masked field found is a password input for a Clerk JWT in apps/extension/src/options.ts, which sits behind import.meta.env.DEV, so it is not in the shipped UI. No masked API-key or token field was found in the shipped side panel or settings.

## S8.13 One-time-code fields.

- **Expected:** A one-time-code field (short numeric code, one-time-code autofill or paste) is used where the product asks for a code.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:7189 (quoted code not found in the file now); apps/extension/src/side_panel.ts:7205 (quoted code not found in the file now)
- **Where to find it:** not found in the code. Searched the app for one-time-code, autocomplete one-time-code, OTP and verification code fields. The extension has no code-entry field in its own UI. It only detects one-time-code fields on other websites (apps/extension/src/features/content/elementReader.ts) and leaves them to the person (apps/extension/src/features/computer-use/approvalPolicy.ts).

## S8.14 Checkboxes.

- **Expected:** Checkboxes (independent on/off choices in a list, with checked state exposed) are used in shipped UI.
- **Code:** done. Evidence moved: apps/extension/src/options.ts:1033 (quoted code not found in the file now); apps/extension/src/features/side-panel/computerUsePanel.ts:143; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Extension settings > Shortcuts > Schedules > New schedule > choose the repeat option for chosen days of the week, then the weekday checkboxes (labels found in the code)
- **Needs:** possibly a signed-in account (the Schedules section says No schedules on this account when empty)

## S8.16 Switches.

- **Expected:** Switches (immediate on/off settings with switch semantics) are used in shipped UI.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:3126 (quoted code not found in the file now); apps/extension/src/side_panel.ts:7376 (quoted code not found in the file now); apps/extension/src/side_panel.ts:7381 (quoted code not found in the file now)
- **Where to find it:** Extension settings > Options > Task completion notifications (labels found in the code)

## S8.17 Segmented controls.

- **Expected:** A segmented control (a small set of mutually exclusive options shown as joined segments) is used in shipped UI.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat tab header > Outputs > open a runnable output > Preview and Code toggle (labels found in the code)
- **Needs:** a reply that produced a runnable artifact

## S8.18 Single-select menus.

- **Expected:** A single-select menu (choose one value from a list) is used in shipped UI.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:7430 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5518
- **Where to find it:** Extension settings > Shortcuts > Schedules > New schedule > Repeat (labels found in the code)
- **Needs:** possibly a signed-in account

## S8.22 Numeric steppers.

- **Expected:** A numeric stepper (number field with increment/decrement) is used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/options.ts:1787; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Extension settings > Account > Autofill profile (optional) > Years of experience (labels found in the code)

## S8.29 File inputs.

- **Expected:** A file input (choose files from the device) is used in shipped UI.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14679; apps/extension/src/side_panel.ts:9850 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5518
- **Where to find it:** Chat tab > Add attachment button in the composer > Upload from device (labels found in the code)
- **Needs:** a file to upload

## S8.30 Upload dropzones.

- **Expected:** An upload drop zone accepts files dragged onto it and shows a drag-over state.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:15818; apps/extension/src/side_panel.ts:3844
- **Where to find it:** Chat tab > drag a file over the composer box (the box with the placeholder How can I help you today?) (labels found in the code)
- **Needs:** a file on the Mac

## S8.31 Tabs.

- **Expected:** Tabs (a tablist switching between panels, with the selected tab exposed) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13489; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Top tab bar with Chat and Computer Use, shown after a browser task starts (Chat tab > send a browser task) (labels found in the code)
- **Needs:** a browser task that starts a Computer Use run

## S8.33 Disclosure controls.

- **Expected:** A disclosure control (a toggle that shows or hides one block of detail, exposing its expanded state) is used in shipped UI.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:601 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5518
- **Where to find it:** Computer Use tab > Assistant steps (labels found in the code)
- **Needs:** a Computer Use run that has steps

## S8.34 Dropdown menus.

- **Expected:** Dropdown menus (a button that opens a list of actions with menu keyboard behaviour) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:10925; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Chat tab header > More (the icon button labelled More) (labels found in the code)

## S8.35 Context menus.

- **Expected:** A context menu (right-click or long-press opens actions for the item under the pointer) is used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/background.ts:7452; apps/extension/src/background.ts:7675
- **Where to find it:** Any web page > select some text > right-click the selection > Explain this (labels found in the code)
- **Needs:** a web page with text to select

## S8.37 Tooltips.

- **Expected:** Tooltips (short labels shown on hover or focus for controls) are used in shipped UI.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:5330 (quoted code not found in the file now); apps/extension/src/features/content/in-page-panel/launcher.ts:50; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Chat tab header > hover over the pen icon (New chat) (labels found in the code)

## S8.38 Popovers.

- **Expected:** Popovers (anchored floating panels that open from a trigger and dismiss on Escape or outside click) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:4802; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Chat tab header > More (popover menu) (labels found in the code)

## S8.40 Badges.

- **Expected:** Badges (small status or count markers attached to an item) are used in shipped UI.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Options page > Shortcuts > Schedules (each schedule row shows its name and a status word beside it) (labels found in the code)
- **Needs:** a signed-in account that has at least one schedule

## S8.41 Tags.

- **Expected:** Tags (small labels that categorise or describe an item, distinct from status badges) are used in shipped UI.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. A header chip 'Project · $NAME$' with a 'Stop using this project' button exists in apps/extension/src/side_panel.ts (around line 11563), but no in-extension control that files a chat into a project was found; searched 'project', 'chip' and 'tag' in apps/extension/src.
- **Needs:** a chat filed under a project

## S8.42 Avatars.

- **Expected:** Message authors are distinguished visually and for assistive technology (R-n: avatar or equivalent marker plus an accessible label).
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:245 (quoted code not found in the file now)
- **Where to find it:** Side panel > type a message in the composer and press send > the 'Preparing' row before the answer starts (labels found in the code)
- **Needs:** a signed-in account

## S8.43 Progress indicators.

- **Expected:** Progress indicators (determinate bars or indeterminate spinners with an accessible name) are used in shipped UI.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:5709 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5518
- **Where to find it:** Side panel > type a message in the composer and press send > the 'Preparing' row with spinning dots (labels found in the code)
- **Needs:** a signed-in account

## S8.46 Inline alerts.

- **Expected:** Inline alerts (a message block inside the content, with alert or status semantics, for warnings or errors) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:316; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Side panel > send a message and let the answer fail > the error text under the failed answer, with Retry (labels found in the code)
- **Needs:** a way to make a request fail, such as going offline

## S8.47 Banners.

- **Expected:** Banners (a full-width strip at the top or bottom of a view for system or account messages) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2312; apps/extension/src/side_panel.ts:781
- **Where to find it:** Side panel while signed out > strip above the composer that reads 'Sign in to start chatting in Chrome.' with a 'Sign in' button (labels found in the code)
- **Needs:** a signed-out account

## S8.48 Pagination controls.

- **Expected:** Pagination controls (next/previous, page numbers or an explicit "Load more") let the user move through a long list.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. Searched apps/extension/src for 'pagination', 'loadMore', 'load-more', 'show more', 'hasMore' and 'cursor'; the only hit is apps/extension/src/background.ts (line 6096) returning hasMore for memories, and no side panel or options control reads it.

## S8.49 Empty states.

- **Expected:** Empty states (a message and next step shown when a list or view has no content) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13656; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Side panel > first screen after signing in, with no messages yet (the empty chat) (labels found in the code)
- **Needs:** a signed-in account and an empty chat

## S8.50 Error states.

- **Expected:** Error states (a view-level message with a recovery action when content fails to load or a request fails) are used in shipped UI.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:316; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Open a Chrome page the extension cannot read (for example chrome://extensions) > side panel > 'Page access unavailable' card with 'Retry' (labels found in the code)
- **Needs:** a Chrome page the extension cannot read, such as chrome://extensions
