---
id: privacy-controls
title: Privacy controls in Settings
path: /privacy
category: privacy
tags: privacy, data controls, telemetry, crash reports, training, retention, where is my data, encryption, sell data, anonymized usage
updated: 2026-12-19
description: What is stored where, how diagnostics and temporary chats work and how to manage your data and sessions.
scope: public
---

## What is stored where

In Local mode on the CLI, conversations stay on your device and are never
uploaded. On your own key, the CLI sends requests directly to the provider you select. The CLI is
{{STATUS.cli}}. VS Code is {{STATUS.vscode}}. Web, Mobile, Desktop and Chrome
use managed cloud and do not accept provider keys. Managed cloud conversations
are encrypted in transit, and at rest by the database and object-storage vendors
that hold them, as a property of those vendors' platforms and not a layer AGI
adds. AGI does not sell your
data, and does not use customer conversation content to train AGI-owned models.
On the {{PLAN.free}} plan, the default model runs on its developer's own route.
If a turn fails, AGI retries it only on a route that serves the same model, or
under Auto on another model. A retry goes through OpenRouter only on a route
pinned to the providers that run the model. Some providers' terms may allow
training on what you send; to keep your chats out of training, turn on **Only
use models that do not train on your chats** in Settings, Privacy.

## Diagnostics

Browser crash reports and consent-gated usage counts help fix bugs. They are
disabled by default and can be turned on or off in Settings, Privacy. Sensitive
request fields are removed before error reports are sent; free-text diagnostic
messages may remain after secrets are masked. Server-side operational error
reporting can run when configured and is not controlled by the browser setting.

## Temporary chats

"Start new chats as temporary" makes every new conversation outside a project
temporary: no message written to your history, no memory, and attachments kept
out of the Library. The conversation record and any attachment are held for up
to 30 days and then removed. An individual conversation can still be switched.
A chat you start inside a project is always saved to it.

## Your data in the product

Settings, Privacy gathers the controls in one place: shared links created from
web conversations, archived chats, recently deleted chats, bulk archive and
delete, the files and media you uploaded or AGI generated, memory preferences,
the JSON export, and the privacy requests page for consent and rights requests.

## Where managed cloud data is hosted

Our primary database and sign-in service are in the United States. The other
providers that handle hosted data, and the region each one gives, are listed on
[/subprocessors](https://agiworkforce.com/subprocessors); several are listed as Global edge. EU and UK
residency hosting is on the roadmap and is not available today. Local conversations never leave your device
in the first place.

## Sessions and devices

Session management lives in Settings, Account rather than here: active sessions,
revoking one device, and logging out everywhere. The privacy page links across
to it rather than duplicating the controls.
