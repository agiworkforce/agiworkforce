---
title: Get started with VS Code
description: Install the AGI Code extension, connect it to your account or the CLI, and use chat and editor commands in your workspace.
updated: 2026-12-26
---

The VS Code extension, named **AGI Code** in the marketplace, is {{STATUS.vscode}}. It needs VS Code 1.100 or later on macOS, Windows or Linux.

## Install

Open the [VS Code extension page](/vscode-extension) and choose **Install for VS Code**, or search for AGI Code in VS Code's Extensions view. Every command it adds starts with **AGI Code:** in the Command Palette.

## How it works

The chat and agent run in the CLI on your machine, not inside the editor. The extension starts the CLI's local agent once per workspace folder, so a chat only sees the folder it belongs to. The CLI is {{STATUS.cli}}. When the extension cannot find it, it offers **AGI Code: Install AGI CLI**, and **AGI Code: Check the CLI in This Environment** shows which one it uses. On Windows, install it in WSL and open the folder in a WSL window.

Some editor helpers send what they work on straight to your {{NAME.company}} account instead: **Fix Issue**, **Refactor Code**, **Generate Tests**, **Generate Docs**, **Code Review**, terminal suggestions and inline completions, which are off until you turn them on. With a local default model, the first four run in the chat and the others send nothing.

## Choose a route

- **Cloud:** run **AGI Code: Sign In to AGI Cloud**. Cloud models in the editor need {{PLANS.developer_surfaces}}.
- **Your own key:** run **AGI Code: Provider API Keys**. Keys are stored by the CLI, under the same rules as `agi login <provider>`.
- **Local:** point the CLI at Ollama or LM Studio. See [Get started with the CLI](/docs/get-started/cli).

## Choose how much it asks

The mode button in the message box sets what the agent does without asking:

- **Plan:** plans first and changes nothing until you agree.
- **Ask first:** asks before file edits and commands that need approval.
- **Edit automatically:** edits files and asks before every command.
- **Edit and run:** the default until you choose another. Edits files and runs commands classified as safe. A second model checks other ordinary commands and can let them run, stop them or ask you. You are asked about the rest, and about all of them with a local model.
- **Bypass permissions:** works without approval questions. You confirm it before it turns on.

A permission question appears above the message box with **Allow** and **Deny**. The arrow beside **Allow** opens wider answers when there are any. After a reply changes a file that was already there, **Keep** and **Undo** appear above each change. [Chat in VS Code](/help/vscode-chat) explains each of these.

## Commands to try

Run these from the Command Palette. In the chat, type `/` or choose **Commands** in the plus menu to open the chat's own list of commands.

| Command                                      | What it does                                            |
| -------------------------------------------- | ------------------------------------------------------- |
| AGI Code: Open Chat                          | Opens the chat in the sidebar.                          |
| AGI Code: Explain Selection                  | Explains the code you selected.                         |
| AGI Code: Security Review of Pending Changes | Reviews your uncommitted changes for security problems. |
| AGI Code: Show Sessions History              | Lists your earlier chats so you can open one.           |

In an untrusted workspace the extension does not start the local agent, and workspace settings cannot change its endpoint, CLI path or model.
