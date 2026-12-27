---
id: vscode-chat
title: Chat in VS Code
path: /vscode-extension
category: surfaces
tags: vs code, vscode, chat, sidebar, editor tab, agi code, open chat, local model, own key, restricted mode, workspace trust, retry, modes, plan, ask first, edit and run, bypass permissions, allow, deny, keep, undo, commands, chats
platforms: vscode
updated: 2026-12-26
description: How to open AGI Code chat in VS Code, choose a model and a mode, answer a permission question and keep or undo what a reply changed.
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
run it, a new tab opens, titled AGI Code, AGI Code 2 and so on. Set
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

## Write a message

Type `@` in the message box to add a file. Your open files are listed first. Type
`/` to open the list of commands. **Commands** in the plus menu opens the same
list. The plus menu also adds workspace files, a picture, your selection, open
editors, problems, Git changes, terminal output and a web page.

The line under the message box shows where the chat runs: **Local**, **Your key**
or **Cloud**.

## Choose a model

The model menu in the message box groups models under **On this device**,
**Your providers** and **Managed Cloud**. The first lists models that Ollama or
LM Studio is running on your computer, and the second lists models on a provider
key you added; see
[Add your own provider API key](https://agiworkforce.com/help/byok-provider-keys).

On a {{PLAN.free}} account the editor chat cannot use Managed Cloud models or
Auto, and the picker shows them locked, but models on your computer and on your
own provider key still work.

**Reasoning effort** is at the bottom of the same menu when the model you chose
supports it.

## Choose how much it asks

The mode button in the message box opens a menu with these choices:

- **Plan** plans first and changes nothing until you agree.
- **Ask first** asks before file edits and commands that need approval. Reading
  files and running allowed commands can happen without a question.
- **Edit automatically** edits files and asks before every command.
- **Edit and run** is the default until you choose another mode. It edits files in the workspace
  and runs commands classified as safe. A second model checks other ordinary steps, such
  as the project's own builds and tests, and lets them run, stops them or asks you. It
  can be wrong. You are asked about every other step, and about all of them with a local
  model.
- **Bypass permissions** works without approval questions. You confirm it before it
  turns on.

New chats start with the mode you chose last. **Edit automatically** stays with its
own chat, and new chats then start with **Edit and run**.

## Answer a permission question

The question appears above the message box and shows the change or the command. The
two answers are **Allow** and **Deny**. When wider answers are possible, the arrow
beside **Allow** opens them. One allows the same kind of action for the rest of
the chat. **Always allow** saves a rule for every session. You can see and remove
these rules with **AGI Code: Permissions**.

To say no and give another instruction, type it in the message box and send it. If
you were already writing when the question appeared, that text is sent as an
ordinary message and does not answer it.

You can open a proposed file change in the editor and edit it there before you
allow it.

## Keep or undo a change

After a reply changes a file that was already there, its new lines are colored in the
editor. **Keep** and **Undo** are above each change. **Keep** removes the marks and leaves
the file as it is. **Undo** puts the earlier lines back. The setting **Marks on
agent edits** turns the marks off. A file the reply created has no marks; find it in
the list below the reply.

Below a reply, the chat lists the files it changed. Click a file to compare it with
how it was before. The list of the newest reply also has **Undo**, which puts its
files back to how they were before that reply. It names the files and asks first.

- Files the reply created are removed. They go to the Trash where there is one.
- Lines you saved in these files while AGI was working go away too.
- A file that changed again since the reply stays as it is.
- Save or close files with unsaved changes first, or nothing is undone.

## Find an earlier chat

Click **Chats**, the clock at the top of the panel, to see your chats under
**Local** and **Cloud**, which needs you to be signed in. You can search the list
there. Under **Local**, **Archived sessions**, the box at the top, restores a chat you
archived.

## Remote Control

**AGI Code: Remote Control** shows only a message that Remote Control is coming
soon.

## If a reply fails

Run **AGI Code: Retry Last Message** to send your last message again. It refuses
to resend while an answer is still streaming.

For commands, credentials and the runtime check, see
[The VS Code extension](https://agiworkforce.com/help/vscode-extension).
