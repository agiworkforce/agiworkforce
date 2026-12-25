---
id: "PLAN-web-084"
type: "test-plan"
title: "Web · 84. General and appearance settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "84"
---
# Web · 84. General and appearance settings

15 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S84.01 Display language.

- **Expected:** The user can choose the interface display language and the UI switches to it.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:850 (quoted code not found in the file now); apps/web/features/settings/components/LanguageSelector.tsx:13
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > General > Preferences > Display Language (labels found in the code)

## S84.03 Theme.

- **Expected:** The user can choose light, dark or system theme and it applies and persists.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:822 (quoted code not found in the file now); apps/web/features/settings/sections/GeneralSection.tsx:168 (quoted code not found in the file now)
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > General > Appearance > Theme (labels found in the code)

## S84.04 Accent color where offered.

- **Expected:** Where offered, the user can pick an accent colour that recolours the interface.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:1017 (quoted code not found in the file now); apps/web/shared/components/AppearancePreferences.tsx:36
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > General > Appearance > Accent colour (labels found in the code)

## S84.05 Text size.

- **Expected:** The user can change the chat text size and it applies across messages.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:1186 (quoted code not found in the file now); apps/web/shared/components/AppearancePreferences.tsx:20
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > General > Appearance > Chat text size (labels found in the code)
- **Needs:** a chat with at least one reply

## S84.07 Reduced motion.

- **Expected:** The user can reduce animation (in-app setting or honouring the OS reduce-motion preference).
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:1095 (quoted code not found in the file now); apps/web/shared/components/AppearancePreferences.tsx:51
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > General > Appearance > Motion (labels found in the code)

## S84.08 Code theme.

- **Expected:** The user can choose the syntax-highlighting theme for code blocks.
- **Code:** done. Evidence present: apps/web/features/settings/sections/AppearanceSection.tsx:251; apps/web/features/settings/sections/AppearanceSection.tsx:81
- **Where to find it:** Settings > General > Appearance > Code theme (labels found in the code)
- **Needs:** a chat with a code block; dark mode to see the colours

## S84.09 Code line wrapping.

- **Expected:** The user can turn line wrapping for code blocks on or off.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:1206 (quoted code not found in the file now); apps/web/shared/components/AppearancePreferences.tsx:25
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > General > Appearance > Wrap long code lines (labels found in the code)
- **Needs:** a chat with a code block that has a long line

## S84.10 Default model.

- **Expected:** The user can set a default model that new conversations start with.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:410; apps/web/features/settings/sections/GeneralSection.tsx:918 (quoted code not found in the file now)
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > General > Preferences > Default model (labels found in the code)
- **Needs:** a Free account to see the Free choices; a paid account to pick a model marked Upgrade to use

## S84.11 Default effort.

- **Expected:** The user can set a default reasoning effort used for new turns.
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:504; apps/web/features/settings/sections/GeneralSection.tsx:502
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > General > Preferences > Reasoning effort (labels found in the code)
- **Needs:** a paid account to pick levels marked not on your plan

## S84.12 Default mode.

- **Expected:** The user can choose the default mode new conversations start in (e.g. chat vs agent/work, ask vs auto).
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:589; apps/web/features/settings/sections/GeneralSection.tsx:307
- **Where to find it:** Settings > General > Preferences > New chats start in (some labels not found in the code; trust the screen)
- **Needs:** none; if the hint under the row says your plan lacks Work, a plan that includes Work

## S84.14 Send-key behavior.

- **Expected:** The user can choose whether Enter sends or inserts a newline (and which modifier sends).
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:614; apps/web/features/settings/sections/GeneralSection.tsx:325
- **Where to find it:** Settings > General > Composer > Send with Enter (labels found in the code)

## S84.15 Keyboard shortcuts.

- **Expected:** Settings let the user view and customise (disable or rebind) keyboard shortcuts.
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:727; apps/web/features/chat/components/dialogs/KeyboardShortcutsDialog.tsx:207
- **Earlier check in the running app:** PARTIAL: E007 [PARTIAL; interaction]: Shortcut dialog renders grouped shortcuts with macOS modifier labels and enabled states; preferences were not changed. Opening the dialog logs React invalid nesting: div inside p (hydration warning).
- **Where to find it:** Settings > General > Keyboard, or Settings > General > Preferences > Keyboard shortcuts > View shortcuts (labels found in the code)

## S84.18 Notification channels.

- **Expected:** The user can choose which channels (push, email, in-app/browser) deliver each notification category.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/NotificationsSection.tsx:38 (quoted code not found in the file now); apps/web/features/settings/sections/NotificationsSection.tsx:145 (quoted code not found in the file now)
- **Earlier check in the running app:** UI_ONLY: E026 [UI_ONLY; scoped settings observation]: Notification channels visible; delivery not tested.
- **Where to find it:** Settings > Notifications, then the dropdown on a row such as Scheduled task finished (labels found in the code)
- **Needs:** none for Email; Browser needs browser notification permission; Mobile push needs the phone app (unsure)

## S84.19 Quiet hours.

- **Expected:** The user can set quiet hours during which notifications are held.
- **Code:** done. Evidence present: apps/web/features/settings/sections/TimeFocusSection.tsx:89; apps/web/features/settings/sections/TimeFocusSection.tsx:92
- **Earlier check in the running app:** UI_ONLY: E029 [UI_ONLY; scoped settings observation]: Break reminders and quiet hours controls visible; not enabled.
- **Where to find it:** Settings > Wellbeing > Time and focus > Quiet hours (labels found in the code)

## S84.23 Sidebar behavior.

- **Expected:** The user can configure sidebar behaviour (which items show, collapsed by default, auto-hide).
- **Code:** done. Evidence present: apps/web/features/settings/sections/GeneralSection.tsx:567; apps/web/features/settings/sections/GeneralSection.tsx:544
- **Earlier check in the running app:** UI_ONLY: E008 [UI_ONLY; visible UI]: Settings opens with populated profile, custom instructions, theme, accent, motion, language, model, effort, font and sidebar preferences. Save/persistence and inference effects not exercised.
- **Where to find it:** Settings > General > Preferences > Sidebar items (collapse: the Toggle sidebar button in the sidebar) (labels found in the code)
