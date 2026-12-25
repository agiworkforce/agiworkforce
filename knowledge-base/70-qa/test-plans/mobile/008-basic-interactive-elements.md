---
id: "PLAN-mobile-008"
type: "test-plan"
title: "Mobile · 8. Basic interactive elements"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "8"
---
# Mobile · 8. Basic interactive elements

40 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S8.01 Primary buttons.

- **Expected:** The main action in a view uses a visually emphasised primary button style, applied in shipped UI, whose label meets contrast on its fill.
- **Code:** done. Evidence present: apps/mobile/components/ui/button.tsx:45; apps/mobile/components/ui/button.tsx:101; apps/mobile/app/(auth)/reset-password.tsx:74; apps/mobile/app/(auth)/reset-password.tsx:85
- **Where to find it:** Reset password screen (opened from a password recovery link, not from a menu) > Open Web Account button (labels found in the code)
- **Needs:** a password recovery link (or a way to open the reset-password route)

## S8.02 Secondary buttons.

- **Expected:** A less prominent secondary (outline/ghost) button style exists and is used beside primary actions in shipped UI.
- **Code:** done. Evidence present: apps/mobile/components/ui/button.tsx:82; apps/mobile/app/(auth)/reset-password.tsx:78; apps/mobile/app/(auth)/reset-password.tsx:85
- **Where to find it:** Reset password screen > Lost Your Email or Two-Factor Device? button (labels found in the code)
- **Needs:** a password recovery link

## S8.03 Destructive buttons.

- **Expected:** Irreversible actions use a distinct destructive button style (danger colour before hover) whose label meets contrast.
- **Code:** done. Evidence present: apps/mobile/components/ui/button.tsx:111
- **Where to find it:** Schedule form for an existing schedule > Delete Schedule button (labels found in the code)
- **Needs:** a paid account with at least one scheduled task (Scheduled tasks need Premium)

## S8.04 Icon-only buttons.

- **Expected:** Icon-only buttons exist in shipped UI and each carries an accessible name (aria-label or equivalent).
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:2323; apps/mobile/app/(app)/chat/[id].tsx:2326; apps/mobile/app/(app)/chat/[id].tsx:2314
- **Where to find it:** Chat screen (phone width) > Open menu icon at the top left of the chat header (labels found in the code)
- **Needs:** a chat with messages; a phone-width layout (not the wide persistent drawer)

## S8.06 Toggle buttons.

- **Expected:** A toggle button (a button with an on/off pressed state announced to assistive tech) is used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/app/(app)/camera.tsx:334; apps/mobile/app/(app)/camera.tsx:331
- **Where to find it:** Add to chat (plus button under the composer) > Camera > camera screen > torch icon at the bottom (labels found in the code)
- **Needs:** a phone with a back camera and a torch; camera permission (not possible on a Mac without a camera)

## S8.07 Button groups.

- **Expected:** Related buttons are grouped into a labelled button group in shipped UI.
- **Code:** partial. Evidence none: the ledger gives no code location
- **Known to be unfinished:** The approve and deny row of the tool approval controls (CloudToolApprovalControls.tsx) is not exposed as a labelled button group.
- **Where to find it:** Chat reply that asks for tool approval > Allow / Deny buttons under the request (labels found in the code)
- **Needs:** a cloud account and a request that needs tool approval

## S8.08 Text links.

- **Expected:** Links in text are visibly styled as links and open their destination when activated.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:133 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:23 (quoted code not found in the file now)
- **Where to find it:** Chat > ask a question whose answer contains a web link > tap the link in the reply (path not confirmed in the code; trust the screen)
- **Needs:** a cloud or local chat that returns links

## S8.09 Text inputs.

- **Expected:** Single-line text inputs with a visible label or accessible name are used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/app/(app)/(tabs)/projects.tsx:451; apps/mobile/app/(app)/(tabs)/projects.tsx:450
- **Where to find it:** Projects tab > Search projects field; or Settings > Customize > Personalization > Full Name field (labels found in the code)
- **Needs:** none for the Projects search; the Personalization field needs a signed-in account

## S8.10 Multiline inputs.

- **Expected:** A multi-line text area that accepts newlines is used in shipped UI (e.g. the composer).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:429; apps/mobile/src/features/chat/components/ChatInput.tsx:1059 (quoted code not found in the file now)
- **Where to find it:** Chat tab > message box at the bottom (placeholder "Type or hold to talk") (labels found in the code)
- **Needs:** none; the placeholder may differ when offline

## S8.11 Search fields.

- **Expected:** A search field (search semantics, placeholder or label, filters as typed or on submit) is used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/ChatsListScreen.tsx:930; apps/mobile/src/features/model-picker/components/ModelPickerSheet.tsx:814; apps/mobile/src/features/chat/ChatsListScreen.tsx:929
- **Where to find it:** Search icon in the drawer (opened from the Open menu icon) > Search field with placeholder "Search" (labels found in the code)
- **Needs:** a few chats to search

## S8.12 Password fields.

- **Expected:** Secret entry (passwords, API keys, tokens) uses a masked field in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/AddCustomConnectorModal.tsx:204; apps/mobile/src/features/settings/cloud-connectors/AddCustomConnectorModal.tsx:198
- **Where to find it:** Connectors > Add custom MCP > Auth token (optional) field (labels found in the code)
- **Needs:** a signed-in account (cloud connectors)

## S8.13 One-time-code fields.

- **Expected:** A one-time-code field (short numeric code, one-time-code autofill or paste) is used where the product asks for a code.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** Sign-in screen > type email > Continue > Use an email code instead > Verification code field (labels found in the code)
- **Needs:** an email inbox you can read (the code is sent by an outside email service)

## S8.14 Checkboxes.

- **Expected:** Checkboxes (independent on/off choices in a list, with checked state exposed) are used in shipped UI.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/notifications/index.tsx:637 (quoted code not found in the file now); apps/mobile/src/features/settings/notifications/index.tsx:636 (quoted code not found in the file now)
- **Where to find it:** Settings > Notifications > Quiet hours > Days row (Sunday to Saturday) (labels found in the code)

## S8.15 Radio groups.

- **Expected:** A radio group (mutually exclusive options, all visible, with checked state exposed) is used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/StyleSelector.tsx:172; apps/mobile/src/features/chat/components/StyleSelector.tsx:159
- **Where to find it:** Chat > Add to chat > style row (opens the style selector) > Normal, Concise, Explanatory, Learning, Formal (labels found in the code)

## S8.16 Switches.

- **Expected:** Switches (immediate on/off settings with switch semantics) are used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/integrations.tsx:209; apps/mobile/app/(app)/settings/integrations.tsx:211; apps/mobile/components/ui/switch.tsx:13
- **Where to find it:** Settings > Customize > Device Integrations > calendar row switch (labels found in the code)
- **Needs:** a device with calendar access (the switch asks for permission)

## S8.17 Segmented controls.

- **Expected:** A segmented control (a small set of mutually exclusive options shown as joined segments) is used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ModeToggle.tsx:115; apps/mobile/src/features/chat/components/ModeToggle.tsx:123
- **Where to find it:** Open menu (top left of a chat) > drawer > Local | Cloud segmented control (labels found in the code)
- **Needs:** a Cloud-enabled account to change to Cloud (Cloud is disabled otherwise)

## S8.18 Single-select menus.

- **Expected:** A single-select menu (choose one value from a list) is used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/model-picker/components/ModelPickerSheet.tsx:814; apps/mobile/app/(app)/models.tsx:250; apps/mobile/app/(app)/models.tsx:244
- **Where to find it:** Settings > General > Models (row shows the current model) > model list; or the Choose a model control in the chat (labels found in the code)
- **Needs:** none; some models need a paid plan

## S8.19 Searchable comboboxes.

- **Expected:** A searchable combobox (type to filter a list, then pick one, with listbox semantics or keyboard navigation) is used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/model-picker/components/ModelPickerSheet.tsx:806; apps/mobile/src/features/model-picker/components/ModelPickerSheet.tsx:814; apps/mobile/app/(app)/chat/[id].tsx:2282
- **Where to find it:** Settings > General > Models, or Choose a model > search field "Search models…" (labels found in the code)

## S8.23 Sliders.

- **Expected:** A slider (drag or arrow keys to set one value on a scale) is used in shipped UI.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/personalization/index.tsx:123 (quoted code not found in the file now); apps/mobile/src/features/settings/personalization/index.tsx:128 (quoted code not found in the file now)
- **Where to find it:** Settings > Voice > Speed slider (also Pitch) (labels found in the code)

## S8.25 Date pickers.

- **Expected:** A date picker (calendar or native date control) is used where a date is entered in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/ScheduleDateTimeField.tsx:123
- **Where to find it:** Schedules > Create schedule > Repeat set to once > Date field "Choose a date" (labels found in the code)
- **Needs:** a paid account that allows scheduled tasks (Premium or higher)

## S8.26 Time pickers.

- **Expected:** A time picker (native or custom time control) is used where a time is entered in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/ScheduleDateTimeField.tsx:123
- **Where to find it:** Schedules > Create schedule > recurrence with a time > "Preferred time" field "Choose a time" (labels found in the code)
- **Needs:** a paid account that allows scheduled tasks

## S8.27 Timezone pickers.

- **Expected:** A time zone picker (searchable list of zones, defaulting to the device zone) is used where schedules take a zone.
- **Code:** done. Evidence present: apps/mobile/src/features/schedules/components/TimezonePickerField.tsx:36; apps/mobile/src/features/schedules/components/ScheduleForm.tsx:319
- **Where to find it:** Schedules > Create schedule > Time zone row (shows the current zone) > search field "Search time zones" (labels found in the code)
- **Needs:** a paid account that allows scheduled tasks

## S8.28 Color pickers.

- **Expected:** A colour picker (swatches or a colour input) is used where the user chooses a colour.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/accent-color/index.tsx:51; apps/mobile/src/features/settings/accent-color/index.tsx:54; apps/mobile/src/features/settings/index.tsx:474 (quoted code not found in the file now)
- **Where to find it:** Settings > General > Accent color > colour swatches (Neutral, Blue, Cyan, Green, Lime) (some labels not found in the code; trust the screen)

## S8.29 File inputs.

- **Expected:** A file input (choose files from the device) is used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/app/(app)/chat/[id].tsx:1606; apps/mobile/app/(app)/chat/[id].tsx:1601
- **Where to find it:** Chat > Add to chat > File (labels found in the code)
- **Needs:** a file to upload on the device

## S8.31 Tabs.

- **Expected:** Tabs (a tablist switching between panels, with the selected tab exposed) are used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/app/(app)/projects/[id].tsx:258; apps/mobile/app/(app)/projects/[id].tsx:250
- **Where to find it:** Projects tab > open a project > tabs "Chats", "Sources", "Artifacts", "Routines" ("Work" when shown) (labels found in the code)
- **Needs:** a project (create one first if none exists)

## S8.32 Accordions.

- **Expected:** An accordion (a stack of sections that expand and collapse, each with a labelled header) is used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:1044; apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:1037
- **Where to find it:** Open menu > New chat > send a message that makes the assistant use a tool (for example a web search) > tap the Agent activity row under the reply (labels found in the code)
- **Needs:** a signed-in account that can send chat messages that use tools

## S8.33 Disclosure controls.

- **Expected:** A disclosure control (a toggle that shows or hides one block of detail, exposing its expanded state) is used in shipped UI.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/CollapsibleSources.tsx:90 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:1017 (quoted code not found in the file now); apps/mobile/app/(app)/chat/[id].tsx:2282
- **Where to find it:** Open menu > New chat > ask a question that returns web sources > tap View N sources under the reply (labels found in the code)
- **Needs:** a signed-in account and a question that returns web sources

## S8.34 Dropdown menus.

- **Expected:** Dropdown menus (a button that opens a list of actions with menu keyboard behaviour) are used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/voice/components/AudioRoutePicker.tsx:92; apps/mobile/src/features/voice/components/AudioRoutePicker.tsx:91
- **Where to find it:** Settings > Voice > open the voice call screen > tap the audio route button in the live voice bar (Audio route, Automatic) (labels found in the code)
- **Needs:** a microphone and a device that supports switching the audio route

## S8.35 Context menus.

- **Expected:** A context menu (right-click or long-press opens actions for the item under the pointer) is used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/app/(app)/(tabs)/projects.tsx:401; apps/mobile/app/(app)/(tabs)/projects.tsx:400
- **Where to find it:** Open menu > long-press a chat in the list > choose from the menu (Rename, Archive, Delete and others) (labels found in the code)
- **Needs:** a chat in the list

## S8.40 Badges.

- **Expected:** Badges (small status or count markers attached to an item) are used in shipped UI.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/projects.tsx:312 (quoted code not found in the file now); apps/mobile/app/(app)/chat/[id].tsx:2282
- **Where to find it:** Open menu > Notifications, then look at the priority tag on each notification (labels found in the code)
- **Needs:** a notification with High or Critical priority (not every account has one)

## S8.41 Tags.

- **Expected:** Tags (small labels that categorise or describe an item, distinct from status badges) are used in shipped UI.
- **Code:** done. Evidence moved: apps/mobile/src/features/artifacts/index.tsx:327 (quoted code not found in the file now); apps/mobile/src/features/artifacts/index.tsx:26 (quoted code not found in the file now)
- **Where to find it:** Search > type Artifacts > tap Artifacts > look at the small label on each artifact card (labels found in the code)
- **Needs:** at least one artifact in the account

## S8.42 Avatars.

- **Expected:** Message authors are distinguished visually and for assistive technology (R-n: avatar or equivalent marker plus an accessible label).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:676 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:1129
- **Where to find it:** Open menu > New chat > send any message > look at the author name for your message (You) and for the reply (the model name or AGI) (labels found in the code)
- **Needs:** a signed-in account that can get a reply

## S8.43 Progress indicators.

- **Expected:** Progress indicators (determinate bars or indeterminate spinners with an accessible name) are used in shipped UI.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/companion/agent/[id].tsx:252; apps/mobile/src/features/chat/components/AddToChatSheet.tsx:1102 (quoted code not found in the file now); apps/mobile/app/(app)/chat/[id].tsx:2282
- **Where to find it:** Open menu > Agents > tap an agent that is running > look at the bar and the Step N of M line under it (labels found in the code)
- **Needs:** a running cloud agent

## S8.44 Skeleton loaders.

- **Expected:** Skeleton placeholders stand in for content while it loads.
- **Code:** done. Evidence present: apps/mobile/app/(app)/schedules/index.tsx:206; apps/mobile/app/(app)/chat/[id].tsx:2282
- **Where to find it:** Open menu > More > Schedules, while the list is loading for the first time (labels found in the code)
- **Needs:** a signed-in account; a slow connection makes the placeholders easier to see

## S8.45 Toasts.

- **Expected:** Toasts (transient, non-blocking notifications that dismiss themselves) are used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/shared/components/Toast.tsx:14
- **Where to find it:** Open menu > long-press a chat > Archive > look at the bar at the bottom: Chat archived. Find it in Settings, Data controls, Archived chats. with Undo (labels found in the code)
- **Needs:** an AGI Cloud chat (signed in)

## S8.46 Inline alerts.

- **Expected:** Inline alerts (a message block inside the content, with alert or status semantics, for warnings or errors) are used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/app/(public)/onboarding.tsx:891; apps/mobile/app/(public)/onboarding.tsx:790
- **Where to find it:** Open menu > New chat > turn on airplane mode > send a message > look at the alert above the message box: Message failed to send: (labels found in the code)
- **Needs:** a way to make sending fail, such as airplane mode

## S8.47 Banners.

- **Expected:** Banners (a full-width strip at the top or bottom of a view for system or account messages) are used in shipped UI.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/chat/[id].tsx:1467 (quoted code not found in the file now); apps/mobile/app/(app)/chat/[id].tsx:2718
- **Where to find it:** Open menu > New chat > send a message to a provider that needs consent > look at the strip above the message box with the Review button (labels found in the code)
- **Needs:** an account and a provider that triggers the consent strip

## S8.48 Pagination controls.

- **Expected:** Pagination controls (next/previous, page numbers or an explicit "Load more") let the user move through a long list.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/archived-chats.tsx:588; apps/mobile/src/features/library/index.tsx:964
- **Where to find it:** Open menu > scroll to the bottom of the chat list > tap Load older chats (also Settings > Data controls > Archived chats > Load more) (labels found in the code)
- **Needs:** an AGI Cloud account with more chats than one page

## S8.49 Empty states.

- **Expected:** Empty states (a message and next step shown when a list or view has no content) are used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/app/(app)/schedules/index.tsx:352; apps/mobile/app/(app)/chat/[id].tsx:2282
- **Where to find it:** Open menu > More > Schedules, with no schedules in the account (labels found in the code)
- **Needs:** a paid account that can create schedules (a Free account sees the locked title instead)

## S8.50 Error states.

- **Expected:** Error states (a view-level message with a recovery action when content fails to load or a request fails) are used in shipped UI.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/ChatsListScreen.tsx:816
- **Where to find it:** Open menu > (the chat list fails to load on an AGI Cloud account) > tap Retry under the error text (labels found in the code)
- **Needs:** an AGI Cloud account and a network failure (airplane mode)
