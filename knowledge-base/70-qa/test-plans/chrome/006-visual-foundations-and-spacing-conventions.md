---
id: "PLAN-chrome-006"
type: "test-plan"
title: "Chrome · 6. Visual foundations and spacing conventions"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "6"
---
# Chrome · 6. Visual foundations and spacing conventions

35 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S6.01 Semantic background colors.

- **Expected:** The surface paints page and panel backgrounds from named semantic background tokens, per theme, not per-component literals.
- **Code:** done. Evidence moved: packages/ui/design-tokens/src/index.ts:451 (quoted code not found in the file now); apps/extension/src/side_panel.ts:2069
- **Where to find it:** no screen of its own.

## S6.02 Surface and elevated-surface colors.

- **Expected:** Raised surfaces (cards, menus, popovers, dialogs) use a named elevated-surface token distinct from the page ground in each theme.
- **Code:** done. Evidence moved: packages/ui/design-tokens/src/index.ts:452 (quoted code not found in the file now); apps/extension/src/side_panel.ts:2101
- **Where to find it:** Click the More (⋮) button in the side panel header; the menu is the raised surface (labels found in the code)

## S6.03 Text and muted-text colors.

- **Expected:** Primary and muted text use named text tokens that meet 4.5:1 on every surface they land on, without opacity dilution.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:2291 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. A 4.5:1 contrast ratio needs a colour meter; the tester can only check readability by eye.
- **Needs:** a chat reply (signed-in account not verified in code)

## S6.04 Border and divider colors.

- **Expected:** Borders and dividers use named border/rule tokens (subtle and strong) per theme.
- **Code:** done. Evidence moved: packages/ui/design-tokens/src/index.ts:457 (quoted code not found in the file now); apps/extension/src/side_panel.ts:2184
- **Where to find it:** no screen of its own.

## S6.05 Accent and selection colors.

- **Expected:** Accent and selection colours have separate fill, text and on-fill roles that each meet contrast on the backgrounds they are drawn on.
- **Code:** done. Evidence moved: packages/ui/design-tokens/src/index.ts:530 (quoted code not found in the file now); apps/extension/src/side_panel.ts:2121
- **Where to find it:** no screen of its own. The on-fill and text roles were read in the code, not measured.
- **Needs:** a chat reply

## S6.06 Success, warning, error, and information colors.

- **Expected:** Success, warning, error and info each have text and fill roles, and status text meets 4.5:1 on its background in both themes.
- **Code:** done. Evidence moved: packages/ui/design-tokens/src/index.ts:551 (quoted code not found in the file now); apps/web/shared/components/__tests__/theme-contrast.test.ts:1836
- **Where to find it:** no screen of its own. Triggering a real failure was not confirmed, and status colours for success, warning and info were not checked on screen.
- **Needs:** a way to make a copy or save fail (not found in code)

## S6.07 Typography families.

- **Expected:** The surface declares its UI (sans), editorial and monospace font families once and loads the faces it names.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:2068; apps/extension/src/side_panel.ts:1446 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5518
- **Where to find it:** no screen of its own. The editorial family was not confirmed on screen; the code declares UI and monospace families in side_panel.ts.
- **Needs:** a chat reply with code

## S6.08 Heading scale.

- **Expected:** Headings use one defined heading scale (named levels pairing size, weight and line-height) applied across the surface.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:1476 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5518
- **Where to find it:** no screen of its own. Whether a reply returns headings depends on the model, and the sizes were read from tokens, not measured.
- **Needs:** a chat reply with headings

## S6.09 Body-text scale.

- **Expected:** Body text uses a defined base size (and small variant) applied consistently, respecting the user's text-size preference where offered.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:1067 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5518
- **Where to find it:** no screen of its own. No in-app text-size control was found in apps/extension/src; respect for the OS text-size setting was not confirmed.
- **Needs:** a chat reply

## S6.10 Caption and metadata scale.

- **Expected:** Captions and metadata use a named small-text role no smaller than 12px that keeps AA contrast.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.css:60 (quoted code not found in the file now); apps/extension/src/features/side-panel/computerUsePanel.ts:58
- **Where to find it:** no screen of its own. The caption token resolves to 14px in side_panel.css, which is the small body size, not a 12px role.
- **Needs:** a chat reply

## S6.11 Monospace typography.

- **Expected:** Code and technical text use a declared monospace family and size distinct from body text.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:1446 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5518
- **Where to find it:** no screen of its own.
- **Needs:** a chat reply with code

## S6.12 Line-height rules.

- **Expected:** Line height is defined per text role (paired with size) rather than set ad hoc per element.
- **Code:** done. Evidence present: apps/extension/src/side_panel.css:63; apps/extension/src/features/side-panel/computerUsePanel.ts:75; apps/extension/src/features/side-panel/schedulesSection.ts:55
- **Where to find it:** no screen of its own.
- **Needs:** a chat reply

## S6.13 Paragraph spacing.

- **Expected:** Rendered paragraphs in responses are separated by a defined vertical gap set in one rule.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2963; apps/extension/src/side_panel.ts:2964
- **Where to find it:** no screen of its own.
- **Needs:** a chat reply with several paragraphs

## S6.14 List indentation.

- **Expected:** Lists in rendered content use a defined indentation (and nesting step).
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2933; apps/extension/src/side_panel.ts:5518
- **Where to find it:** no screen of its own. The list indent rule was read only by its line number in side_panel.ts.
- **Needs:** a chat reply with a list

## S6.15 Code-block padding.

- **Expected:** Code blocks have defined internal padding set in one shared rule.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2110; apps/extension/src/side_panel.ts:5518
- **Where to find it:** no screen of its own.
- **Needs:** a chat reply with code

## S6.16 Table-cell padding.

- **Expected:** Table cells (in rendered content and data tables) have defined, consistent padding.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/markdown.ts:97 (quoted code not found in the file now); apps/extension/src/side_panel.ts:2972
- **Where to find it:** no screen of its own.
- **Needs:** a chat reply with a table

## S6.17 Conversation-turn spacing.

- **Expected:** Consecutive conversation turns are separated by one defined vertical spacing value.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2097; apps/extension/src/side_panel.ts:5518
- **Where to find it:** no screen of its own.
- **Needs:** a chat reply

## S6.18 Message-to-toolbar spacing.

- **Expected:** The per-message action toolbar sits a defined distance below the message it belongs to.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2332; apps/extension/src/side_panel.ts:2416; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Chat: the action row directly under a message, with Copy message under your message and Copy response under a reply (labels found in the code)
- **Needs:** a chat reply

## S6.19 Composer internal padding.

- **Expected:** The composer has defined internal padding around the input and its controls.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:3829; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Chat screen: the message box at the bottom of the side panel (path not confirmed in the code; trust the screen)

## S6.20 Page-edge gutters.

- **Expected:** Pages use defined page-edge gutters that step with viewport width.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2272; apps/extension/src/side_panel.ts:5518
- **Where to find it:** no screen of its own. The chat message list uses a fixed 12px 10px padding in side_panel.ts with no width step found in the lines read, so this may not be met; whether Chrome allows the side panel edge to be dragged was not confirmed.

## S6.21 Sidebar row height.

- **Expected:** Sidebar/history list rows have one defined row height.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:5313; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Click the Recent chats button (clock icon) in the chat header; the rows in the list are the sidebar history rows (labels found in the code)
- **Needs:** a few saved chats

## S6.22 Menu-item height.

- **Expected:** Menu items share one defined item height/padding across menus.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:4058; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Click the More (⋮) button in the side panel header; the menu items are Close tabs…, Extension settings, Shortcuts and Help (labels found in the code)

## S6.23 Dialog padding.

- **Expected:** Dialogs and sheets share one defined inner padding.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2087; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Click the Recent chats button (clock icon) in the chat header; the Recent chats sheet is the dialog (labels found in the code)
- **Needs:** a few saved chats

## S6.24 Form-field spacing.

- **Expected:** Form fields share a defined label-to-input and field-to-field spacing.
- **Code:** done. Evidence present: apps/extension/src/options.ts:154; apps/extension/src/side_panel.ts:5518
- **Where to find it:** More (⋮) > Extension settings > Options page, left list Options, Appearance section, Theme field (labels found in the code)

## S6.25 Icon sizes and stroke conventions.

- **Expected:** Icons come from one family with a fixed grid and stroke width, sized from a small set.
- **Code:** done. Evidence present: apps/extension/src/assets/icons.ts:4; apps/extension/src/side_panel.ts:375; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Icons in the chat header, for example the clock icon for Recent chats (labels found in the code)

## S6.26 Button sizes and density variants.

- **Expected:** Buttons come in a defined set of sizes/densities from one component.
- **Code:** done. Evidence present: apps/extension/src/side_panel.css:37; apps/extension/src/features/side-panel/schedulesSection.ts:210
- **Where to find it:** no screen of its own. The code defines four fixed control heights, but no single screen shows all four at once, so the tester must compare several screens.

## S6.27 Border-radius scale.

- **Expected:** Corner radii come from one named radius ladder.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/computerUsePanel.ts:153
- **Where to find it:** no screen of its own. Radius values come from the shared corner variables (for example var(--corner-control)); the tester only sees the result, not the scale itself.

## S6.28 Shadow and elevation scale.

- **Expected:** Shadows come from a small named elevation scale per theme.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:4321
- **Where to find it:** no screen of its own. The exact text of the model button was not found in the code I read, so the tester must find it by its position in the header; the shadow rule is in apps/extension/src/side_panel.ts.

## S6.29 Layering and z-index rules.

- **Expected:** Stacking order uses one named z-index ladder; components never invent numeric layers.
- **Code:** done. Evidence present: apps/extension/src/side_panel.css:29; apps/extension/src/side_panel.ts:4321; apps/extension/src/side_panel.ts:2556
- **Where to find it:** no screen of its own. The layer numbers are in apps/extension/src/side_panel.css and apps/extension/src/side_panel.ts; the tester sees only the stacking result.
- **Needs:** a conversation with an image in a reply, for the image-viewer step

## S6.30 Motion durations and easing.

- **Expected:** Animations and transitions use named durations and easing curves.
- **Code:** done. Evidence present: apps/extension/src/side_panel.css:25; apps/extension/src/features/side-panel/schedulesSection.ts:155; apps/extension/src/features/side-panel/computerUsePanel.ts:159
- **Where to find it:** no screen of its own. Durations are named variables such as --duration-instant and --duration-spin in apps/extension/src/side_panel.css.

## S6.31 Reduced-motion alternatives.

- **Expected:** When the user asks for reduced motion (OS setting or in-app), looping and travelling animation stops or is replaced with a gentle equivalent.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:4622; apps/extension/src/features/content/in-page-panel/panelStyles.ts:269; apps/extension/src/side_panel.ts:5518
- **Where to find it:** no screen of its own. The code reads the operating system setting only; there is no in-app switch for reduced motion, and the loading indicator name was not confirmed.
- **Needs:** a Mac or another computer where the reduce-motion setting can be changed

## S6.32 Light, dark, and system themes.

- **Expected:** The user can use light, dark, or follow-the-system appearance, and the whole surface (including code) follows it.
- **Code:** done. Evidence present: apps/extension/src/features/options/appearance-section.ts:57; apps/extension/src/features/appearance/themePreference.ts:21; apps/extension/src/side_panel.ts:16149; apps/extension/src/tokens.ts:32
- **Where to find it:** More (⋮) > Extension settings > Options > Appearance > Theme (choose System, Light or Dark) (labels found in the code)
- **Needs:** none (to test "System", change the computer's appearance in System Settings)

## S6.33 High-contrast treatment.

- **Expected:** A high-contrast treatment exists (OS setting and/or in-app) that strengthens text, borders and focus.
- **Code:** done. Evidence present: apps/extension/src/tokens.ts:36; apps/extension/src/side_panel.ts:2035
- **Where to find it:** no screen of its own. Searched for 'high contrast' and 'prefers-contrast' in apps/extension/src; the only match is the forced-colors rule in apps/extension/src/tokens.ts and apps/extension/src/side_panel.ts. No in-app high-contrast option exists.
- **Needs:** a Windows computer with High Contrast available; a Mac tester cannot trigger this

## S6.34 Selected, focused, hovered, pressed, and disabled states.

- **Expected:** Interactive controls show distinct selected, focused, hovered, pressed and disabled states.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2046
- **Where to find it:** no screen of its own. The state rules are in apps/extension/src/side_panel.ts; whether "Create schedule" is disabled when empty was not checked in the code.

## S6.35 Brand assets and application icons.

- **Expected:** The surface ships its brand mark and application icons at the sizes the platform needs.
- **Code:** done. Evidence present: apps/extension/manifest.json:57; apps/extension/src/side_panel.ts:13657; apps/extension/src/side_panel.ts:5518
- **Where to find it:** Chrome toolbar: the "AGI Extension" icon. Inside the app: More (⋮) > Extension settings, then the brand mark and name at the top left of the Options page. (labels found in the code)
