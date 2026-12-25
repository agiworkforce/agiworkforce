---
id: "PLAN-chrome-084"
type: "test-plan"
title: "Chrome · 84. General and appearance settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "84"
---
# Chrome · 84. General and appearance settings

7 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S84.03 Theme.

- **Expected:** The user can choose light, dark or system theme and it applies and persists.
- **Code:** done. Evidence present: apps/extension/src/features/options/appearance-section.ts:89; apps/extension/src/features/appearance/themePreference.ts:29
- **Where to find it:** More (⋮) > Extension settings, then the Options item in the left navigation > Appearance > Theme (System, Light, Dark) (labels found in the code)

## S84.07 Reduced motion.

- **Expected:** The user can reduce animation (in-app setting or honouring the OS reduce-motion preference).
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:4622
- **Where to find it:** no screen of its own. The repository has no in-app reduce-motion control. The rule is a CSS media query in apps/extension/src/side_panel.ts and apps/extension/src/options.ts, and the Expected line's in-app option is not present. The Mac settings path is not confirmed in the repo.
- **Needs:** a Mac with the Reduce motion setting available

## S84.10 Default model.

- **Expected:** The user can set a default model that new conversations start with.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/side_panel.ts:6055 (quoted code not found in the file now)
- **Where to find it:** Side panel > model button in the composer (shows the model name) > choose a model, then New chat (button named New chat in the header) (labels found in the code)
- **Needs:** a Free account or a paid account (the model list depends on the plan)

## S84.11 Default effort.

- **Expected:** The user can set a default reasoning effort used for new turns.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:1796; apps/extension/src/side_panel.ts:1830; apps/extension/src/side_panel.ts:11110; apps/extension/src/side_panel.ts:11501
- **Where to find it:** Side panel > model button in the composer > Effort section (heading Effort) > choose a level such as Quick, then New chat (labels found in the code)
- **Needs:** a model that offers effort levels (Auto does not; some levels need a higher plan)

## S84.12 Default mode.

- **Expected:** The user can choose the default mode new conversations start in (e.g. chat vs agent/work, ask vs auto).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:15311 (quoted code not found in the file now); apps/extension/src/background.ts:4200 (quoted code not found in the file now)
- **Where to find it:** Side panel > composer permission chip > choose Ask first or Auto or Full access under the heading How should AGI act in your browser? (labels found in the code)

## S84.15 Keyboard shortcuts.

- **Expected:** Settings let the user view and customise (disable or rebind) keyboard shortcuts.
- **Code:** done. Evidence moved: apps/extension/src/options.ts:1724 (quoted code not found in the file now); apps/extension/src/options.ts:1778 (quoted code not found in the file now)
- **Where to find it:** More (⋮) > Extension settings, then Options in the left navigation > Keyboard shortcuts > Configure (opens Chrome's shortcut page) (labels found in the code)

## S84.22 Companion-window preference.

- **Expected:** The user can configure the companion/quick-access window (enable, shortcut, where it appears).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:7392 (quoted code not found in the file now); apps/extension/src/side_panel.ts:7386 (quoted code not found in the file now)
- **Where to find it:** More (⋮) > Extension settings, then Options in the left navigation > Page assistant overlay (toggle) (labels found in the code)
- **Needs:** a site already approved for AGI
