---
id: "PLAN-mobile-084"
type: "test-plan"
title: "Mobile · 84. General and appearance settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "84"
---
# Mobile · 84. General and appearance settings

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S84.03 Theme.

- **Expected:** The user can choose light, dark or system theme and it applies and persists.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/appearance/index.tsx:14; apps/mobile/src/features/settings/appearance/index.tsx:24
- **Where to find it:** Settings > General > Appearance (open Settings from the side menu, tap General, then Appearance) (labels found in the code)

## S84.04 Accent color where offered.

- **Expected:** Where offered, the user can pick an accent colour that recolours the interface.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/index.tsx:470 (quoted code not found in the file now); apps/mobile/src/features/settings/accent-color/index.tsx:31
- **Where to find it:** Settings > General > Accent color (open Settings from the side menu, tap General, then Accent color) (labels found in the code)

## S84.10 Default model.

- **Expected:** The user can set a default model that new conversations start with.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/models.tsx:244; apps/mobile/app/(app)/models.tsx:100 (quoted code not found in the file now)
- **Where to find it:** Settings > General > Models (then tap a model name) (labels found in the code)
- **Needs:** a Free account can pick free models; a paid account is needed for paid models

## S84.11 Default effort.

- **Expected:** The user can set a default reasoning effort used for new turns.
- **Code:** done. Evidence present: apps/mobile/stores/agentControlStore.ts:50; apps/mobile/src/features/model-picker/components/EffortSlider.tsx:58
- **Where to find it:** Settings > General > Default effort (slider) (labels found in the code)
- **Needs:** a model that offers effort levels

## S84.12 Default mode.

- **Expected:** The user can choose the default mode new conversations start in (e.g. chat vs agent/work, ask vs auto).
- **Code:** done. Evidence present: apps/mobile/src/features/drawer/components/DrawerContent.tsx:635; apps/mobile/src/features/chat/store/appModeStore.ts:66; apps/mobile/src/features/chat/store/appModeStore.ts:63
- **Where to find it:** not found in the code. No Settings control for a default agent mode was found. The only default written from Settings is effort (setProjectDefault is called only from EffortSlider.tsx); the built-in default is mode 'auto' in apps/mobile/stores/agentControlStore.ts. The Chat or Work switch (WorkModeSwitch.tsx, label 'Chat or Work') is per chat, not a default. Searched apps/mobile for AGENT_MODE_LABEL, 'Ask before edits', 'Edit automatically', useScopedMode and setProjectDefault.

## S84.17 Haptics.

- **Expected:** On devices with haptics, the user can turn haptic feedback on or off.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/general/index.tsx:143; apps/mobile/src/features/settings/general/index.tsx:58
- **Where to find it:** Settings > General > Haptic Feedback (switch) (labels found in the code)
- **Needs:** a real phone with haptics (a simulator will not vibrate)

## S84.18 Notification channels.

- **Expected:** The user can choose which channels (push, email, in-app/browser) deliver each notification category.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/notifications/NotificationCategoryDetailScreen.tsx:108; apps/mobile/services/pushPreferenceSync.ts:29
- **Where to find it:** Settings > Notifications > Notification Types > Chat replies > Push notifications (switch) (labels found in the code)
- **Needs:** none; a device that has allowed notifications for push

## S84.19 Quiet hours.

- **Expected:** The user can set quiet hours during which notifications are held.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/notifications/index.tsx:186 (quoted code not found in the file now); apps/mobile/src/features/settings/notifications/index.tsx:370 (quoted code not found in the file now)
- **Where to find it:** Settings > General > Time and focus > Enable quiet hours (or Settings > Notifications > Quiet hours row, which opens Time and focus) (labels found in the code)
