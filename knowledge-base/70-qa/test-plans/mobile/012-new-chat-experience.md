---
id: "PLAN-mobile-012"
type: "test-plan"
title: "Mobile · 12. New-chat experience"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "12"
---
# Mobile · 12. New-chat experience

20 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S12.01 Empty conversation canvas.

- **Expected:** Opening a new chat shows an empty conversation area (no prior messages) with a ready composer.
- **Code:** done. Evidence present: apps/mobile/app/(app)/(tabs)/chat.tsx:1283; apps/mobile/app/(app)/(tabs)/chat.tsx:1408
- **Where to find it:** Drawer (top-left menu) > New chat (labels found in the code)

## S12.02 Personalized greeting where appropriate.

- **Expected:** The new-chat screen greets the signed-in user by their (preferred) name when one is known.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatEmptyState.tsx:59
- **Where to find it:** Drawer > Settings > Customize > Personalization > Nickname (type your name), then Drawer > New chat (labels found in the code)
- **Needs:** a signed-in account, or a local chat (no account needed), and a name to type

## S12.03 Neutral greeting when personalization is disabled.

- **Expected:** When personalization is off (or no name is known), the new-chat greeting is neutral and shows no personal details.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatEmptyState.tsx:35 (quoted code not found in the file now); apps/mobile/services/cloudSettingsMapping.ts:226
- **Where to find it:** Drawer > Settings > Customize > Personalization > Nickname (clear the field), then Drawer > New chat (labels found in the code)
- **Needs:** none (a local chat works without an account)

## S12.05 Task-category shortcuts.

- **Expected:** The new-chat screen offers one-tap task-category shortcuts (e.g. write, research, image) that set up the next message.
- **Code:** done. Evidence gone: apps/mobile/src/features/chat/components/TaskChips.tsx:33 (file no longer exists); apps/mobile/app/(app)/(tabs)/chat.tsx:484 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:417 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:891 (quoted code not found in the file now)
- **Where to find it:** not found in the code. Searched apps/mobile (src, app, components) for TaskChip, taskChip, Quick task and Task categor: nothing found. TaskChips.tsx does not exist. The + sheet has Create image, Create video and Create file rows, which are not one-tap task shortcuts that set up the next message.

## S12.07 Recent-file suggestions.

- **Expected:** When starting a chat the user is offered their recently used files to attach in one step.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:760; apps/mobile/src/features/chat/components/AddToChatSheet.tsx:171 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:1426
- **Where to find it:** New chat > + (Add to chat, left of the composer text field) > Attach from Library (labels found in the code)
- **Needs:** a file to upload in an earlier chat (so there is a recent file to offer)

## S12.09 Recommended connected apps.

- **Expected:** The new-chat screen recommends apps/connectors worth connecting or using for the next message.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatEmptyState.tsx:158; apps/mobile/src/features/chat/components/NewChatConnectorSuggestions.tsx:39
- **Where to find it:** not found in the code. The connector suggestion chips (NewChatConnectorSuggestions.tsx) render only inside ChatEmptyState, which MessageList shows for a saved conversation with zero messages (chat/[id]), not on the new-chat screen. The new-chat + sheet has a Connectors row (Manage connectors), which lists connectors but does not recommend them. Searched apps/mobile for NewChatConnectorSuggestions and ChatEmptyState usage.
- **Needs:** a signed-in Cloud account that can use connectors

## S12.10 Search entry.

- **Expected:** From the new-chat screen the user can explicitly start a web search for the next message.
- **Code:** done. Evidence gone: apps/mobile/src/features/chat/components/TaskChips.tsx:33 (file no longer exists)
- **Where to find it:** New chat > + (Add to chat) > Web search toggle (labels found in the code)
- **Needs:** a Cloud account granted web search, and a model that supports search

## S12.11 Research entry.

- **Expected:** From the new-chat screen the user can switch on a deep-research mode for the next message.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:1235; apps/mobile/stores/chat/chatExecutionStore.ts:3264; apps/mobile/stores/chat/chatExecutionStore.ts:3395; apps/mobile/app/(app)/(tabs)/chat.tsx:1426
- **Where to find it:** New chat > + (Add to chat) > Deep research switch (labels found in the code)
- **Needs:** a Cloud account whose plan grants deep research, and a model that supports research and search (which plan includes it was not verified)

## S12.12 Image-creation entry.

- **Expected:** From the new-chat screen the user can enter an image-creation mode whose send generates an image.
- **Code:** done. Evidence gone: apps/mobile/src/features/chat/components/TaskChips.tsx:34 (file no longer exists); apps/mobile/src/features/chat/components/AddToChatSheet.tsx:515 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:485 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:891 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:1426
- **Where to find it:** New chat > + (Add to chat) > Create image (some labels not found in the code; trust the screen)
- **Needs:** a Cloud account granted image creation (canUseImages) and an image model in the catalogue

## S12.13 Video-creation entry.

- **Expected:** From the new-chat screen the user can enter a video-creation mode whose send starts a video generation.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:532 (quoted code not found in the file now); apps/mobile/src/features/chat/components/AddToChatSheet.tsx:569; apps/mobile/src/features/chat/components/AddToChatSheet.tsx:337; apps/mobile/app/(app)/(tabs)/chat.tsx:1426
- **Where to find it:** New chat > + (Add to chat) > Create video (some labels not found in the code; trust the screen)
- **Needs:** a Cloud account granted video generation (canUseVideoGeneration)

## S12.14 Voice entry.

- **Expected:** From the new-chat screen the user can start a spoken (voice-mode) conversation.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:1215 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:903 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:187
- **Where to find it:** New chat > empty composer > Start voice mode (round button at the right end of the composer) (labels found in the code)
- **Needs:** a microphone, microphone permission, and a plan with voice (canUseVoice)

## S12.15 Agentic-work entry.

- **Expected:** From the new-chat screen the user starts agentic (multi-step, tool-using) work by writing a message that needs several steps or asks for a task; no separate switch is needed (D-2026-12-24-01).
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/chat.tsx:852 (quoted code not found in the file now)
- **Where to find it:** New chat > header switch Chat or Work > Work (labels found in the code)
- **Needs:** a signed-in Cloud account (if signed out, tapping Work opens sign-in)

## S12.16 Coding entry.

- **Expected:** From the new-chat surface the user can start a coding session (a repository/workspace-aware coding agent).
- **Code:** done. Evidence moved: apps/mobile/src/features/cloud-code/components/NewCloudCodeSessionSheet.tsx:198; apps/mobile/src/features/cloud-code/CloudCodeSessionsScreen.tsx:163 (quoted code not found in the file now); apps/mobile/src/features/cloud-code/CloudCodeSessionScreen.tsx:317
- **Where to find it:** Drawer > AGI Code > New session (labels found in the code)
- **Needs:** a signed-in Cloud account; a GitHub repository is needed to pick a repository

## S12.17 Temporary-chat control.

- **Expected:** Before or during a new chat the user can switch it to a temporary chat that is not kept in history.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/chat.tsx:1255; apps/mobile/src/features/chat/components/TemporaryChatToggle.tsx:10 (quoted code not found in the file now); apps/mobile/stores/chat/chatMessageStore.ts:1969
- **Where to find it:** New chat > top-right eye-off icon (Enable temporary chat) > Turn on (labels found in the code)

## S12.18 Default-model display.

- **Expected:** The new-chat screen shows which model the next message will use before the user sends.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatInput.tsx:2236; apps/mobile/src/features/chat/components/ModelSelectorButton.tsx:28; apps/mobile/app/(app)/(tabs)/chat.tsx:1407
- **Where to find it:** New chat > composer bottom row, the model name beside the + button (labels found in the code)

## S12.19 Default-workspace display.

- **Expected:** The new-chat screen shows which workspace (personal or organization) the new chat will belong to.
- **Code:** done. Evidence present: apps/mobile/app/(app)/(tabs)/chat.tsx:1347
- **Where to find it:** Drawer > Cloud (mode toggle) > New chat, read the line under the greeting (labels found in the code)
- **Needs:** a signed-in Cloud account; a second account in the same organization to check an organization workspace

## S12.20 Default-Project selection.

- **Expected:** Before sending, the user can pick the project a new chat will be created in.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:1272; apps/mobile/src/features/chat/components/ProjectSelectorBar.tsx:89 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:1426; apps/mobile/app/(app)/(tabs)/chat.tsx:1395
- **Where to find it:** New chat > + (Add to chat) > Project, then pick a project in the Projects picker (some labels not found in the code; trust the screen)
- **Needs:** at least one project already created

## S12.22 First-use feature education.

- **Expected:** First-time users are shown a short introduction to the product's key features before or at their first chat.
- **Code:** done. Evidence moved: apps/mobile/app/index.tsx:4 (quoted code not found in the file now); apps/mobile/app/(public)/onboarding.tsx:804
- **Where to find it:** First launch after sign-up or install: the onboarding hero screen (shown when onboarding-done is not set) (path not confirmed in the code; trust the screen)
- **Needs:** a fresh install or a reset of the first-run flag

## S12.23 Resumption of an unsent draft.

- **Expected:** An unsent draft typed in a new chat is restored when the user returns (after navigation or reload).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:462; apps/mobile/src/features/chat/components/ChatInput.tsx:280 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:1416
- **Where to find it:** New chat > type in the Message input > switch to another screen > back to New chat (labels found in the code)

## S12.24 Guest limitations and sign-in conversion.

- **Expected:** A signed-out visitor can use the product within stated guest limits and is prompted to sign in to lift them.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/chat.tsx:553 (quoted code not found in the file now); apps/mobile/app/(public)/onboarding.tsx:804; apps/mobile/app/(app)/(tabs)/chat.tsx:1535; apps/mobile/app/(public)/onboarding.tsx:345 (quoted code not found in the file now)
- **Where to find it:** New chat > header switch Chat or Work > Work while signed out (opens sign-in); or Drawer > Cloud while signed out (path not confirmed in the code; trust the screen)
- **Needs:** a signed-out or Free account
