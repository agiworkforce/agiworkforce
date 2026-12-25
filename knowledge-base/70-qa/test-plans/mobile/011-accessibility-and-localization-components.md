---
id: "PLAN-mobile-011"
type: "test-plan"
title: "Mobile · 11. Accessibility and localization components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "11"
---
# Mobile · 11. Accessibility and localization components

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S11.01 Accessible control labels.

- **Expected:** Every interactive control exposes an accessible name (visible text, aria-label or platform equivalent) that says what it does.
- **Code:** done. Evidence present: apps/mobile/app/(app)/notifications/index.tsx:143; apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:389
- **Where to find it:** Header button "Open notifications, N unread" (only shown in the wide layout with the permanent sidebar), then the Notifications screen (labels found in the code)
- **Needs:** a notification in the inbox (unread) and a wide window; on phone width the code shows no link to this screen

## S11.02 Semantic heading hierarchy.

- **Expected:** Each screen has a top heading and sections use nested headings, so screen-reader users can jump by heading.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/common.tsx:46 (quoted code not found in the file now); apps/mobile/src/features/settings/capabilities/index.tsx:413
- **Where to find it:** Settings (the title at the top), then a page title such as General (labels found in the code)

## S11.05 Focus management across dialogs.

- **Expected:** Opening a dialog moves focus into it, Tab stays inside it, and Escape closes it.
- **Code:** done. Evidence present: apps/mobile/src/features/companion/components/CompanionDemoWalkthrough.tsx:171; apps/mobile/__tests__/modal-accessibility-semantics.test.ts:9; apps/mobile/src/features/companion/components/CompanionDemoWalkthrough.tsx:170
- **Where to find it:** Settings > AGI Code > Remote control (row "Open Remote" or "Pair a computer"), then the Remote screen, then the help button "Show companion walkthrough" (labels found in the code)
- **Needs:** a paired or unpaired account with the Remote feature enabled (shown only when the companion feature is on)

## S11.06 Focus restoration after panel closure.

- **Expected:** Closing a dialog, menu or panel returns focus to the control that opened it.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** not found in the code. No code for restoring focus to the opening control was found. I searched apps/mobile for restoreFocus, returnFocus, "focus restor" and "restore focus" and got no matches.
- **Needs:** device

## S11.07 Screen-reader announcements for completed events.

- **Expected:** When something finishes (a reply, a tool step, a save, a connection), a screen reader hears a short announcement without moving focus.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageList.tsx:253
- **Where to find it:** Chat screen > "Message input" field > send a message and wait for the reply (labels found in the code)
- **Needs:** a signed-in account with a working AI reply and VoiceOver on

## S11.09 Accessible tool and approval status.

- **Expected:** Tool steps and approval requests expose their state (running, done, failed, waiting for approval) to assistive tech, with labelled approve and deny controls.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:389; apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:296 (quoted code not found in the file now)
- **Where to find it:** Chat screen > a message with agent activity > "Show agent activity" > the tool step or approval row > "Allow" / "Deny" buttons (some labels not found in the code; trust the screen)
- **Needs:** a signed-in account and a tool request that needs approval

## S11.12 Text resizing.

- **Expected:** Text scales with the user's text-size setting (browser, OS or app) up to at least 200% without being cut off.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/index.tsx:226; apps/mobile/src/features/chat/ChatsListScreen.tsx:673
- **Where to find it:** Settings > General > Appearance (the text size comes from the device's own text-size setting, not an in-app control) (labels found in the code)
- **Needs:** a device with text-size control; the text-size option itself is not in the app

## S11.14 Reduced motion.

- **Expected:** With the OS or app reduced-motion preference on, looping and travelling animation stops or is replaced.
- **Code:** done. Evidence moved: apps/mobile/src/ui/theme/useReduceMotion.ts:22; apps/mobile/src/features/edge-cases/components/OfflineBanner.tsx:19 (quoted code not found in the file now); apps/mobile/src/ui/theme/__tests__/accessibilityPreferenceCoverage.test.ts:78
- **Where to find it:** no screen of its own. The app reads the OS reduce-motion flag through AccessibilityInfo; I did not find a visible in-app switch for it.
- **Needs:** a device that lets the tester turn on Reduce Motion

## S11.15 Captions.

- **Expected:** Spoken audio (voice conversations) can be shown as live captions.
- **Code:** done. Evidence moved: apps/mobile/src/features/voice/components/LiveVoiceBar.tsx:440; apps/mobile/src/features/voice/hooks/useLiveVoiceSession.ts:85 (quoted code not found in the file now)
- **Where to find it:** Settings > Voice > "Open Voice Companion", then the live voice bar button "Show captions" / "Hide captions" (labels found in the code)
- **Needs:** a microphone and a device with an on-device speech recognizer; the "Open Voice Companion" row is hidden otherwise

## S11.16 Transcripts.

- **Expected:** A voice conversation leaves a readable text transcript kept with the chat.
- **Code:** done. Evidence present: apps/mobile/src/features/voice/components/LiveVoiceBar.tsx:440; apps/mobile/stores/chat/chatMessageStore.ts:1199
- **Where to find it:** Settings > Voice > "Open Voice Companion", then the live transcript shown under the voice bar when captions are on (labels found in the code)
- **Needs:** a microphone and an on-device speech recognizer

## S11.19 Right-to-left layouts.

- **Expected:** In a right-to-left language the whole layout mirrors correctly (direction set and spacing uses logical start/end).
- **Code:** done. Evidence moved: apps/mobile/src/i18n/index.ts:27; apps/mobile/src/i18n/index.ts:99; apps/mobile/app/_layout.tsx:261 (quoted code not found in the file now); apps/mobile/src/features/settings/general/index.tsx:56
- **Where to find it:** Settings > General > "App language" (labels found in the code)
- **Needs:** a device or app setting that lets the app use a right-to-left language

## S11.20 Mixed-direction text handling.

- **Expected:** Messages mixing left-to-right and right-to-left text render each paragraph in its own direction (e.g. dir="auto").
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** Chat screen > a message bubble that mixes Arabic or Hebrew text with English text (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in account and a chat that can show mixed-direction text

## S11.21 Input-method composition support.

- **Expected:** Typing with an input method (Japanese, Chinese, Korean) never sends the message when Enter confirms a composition.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatInput.tsx:2126; apps/mobile/src/features/chat/components/ChatInput.tsx:2125; apps/mobile/src/features/chat/components/ChatInput.tsx:2272
- **Where to find it:** Chat screen > "Message input" field (a Japanese, Chinese or Korean keyboard) (labels found in the code)
- **Needs:** a Japanese, Chinese or Korean input method on the keyboard

## S11.22 Locale-aware dates and numbers.

- **Expected:** Dates, times and numbers are formatted for the user's locale rather than a fixed US format.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:205; apps/mobile/src/features/settings/plans/index.tsx:30
- **Where to find it:** Settings > Account > Usage (labels found in the code)
- **Needs:** a cloud account with credits that have an expiry date (for the date to appear)

## S11.23 Currency formatting.

- **Expected:** Prices and money amounts show the right currency symbol and the user's number format.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-billing/index.tsx:475 (quoted code not found in the file now)
- **Where to find it:** Settings > Account > Plan (labels found in the code)
- **Needs:** a store account (App Store or Google Play); prices come from the store, so they can show only in an app-store build

## S11.24 Pluralization.

- **Expected:** Counted phrases follow each language's plural rules rather than an English "s" suffix.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactChangesView.tsx:87; apps/mobile/app/(app)/scan.tsx:367; apps/mobile/app/(app)/settings/memory-import.tsx:131 (quoted code not found in the file now); apps/mobile/app/(app)/settings/reflect.tsx:38
- **Where to find it:** Settings > Customize > Reflect (the follow-up count line in the recap) (labels found in the code)
- **Needs:** a cloud account with some recap data (ongoing work with follow-ups)

## S11.27 Long-label and translated-copy layouts.

- **Expected:** Long labels and longer translated strings wrap or truncate cleanly without overlapping or clipping controls.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** not found in the code. The ledger has no code location for this item and I did not find a specific long-label or translated-copy layout check in apps/mobile; I did not search exhaustively.
- **Needs:** device
