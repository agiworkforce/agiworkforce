---
id: "PLAN-cli-008"
type: "test-plan"
title: "CLI · 8. Basic interactive elements"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "8"
---
# CLI · 8. Basic interactive elements

29 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S8.01 Primary buttons.

- **Expected:** The main action in a view uses a visually emphasised primary button style, applied in shipped UI, whose label meets contrast on its fill.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:647; apps/cli/src/tui/widgets/approval_overlay.rs:248 (quoted code not found in the file now)
- **Where to find it:** agi (chat screen, mode chip reads Default) > ask for a command that needs approval > Tool approval box > Yes (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.02 Secondary buttons.

- **Expected:** A less prominent secondary (outline/ghost) button style exists and is used beside primary actions in shipped UI.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:203; apps/cli/src/tui/widgets/approval_overlay.rs:248 (quoted code not found in the file now)
- **Where to find it:** agi (chat screen, mode chip reads Default) > ask for a command that needs approval > Tool approval box > No and Allow Session (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.03 Destructive buttons.

- **Expected:** Irreversible actions use a distinct destructive button style (danger colour before hover) whose label meets contrast.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:243 (quoted code not found in the file now)
- **Where to find it:** agi (chat screen, mode chip reads Default) > ask for a command that needs approval > Tool approval box > Deny All (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.06 Toggle buttons.

- **Expected:** A toggle button (a button with an on/off pressed state announced to assistive tech) is used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/skills_toggle.rs:78; apps/cli/src/tui/widgets/skills_toggle.rs:92; apps/cli/src/tui/tui_app.rs:6553
- **Where to find it:** /skills-toggle > Space toggle on a skill (labels found in the code)
- **Needs:** at least one skill installed (otherwise the list says no skills discovered)

## S8.07 Button groups.

- **Expected:** Related buttons are grouped into a labelled button group in shipped UI.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:249 (quoted code not found in the file now); apps/cli/src/tui/widgets/approval_overlay.rs:256 (quoted code not found in the file now)
- **Where to find it:** agi (chat screen, mode chip reads Default) > ask for a command that needs approval > Tool approval box > row of buttons (Yes, No, Allow Session, Always allow, Deny All, Allow All) > Enter confirm (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.08 Text links.

- **Expected:** Links in text are visibly styled as links and open their destination when activated.
- **Code:** done. Evidence present: apps/cli/src/tui/markdown_renderer.rs:265
- **Where to find it:** agi (chat screen) > ask for a reply that contains a web link > type /links > type /links 1 (labels found in the code)
- **Needs:** a working agi session (signed in); the reply must contain a web link

## S8.09 Text inputs.

- **Expected:** Single-line text inputs with a visible label or accessible name are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3107; apps/cli/src/tui/tui_app.rs:2016
- **Where to find it:** agi (chat screen) > bottom input line (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.10 Multiline inputs.

- **Expected:** A multi-line text area that accepts newlines is used in shipped UI (e.g. the composer).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4110; apps/cli/src/tui/widgets/screen_renderers.rs:995
- **Where to find it:** agi (chat screen) > bottom input line > Ctrl-J (or Shift+Enter) > /keybindings (path not confirmed in the code; trust the screen)
- **Needs:** a working agi session (signed in)

## S8.11 Search fields.

- **Expected:** A search field (search semantics, placeholder or label, filters as typed or on submit) is used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:487; apps/cli/src/tui/widgets/model_picker.rs:110
- **Where to find it:** /model > type to filter by name or provider... (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.12 Password fields.

- **Expected:** Secret entry (passwords, API keys, tokens) uses a masked field in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/elicitation_overlay.rs:82; apps/cli/src/tui/tui_app.rs:1768
- **Where to find it:** A connected MCP server's form (it opens when the server asks for input) > a field whose name contains key, token, secret or password (labels found in the code)
- **Needs:** a connected MCP server that asks for input

## S8.14 Checkboxes.

- **Expected:** Checkboxes (independent on/off choices in a list, with checked state exposed) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/skills_toggle.rs:78; apps/cli/src/tui/widgets/skills_toggle.rs:92
- **Where to find it:** /skills-toggle > Space toggle (labels found in the code)
- **Needs:** at least one skill installed

## S8.15 Radio groups.

- **Expected:** A radio group (mutually exclusive options, all visible, with checked state exposed) is used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/effort_picker.rs:186; apps/cli/src/tui/widgets/effort_picker.rs:148
- **Where to find it:** /effort (typed with no value) (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.16 Switches.

- **Expected:** Switches (immediate on/off settings with switch semantics) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/elicitation_overlay.rs:65; apps/cli/src/tui/widgets/elicitation_overlay.rs:314
- **Where to find it:** A connected MCP server's form (it opens when the server asks for input) > a true or false field > Space to toggle (labels found in the code)
- **Needs:** a connected MCP server that asks for input

## S8.18 Single-select menus.

- **Expected:** A single-select menu (choose one value from a list) is used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:552; apps/cli/src/tui/tui_app.rs:2035
- **Where to find it:** /model > arrow keys > Enter (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.19 Searchable comboboxes.

- **Expected:** A searchable combobox (type to filter a list, then pick one, with listbox semantics or keyboard navigation) is used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/model_picker.rs:487; apps/cli/src/tui/widgets/model_picker.rs:153
- **Where to find it:** /model > type to filter by name or provider... > arrow keys > Enter (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.20 Multiselect controls.

- **Expected:** A multiselect control (pick several values from one list, each selection shown and removable) is used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/elicitation_overlay.rs:59; apps/cli/src/tui/tui_app.rs:1768
- **Where to find it:** A connected MCP server's form (it opens when the server asks for input) > a list field > Space toggle (labels found in the code)
- **Needs:** a connected MCP server that asks for input

## S8.29 File inputs.

- **Expected:** A file input (choose files from the device) is used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/mention_popup.rs:1; apps/cli/src/tui/tui_app.rs:4590
- **Where to find it:** agi chat > type @ in the bottom input line (file picker) > /attach (typed with no value) lists the ways to add context (labels found in the code)
- **Needs:** a file in the project folder, and an image or PDF for the /attach step

## S8.31 Tabs.

- **Expected:** Tabs (a tablist switching between panels, with the selected tab exposed) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/screen_renderers.rs:632; apps/cli/src/tui/tui_app.rs:6304
- **Where to find it:** /plugin > ←/→ switch tabs (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.33 Disclosure controls.

- **Expected:** A disclosure control (a toggle that shows or hides one block of detail, exposing its expanded state) is used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4048; apps/cli/src/tui/tui_app.rs:400
- **Where to find it:** agi chat > after a tool runs with output > Ctrl-O (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.34 Dropdown menus.

- **Expected:** Dropdown menus (a button that opens a list of actions with menu keyboard behaviour) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/command_popup.rs:193; apps/cli/src/tui/tui_app.rs:4590
- **Where to find it:** agi chat > empty bottom input line > type / (some labels not found in the code; trust the screen)
- **Needs:** a working agi session (signed in)

## S8.38 Popovers.

- **Expected:** Popovers (anchored floating panels that open from a trigger and dismiss on Escape or outside click) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/effort_picker.rs:163; apps/cli/src/tui/tui_app.rs:2025
- **Where to find it:** /effort (typed with no value) > Esc (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.40 Badges.

- **Expected:** Badges (small status or count markers attached to an item) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3556; apps/cli/src/tui/tui_app.rs:146
- **Where to find it:** agi chat > bottom status bar > mode chip, then Shift+Tab to change it (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.42 Avatars.

- **Expected:** Message authors are distinguished visually and for assistive technology (R-n: avatar or equivalent marker plus an accessible label).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:2882; apps/cli/src/tui/tui_app.rs:2888; apps/cli/src/tui/tui_app.rs:1815
- **Where to find it:** agi chat > send any message > look at the marker before each line (path not confirmed in the code; trust the screen)
- **Needs:** a working agi session (signed in)

## S8.43 Progress indicators.

- **Expected:** Progress indicators (determinate bars or indeterminate spinners with an accessible name) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3020; apps/cli/src/tui/tui_app.rs:2125
- **Where to find it:** agi chat > send a request > spinner line above the bottom input line (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.45 Toasts.

- **Expected:** Toasts (transient, non-blocking notifications that dismiss themselves) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3750; apps/cli/src/tui/tui_app.rs:2020
- **Where to find it:** agi chat > Shift+Tab (top banner that starts with Mode:) > Ctrl-O (status line notice showing full tool output, Ctrl-O to collapse) (labels found in the code)
- **Needs:** a working agi session (signed in)

## S8.46 Inline alerts.

- **Expected:** Inline alerts (a message block inside the content, with alert or status semantics, for warnings or errors) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:2902; apps/cli/src/tui/tui_app.rs:2737
- **Where to find it:** agi, then type /resume followed by a session reference that does not exist (for example /resume no-such-session) in the composer (labels found in the code)

## S8.47 Banners.

- **Expected:** Banners (a full-width strip at the top or bottom of a view for system or account messages) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3324; apps/cli/src/tui/tui_app.rs:2018
- **Where to find it:** agi, then press Shift+Tab in the composer (labels found in the code)

## S8.49 Empty states.

- **Expected:** Empty states (a message and next step shown when a list or view has no content) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:2773; apps/cli/src/tui/tui_app.rs:6661
- **Where to find it:** agi, then type /resume in the composer when no saved sessions exist (labels found in the code)
- **Needs:** a clean state with no saved sessions

## S8.50 Error states.

- **Expected:** Error states (a view-level message with a recovery action when content fails to load or a request fails) are used in shipped UI.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:2902; apps/cli/src/tui/tui_app.rs:2737
- **Where to find it:** agi, then type /mcp in the composer, then open a server whose status shows "✘ failed" (labels found in the code)
- **Needs:** an MCP server configured in the project that fails to connect
