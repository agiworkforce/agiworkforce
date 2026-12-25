---
id: "PLAN-mobile-039"
type: "test-plan"
title: "Mobile · 39. Memory product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "39"
---
# Mobile · 39. Memory product

23 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S39.02 Memory enable/disable control.

- **Expected:** A visible switch turns Memory on or off, and when off the assistant neither reads nor saves memories.
- **Code:** done. Evidence moved: apps/mobile/src/features/memory/components/MemoryControlsCard.tsx:64; apps/mobile/app/(app)/profile/index.tsx:199; apps/mobile/stores/chat/chatExecutionStore.ts:1364 (quoted code not found in the file now); apps/mobile/services/cloudSettingsMapping.ts:133 (quoted code not found in the file now)
- **Where to find it:** Open menu > Settings > Customize > Memory, then the switch labelled Memory at the top (labels found in the code)
- **Needs:** a saved memory first (see S39.10) to check the effect

## S39.03 Separate past-chat-reference control.

- **Expected:** A control separate from the Memory switch decides whether the assistant may look up excerpts from other past chats.
- **Code:** done. Evidence moved: apps/mobile/src/features/memory/components/MemoryControlsCard.tsx:82; apps/mobile/stores/chat/chatExecutionStore.ts:1369 (quoted code not found in the file now); apps/mobile/services/cloudSettingsMapping.ts:167
- **Where to find it:** Settings > Customize > Memory, then the switch labelled Search and reference chats (labels found in the code)
- **Needs:** one older chat with a distinct topic

## S39.04 Saved-Memory list.

- **Expected:** The user can open a list of every memory the assistant has saved about them.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/memory.tsx:732; apps/mobile/app/(app)/profile/index.tsx:199; apps/mobile/src/features/memory/store.ts:143; apps/mobile/services/cloudSyncEngine.ts:594
- **Where to find it:** Settings > Customize > Memory (the list below the controls) (labels found in the code)
- **Needs:** a few saved memories (add them with S39.10 first); with none, the screen shows No memories yet

## S39.05 Memory search.

- **Expected:** The user can search or filter their saved memories by text.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/memory.tsx:643; apps/mobile/app/(app)/profile/index.tsx:199; apps/mobile/src/features/memory/store.ts:421
- **Where to find it:** Settings > Customize > Memory, then the field Search memories... (labels found in the code)
- **Needs:** two or more saved memories with different words

## S39.06 Topic grouping.

- **Expected:** Saved memories are grouped by topic (e.g. preferences, work, background) when the user reviews them.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/memory.tsx:315; apps/mobile/app/(app)/settings/memory.tsx:315
- **Where to find it:** Settings > Customize > Memory, with the chip All selected and the search field empty (labels found in the code)
- **Needs:** saved memories of several kinds (for example facts, preferences and decisions learned from chats)

## S39.09 Ongoing-work summary.

- **Expected:** The user can read a summary of the ongoing work or projects the assistant knows they are pursuing.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/reflect.tsx:488
- **Where to find it:** Settings > Customize > Reflect (Cloud mode only), then the section Work in progress (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with some Cloud chats

## S39.10 Add Memory manually.

- **Expected:** The user can type a new fact and save it to their memory, where later chats can use it.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/memory.tsx:767; apps/mobile/app/(app)/profile/index.tsx:199; apps/mobile/src/features/memory/store.ts:190; apps/mobile/services/cloudSyncEngine.ts:624
- **Where to find it:** Settings > Customize > Memory, then the round + button Add memory at the bottom right (labels found in the code)
- **Needs:** Memory turned on

## S39.11 Explicit “remember this” action.

- **Expected:** From inside a conversation the user can explicitly ask the assistant to remember something and gets confirmation it was saved.
- **Code:** done. Evidence present: apps/mobile/src/features/memory/services/memoryCommands.ts:224; apps/mobile/src/features/memory/services/memoryCommands.ts:209
- **Where to find it:** Chat tab: type Remember that ... in the message box and send (labels found in the code)
- **Needs:** Memory turned on

## S39.12 Automatic Memory update.

- **Expected:** After ordinary conversations the assistant automatically saves new durable facts to memory (when allowed).
- **Code:** done. Evidence present: apps/mobile/src/features/memory/components/MemoryControlsCard.tsx:86; apps/mobile/src/features/memory/services/consolidation.ts:74; apps/mobile/src/features/memory/services/consolidation.ts:176
- **Where to find it:** Settings > Customize > Memory, then the switch labelled Generate memory from chat history (labels found in the code)
- **Needs:** Memory and the generate switch on; a normal chat

## S39.13 Edit Memory.

- **Expected:** The user can change the text of a saved memory and the corrected text is what later chats use.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/memory.tsx:222 (quoted code not found in the file now); apps/mobile/app/(app)/profile/index.tsx:199; apps/mobile/src/features/memory/store.ts:192 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Memory, then the pencil button Edit memory on a card (labels found in the code)
- **Needs:** a saved memory

## S39.14 Delete individual Memory.

- **Expected:** The user can delete one saved memory so the assistant stops using it.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/memory.tsx:425; apps/mobile/app/(app)/profile/index.tsx:199; apps/mobile/src/features/memory/store.ts:302
- **Where to find it:** Settings > Customize > Memory, swipe a card to the left and tap the red trash button (labels found in the code)
- **Needs:** a saved memory

## S39.15 Delete all Memory.

- **Expected:** One action deletes every saved memory, after a confirmation, and afterwards none remain.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/memory.tsx:367; apps/mobile/src/features/memory/store.ts:340
- **Where to find it:** Settings > Customize > Memory, then the red row Reset memory (labels found in the code)
- **Needs:** some saved memories

## S39.16 Prioritize Memory.

- **Expected:** The user can mark a memory as important (pin) so it is kept and preferred over others.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/memory.tsx:342; apps/mobile/app/(app)/profile/index.tsx:199; apps/mobile/src/features/memory/store.ts:373; apps/mobile/src/features/memory/store.ts:615
- **Where to find it:** Settings > Customize > Memory, then the pin button Pin memory on a card (labels found in the code)
- **Needs:** two or more saved memories

## S39.17 Memory source/provenance.

- **Expected:** Each saved memory shows where it came from (typed by the user, imported, or learned from a named conversation).
- **Code:** done. Evidence present: apps/mobile/src/features/settings/components/MemoryItem.tsx:55
- **Where to find it:** Settings > Customize > Memory, read the small line under each memory card (labels found in the code)
- **Needs:** a memory added by hand, an import, and a chat-learned memory

## S39.18 Last-updated information.

- **Expected:** Each saved memory shows when it was last added or changed.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/components/MemoryItem.tsx:48
- **Where to find it:** Settings > Customize > Memory, read the time line on each memory card (labels found in the code)
- **Needs:** a memory you can add and edit

## S39.19 Correction of stale information.

- **Expected:** When the user states a newer fact that contradicts a stored memory, the outdated memory stops being used without a manual edit.
- **Code:** done. Evidence present: apps/mobile/src/features/memory/services/localMemoryWriter.ts:25
- **Where to find it:** no screen of its own. The rule runs automatically on the same topic; the code does not show a control for it.
- **Needs:** Memory on; a Free or paid account is not needed

## S39.20 Conflicting-Memory resolution.

- **Expected:** When two memories disagree, a stated rule decides which one the assistant uses, and the user can see or settle the conflict.
- **Code:** done. Evidence present: apps/mobile/src/features/memory/services/localMemoryWriter.ts:25; apps/mobile/app/(app)/settings/memory-conflicts.tsx:72
- **Where to find it:** Settings > Customize > Memory > Replaced memories (labels found in the code)
- **Needs:** two conflicting memories

## S39.21 Memory import.

- **Expected:** The user can bring memories from a file or another assistant into their memory, preview them, and later chats use them.
- **Code:** done. Evidence present: apps/mobile/src/features/memory/store.ts:348; apps/mobile/app/(app)/settings/memory-import.tsx:396
- **Where to find it:** Settings > Customize > Memory, then the upload button labelled Import memories at the top right (labels found in the code)
- **Needs:** a text or JSON file, or some pasted lines

## S39.22 Memory export.

- **Expected:** The user can download their saved memories in a readable file.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/data-controls/index.tsx:43 (quoted code not found in the file now); apps/mobile/app/(app)/profile/index.tsx:209; apps/mobile/services/dsarExport.ts:284 (quoted code not found in the file now); apps/mobile/src/features/settings/cloud-account/index.tsx:510; apps/mobile/services/cloudDataExport.ts:28 (quoted code not found in the file now)
- **Where to find it:** Settings > Data controls > Local data > Export Local Data (labels found in the code)
- **Needs:** some saved memories; a way to open a .json file

## S39.26 Organization knowledge distinct from personal Memory.

- **Expected:** Organization or workspace knowledge is kept apart from personal memory: work memories never appear in personal chats and vice versa, and the user can tell which is which.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/memory.tsx:72; apps/mobile/app/(app)/settings/memory.tsx:282
- **Where to find it:** Settings > Customize > Memory, read the scope line under the count (labels found in the code)
- **Needs:** an AGI Cloud account in a workspace, with a workspace memory and a personal chat

## S39.28 Temporary-chat exclusions.

- **Expected:** In a temporary chat nothing is read from or saved to memory, and the temporary chat is never used later as past-chat context.
- **Code:** done. Evidence moved: apps/mobile/stores/chat/chatExecutionStore.ts:3384; apps/mobile/stores/chat/chatExecutionStore.ts:1250 (quoted code not found in the file now)
- **Where to find it:** Chat tab: the eye-off button for temporary chat; or Settings > General > Temporary Chat (labels found in the code)
- **Needs:** Memory on, with one saved memory

## S39.29 Sensitive-Memory controls.

- **Expected:** The user can stop sensitive information from being remembered (e.g. never-remember terms or categories), and sensitive facts such as credentials are refused automatically.
- **Code:** done. Evidence present: apps/mobile/src/features/memory/services/localMemoryWriter.ts:32; apps/mobile/src/features/memory/services/memoryCommands.ts:109
- **Where to find it:** Settings > Customize > Memory, then the switch Include sensitive topics in memory; in Cloud mode also Never remember (labels found in the code)
- **Needs:** Memory on; use a fake test value only, never a real credential; Never remember needs Cloud mode

## S39.30 Memory reset independent from chat deletion.

- **Expected:** The user can reset all memory without deleting chats, and deleting chats does not silently wipe (or silently keep) memory.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/memory.tsx:572; apps/mobile/src/features/memory/store.ts:340
- **Where to find it:** Settings > Data controls > Local data > Local chats > Delete all local chats (and separately Settings > Customize > Memory > Reset memory) (labels found in the code)
- **Needs:** some chats and some memories; this removes data, so use a test account
