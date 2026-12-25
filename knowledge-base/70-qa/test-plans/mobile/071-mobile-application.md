---
id: "PLAN-mobile-071"
type: "test-plan"
title: "Mobile · 71. Mobile application"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "71"
---
# Mobile · 71. Mobile application

23 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S71.01 Native navigation.

- **Expected:** The phone app navigates with native patterns: a swipeable drawer plus stack routes with back gestures.
- **Code:** done. Evidence present: apps/mobile/app/(app)/_layout.tsx:69; apps/mobile/src/features/drawer/components/DrawerContent.tsx:417
- **Where to find it:** Any main screen > swipe right from the left edge to open the drawer, then tap "New chat" or "Library" (labels found in the code)

## S71.02 Compact composer.

- **Expected:** The composer starts as a one-line pill that grows up to a cap and can expand to a full-screen editor, then sends.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatInput.tsx:2107; apps/mobile/src/features/chat/components/ChatInput.tsx:2150; apps/mobile/src/features/chat/components/ChatInput.tsx:1019
- **Where to find it:** Chat screen > message box (placeholder "Type or hold to talk") > "Expand message" button at its top-right corner once the text wraps (path not confirmed in the code; trust the screen)

## S71.03 Keyboard-aware layout.

- **Expected:** When the keyboard opens the chat screen and composer move above it rather than being covered.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:2286; apps/mobile/src/features/chat/chrome/keyboardSafeComposer.ts:18
- **Where to find it:** Chat screen > tap "Message input" (path not confirmed in the code; trust the screen)

## S71.04 Touch message actions.

- **Expected:** Assistant messages show tap targets (copy, read aloud, share, regenerate, rate) that act on the message.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:3180; apps/mobile/src/features/chat/components/MessageBubble.tsx:519 (quoted code not found in the file now)
- **Where to find it:** Chat screen > below an assistant reply: the row of buttons "Copy", "Read aloud", "Regenerate response" and "More message actions" (path not confirmed in the code; trust the screen)

## S71.05 Long-press menus.

- **Expected:** Long-pressing a message opens a menu of actions (edit, retry, copy, export, delete) that run.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2212; apps/mobile/src/features/chat/components/MessageBubble.tsx:1761
- **Where to find it:** Chat screen > long-press (press and hold) a message bubble > menu with "Edit Message", "Retry", "Copy Message", "Export Message", "Delete Message", "Good Response", "Bad Response" (path not confirmed in the code; trust the screen)

## S71.06 Camera intake.

- **Expected:** The user can take a photo with the phone camera and it is attached to (or sent in) a chat.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/camera.tsx:73; apps/mobile/app/(app)/camera.tsx:121 (quoted code not found in the file now); apps/mobile/app/(app)/chat/[id].tsx:814 (quoted code not found in the file now)
- **Where to find it:** Chat screen > "Add to chat" (the + beside the message box) > "Camera" > "Take photo" (path not confirmed in the code; trust the screen)
- **Needs:** a real iPhone with a camera (the Mac Simulator has no camera)

## S71.07 Photo-picker intake.

- **Expected:** The user can pick up to several photos from the system photo library and they attach to the message.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:1580; apps/mobile/src/features/media/photo-picker.ts:35
- **Where to find it:** Chat screen > "Add to chat" > "Photos" (path not confirmed in the code; trust the screen)
- **Needs:** a photo library with at least two photos

## S71.08 File-provider intake.

- **Expected:** The user can attach a file from the OS document picker (Files app / storage providers) to a chat.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:1606; apps/mobile/src/features/chat/components/ChatInput.tsx:1019
- **Where to find it:** Chat screen > "Add to chat" > "File" (path not confirmed in the code; trust the screen)
- **Needs:** a file to upload, for example a PDF in Files

## S71.09 Share-sheet intake.

- **Expected:** Sharing text, links, images or PDFs to the app from another app opens a preview that starts a chat or stages the files.
- **Code:** done. Evidence moved: apps/mobile/app.config.js:320; apps/mobile/app/_layout.tsx:829; apps/mobile/app/_layout.tsx:276; apps/mobile/src/features/share-preview/index.tsx:93 (quoted code not found in the file now)
- **Where to find it:** Another app (for example Safari) > Share > the AGI app in the share sheet > the preview screen with "Send to Chat" or "Add to chat" (path not confirmed in the code; trust the screen)
- **Needs:** a phone with the app installed; a web page, an image or a PDF to share

## S71.10 Voice conversation.

- **Expected:** The user can hold a full-duplex spoken conversation with the assistant inside a chat.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/chat/[id].tsx:2826; apps/mobile/src/features/voice/services/liveVoiceSession.ts:187 (quoted code not found in the file now)
- **Where to find it:** Chat screen > "Start voice mode" (round button at the right of the composer) (path not confirmed in the code; trust the screen)
- **Needs:** a microphone, and a phone that supports live voice

## S71.12 Push notifications.

- **Expected:** The app registers for push, the server stores the token and sends pushes for agent, research and schedule events.
- **Code:** done. Evidence moved: apps/mobile/services/notifications.ts:257; apps/mobile/app/_layout.tsx:370 (quoted code not found in the file now)
- **Where to find it:** Settings > Notifications (path not confirmed in the code; trust the screen)
- **Needs:** a real iPhone; an AGI Cloud account; a running agent task for the push test

## S71.13 Notification deep links.

- **Expected:** Tapping a notification opens the screen it is about (task, approval, schedule, chat).
- **Code:** done. Evidence present: apps/mobile/services/notifications.ts:572; apps/mobile/services/notifications.ts:436
- **Where to find it:** Notification banner on the phone, or the bell button ("Open notifications") > tap a row in the Notifications list (path not confirmed in the code; trust the screen)
- **Needs:** an AGI Cloud account; a notification that links to a task, approval, schedule or chat

## S71.14 Quick reply to agent questions.

- **Expected:** When an agent asks the user a question, the user can answer it from the phone (notification reply or quick answer field).
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:460
- **Where to find it:** Tasks > tap a task that is waiting for an answer > fill the question form > "Send answer" (path not confirmed in the code; trust the screen)
- **Needs:** a Cloud task that is waiting for an answer

## S71.15 Remote action approval.

- **Expected:** The user can approve or deny a pending agent action from the phone and the run resumes accordingly.
- **Code:** done. Evidence present: apps/mobile/src/features/tasks/components/CloudRunDetailSheet.tsx:428; apps/mobile/src/features/tasks/service.ts:70; apps/mobile/src/features/companion/components/CodeSessionView.tsx:399
- **Where to find it:** Tasks > tap a task that is waiting for approval > "Approve" or "Deny" (some labels not found in the code; trust the screen)
- **Needs:** a Cloud task that is waiting for an approval

## S71.16 Remote coding review.

- **Expected:** The user can follow a coding session running elsewhere and review its changed files and diffs, then steer or approve.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/CodeSessionView.tsx:311 (quoted code not found in the file now); apps/mobile/src/features/companion/remote-code/service.ts:90
- **Where to find it:** not found in the code. The remote code session screens are gated by FEATURES.companion = false (apps/mobile/lib/v1FeatureFlags.ts line 16) and show a "Remote" unavailable message (app/(app)/companion/code/[threadId].tsx). The Remote control settings row is also hidden. I searched the app folder for the remote code session screens and Remote control entry points.
- **Needs:** a paid account and a paired computer (the Remote feature is off in v1)

## S71.17 Cloud-task initiation.

- **Expected:** The user can start a cloud agent task from the phone and follow it in the task list.
- **Code:** done. Evidence moved: apps/mobile/src/features/tasks/CloudTasksScreen.tsx:574; apps/mobile/src/features/tasks/startWork.ts:65; apps/mobile/stores/chat/chatExecutionStore.ts:1707 (quoted code not found in the file now)
- **Where to find it:** Tasks > New chat > write the goal > Send (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in AGI Cloud account

## S71.19 Conversation restoration after process death.

- **Expected:** After the OS kills the app, relaunching returns the user to their conversation with messages, draft and any in-flight reply.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2206
- **Where to find it:** no screen of its own. The Code line points at a line in MessageBubble.tsx that is now an animation setting; the draft store is src/features/chat/draftStore.ts and in-flight recovery is src/features/chat/inFlightTurnRecovery.ts.
- **Needs:** a signed-in account with a chat that has messages

## S71.25 Tablet layout.

- **Expected:** On tablets the app uses a wider layout (persistent drawer, multi-column grids) and adapts to split view.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageList.tsx:137 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ChatInput.tsx:1678; apps/mobile/src/shared/hooks/useTabletLayout.ts:50; apps/mobile/app/(app)/_layout.tsx:44
- **Where to find it:** no screen of its own. The layout switches at 768 px (TABLET_MIN_WIDTH) and 1024 px (REGULAR_MIN_WIDTH) in src/shared/hooks/useTabletLayout.ts.
- **Needs:** an iPad or iPad Simulator

## S71.27 Landscape adaptation.

- **Expected:** Rotating the phone to landscape re-lays out the chat usefully.
- **Code:** done. Evidence moved: apps/mobile/app.config.js:91 (quoted code not found in the file now); apps/mobile/app.config.js:164
- **Where to find it:** no screen of its own. Phones are locked to portrait (app/_layout.tsx calls lockPhonePortrait; app.config.js sets orientation portrait). Landscape is only used while a video player or presentation viewer is open. The iPad behaviour was not checked.
- **Needs:** a phone or Simulator that can rotate

## S71.28 Offline data management.

- **Expected:** The user can see how much data is stored on the device and delete models, cache or all local data.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/storage.tsx:298; apps/mobile/app/(app)/settings/storage.tsx:528; apps/mobile/app/(app)/settings/storage.tsx:112 (quoted code not found in the file now)
- **Where to find it:** Settings > Storage (path not confirmed in the code; trust the screen)
- **Needs:** a downloaded model (for the model delete step, see S71.30); a test account for the delete-all step

## S71.30 Local inference where intentionally implemented.

- **Expected:** In Local mode the user can download a model and chat with it on the device without the cloud.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/chat.tsx:793 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:3098; apps/mobile/src/features/model-picker/installStore.ts:344 (quoted code not found in the file now)
- **Where to find it:** Chat screen > "Model:" button beside the + in the composer (opens the model picker) > "On device" group > download a model (path not confirmed in the code; trust the screen)
- **Needs:** Wi-Fi for the download; enough free storage; a phone (Simulator may not run on-device models)

## S71.31 App-store purchase and restoration.

- **Expected:** The user can buy a plan or credits through the App Store / Google Play and restore purchases.
- **Code:** partial. Evidence present: apps/mobile/lib/v1FeatureFlags.ts:6; apps/web/lib/server/mobile-iap-catalog.ts:54
- **Known to be unfinished:** switch-on (owner): set FEATURES.billing true in apps/mobile/lib/v1FeatureFlags.ts and MOBILE_IAP_ENABLED on the server, with the App Store and Play products live; purchase, receipt, confirmation and restore code is built
- **Where to find it:** Settings > Account > Plan > "Restore purchases" (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in AGI Cloud account; an App Store or Google Play test account for a real restore

## S71.32 Mobile-specific privacy controls.

- **Expected:** Mobile-only privacy controls exist: biometric app lock, privacy cover on app switch, and OS permission management.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/safety-security/index.tsx:104; apps/mobile/src/features/settings/safety-security/index.tsx:44; apps/mobile/app/_layout.tsx:985
- **Where to find it:** Settings > Safety > "App Lock", and Settings > General > Permissions (path not confirmed in the code; trust the screen)
- **Needs:** a device with Face ID or Touch ID set up (not checked on the Simulator)
