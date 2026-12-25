---
id: "PLAN-web-006"
type: "test-plan"
title: "Web · 6. Visual foundations and spacing conventions"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "6"
---
# Web · 6. Visual foundations and spacing conventions

35 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S6.01 Semantic background colors.

- **Expected:** The surface paints page and panel backgrounds from named semantic background tokens, per theme, not per-component literals.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/foundation.css:181; apps/web/app/globals.css:779
- **Where to find it:** no screen of its own. The per-token naming is inner code; only the Theme switch is a visible control.

## S6.02 Surface and elevated-surface colors.

- **Expected:** Raised surfaces (cards, menus, popovers, dialogs) use a named elevated-surface token distinct from the page ground in each theme.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/foundation.css:183; packages/ui/design-tokens/src/chat.css:66; packages/ui/ui/src/primitives/Dialog.tsx:115
- **Where to find it:** no screen of its own. Surface token names are inner; the visible check is the contrast between menu/dialog and page.

## S6.03 Text and muted-text colors.

- **Expected:** Primary and muted text use named text tokens that meet 4.5:1 on every surface they land on, without opacity dilution.
- **Code:** done. Evidence moved: packages/ui/design-tokens/src/foundation.css:187; apps/web/shared/components/__tests__/theme-contrast.test.ts:1389; apps/web/app/globals.css:558 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. Text tokens are defined in CSS; I did not open a specific screen that shows only muted text.

## S6.04 Border and divider colors.

- **Expected:** Borders and dividers use named border/rule tokens (subtle and strong) per theme.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/foundation.css:191; apps/web/app/globals.css:768
- **Where to find it:** no screen of its own. Subtle and strong rule tokens are inner CSS names; the check is visual.

## S6.05 Accent and selection colors.

- **Expected:** Accent and selection colours have separate fill, text and on-fill roles that each meet contrast on the backgrounds they are drawn on.
- **Code:** done. Evidence moved: packages/ui/design-tokens/src/foundation.css:151 (quoted code not found in the file now); apps/web/app/globals.css:725; apps/web/shared/components/__tests__/theme-contrast.test.ts:606
- **Where to find it:** Settings > General > Appearance > Accent colour (some labels not found in the code; trust the screen)

## S6.06 Success, warning, error, and information colors.

- **Expected:** Success, warning, error and info each have text and fill roles, and status text meets 4.5:1 on its background in both themes.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/foundation.css:223; apps/web/app/chat/projects/[id]/page.tsx:1098; apps/web/shared/components/__tests__/theme-contrast.test.ts:1736
- **Where to find it:** no screen of its own. I did not locate one specific screen that shows all four status colours.

## S6.07 Typography families.

- **Expected:** The surface declares its UI (sans), editorial and monospace font families once and loads the faces it names.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/chat.css:28; apps/web/app/globals.css:115
- **Where to find it:** Settings > General > Appearance > Chat font (labels found in the code)

## S6.08 Heading scale.

- **Expected:** Headings use one defined heading scale (named levels pairing size, weight and line-height) applied across the surface.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/tailwind.css:7; packages/ui/ui/src/cn.ts:8
- **Where to find it:** no screen of its own. The Appearance page h1 is hidden on wide screens (md:hidden), so the title may be seen only at phone width.

## S6.09 Body-text scale.

- **Expected:** Body text uses a defined base size (and small variant) applied consistently, respecting the user's text-size preference where offered.
- **Code:** done. Evidence present: apps/web/app/globals.css:932; apps/web/shared/components/AppearancePreferences.tsx:20; apps/web/app/globals.css:856
- **Where to find it:** Settings > General > Appearance > Chat text size (labels found in the code)

## S6.10 Caption and metadata scale.

- **Expected:** Captions and metadata use a named small-text role no smaller than 12px that keeps AA contrast.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/tailwind.css:32; packages/ui/ui/src/primitives/TrustBadge.tsx:33; apps/web/shared/components/__tests__/theme-contrast.test.ts:1460
- **Where to find it:** no screen of its own. The 12px floor and AA contrast are inner rules; the visible check is the hint text.

## S6.11 Monospace typography.

- **Expected:** Code and technical text use a declared monospace family and size distinct from body text.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/chat.css:40; apps/web/app/globals.css:905
- **Where to find it:** Settings > General > Appearance > Code theme (code is shown in a chat reply) (labels found in the code)

## S6.12 Line-height rules.

- **Expected:** Line height is defined per text role (paired with size) rather than set ad hoc per element.
- **Code:** done. Evidence present: apps/web/app/globals.css:788; apps/web/app/globals.css:124; packages/ui/design-tokens/src/tailwind.css:33
- **Where to find it:** no screen of its own. Line-height rules are inner CSS; the check is visual.

## S6.13 Paragraph spacing.

- **Expected:** Rendered paragraphs in responses are separated by a defined vertical gap set in one rule.
- **Code:** done. Evidence present: apps/web/app/globals.css:1117; apps/web/features/chat/components/messages/MessageBubble.tsx:2844; apps/web/app/layout.tsx:11
- **Where to find it:** no screen of its own. The paragraph gap rule is inner CSS.

## S6.14 List indentation.

- **Expected:** Lists in rendered content use a defined indentation (and nesting step).
- **Code:** done. Evidence present: apps/web/app/globals.css:1143; apps/web/app/layout.tsx:11
- **Where to find it:** no screen of its own. List indentation is an inner CSS rule.

## S6.15 Code-block padding.

- **Expected:** Code blocks have defined internal padding set in one shared rule.
- **Code:** done. Evidence moved: apps/web/app/globals.css:913; packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:96 (quoted code not found in the file now); apps/web/app/layout.tsx:11
- **Where to find it:** no screen of its own. The padding value is inner CSS; the visible check is the space around code text.

## S6.16 Table-cell padding.

- **Expected:** Table cells (in rendered content and data tables) have defined, consistent padding.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:509 (quoted code not found in the file now); packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx:529 (quoted code not found in the file now); apps/web/features/docs/docs.css:704
- **Where to find it:** no screen of its own. Table padding is an inner CSS rule; I did not confirm a data table outside chat.

## S6.17 Conversation-turn spacing.

- **Expected:** Consecutive conversation turns are separated by one defined vertical spacing value.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/ChatMessageList.tsx:988 (quoted code not found in the file now); apps/web/app/layout.tsx:11
- **Where to find it:** no screen of its own. The turn spacing value is inner CSS.

## S6.18 Message-to-toolbar spacing.

- **Expected:** The per-message action toolbar sits a defined distance below the message it belongs to.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3683; apps/web/features/chat/components/messages/messageActionRow.ts:13 (quoted code not found in the file now); apps/web/app/layout.tsx:11
- **Where to find it:** Chat reply > hover the reply (action toolbar with Copy message, Good response, Bad response, Regenerate response) (labels found in the code)
- **Needs:** a Free account

## S6.19 Composer internal padding.

- **Expected:** The composer has defined internal padding around the input and its controls.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4123 (quoted code not found in the file now); apps/web/app/layout.tsx:11
- **Where to find it:** no screen of its own. Composer padding is an inner CSS rule; I did not confirm exact visible label text for the composer.

## S6.20 Page-edge gutters.

- **Expected:** Pages use defined page-edge gutters that step with viewport width.
- **Code:** done. Evidence moved: apps/web/app/globals.css:843; apps/web/features/chat/pages/WebChatPage.tsx:7651; apps/web/app/settings/voice/page.tsx:7 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. Gutter values are inner CSS; the check is the visible margin.

## S6.21 Sidebar row height.

- **Expected:** Sidebar/history list rows have one defined row height.
- **Code:** done. Evidence moved: packages/ui/ui/src/sidebar/SessionItem.tsx:205; packages/ui/ui/src/sidebar/Sidebar.tsx:441 (quoted code not found in the file now); apps/web/app/layout.tsx:11
- **Where to find it:** no screen of its own. The row height is inner CSS; I did not verify the exact row height.
- **Needs:** a few conversations in the account

## S6.22 Menu-item height.

- **Expected:** Menu items share one defined item height/padding across menus.
- **Code:** done. Evidence present: packages/ui/ui/src/primitives/DropdownMenu.tsx:160; apps/web/app/layout.tsx:11
- **Where to find it:** Account menu > Settings (menu items are in the Account menu list) (labels found in the code)

## S6.23 Dialog padding.

- **Expected:** Dialogs and sheets share one defined inner padding.
- **Code:** done. Evidence present: packages/ui/ui/src/primitives/Dialog.tsx:115; packages/ui/ui/src/primitives/AlertDialog.tsx:104; apps/web/app/layout.tsx:11
- **Where to find it:** Account menu > Settings (the Settings dialog) and any confirmation dialog (labels found in the code)

## S6.24 Form-field spacing.

- **Expected:** Form fields share a defined label-to-input and field-to-field spacing.
- **Code:** done. Evidence present: apps/web/app/layout.tsx:11
- **Where to find it:** no screen of its own. The form-field spacing rule is inner CSS; the General section was the form I located.

## S6.25 Icon sizes and stroke conventions.

- **Expected:** Icons come from one family with a fixed grid and stroke width, sized from a small set.
- **Code:** done. Evidence present: packages/ui/icons/src/grid.ts:4; packages/ui/icons/src/CreateIcon.tsx:18
- **Where to find it:** no screen of its own. The icon grid and stroke are inner code values.

## S6.26 Button sizes and density variants.

- **Expected:** Buttons come in a defined set of sizes/densities from one component.
- **Code:** done. Evidence present: packages/ui/ui/src/primitives/Button.tsx:23; apps/web/app/layout.tsx:11
- **Where to find it:** no screen of its own. Button sizes (default, xs, sm, lg, icon) are defined in packages/ui/ui/src/primitives/Button.tsx and there is no in-app density setting. Nothing for the tester to switch.

## S6.27 Border-radius scale.

- **Expected:** Corner radii come from one named radius ladder.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/foundation.css:270; apps/web/shared/components/__tests__/theme-contrast.test.ts:1535; packages/ui/ui/src/primitives/Button.tsx:25
- **Where to find it:** no screen of its own. Radius values come from the design tokens and Button.tsx; there is no setting for them.

## S6.28 Shadow and elevation scale.

- **Expected:** Shadows come from a small named elevation scale per theme.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/tailwind.css:65; packages/ui/ui/src/primitives/Dialog.tsx:115; packages/ui/ui/src/primitives/AlertDialog.tsx:104
- **Where to find it:** no screen of its own. Shadow scale is set in design tokens and primitives such as Dialog.tsx; no in-app control.

## S6.29 Layering and z-index rules.

- **Expected:** Stacking order uses one named z-index ladder; components never invent numeric layers.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/foundation.css:318; packages/ui/ui/src/primitives/Dialog.tsx:28
- **Where to find it:** no screen of its own. The z-index ladder is in the design tokens and Dialog.tsx; a tester can only see its effect in stacking.

## S6.30 Motion durations and easing.

- **Expected:** Animations and transitions use named durations and easing curves.
- **Code:** done. Evidence present: packages/ui/design-tokens/src/foundation.css:345; packages/ui/ui/src/primitives/Sheet.tsx:36
- **Where to find it:** no screen of its own. Durations are set in the design tokens and Sheet.tsx; there is no in-app setting for them.

## S6.31 Reduced-motion alternatives.

- **Expected:** When the user asks for reduced motion (OS setting or in-app), looping and travelling animation stops or is replaced with a gentle equivalent.
- **Code:** done. Evidence moved: apps/web/app/globals.css:1928; apps/web/shared/components/AppearancePreferences.tsx:51; apps/web/features/settings/sections/GeneralSection.tsx:1091 (quoted code not found in the file now)
- **Where to find it:** Settings > General > Appearance > Motion > Reduced (labels found in the code)

## S6.32 Light, dark, and system themes.

- **Expected:** The user can use light, dark, or follow-the-system appearance, and the whole surface (including code) follows it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:47 (quoted code not found in the file now); apps/web/features/settings/sections/GeneralSection.tsx:831 (quoted code not found in the file now)
- **Where to find it:** Settings > General > Appearance > Theme > Light, Dark or System (labels found in the code)

## S6.33 High-contrast treatment.

- **Expected:** A high-contrast treatment exists (OS setting and/or in-app) that strengthens text, borders and focus.
- **Code:** done. Evidence present: apps/web/app/globals.css:1298; apps/web/app/globals.css:1322; apps/web/shared/components/AppearancePreferences.tsx:41
- **Where to find it:** Settings > General > Appearance > Contrast > High (labels found in the code)

## S6.34 Selected, focused, hovered, pressed, and disabled states.

- **Expected:** Interactive controls show distinct selected, focused, hovered, pressed and disabled states.
- **Code:** done. Evidence present: packages/ui/ui/src/primitives/Button.tsx:13; packages/ui/ui/src/primitives/Button.tsx:17; packages/ui/ui/src/primitives/Button.tsx:20
- **Where to find it:** no screen of its own. States are styled in packages/ui/ui/src/primitives/Button.tsx; there is no separate control for them.

## S6.35 Brand assets and application icons.

- **Expected:** The surface ships its brand mark and application icons at the sizes the platform needs.
- **Code:** done. Evidence present: apps/web/app/manifest.ts:16; apps/web/shared/components/layout/SidebarBrandRow.tsx:6; apps/web/app/layout.tsx:11
- **Where to find it:** no screen of its own. Icons are set in apps/web/app/manifest.ts and the sidebar wordmark in apps/web/shared/components/agi/SidebarWordmark.tsx; the visible wording of the wordmark was not read.
