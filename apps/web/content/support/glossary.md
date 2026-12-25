---
id: glossary
title: Glossary of AGI terms
path: /docs
category: getting-started
tags: glossary, terminology, definitions, what does mean, jargon, terms, vocabulary, acronym
platforms: web, desktop, cli, mobile, vscode, chrome, macos, windows, linux, ios, android
updated: 2026-11-16
description: Definitions of the terms AGI uses for trust modes, usage, chat, tools, connectors and surfaces.
scope: public
---

## How to read this glossary

Each entry gives the term as the product uses it. Where a term has a fuller
article, that article is the authority on the detail; this page exists so a
question phrased with the word alone still finds the right place.

## Trust modes

**Trust mode** is which machine and which provider account runs your request.
AGI runs three and never moves work to a less private one without your approval.

**Local** runs models on your own hardware through a runtime you install. It is
free, and inference can run offline once the runtime and model are installed.

**Your key** means you supply a provider API key and AGI
sends your requests directly to that provider with it. By default the CLI stores
keys in your operating system's credential store, and in owner-only files on
Linux or when the keyring is turned off. Your provider bills the usage, and AGI
adds no markup. Using your own key is free.

**Managed cloud** runs on AGI-operated provider access. It is metered, and it
refuses your own provider keys by design so the two trust boundaries stay separate.

## Usage terms

**Allowance** is the metered capacity a plan carries for managed cloud. When it
runs out, managed requests stop until it resets; local models and your own
key are unaffected.

{{#purchase}}

With **Keep going after a usage limit** on, managed requests continue past the
allowance while you have credits.

**Credits** are a prepaid balance, separate from the allowance, that managed
usage can draw on once the allowance is exhausted.

**Top-up** is a credit purchase, either a preset pack or another amount in whole
dollars.

{{/purchase}}

**Concurrency** is how many responses may be generating at once. Reaching that
ceiling is not the same as exhausting an allowance: it clears as soon as an
in-flight response finishes.

**Auto** is the routing choice that picks a model for you. Where the free lane is
offered, it appears as Auto (free), and its capacity is not guaranteed.

## Chat terms

**Conversation** is a single thread of messages.

**Project** groups conversations around shared context: written instructions,
uploaded knowledge files, and its own memory scope.

**Artifact** is a document, a piece of code or a rendered page that an answer
produces, opened in a panel beside the conversation and versioned as you edit.

**Library** is where past conversations and artifacts are listed.

**Temporary chat** is a conversation that neither reads memory nor writes to
it, and that ignores saved **Always allow** verdicts.

**Memory** is what AGI carries between conversations. Persistent memory stores
facts; search past chats instead reads your history at answer time.

## Tools and connectors

**Connector** lets AGI call an external system on your behalf. Every connector
is scoped to your own account.

{{AVAILABILITY.connectors}}

**MCP**, the Model Context Protocol, is the open protocol a connector can use to
expose tools. A custom MCP endpoint is a connector too, added with its own URL.

**Tool approval** is the verdict that decides whether a tool may run without
asking. On the website, an account that has never chosen one defaults to **Run actions
without asking**, which runs reads, searches and changes inside AGI without asking and
still asks before sends, changes in connected apps, unknown tools, spending money and
deletes that cannot be undone.

**Multi-step task** is a message that asks for a job rather than an answer: the
chat plans, works, and produces files.

## Platform and surface names

**Surface** is one of the places AGI is built to run: {{SURFACES.names}}. A
feature can be available on one surface and not another, so articles name the
surface rather than assuming it.

{{AVAILABILITY.summary}}

**Web** is agiworkforce.com in a browser.

**Desktop** is the installable desktop app for macOS. Windows and Linux
installers have not been published.

**CLI** is the `agi` command, a Rust-native developer agent that runs in a
terminal on macOS, Windows and Linux.

**Mobile** is the phone app, for iOS and Android.

**VS Code** and **Chrome** are the editor extension and the browser extension.

**macOS**, **Windows** and **Linux** are the desktop operating systems;
**iOS** and **Android** are the mobile ones. Support articles tag the platforms
they apply to.
