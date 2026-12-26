---
id: vscode-extension
title: The VS Code extension
path: /vscode-extension
category: surfaces
tags: vs code, vscode, editor, extension, ide, explain selection, refactor, generate tests, generate docs, code review, fix issue, agent mode, accept, reject, sign in to cloud, local runtime
platforms: vscode
updated: 2026-12-26
description: How to check availability, use the editor commands, manage credentials and check the local runtime.
scope: public
---

## Check availability first

Check [surface availability](https://agiworkforce.com/get-started) before
installing the extension or CLI. Read the
[VS Code overview](https://agiworkforce.com/vscode-extension) for setup and
platform requirements.

## Editor commands

Select code in the active editor, choose a command, and review its output before
applying a change. With code selected, right-click and open **AGI Code** to find
**Explain Selection**, **Fix Issue**, **Refactor Code**, **Code Review**,
**Generate Tests** and **Generate Docs**. The same commands are in the Command
Palette, where their names start with **AGI Code:**.

**Explain Selection** answers in the chat. When your default model is Auto or a
Managed Cloud model, the other commands send the code to AGI Cloud:

- **Fix Issue**, **Refactor Code** and **Generate Docs** open a comparison with the
  new code. **Accept** and **Reject** are above the old lines in the file and at the
  top of the comparison. **Show change** above the old lines opens it again.
- **Generate Tests** opens its result in a new tab.
- **Code Review** lists what it finds under Problems.

With a local default model, **Fix Issue**, **Refactor Code**, **Generate Docs** and
**Generate Tests** run in the chat. **Code Review** does not run and sends nothing.

To take back changes you rejected, run **AGI Code: Restore Discarded Changes**.

For modes, permission questions and changes made by a chat, see
[Chat in VS Code](https://agiworkforce.com/help/vscode-chat).

## Account and provider credentials

**AGI Code: Set API Key** and **AGI Code: Clear API Key** manage the AGI account API
key.
For model-provider key setup and storage, see
[Add your own provider API key](https://agiworkforce.com/help/byok-provider-keys). Keep account sign-in
separate from provider-key setup.

## Checking the local runtime

Use **AGI Code: Check the CLI in This Environment** to inspect the configured CLI path and
its version in the editor's environment. Use **AGI Code: Restart Local Runtime** to restart
the extension's CLI runtime connections.

## The CLI in the integrated terminal

With an installed CLI, open the integrated terminal and inspect the command help.
`agi review` sends a Git diff to the selected model for review. `agi apply` applies
a diff from a file or saved session. Review the proposed patch before applying it.
For provider-key login, follow the provider-key guide after checking availability.
