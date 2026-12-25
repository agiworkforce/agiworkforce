---
id: "PLAN-cli-052"
type: "test-plan"
title: "CLI · 52. Custom-assistant builder"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "52"
---
# CLI · 52. Custom-assistant builder

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S52.01 Assistant manager.

- **Expected:** A user sees their custom assistants in one place and can open, edit or remove each.
- **Code:** done. Evidence present: apps/cli/src/agents.rs:1147; apps/cli/src/agents.rs:1165; apps/cli/src/agents.rs:1188
- **Owner decision is open on this item.**
- **Where to find it:** Type /agents (no words after it) in the AGI CLI chat screen. It opens the "Agents" list. (labels found in the code)
- **Needs:** at least one custom assistant already created

## S52.02 Create assistant.

- **Expected:** A user can create a new custom assistant from the product.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:268; apps/cli/src/agents.rs:580; apps/cli/src/agents.rs:1062
- **Owner decision is open on this item.**
- **Where to find it:** Type /agents create <description> (several words, for an AI-drafted assistant) or /agents create <name> (one word, for a blank template) in the chat screen. (labels found in the code)
- **Needs:** a signed-in account with a model for the description form; none for the blank template

## S52.04 Direct configuration editor.

- **Expected:** A user can edit an assistant's fields (name, instructions, model, tools) in a form or editor inside the product.
- **Code:** done. Evidence present: apps/cli/src/agents.rs:1188
- **Where to find it:** Type /agents set <name> <field> <value> in the chat screen. There is no form or editor screen; each command changes one field. (labels found in the code)
- **Needs:** a custom assistant to change

## S52.06 Assistant name.

- **Expected:** An assistant has a user-set name shown wherever it is listed or used.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:268; apps/cli/src/agents.rs:874; apps/cli/src/agents.rs:25
- **Where to find it:** Type /agents rename <name> <new-name> in the chat screen, then type /agents to check the list. (labels found in the code)
- **Needs:** a custom assistant to rename

## S52.08 Short description.

- **Expected:** An assistant has a short description shown in lists.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:268; apps/cli/src/agents.rs:874; apps/cli/src/agents.rs:25
- **Where to find it:** Type /agents set <name> description <text> in the chat screen, then type /agents to see it in the list. (labels found in the code)
- **Needs:** a custom assistant to describe

## S52.10 Instructions.

- **Expected:** An assistant has instructions that shape every conversation it runs.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:268; apps/cli/src/tui/tui_app.rs:5014; apps/cli/src/agents.rs:138
- **Where to find it:** Type /agents set <name> prompt <text> in the chat screen, then /agents show <name> to read it back. (labels found in the code)
- **Needs:** a custom assistant to give instructions to

## S52.16 Model preference.

- **Expected:** An assistant can pin a preferred model that is used when it runs.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:268; apps/cli/src/tui/tui_app.rs:5014; apps/cli/src/agents.rs:98
- **Where to find it:** Type /agents set <name> model <model name> in the chat screen, then /agents show <name>. Model names come from the model list in the product. (labels found in the code)
- **Needs:** a model name that this account can use

## S52.17 Tool selection.

- **Expected:** An assistant's configuration chooses which tools it may use.
- **Code:** done. Evidence moved: apps/cli/src/claude_parity.rs:268; apps/cli/src/tui/tui_app.rs:5014; apps/cli/src/agents.rs:67 (quoted code not found in the file now)
- **Where to find it:** Type /agents set <name> tools <tool names> in the chat screen, or /agents set <name> disallowedTools <tool names> to block some. Check the result with /agents show <name>. (labels found in the code)
- **Needs:** a custom assistant to change

## S52.18 Web-search enablement.

- **Expected:** An assistant's configuration can turn web search on or off for it.
- **Code:** done. Evidence moved: apps/cli/src/claude_parity.rs:268; apps/cli/src/tui/tui_app.rs:5014; apps/cli/src/agents.rs:67 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No web-search switch for an assistant was found in apps/cli/src/agents.rs or the picker. The only per-assistant control is the tools and disallowedTools list, which takes tool names; I did not find a product-defined web-search tool name outside tests. Searched the CLI source for web_search, web search and per-agent options.

## S52.19 Code-execution enablement.

- **Expected:** An assistant's configuration can turn code execution on or off for it.
- **Code:** done. Evidence moved: apps/cli/src/claude_parity.rs:268; apps/cli/src/tui/tui_app.rs:5014; apps/cli/src/agents.rs:67 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No code-execution switch for an assistant was found. The only per-assistant control is the tools and disallowedTools list; the code-execution tool name is not defined in the agent settings. Searched the CLI source for code_execution, code execution and per-agent options.

## S52.21 Connector selection.

- **Expected:** An assistant's configuration selects which connectors it can use.
- **Code:** done. Evidence present: apps/cli/src/agents.rs:1511; apps/cli/src/agent/mod.rs:1015; apps/cli/src/agent/chat.rs:2545
- **Where to find it:** not found in the code. The agent file frontmatter reads mcpServers (apps/cli/src/agents.rs) and applies it as the allowed MCP servers, but mcpServers is not one of the editable fields for /agents set. No connector picker was found. The only way found is editing the file that /agents path <name> prints. Searched for connector, mcp and mcpServers in the CLI source.

## S52.31 Private access.

- **Expected:** An assistant can be kept private to its creator.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:268; apps/cli/src/agents.rs:580; apps/cli/src/agents.rs:548; apps/cli/src/agents.rs:258
- **Where to find it:** not found in the code. No private setting for an assistant was found. Assistants are markdown files: project scope in .agiworkforce/agents and global scope in the user folder, shown as scope in the list. Searched apps/cli/src/agents.rs for private, visibility and share.

## S52.33 Workspace access.

- **Expected:** A builder can make an assistant available to everyone in their workspace/organization.
- **Code:** done. Evidence moved: apps/cli/src/agents.rs:228 (quoted code not found in the file now); apps/cli/src/agents.rs:289
- **Where to find it:** not found in the code. No workspace or organisation sharing for assistants was found. A project-scope assistant lives in the repository, so others see it only through the repository, and it loads only in a trusted project (trusted_project in apps/cli/src/agents.rs). Searched apps/cli/src/agents.rs for workspace, organization and share; the only hits are in tests.
