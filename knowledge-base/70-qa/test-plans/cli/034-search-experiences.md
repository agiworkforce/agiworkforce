---
id: "PLAN-cli-034"
type: "test-plan"
title: "CLI · 34. Search experiences"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "34"
---
# CLI · 34. Search experiences

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S34.01 Search inside the current conversation.

- **Expected:** Inside an open conversation the user can type a query and jump between the messages that match it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4680
- **Where to find it:** In an open chat in the terminal app, type /find <text> and press Return (labels found in the code)

## S34.02 Search conversation history.

- **Expected:** The user can search past conversations by title and message text and open a matching chat; only conversations the user can see in history are returned.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:7848; apps/cli/src/repl/registry.rs:980; apps/cli/src/sessions.rs:919
- **Where to find it:** In the terminal, type agi --search <query> and press Return (labels found in the code)
- **Needs:** a few saved chats that contain a known word in a title or message

## S34.06 Search connected company sources.

- **Expected:** The assistant can search the user's connected work sources (Drive, Slack, Notion...) during a chat once they are connected.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/route.ts (text found, layout changed); apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/cli/src/models/managed_approvals.rs:126; apps/cli/src/claude_parity.rs:2772
- **Where to find it:** In a Managed Cloud chat in the terminal app, type /connectors and press Return (labels found in the code)
- **Needs:** a paid account, a Managed Cloud chat, and Google Drive, Slack or Notion connected at the account's connectors page

## S34.07 Public web search.

- **Expected:** A chat can search the public web and answer from the results.
- **Code:** done. Evidence present: apps/cli/src/features/exec/tools/web/mod.rs:340; apps/cli/src/auth.rs:1127; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2753
- **Where to find it:** In a chat in the terminal app, type /search <question> and press Return (labels found in the code)
- **Needs:** a Brave Search or Tavily key for a Local or BYOK chat, or a Managed Cloud chat on a model that can search the web

## S34.19 User-selected source collections.

- **Expected:** The user can put chosen sources into a named collection (e.g. a project's knowledge) and have chats search only/also that collection.
- **Code:** done. Evidence present: apps/cli/src/cloud/knowledge.rs:89; apps/cli/src/lib.rs:3800; packages/contracts/cloud-contracts/src/project-knowledge.ts:123
- **Where to find it:** In the terminal, type agi projects add-file <project> <file> and press Return (labels found in the code)
- **Needs:** a paid account with a project in it and a small text file to add

## S34.22 Query clarification choices.

- **Expected:** When a search query is ambiguous the product offers clarification choices the user can pick before searching.
- **Code:** done. Evidence moved: apps/cli/src/platform/runtime/tool_catalog.rs (text found, layout changed); apps/cli/src/features/exec/tools/task_registry/mod.rs:605 (quoted code not found in the file now); apps/cli/src/features/exec/tools/task_registry/mod.rs:636; apps/cli/src/features/exec/tools/task_registry/mod.rs:566 (quoted code not found in the file now)
- **Where to find it:** not found in the code. Only a general ask_user tool was found (apps/cli/src/platform/runtime/tool_catalog.rs) that offers options for any question; nothing ties it to ambiguous search queries. Searched apps/cli/src for "clarif" only.

## S34.27 Open original source.

- **Expected:** From a citation or source card the user can open the original page/document.
- **Code:** done. Evidence present: apps/cli/src/sources.rs:91; apps/cli/src/tui/tui_app.rs:8665; apps/cli/src/repl/mod.rs:833; crates/agiworkforce-llm/src/stream.rs:877; apps/cli/src/models/streaming.rs:924; apps/cli/src/features/exec/tools/web/mod.rs:581
- **Where to find it:** not found in the code. The Sources block shows numbered titles and web addresses as plain text (apps/cli/src/sources.rs); searching apps/cli/src for open, xdg-open and webbrowser found no open-link action for sources.

## S34.32 Empty-results and unavailable-source states.

- **Expected:** Searches that find nothing, or whose source/provider is unavailable, show a clear empty or unavailable state instead of silence.
- **Code:** done. Evidence present: apps/cli/src/features/exec/tools/web/mod.rs:487; apps/cli/src/features/exec/tools/web/mod.rs:459
- **Where to find it:** In a chat in the terminal app, type /search <question> and press Return (labels found in the code)
- **Needs:** a chat with no search key saved for the first step; a Managed Cloud account whose plan blocks web search for the unavailable message
