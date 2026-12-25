---
id: "PLAN-desktop-084"
type: "test-plan"
title: "Desktop · 84. General and appearance settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "84"
---
# Desktop · 84. General and appearance settings

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S84.01 Display language.

- **Expected:** The user can choose the interface display language and the UI switches to it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:850 (quoted code not found in the file now); apps/web/features/settings/components/LanguageSelector.tsx:13
- **Where to find it:** Settings > General > Display Language (labels found in the code)

## S84.03 Theme.

- **Expected:** The user can choose light, dark or system theme and it applies and persists.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:822 (quoted code not found in the file now); apps/web/features/settings/sections/GeneralSection.tsx:168 (quoted code not found in the file now)
- **Where to find it:** Settings > General > Appearance > Theme (labels found in the code)

## S84.04 Accent color where offered.

- **Expected:** Where offered, the user can pick an accent colour that recolours the interface.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:1017 (quoted code not found in the file now); apps/web/shared/components/AppearancePreferences.tsx:36
- **Where to find it:** Settings > General > Appearance > Accent colour (labels found in the code)

## S84.05 Text size.

- **Expected:** The user can change the chat text size and it applies across messages.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:1186 (quoted code not found in the file now); apps/web/shared/components/AppearancePreferences.tsx:20
- **Where to find it:** Settings > General > Appearance > Chat text size (labels found in the code)
- **Needs:** a chat with some messages

## S84.07 Reduced motion.

- **Expected:** The user can reduce animation (in-app setting or honouring the OS reduce-motion preference).
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:1095 (quoted code not found in the file now); apps/web/shared/components/AppearancePreferences.tsx:51
- **Where to find it:** Settings > General > Appearance > Motion (labels found in the code)

## S84.08 Code theme.

- **Expected:** The user can choose the syntax-highlighting theme for code blocks.
- **Code:** done. Evidence present: apps/web/features/settings/sections/AppearanceSection.tsx:251; apps/web/features/settings/sections/AppearanceSection.tsx:81
- **Where to find it:** Settings > General > Appearance > Code theme (labels found in the code)
- **Needs:** a chat that shows a code block

## S84.09 Code line wrapping.

- **Expected:** The user can turn line wrapping for code blocks on or off.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:1206 (quoted code not found in the file now); apps/web/shared/components/AppearancePreferences.tsx:25
- **Where to find it:** Settings > General > Appearance > Wrap long code lines (labels found in the code)
- **Needs:** a chat with a long line of code

## S84.10 Default model.

- **Expected:** The user can set a default model that new conversations start with.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:410; apps/web/features/settings/sections/GeneralSection.tsx:918 (quoted code not found in the file now)
- **Where to find it:** Settings > General > Default model (labels found in the code)
- **Needs:** none; a model marked Upgrade to use needs a paid plan to choose

## S84.11 Default effort.

- **Expected:** The user can set a default reasoning effort used for new turns.
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:504; apps/web/features/settings/sections/GeneralSection.tsx:502
- **Where to find it:** Settings > General > Reasoning effort (labels found in the code)

## S84.12 Default mode.

- **Expected:** The user can choose the default mode new conversations start in (e.g. chat vs agent/work, ask vs auto).
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:589; apps/web/features/settings/sections/GeneralSection.tsx:307
- **Where to find it:** Settings > General > New chats start in (path not confirmed in the code; trust the screen)
- **Needs:** a paid plan may be needed for Work (the row shows a plan hint)

## S84.14 Send-key behavior.

- **Expected:** The user can choose whether Enter sends or inserts a newline (and which modifier sends).
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:614; apps/web/features/settings/sections/GeneralSection.tsx:325
- **Where to find it:** Settings > General > Composer > Send with Enter (labels found in the code)

## S84.15 Keyboard shortcuts.

- **Expected:** Settings let the user view and customise (disable or rebind) keyboard shortcuts.
- **Code:** done. Evidence present: apps/desktop/electron/settingsStore.ts:37; apps/desktop/electron/appMenu.ts:183
- **Where to find it:** Settings > General > Keyboard shortcuts > View shortcuts, or Settings > General > Keyboard (labels found in the code)

## S84.18 Notification channels.

- **Expected:** The user can choose which channels (push, email, in-app/browser) deliver each notification category.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/NotificationsSection.tsx:38 (quoted code not found in the file now); apps/web/features/settings/sections/NotificationsSection.tsx:145 (quoted code not found in the file now)
- **Where to find it:** Settings > Notifications (labels found in the code)
- **Needs:** a second device or email inbox to confirm delivery; mobile push needs the phone app

## S84.19 Quiet hours.

- **Expected:** The user can set quiet hours during which notifications are held.
- **Code:** done. Evidence present: apps/web/features/settings/sections/TimeFocusSection.tsx:89; apps/web/features/settings/sections/TimeFocusSection.tsx:92
- **Where to find it:** Settings > Wellbeing > Time and focus > Quiet hours (labels found in the code)

## S84.21 Launch-at-login preference.

- **Expected:** The desktop app can be set to launch at login.
- **Code:** done. Evidence present: apps/desktop/electron/appMenu.ts:141; apps/desktop/electron/launchAtLogin.ts:24
- **Where to find it:** Settings > Desktop app > General > Run on startup (desktop app only) (labels found in the code)
- **Needs:** the Electron desktop app on a Mac

## S84.22 Companion-window preference.

- **Expected:** The user can configure the companion/quick-access window (enable, shortcut, where it appears).
- **Code:** done. Evidence present: apps/desktop/electron/appMenu.ts:183; apps/desktop/electron/settingsStore.ts:37
- **Where to find it:** Settings > Desktop app > General > Quick Ask shortcut (desktop app only) (labels found in the code)
- **Needs:** the Electron desktop app on a Mac

## S84.23 Sidebar behavior.

- **Expected:** The user can configure sidebar behaviour (which items show, collapsed by default, auto-hide).
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:567; apps/web/features/settings/sections/GeneralSection.tsx:544
- **Where to find it:** Settings > General > Sidebar items (labels found in the code)
