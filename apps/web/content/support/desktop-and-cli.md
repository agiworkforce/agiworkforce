---
id: desktop-and-cli
title: Desktop app and CLI
path: /cli
category: surfaces
tags: desktop, cli, terminal, install, download, macos, windows, linux, agi install, command line
platforms: desktop, cli, macos, windows, linux
updated: 2026-12-27
description: How to check availability before installing, and how the desktop app and the CLI reach managed cloud.
scope: public
---

## Check availability first

Check [surface availability](https://agiworkforce.com/get-started) and
[Downloads](https://agiworkforce.com/download) before installing a client.

## The CLI implementation

The AGI CLI is a Rust developer agent. Its commands include saved-session resume,
sandboxed execution, model review and patch application. With an installed CLI,
use [Local mode](https://agiworkforce.com/help/local-mode) for local model setup
or [Add your own provider API key](https://agiworkforce.com/help/byok-provider-keys) for provider-key setup
and storage rules. The implemented local inference routes support Ollama and
LM Studio.

## The desktop app

Desktop chat uses Cloud and Desktop does not accept provider keys; its local
coding sessions run the CLI, which can use a local model or a provider key you set
up there. It is an Electron shell for your AGI account.
Read the [Desktop overview](https://agiworkforce.com/desktop) for its workflows
and platform requirements.

## Earlier versions of your files

When AGI Desktop changes or deletes a file in a folder you approved, the earlier
version goes to the Trash first. A command is different, because a program can
change any file in that folder. An earlier version goes to the Trash only when the
command names the file, or a folder the file is in. A name can start with `~`,
`$HOME` or `$PWD`. A name the command only works out as it runs, such as one behind
another variable, is not followed. Files in `.git` and `node_modules`, and more than
300 files or 256 MB at once, are not kept.

The question before a command runs says whether an earlier version is kept. If the
Trash does not take an earlier version, AGI Desktop tells you, keeps it and tries
again when you open the app. Until then it is in `earlier-versions`, in the data folder
that **Settings**, **Storage** shows. Keep important work in Git or a backup as well.

## Managed cloud from developer surfaces

For managed-cloud setup, use the guide for the client you are installing. Keep
account sign-in separate from provider-key setup.

{{#purchase}}

Review the current [plan details](https://agiworkforce.com/pricing).

{{/purchase}}
