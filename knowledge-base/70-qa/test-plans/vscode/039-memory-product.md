---
id: "PLAN-vscode-039"
type: "test-plan"
title: "VS Code · 39. Memory product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "39"
---
# VS Code · 39. Memory product

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S39.02 Memory enable/disable control.

- **Expected:** A visible switch turns Memory on or off, and when off the assistant neither reads nor saves memories.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:2037; apps/extension-vscode/src/memory/memoryStore.ts:54; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2649 (quoted code not found in the file now)
- **Where to find it:** AGI Code: Open Settings > Instructions & editor > Memory > Use saved memory facts (switch) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S39.04 Saved-Memory list.

- **Expected:** The user can open a list of every memory the assistant has saved about them.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1809 (quoted code not found in the file now); apps/extension-vscode/src/memory/memoryTreeProvider.ts:195; apps/extension-vscode/src/memory/accountMemoryStore.ts:195
- **Where to find it:** Command Palette > AGI Code: Memory > List & remove facts (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with saved facts

## S39.05 Memory search.

- **Expected:** The user can search or filter their saved memories by text.
- **Code:** done. Evidence present: apps/extension-vscode/src/memory/memoryTreeProvider.ts:69; apps/extension-vscode/src/features/surfaces/treeQuickPick.ts:85
- **Where to find it:** Command Palette > AGI Code: Memory > List & remove facts, then the search box at the top of the list (labels found in the code)
- **Needs:** a signed-in account with at least two saved facts

## S39.06 Topic grouping.

- **Expected:** Saved memories are grouped by topic (e.g. preferences, work, background) when the user reviews them.
- **Code:** done. Evidence present: apps/extension-vscode/src/memory/memoryTreeProvider.ts:39; apps/extension-vscode/src/memory/memoryTreeProvider.ts:208
- **Where to find it:** Command Palette > AGI Code: Memory > List & remove facts (topic headings in the list) (labels found in the code)
- **Needs:** a signed-in account with facts in at least two topics

## S39.10 Add Memory manually.

- **Expected:** The user can type a new fact and save it to their memory, where later chats can use it.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2068
- **Where to find it:** Command Palette > AGI Code: Add Memory Fact (also AGI Code: Memory > Add a memory fact) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S39.11 Explicit “remember this” action.

- **Expected:** From inside a conversation the user can explicitly ask the assistant to remember something and gets confirmation it was saved.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2056
- **Where to find it:** Editor: select text, right-click it, choose AGI Code > Remember This (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a file open in the editor

## S39.12 Automatic Memory update.

- **Expected:** After ordinary conversations the assistant automatically saves new durable facts to memory (when allowed).
- **Code:** done. Evidence present: apps/cli/src/agent/chat.rs:1719
- **Where to find it:** no screen of its own. The save is done by the server and the AGI CLI after a turn. The VS Code code has no control for it, and which turns qualify, and whether CLI on-device memory reaches this list, were not confirmed.
- **Needs:** a signed-in AGI Cloud account with Memory on

## S39.13 Edit Memory.

- **Expected:** The user can change the text of a saved memory and the corrected text is what later chats use.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2107
- **Where to find it:** Command Palette > AGI Code: Memory > List & remove facts, then the edit button on a fact row (labels found in the code)
- **Needs:** a signed-in account with at least one saved fact

## S39.14 Delete individual Memory.

- **Expected:** The user can delete one saved memory so the assistant stops using it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:1935 (quoted code not found in the file now); apps/extension-vscode/src/memory/accountMemoryStore.ts:246
- **Where to find it:** Command Palette > AGI Code: Memory > List & remove facts, then the trash button on a fact row (labels found in the code)
- **Needs:** a signed-in account with at least one saved fact

## S39.15 Delete all Memory.

- **Expected:** One action deletes every saved memory, after a confirmation, and afterwards none remain.
- **Code:** done. Evidence present: apps/extension-vscode/src/core/commandSetup.ts:2015; apps/extension-vscode/src/memory/accountMemoryStore.ts:262; apps/extension-vscode/src/memory/accountMemoryClient.ts:195
- **Where to find it:** Command Palette > AGI Code: Memory > Clear account memory (labels found in the code)
- **Needs:** a signed-in account with saved facts

## S39.17 Memory source/provenance.

- **Expected:** Each saved memory shows where it came from (typed by the user, imported, or learned from a named conversation).
- **Code:** done. Evidence present: apps/extension-vscode/src/memory/memoryTreeProvider.ts:30; apps/extension-vscode/src/memory/memoryTreeProvider.ts:69
- **Where to find it:** Command Palette > AGI Code: Memory > List & remove facts, then the detail line under a fact (labels found in the code)
- **Needs:** a signed-in account with facts from more than one source (a typed fact and a chat-saved fact)

## S39.18 Last-updated information.

- **Expected:** Each saved memory shows when it was last added or changed.
- **Code:** done. Evidence moved: apps/extension-vscode/src/memory/memoryTreeProvider.ts:66; apps/extension-vscode/src/core/commandSetup.ts:1809 (quoted code not found in the file now); apps/extension-vscode/src/memory/accountMemoryStore.ts:195
- **Where to find it:** Command Palette > AGI Code: Memory > List & remove facts, then hover a fact (labels found in the code)
- **Needs:** a signed-in account with at least one saved fact

## S39.26 Organization knowledge distinct from personal Memory.

- **Expected:** Organization or workspace knowledge is kept apart from personal memory: work memories never appear in personal chats and vice versa, and the user can tell which is which.
- **Code:** done. Evidence present: apps/extension-vscode/src/memory/accountMemoryClient.ts:198; apps/extension-vscode/src/memory/accountMemoryStore.ts:193; apps/extension-vscode/src/memory/accountMemoryStore.ts:375; apps/extension-vscode/src/memory/memoryTreeProvider.ts:106; apps/extension-vscode/src/memory/memoryTreeProvider.ts:211
- **Where to find it:** Command Palette > AGI Code: Memory > List & remove facts, first row (labels found in the code)
- **Needs:** an AGI Cloud account that belongs to a workspace, with a personal account memory and a workspace memory to compare

## S39.29 Sensitive-Memory controls.

- **Expected:** The user can stop sensitive information from being remembered (e.g. never-remember terms or categories), and sensitive facts such as credentials are refused automatically.
- **Code:** done. Evidence present: apps/extension-vscode/src/memory/memoryExclusions.ts:22; apps/extension-vscode/src/memory/memoryExclusions.ts:77
- **Where to find it:** Command Palette > AGI Code: Memory > Never remember…, then Add a term (labels found in the code)
- **Needs:** a signed-in AGI Cloud account and a test term

## S39.30 Memory reset independent from chat deletion.

- **Expected:** The user can reset all memory without deleting chats, and deleting chats does not silently wipe (or silently keep) memory.
- **Code:** done. Evidence present: apps/extension-vscode/src/memory/accountMemoryStore.ts:262; apps/extension-vscode/src/memory/accountMemoryClient.ts:195
- **Where to find it:** Command Palette > AGI Code: Memory > Clear account memory (memory reset only) (labels found in the code)
- **Needs:** a signed-in account with saved facts and at least one chat

## S39.31 Cross-model personalization.

- **Expected:** Saved memory and personalization apply the same way whichever model the user picks.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2648 (quoted code not found in the file now); apps/extension-vscode/src/memory/memoryStore.ts:54; apps/extension-vscode/src/core/commandSetup.ts:1809 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. Memory is added to every turn by the same code path; the model is not checked in it.
- **Needs:** a signed-in account with Memory on and a saved fact

## S39.32 Cross-surface Memory continuity.

- **Expected:** A memory saved on one client appears and is used on every other client signed in to the same account.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:2096; apps/extension-vscode/src/memory/accountMemoryStore.ts:195; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2648 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The other clients' memory screens were not read, so where to look in them is unverified.
- **Needs:** a second client (web app, CLI or mobile) signed in to the same account
