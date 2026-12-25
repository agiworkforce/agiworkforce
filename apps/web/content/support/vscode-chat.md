---
id: vscode-chat
title: Chat in VS Code
path: /vscode-extension
category: surfaces
tags: vs code, vscode, chat, sidebar, editor tab, agi code, open chat, local model, own key, restricted mode, workspace trust, retry
platforms: vscode
updated: 2026-12-05
description: How to open AGI Code chat in the VS Code sidebar or an editor tab, what it needs before it can answer and which models Free can use.
scope: public
---

## Availability

AGI Code in VS Code is {{STATUS.vscode}}. Read the
[VS Code overview](https://agiworkforce.com/vscode-extension) for setup and
platform requirements.

## Open the chat

Click the **AGI Code** icon in the activity bar to open chat in the sidebar. You
can also run **AGI Code: Open Chat** from the command palette. The keyboard
shortcut is Cmd+Shift+A on macOS and Ctrl+Shift+A on Windows and Linux. When the
editor cursor is on a change AGI proposed, the shortcut accepts that change
instead.

For a chat beside your code, run **AGI Code: Open Chat in Editor**. Each time you
run it, a new tab opens, titled AGI Chat, AGI Chat 2 and so on. Set
**agiWorkforce.chatLocation** to **editor** to make **AGI Code: Open Chat** open
an editor tab instead of the sidebar. If **agiWorkforce.useTerminal** is on, that
command runs the AGI CLI in the terminal instead.

## What chat needs before it can answer

Chat needs a folder open in VS Code, a workspace you have trusted and the AGI CLI
installed on your computer. The chat names what is missing and offers a button to
fix it.

In Restricted Mode the chat does not start the AGI CLI, so it cannot answer until
you trust the workspace. Virtual workspaces are not supported, because the CLI
works on files on disk.

## Choose a model

The model picker groups models under **On this device**, **Your providers** and
**Managed Cloud**. The first lists models that Ollama or LM Studio is running on
your computer, and the second lists models on a provider key you added; see
[Add your own provider API key](https://agiworkforce.com/help/byok-provider-keys).

On a {{PLAN.free}} account the editor chat cannot use Managed Cloud models or
Auto, and the picker shows them locked, but models on your computer and on your
own provider key still work.

## If a reply fails

Run **AGI Code: Retry Last Message** to send your last message again. It refuses
to resend while an answer is still streaming.

For commands, credentials and the runtime check, see
[The VS Code extension](https://agiworkforce.com/help/vscode-extension).
