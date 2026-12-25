---
id: getting-started
title: Getting started with AGI
path: /help
category: getting-started
tags: getting started, first steps, setup, sign in, new account, onboarding, install, free, surfaces, first chat
updated: 2026-12-05
description: How to create an account, start a chat on the surface you have, choose a model route and decide what to set up first.
scope: public
---

## Create an account and start a chat

Open [Sign up](https://agiworkforce.com/signup), create an account, then open the
web chat and send a message.

## Start on the surface you have

AGI is one account that works across several surfaces. The web app needs no
installation, so it is the quickest place to begin. Each line below shows the
release state of one surface.

- **Web** is {{STATUS.web}}. Open [AGI Chat](https://agiworkforce.com/chat), sign in and send a message.
- **Desktop** is {{STATUS.desktop}}. See [Installing the desktop and mobile apps](https://agiworkforce.com/help/install-desktop-and-mobile).
- **Mobile** is {{STATUS.mobile}}. Until an app is released, open AGI Chat in your phone's browser.
- **Chrome** is {{STATUS.chrome}}. See [The Chrome extension](https://agiworkforce.com/help/chrome-extension) to add the side panel.
- **VS Code** is {{STATUS.vscode}}. See [The VS Code extension](https://agiworkforce.com/help/vscode-extension).
- **CLI** is {{STATUS.cli}}. See [Install and set up the CLI](https://agiworkforce.com/help/install-the-cli).

## Your first conversation

[Create an account and send your first message](https://agiworkforce.com/help/signing-up)
covers the composer and the model selector. To search your conversations later,
press Shift+Ctrl+F (Shift+Cmd+F on macOS);
[Keyboard shortcuts](https://agiworkforce.com/help/keyboard-shortcuts) lists the
rest.

## Choose a model route

Check [surface availability](https://agiworkforce.com/get-started) before
installing the CLI or another client.

- **Local** uses a model served by a local runtime. With an installed CLI and
  local model server, select Ollama or LM Studio. See
  [Local mode](https://agiworkforce.com/help/local-mode) for setup.
- **Your key** means bringing your own provider API key. See
  [Add your own provider API key](https://agiworkforce.com/help/byok-provider-keys) for supported login
  commands, key storage and custom endpoints. Review your provider's charges and
  data-use terms before using a key.
- **Managed cloud** uses your AGI account.

Desktop chat uses Cloud and Desktop does not accept provider keys; its local
coding sessions run the CLI, which can use a local model or a provider key you set
up there.

## Keep model routes separate

The CLI refuses a model request when the session's trust mode and provider route
differ. A reviewed Local continuation requires a matching payload preview and
creates a new destination session. Review the selected context and destination
before confirming a continuation.

## What to set up first

1. For local inference, follow the Local mode guide after checking CLI
   availability.
2. For a supported provider API key, run `agi login <provider>` and inspect saved
   credentials with `agi auth-status`.
3. To use your AGI account in the browser, open
   [AGI Chat](https://agiworkforce.com/chat).

## Look after your account and data

Turn on two-factor authentication and review your sessions in
[Account security](https://agiworkforce.com/help/account-security). See
[Privacy controls](https://agiworkforce.com/help/privacy-controls) for what is
kept and how to change it, and
[Temporary chats](https://agiworkforce.com/help/temporary-chats) for chats that
leave no history. [Export your data](https://agiworkforce.com/help/export-your-data)
and [Delete your account](https://agiworkforce.com/help/delete-your-account) cover
leaving.

## If something goes wrong

If a message fails, read the notice first, because it names the cause. Then see
[Troubleshooting](https://agiworkforce.com/help/troubleshooting). To tell us about
a problem, see [Report a problem](https://agiworkforce.com/help/report-a-problem).

## Where to go next

Browse [Help](https://agiworkforce.com/help) for setup and troubleshooting, or
[FAQ](https://agiworkforce.com/faq) for product questions.
