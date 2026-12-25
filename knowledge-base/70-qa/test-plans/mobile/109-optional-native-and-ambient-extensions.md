---
id: "PLAN-mobile-109"
type: "test-plan"
title: "Mobile · 109. Optional native and ambient extensions"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "109"
---
# Mobile · 109. Optional native and ambient extensions

11 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S109.03 Menu-bar quick actions.

- **Expected:** A menu-bar (or equivalent quick menu) offers one-click AGI actions such as new chat, quick ask, screenshot and voice.
- **Code:** done. Evidence present: apps/mobile/native/ios/AGIWidgets/AGIWidgets.swift:77; apps/mobile/native/android/widget/AGIQuickActionsWidget.kt:12; apps/mobile/native/ios/withAGIWidgets.cjs:108
- **Where to find it:** Home screen > add widget > AGI Mobile (iPhone widget or Android widget), then tap New chat, Camera or Voice on the widget. Quick-action widget and long-press app shortcuts also list New chat, Voice and Camera. There is no Mac menu-bar item in apps/mobile. (labels found in the code)
- **Needs:** a phone with the AGI Mobile app installed (iPhone or Android); no Mac menu bar exists in this app

## S109.04 Desktop companion.

- **Expected:** A desktop companion pairs with the user's phone so desktop work can be started, watched or approved from the phone.
- **Code:** done. Evidence moved: apps/mobile/src/features/drawer/components/DrawerContent.tsx:130 (quoted code not found in the file now); apps/mobile/app/(app)/companion/index.tsx:170
- **Where to find it:** not found in the code. Feature is off in this build: apps/mobile/lib/v1FeatureFlags.ts sets companion: false and dispatch: false. The companion screen (apps/mobile/app/(app)/companion/index.tsx) returns early when these flags are off, and the Remote control row in the AGI Code settings is shown only when FEATURES.companion is on. The drawer 'Code' entry only matches the companion path. Nothing reachable found.
- **Needs:** a paired desktop (not available in v1)

## S109.07 Global dictation.

- **Expected:** Dictation to AGI can be started from anywhere on the device (global shortcut or system voice command) without first opening the app.
- **Code:** done. Evidence present: apps/mobile/native/ios/AGIWidgets/AGIWidgets.swift:77; apps/mobile/app/_layout.tsx:219
- **Where to find it:** Siri: say 'Talk to AGI Mobile' or 'Ask AGI Mobile' (Siri shortcut 'Ask AGI'). Turn on first: Settings > Security and login > Ask from Siri. (labels found in the code)
- **Needs:** an iPhone with Siri, a signed-in AGI Cloud account, and Ask from Siri turned on

## S109.11 Hardware shortcut/macropad integration.

- **Expected:** A hardware button or macropad (Stream Deck, iPhone Action Button, etc.) can trigger AGI actions through a supported integration.
- **Code:** done. Evidence present: apps/mobile/native/ios/AGIWidgets/AGIWidgets.swift:90
- **Where to find it:** iPhone Control Center or Action Button: add the control 'AGI Mobile' (control named Open AGI Mobile); then press the control or Action Button to open AGI Mobile. No Stream Deck or macropad integration was found. (labels found in the code)
- **Needs:** an iPhone running iOS 18 or later (the control is declared only for iOS 18+); a Stream Deck or macropad is not supported

## S109.13 Headset/earbud invocation.

- **Expected:** The user can start talking to AGI from a headset or earbuds (button or voice command) without touching the phone or computer.
- **Code:** done. Evidence present: apps/mobile/native/ios/AGIAppIntents/AskAGIIntent.swift:11; apps/web/app/api/mobile/intent/ask/route.ts:26; apps/web/lib/server/mobile-intent.ts:221
- **Where to find it:** Siri via headset: say 'Talk to AGI Mobile' (or 'Ask AGI Mobile') with earbuds or a headset connected; turn on first in Settings > Security and login > Ask from Siri. (labels found in the code)
- **Needs:** an iPhone with Siri, AGI Cloud signed in, Ask from Siri turned on, and earbuds or a headset

## S109.18 Local-model download manager.

- **Expected:** The user can browse, download (with progress, pause/cancel) and install local models from inside the app.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelPickerSheet.tsx:350 (quoted code not found in the file now); apps/mobile/src/features/model-picker/components/ModelRow.tsx:124; apps/mobile/services/modelDownload.ts:432
- **Where to find it:** Settings > General > Models (opens the models screen), then tap a local model row with the Download badge. (some labels not found in the code; trust the screen)
- **Needs:** a phone with enough storage for a local model; a Free or paid account (no subscription needed for the local model download)

## S109.19 Local-model storage manager.

- **Expected:** The user can see how much space each local model uses and delete models to free storage.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/storage.tsx:446; apps/mobile/app/(app)/settings/storage.tsx:112 (quoted code not found in the file now)
- **Where to find it:** Settings > Storage, then find Downloaded Models and tap the trash button on a model row. (labels found in the code)
- **Needs:** at least one downloaded local model

## S109.20 Local hardware-capability panel.

- **Expected:** The app shows the device's hardware capability for local models (RAM, accelerators, supported runtimes).
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/performance.tsx:685; apps/mobile/app/(app)/settings/performance.tsx:378
- **Where to find it:** Settings > General > Performance, then read the Capabilities row (tier label, RAM and runtimes). (labels found in the code)
- **Needs:** none (reads the device; a local model is not needed to see the panel)

## S109.21 Model loading/unloading controls.

- **Expected:** The user can load a local model into memory and unload it to free resources.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/performance.tsx:503; packages/platform/local-llm/src/selector.ts:165
- **Where to find it:** Settings > General > Performance, then tap Load (or Unload local models) under the selected local model. (labels found in the code)
- **Needs:** a downloaded local model selected on the Performance screen

## S109.22 Local runtime health.

- **Expected:** The app shows whether the local model runtime is running and healthy, with errors when it is not.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/performance.tsx:753; packages/platform/local-llm/src/selector.ts:165
- **Where to find it:** Settings > General > Performance, then read the status line under the local model (Loaded in memory, Working…, or Failed to load/unload with the message). (labels found in the code)
- **Needs:** a downloaded local model; a failure needs a model that cannot load (for example one that is not on the device)

## S109.25 Local resource/compute dashboard.

- **Expected:** A dashboard shows local compute use: speed (tokens/s), latency, memory and thermal state over time.
- **Code:** partial. Evidence present: apps/mobile/stores/chat/chatExecutionStore.ts:3143
- **Known to be unfinished:** tok/s, first-token latency and thermal state now recorded for every local reply; peak memory stays 0 because no runtime reports it and no memory sampler is installed (needs a native module or an approved dependency)
- **Where to find it:** Settings > General > Performance, then scroll to the stats rows (avg tok/s, avg TTFT, mem peak, thermal) and the Run Benchmark button. (labels found in the code)
- **Needs:** a downloaded local model, and at least one local reply or a benchmark run
