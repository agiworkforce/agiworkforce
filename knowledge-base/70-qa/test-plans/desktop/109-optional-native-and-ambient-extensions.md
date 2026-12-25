---
id: "PLAN-desktop-109"
type: "test-plan"
title: "Desktop · 109. Optional native and ambient extensions"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "109"
---
# Desktop · 109. Optional native and ambient extensions

6 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S109.03 Menu-bar quick actions.

- **Expected:** A menu-bar (or equivalent quick menu) offers one-click AGI actions such as new chat, quick ask, screenshot and voice.
- **Code:** done. Evidence present: apps/desktop/electron/tray.ts:170; apps/desktop/electron/main.ts:1937
- **Where to find it:** Menu bar icon (Desktop) > New Chat, Quick Ask, Screenshot to Chat, Window to Chat, Dictation (labels found in the code)
- **Needs:** macOS with the desktop app running

## S109.04 Desktop companion.

- **Expected:** A desktop companion pairs with the user's phone so desktop work can be started, watched or approved from the phone.
- **Code:** done. Evidence present: apps/web/features/desktop-host/components/RemoteControlSection.tsx:293; apps/desktop/electron/remote/remoteControlService.ts:219
- **Where to find it:** Settings > Capabilities > Remote Control > Pair a phone (labels found in the code)
- **Needs:** a paid account, a phone with AGI Mobile, a camera on the phone to scan the QR code

## S109.05 Compact floating assistant.

- **Expected:** A compact assistant floats over other content (other apps or pages) and can take a prompt without opening the full app.
- **Code:** done. Evidence present: apps/desktop/electron/appMenu.ts:183; apps/desktop/electron/quickAsk.ts:76
- **Where to find it:** Press Alt+Shift+Space (Quick Ask shortcut, from any app), or File > Quick Ask (some labels not found in the code; trust the screen)
- **Needs:** none (a signed-in account is needed to get a reply)

## S109.07 Global dictation.

- **Expected:** Dictation to AGI can be started from anywhere on the device (global shortcut or system voice command) without first opening the app.
- **Code:** done. Evidence moved: apps/desktop/electron/quickAsk.ts:19; apps/desktop/electron/quickAsk.ts:72; apps/desktop/electron/main.ts:2702; apps/desktop/electron/voiceDictation.ts:42 (quoted code not found in the file now)
- **Where to find it:** Press Alt+Shift+V (Dictation shortcut, from any app), or menu bar icon > Dictation (labels found in the code)
- **Needs:** a microphone, Desktop app permission for the microphone

## S109.09 Screenshot-to-chat shortcut.

- **Expected:** A shortcut captures the screen and attaches it to an AGI chat.
- **Code:** done. Evidence present: apps/desktop/electron/appMenu.ts:190; apps/desktop/electron/screenshot.ts:190; apps/desktop/electron/shortcuts.ts:100
- **Where to find it:** Press Cmd+Shift+2 (Screenshot to Chat shortcut, from any app), or File > Screenshot to Chat, or menu bar icon > Screenshot to Chat (labels found in the code)
- **Needs:** macOS Screen & System Audio Recording permission for the desktop app

## S109.10 Window-to-chat shortcut.

- **Expected:** A shortcut captures one chosen window (not the whole screen) into an AGI chat.
- **Code:** done. Evidence moved: packages/contracts/local-runtime/src/host-bridge.ts:70 (quoted code not found in the file now); apps/desktop/electron/screenshot.ts:142; apps/desktop/electron/screenshot.ts:167; apps/desktop/electron/main.ts:1938; apps/desktop/electron/native/macos/agi-input.swift:217; apps/web/features/desktop-host/components/DesktopSettingsSection.tsx:106
- **Where to find it:** Bring another app's window to the front, press Cmd+Shift+1 (Window to Chat shortcut), or menu bar icon > Window to Chat (labels found in the code)
- **Needs:** macOS Screen & System Audio Recording permission; a second app window to capture
