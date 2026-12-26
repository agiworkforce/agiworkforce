---
id: "PLAN-vscode-057"
type: "test-plan"
title: "VS Code · 57. Tool catalog and invocation experience"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "57"
---
# VS Code · 57. Tool catalog and invocation experience

25 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S57.01 Search tool.

- **Expected:** The assistant can call a web-search tool during a turn and the searches and their sources are shown to the user.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:4755; apps/extension-vscode/src/integrations/localRuntimeClient.ts:1217
- **Where to find it:** AGI Code sidebar > + button (title "Attach or use tools") > Browse the web (labels found in the code)
- **Needs:** a web search key for Local or BYOK (the menu shows Set up web search when one is needed)

## S57.02 Fetch-page tool.

- **Expected:** The assistant can call a tool that fetches a given web page and reads its content, with the fetch shown in the transcript.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:568 (quoted code not found in the file now)
- **Where to find it:** Command Palette > AGI Code: Choose Tools for This Session > Web pages (labels found in the code)
- **Needs:** a web connection and the Web pages tool ticked

## S57.03 Source-reader tool.

- **Expected:** The assistant can call a tool that opens a cited source or document (PDF, Office file or page) by reference and reads its text.
- **Code:** done. Evidence present: apps/cli/src/features/exec/tools/file_ops/mod.rs:684; apps/cli/src/documents.rs:115; apps/extension-vscode/src/integrations/localRuntimeClient.ts:1476
- **Where to find it:** AGI Code sidebar > chat box: ask the assistant to read a PDF or Office file in the workspace (labels found in the code)
- **Needs:** a PDF or Office file in the open folder

## S57.04 File-search tool.

- **Expected:** The assistant can call a tool that searches the user's files (by name or content) and returns matching paths or snippets.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:501
- **Where to find it:** AGI Code sidebar > chat box: ask the assistant to find a phrase in the project (labels found in the code)
- **Needs:** a project folder with files containing a known phrase

## S57.05 File-read tool.

- **Expected:** The assistant can call a tool that reads the contents of a file it names (in a sandbox or on the user's machine).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:500
- **Where to find it:** AGI Code sidebar > chat box: ask the assistant to read a named file (labels found in the code)
- **Needs:** a text file in the open folder

## S57.06 File-write tool.

- **Expected:** The assistant can call a tool that creates or overwrites a file it names (in a sandbox or on the user's machine).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:1085
- **Where to find it:** AGI Code sidebar > chat box: ask the assistant to create a new file (labels found in the code)
- **Needs:** a folder open in VS Code and an approval if asked

## S57.10 Code-execution tool.

- **Expected:** The assistant can call a tool that runs code it wrote and returns the output in the transcript.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:1088
- **Where to find it:** not found in the code. No dedicated code-execution tool was found in the tool catalog (apps/cli/src/platform/runtime/tool_catalog.rs). The nearest is the shell tool (Shell commands), which can run a script the assistant wrote. Searched the extension and CLI for a code-run tool name.

## S57.11 Shell tool.

- **Expected:** The assistant can call a tool that runs a shell command and returns its output and exit code.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:1088
- **Where to find it:** Command Palette > AGI Code: Choose Tools for This Session > Shell commands, then AGI Code sidebar > chat box (labels found in the code)
- **Needs:** a shell available on the machine and the Shell commands tool ticked

## S57.12 Patch/edit tool.

- **Expected:** The assistant can call a tool that edits part of an existing file (targeted replace or patch) rather than rewriting it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:1125
- **Where to find it:** Command Palette > AGI Code: Choose Tools for This Session > File edits, then AGI Code sidebar > chat box (labels found in the code)
- **Needs:** an existing file in the open folder

## S57.13 Browser-navigation tool.

- **Expected:** The assistant can call a tool that opens a URL in a real browser tab it controls.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:565 (quoted code not found in the file now)
- **Where to find it:** Command Palette > AGI Code: Choose Tools for This Session > Browser, then AGI Code sidebar > chat box (labels found in the code)
- **Needs:** a paired browser; the pairing steps were not found in the extension code

## S57.14 Browser-action tool.

- **Expected:** The assistant can call tools that click, type or read in a real browser page it controls.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:565 (quoted code not found in the file now)
- **Where to find it:** Command Palette > AGI Code: Choose Tools for This Session > Browser, then AGI Code sidebar > chat box (labels found in the code)
- **Needs:** a paired browser with a page open; the pairing steps were not found in the extension code

## S57.21 Memory tool.

- **Expected:** The assistant can call a memory tool to save, recall or delete a remembered fact during a turn.
- **Code:** done. Evidence present: apps/cli/src/platform/runtime/tool_catalog.rs:826
- **Where to find it:** AGI Code sidebar > chat box: ask the assistant to remember a fact; Command Palette > AGI Code: Memory to check it (labels found in the code)

## S57.22 Calendar tool.

- **Expected:** The assistant can call a calendar tool to read or create events in the user's calendar.
- **Code:** done. Evidence present: apps/cli/src/models/managed_approvals.rs:132; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6606
- **Where to find it:** not found in the code. No calendar tool was found in the extension or the CLI tool catalog. Calendar appears only as a connector event source for scheduled triggers (apps/cli/src/schedules/triggers.rs) and in the generic connector approval text (apps/cli/src/models/managed_approvals.rs).

## S57.23 Messaging tool.

- **Expected:** The assistant can call a messaging tool to read or send messages on a connected service (e.g. Slack) after approval.
- **Code:** done. Evidence present: apps/cli/src/models/managed_approvals.rs:132; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6606
- **Where to find it:** not found in the code. No Slack messaging tool was found. send_message in the CLI catalog is for agent-team teammates, not a connected service. Slack appears only as a schedule trigger source (apps/cli/src/schedules/triggers.rs) and the generic connector approval text.

## S57.24 Scheduling tool.

- **Expected:** The assistant can call a tool that creates, lists or deletes a scheduled task for the user.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:627 (quoted code not found in the file now)
- **Where to find it:** Command Palette > AGI Code: Show Schedules; or AGI Code sidebar > chat box: ask the assistant to schedule a task (labels found in the code)
- **Needs:** a signed-in AGI account (scheduled work runs in the AGI cloud and cannot be local-only)

## S57.25 Agent-delegation tool.

- **Expected:** The assistant can call a tool that delegates a sub-task to another agent and uses its result.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/agent/chat.rs:2769
- **Where to find it:** AGI Code sidebar > chat box: ask for a sub-task to be handed to a subagent (labels found in the code)

## S57.26 Clarification/input tool.

- **Expected:** The assistant can call a tool that asks the user a clarifying question (with choices) and waits for the answer.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7262; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1849; apps/extension-vscode/src/integrations/localRuntimeClient.ts:1098
- **Where to find it:** AGI Code sidebar > chat box: ask a request that needs a choice first (labels found in the code)

## S57.28 Tool discovery.

- **Expected:** When more tools are connected than fit in a turn, the model is told which others exist and can load them on demand.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:1143
- **Where to find it:** no screen of its own. The effect shows only as a tool search row in the transcript, whose label is built from the tool name. Tool discovery is in apps/cli/src/features/exec/tools/mod.rs.
- **Needs:** several tools available to the session

## S57.29 Tool search.

- **Expected:** The model or user can search the available tools by keyword and get matching tools with their descriptions.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/mod.rs:1143
- **Where to find it:** Command Palette > AGI Code: Choose Tools for This Session, then type a word in the list (labels found in the code)

## S57.31 Tool argument preview.

- **Expected:** Each tool call in the transcript shows the arguments it was called with (command, file, query or JSON).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:9082; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6693
- **Where to find it:** AGI Code sidebar > chat box: ask for a shell command, then click its tool row (labels found in the code)
- **Needs:** a folder open in VS Code

## S57.32 Tool-call progress.

- **Expected:** While a tool runs the transcript shows it as running (with elapsed time), then completed or failed.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7968; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6693
- **Where to find it:** AGI Code sidebar > chat box: ask for a shell command that takes a few seconds; watch the line above the tool rows (labels found in the code)
- **Needs:** a folder open in VS Code

## S57.33 Tool result preview.

- **Expected:** A finished tool call shows a short preview of its result in the transcript.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:7961; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6693
- **Where to find it:** AGI Code sidebar > chat box: ask for a shell command, then look at the finished tool row (labels found in the code)
- **Needs:** a folder open in VS Code

## S57.34 Tool result expansion.

- **Expected:** The user can expand a tool call to see its full arguments and result, and collapse it again.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:9187; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6693
- **Where to find it:** AGI Code sidebar > chat box: click any finished tool row (labels found in the code)
- **Needs:** a folder open in VS Code

## S57.36 Large-result references.

- **Expected:** An oversized tool result is stored in full and replaced in context by a reference the model or user can open later.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:6682; apps/cli/src/features/exec/tools/common/mod.rs:153
- **Where to find it:** AGI Code sidebar > chat box: ask for a command with a very long output, then expand its row (labels found in the code)
- **Needs:** a folder open in VS Code and an approval if asked

## S57.37 Tool receipt.

- **Expected:** After tool calls run, the user can later review a record of which tool ran, with what input, and its outcome.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/sessionReceipt.ts:60; apps/extension-vscode/src/extension.ts:254; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3824
- **Where to find it:** Command Palette > AGI Code: Show Session Activity (labels found in the code)
- **Needs:** a chat session that has run tools
