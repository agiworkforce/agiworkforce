---
id: "PLAN-cli-058"
type: "test-plan"
title: "CLI · 58. MCP and interactive extension products"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "58"
---
# CLI · 58. MCP and interactive extension products

15 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S58.01 MCP server list.

- **Expected:** The user can see a list of the MCP servers configured for their account or workspace.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2158; apps/cli/src/lib.rs:5149
- **Where to find it:** Type "agi mcp list" in a terminal, or type "/mcp" in the agi chat screen (labels found in the code)

## S58.02 Add local server.

- **Expected:** The user can register a local (stdio) MCP server that the product starts on their machine.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2127; apps/cli/src/lib.rs:5101
- **Where to find it:** Type "agi mcp add <name> --command <executable>" in a terminal (in chat, "/mcp add <name> stdio <command>") (labels found in the code)
- **Needs:** a local executable for a stdio server

## S58.03 Add remote server.

- **Expected:** The user can add a remote MCP server by URL (with optional credentials) and it becomes available to the assistant.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2127; apps/cli/src/lib.rs:5101
- **Where to find it:** Type "agi mcp add <name> --url <url>" in a terminal (in chat, "/mcp add <name> <url>") (labels found in the code)
- **Needs:** a remote MCP server URL; a token if the server needs one

## S58.04 Server configuration editor.

- **Expected:** The user can view and edit an existing MCP server's configuration (URL, transport, arguments).
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2154; apps/cli/src/lib.rs:5192
- **Where to find it:** Type "agi mcp get <name>" in a terminal to view, then "agi mcp add <name> --url <url> --force" to edit (labels found in the code)
- **Needs:** an existing registered server

## S58.05 Environment-variable configuration.

- **Expected:** The user can set environment variables for an MCP server from the product.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:2150; apps/cli/src/lib.rs:3215 (quoted code not found in the file now)
- **Where to find it:** Type "agi mcp add <name> --command <executable> --env KEY=VALUE" in a terminal (labels found in the code)

## S58.06 Credential configuration.

- **Expected:** The user can supply credentials (token or OAuth sign-in) for an MCP server and they are stored securely.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2203; apps/cli/src/lib.rs:5359
- **Where to find it:** Type "agi mcp login <name>" in a terminal (for OAuth), or pass --header when adding a remote server (labels found in the code)
- **Needs:** an outside account (the remote server's sign-in) and a remote server that offers OAuth

## S58.07 Connection test.

- **Expected:** The user can test the connection to an MCP server and see whether it succeeded.
- **Code:** done. Evidence present: apps/cli/src/repl/registry.rs:1671; apps/cli/src/tui/tui_app.rs:7718
- **Where to find it:** Type "agi mcp get <name>" in a terminal, or "/mcp restart" in the agi chat screen (labels found in the code)
- **Needs:** a registered server (a remote one needs a reachable URL)

## S58.08 Tool discovery.

- **Expected:** Connecting an MCP server discovers its tools and the user can see them.
- **Code:** done. Evidence present: apps/cli/src/repl/registry.rs:1603; apps/cli/src/tui/tui_app.rs:6055
- **Where to find it:** Type "/mcp tools" in the agi chat screen, or "agi mcp get <name>" in a terminal (labels found in the code)
- **Needs:** a connected MCP server that offers tools

## S58.10 Prompt discovery where supported.

- **Expected:** Where a server offers prompts, the product lists them and lets the user run one.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:743; apps/cli/src/tui/tui_app.rs:6720
- **Where to find it:** Type "/" in the agi chat screen and find the entries that start with "[MCP:", or type "/mcp:<server>:<prompt>" (labels found in the code)
- **Needs:** a connected MCP server that offers prompts

## S58.11 Server capability inspector.

- **Expected:** The user can inspect a server's capabilities (protocol, tools, resources, prompts, extensions).
- **Code:** done. Evidence present: apps/cli/src/repl/registry.rs:1687; apps/cli/src/repl/registry.rs:1714; apps/cli/src/app_server/surfaces.rs:838; apps/cli/src/mcp/mod.rs:1551
- **Where to find it:** Type "/mcp info <server>" in the agi chat screen, or "agi mcp get <name>" in a terminal (labels found in the code)
- **Needs:** a connected MCP server

## S58.12 Server health and logs.

- **Expected:** Each server shows its health and the user can read recent logs or call history.
- **Code:** done. Evidence present: apps/cli/src/repl/registry.rs:1687; apps/cli/src/mcp/mod.rs:1555; apps/cli/src/app_server/surfaces.rs:838
- **Where to find it:** Type "/mcp info <server>" for health, or "/mcp logs <server>" for recent logs, in the agi chat screen (labels found in the code)
- **Needs:** a connected MCP server

## S58.13 Enable/disable server.

- **Expected:** The user can disable a configured server without removing it, and re-enable it.
- **Code:** done. Evidence present: apps/cli/src/repl/registry.rs:1654; apps/cli/src/tui/tui_app.rs:7718
- **Where to find it:** Type "agi mcp disable <name>" and "agi mcp enable <name>" in a terminal, or "/mcp disable <name>" and "/mcp enable <name>" in chat (labels found in the code)

## S58.14 Per-Project server configuration.

- **Expected:** MCP servers can be configured per project so they load only in that project.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3619 (quoted code not found in the file now); apps/cli/src/mcp/mod.rs:2012; apps/cli/src/mcp/mod.rs:1090
- **Where to find it:** Put a .mcp.json file in the project folder, then type "/mcp" in agi started from that folder (labels found in the code)
- **Needs:** a project folder you can write to; a terminal for the first approval

## S58.16 Private-network connector route.

- **Expected:** Where offered, an MCP server on a private network can be reached through a supported route.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2126; apps/cli/src/mcp/registry.rs:358
- **Where to find it:** not found in the code. Searched apps/cli/src/mcp for private network, relay, tunnel and bridge wording; only a URL check (apps/cli/src/mcp/registry.rs validate_remote_url) and unrelated sandbox text were found, and no private-network connector route was found.
- **Needs:** a server on a private network

## S58.27 Developer-mode connection flow.

- **Expected:** A developer can connect an in-development server (e.g. localhost) through a developer-mode flow.
- **Code:** done. Evidence present: apps/cli/src/mcp/registry.rs:446; apps/cli/src/lib.rs:2127
- **Where to find it:** not found in the code. No developer-mode flow found; searched for developer mode, dev mode and localhost. The nearest path is agi mcp add <name> --url http://localhost:<port>, which validate_remote_url in apps/cli/src/mcp/registry.rs accepts, but that is not a dedicated developer-mode flow.
- **Needs:** an in-development server on localhost
