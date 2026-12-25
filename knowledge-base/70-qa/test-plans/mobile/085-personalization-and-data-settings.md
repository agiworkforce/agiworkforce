---
id: "PLAN-mobile-085"
type: "test-plan"
title: "Mobile · 85. Personalization and data settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "85"
---
# Mobile · 85. Personalization and data settings

15 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S85.01 Profile details.

- **Expected:** The user can view and edit their account profile (name, photo, email) on the surface, and the change is saved to the account.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/personalization/index.tsx:426; apps/mobile/src/features/settings/index.tsx:375
- **Where to find it:** Settings > Account > Account details (Cloud mode, signed in). Photo: the badge "Change profile photo" on the Account page. Local name: Settings > Customize > Personalization > Full Name (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and Cloud mode; a photo to choose

## S85.02 Custom instructions.

- **Expected:** The user can write custom instructions on the surface and they are applied to that surface's chats until changed or switched off.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/personalization.tsx:1; apps/mobile/src/features/settings/personalization/index.tsx:566; apps/mobile/services/cloudSettingsMapping.ts:141; apps/web/lib/server/user-identity.ts:250; apps/mobile/stores/chat/chatExecutionStore.ts:2815
- **Where to find it:** Settings > Customize > Personalization > Custom Instructions (labels found in the code)
- **Needs:** none (Local mode works; Cloud needs a signed-in account)

## S85.03 Communication style.

- **Expected:** The user can choose how the assistant communicates (tone, length, formatting) on the surface and replies follow it.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/personalization/index.tsx:637; apps/mobile/services/cloudSettingsMapping.ts:143; apps/web/lib/server/user-identity.ts:271; apps/mobile/stores/chat/chatExecutionStore.ts:2815
- **Where to find it:** Settings > Customize > Personalization > Style Preset, Response Length, Technical Level, Response Language (labels found in the code)

## S85.05 Saved Memory.

- **Expected:** The user can see, add, edit and delete saved memories on the surface and turn memory on or off, and saved memories are used in that surface's chats.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/memory.tsx:125; apps/mobile/services/preferences.ts:81
- **Where to find it:** Settings > Customize > Memory (labels found in the code)

## S85.06 Past-chat reference.

- **Expected:** The user can let the assistant search or reference their other chats when answering, and switch it off; temporary chats are never referenced.
- **Code:** done. Evidence present: apps/mobile/services/cloudSettingsMapping.ts:250; apps/mobile/services/cloudSettingsMapping.ts:167
- **Where to find it:** Settings > Customize > Memory > Search and reference chats (labels found in the code)
- **Needs:** at least one earlier chat with known content

## S85.11 Activity-history preference.

- **Expected:** The user can choose whether their chats are kept in history (and synced to the account) or not saved.
- **Code:** done. Evidence present: apps/web/app/api/search/route.ts:324; apps/web/app/api/search/route.ts:375; apps/web/lib/services/retrieval-search-service.ts:270; apps/web/lib/hooks/useConversations.ts:648; apps/web/app/api/chat/conversations/[id]/messages/lib/persist-message.ts:80; apps/web/lib/server/persist-free-offering-user.ts:33; apps/web/shared/components/CommandPalette/CommandPalette.tsx:122; apps/web/app/api/projects/route.ts:110; apps/web/app/api/projects/[id]/route.ts:63
- **Where to find it:** Settings > General > Temporary Chat (labels found in the code)

## S85.12 Training/improvement choice.

- **Expected:** The user can choose whether their content may be used to train or improve models.
- **Code:** done. Evidence gone: apps/mobile/src/features/settings/cloud-privacy/ProviderTrainingOptOutGroup.tsx:41 (file no longer exists); apps/mobile/src/features/settings/cloud-privacy/index.tsx:162 (quoted code not found in the file now)
- **Owner decision is open on this item.**
- **Where to find it:** Settings > Data controls > Privacy (Cloud mode, signed in), section "Model training" (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and Cloud mode

## S85.16 Temporary-chat preferences.

- **Expected:** The user can make new chats temporary by default (not saved, not used for memory) and the preference is honoured.
- **Code:** done. Evidence present: apps/web/lib/hooks/useChatStream.ts:4416; apps/web/lib/server/persist-free-offering-user.ts:33
- **Where to find it:** Settings > General > Temporary Chat (labels found in the code)

## S85.17 Archived-chat management.

- **Expected:** The user can list archived chats, restore them, and delete them.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/archived-chats.tsx:128 (quoted code not found in the file now); apps/mobile/src/features/archived-chats/service.ts:69 (quoted code not found in the file now)
- **Where to find it:** Settings > Data controls > Archived chats (Cloud mode, signed in) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least two archived chats

## S85.18 Delete all chats.

- **Expected:** One action deletes every chat in the user's history (active and archived) after confirmation, and the copy states truthfully whether they can be restored.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/data-controls/index.tsx:189 (quoted code not found in the file now); apps/mobile/src/features/archived-chats/service.ts:27 (quoted code not found in the file now)
- **Where to find it:** Settings > Data controls > Chat history > Delete all chats (cloud), or Settings > Data controls > Local chats > Delete all chats (this device) (labels found in the code)
- **Needs:** a test account with several chats, some archived

## S85.19 Shared-link management.

- **Expected:** The user can list the chat links (and published pages) they have shared and revoke any of them.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/shared-links.tsx:82 (quoted code not found in the file now); apps/mobile/src/features/shared-links/service.ts:43 (quoted code not found in the file now)
- **Where to find it:** Settings > Data controls > Shared links (Cloud mode, signed in) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one shared chat

## S85.20 Data export.

- **Expected:** The user can download a copy of their account data (chats, memory, files, settings) from the surface.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-account/index.tsx:916; apps/mobile/src/features/settings/cloud-account/index.tsx:510; apps/mobile/services/cloudDataExport.ts:28 (quoted code not found in the file now)
- **Where to find it:** Settings > Data controls > Local data > Export Local Data (this device), or Settings > Data controls > AGI Cloud account > Export Cloud data (cloud) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account for the cloud export

## S85.22 Import Memory.

- **Expected:** The user can import memories exported from another assistant and they become saved memories.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/memory.tsx:348; apps/mobile/app/(app)/settings/memory-import.tsx:128 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Memory > upload icon (accessible name "Import memories", shown only when Memory is on) (labels found in the code)
- **Needs:** a text or JSON file with memories from another assistant

## S85.23 Clear local storage.

- **Expected:** The user can wipe the data the app keeps on this device (local chats, cache, settings) from within the app.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/storage.tsx:173 (quoted code not found in the file now); apps/mobile/app/(app)/settings/storage.tsx:528; apps/mobile/services/dsarExport.ts:447
- **Where to find it:** Settings > Storage > Delete everything ("Clear cache" is separate) (labels found in the code)
- **Needs:** a test device with local data

## S85.26 Delete account.

- **Expected:** The user can delete their account (and its data) from the surface after an explicit confirmation.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-account/index.tsx:182 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-account/index.tsx:1003
- **Where to find it:** Settings > Data controls > AGI Cloud account > Delete account (signed in), then the Delete Account row (labels found in the code)
- **Needs:** a signed-in test AGI Cloud account
