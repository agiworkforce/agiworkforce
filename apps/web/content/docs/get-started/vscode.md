---
title: Get started with VS Code
description: Install the AGI Code extension, connect it to your account or the CLI, and use chat and editor commands in your workspace.
updated: 2026-12-05
---

The VS Code extension, named **AGI Code** in the marketplace, is {{STATUS.vscode}}. It needs VS Code 1.100 or later on macOS, Windows or Linux.

## Install

Open the [VS Code extension page](/vscode-extension) and choose **Install for VS Code**, or search for AGI Code in VS Code's Extensions view. Every command it adds starts with **AGI Code:** in the Command Palette.

## How it works

The chat and agent run in the CLI on your machine, not inside the editor. The extension starts the CLI's local agent once per workspace folder, so a chat only sees the folder it belongs to. The CLI is {{STATUS.cli}}. When the extension cannot find it, it offers **AGI Code: Install AGI CLI**, and **AGI Code: Check the CLI in This Environment** shows which one it uses.

Some editor helpers call your {{NAME.company}} account directly instead: inline completions, **AGI Code: Code Review** and terminal suggestions.

## Choose a route

- **Cloud:** run **AGI Code: Sign In to AGI Cloud**. Cloud models in the editor need {{PLANS.developer_surfaces}}.
- **Your own key:** run **AGI Code: Provider API Keys**. Keys are stored by the CLI, under the same rules as `agi login <provider>`.
- **Local:** point the CLI at Ollama or LM Studio. See [Get started with the CLI](/docs/get-started/cli).

## Commands to try

| Command                                      | What it does                                            |
| -------------------------------------------- | ------------------------------------------------------- |
| AGI Code: Open Chat                          | Opens the chat in the sidebar.                          |
| AGI Code: Explain Selection                  | Explains the code you selected.                         |
| AGI Code: Security Review of Pending Changes | Reviews your uncommitted changes for security problems. |
| AGI Code: Open AGI Code Session              | Opens a cloud session from the web app in the editor.   |

In an untrusted workspace the extension does not start the local agent, and workspace settings cannot change its endpoint, CLI path or model.
