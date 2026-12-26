---
id: known-limitations
title: What AGI does not do yet
path: /get-started
category: getting-started
tags: known limitations, limitations, not available, missing feature, not supported, coming soon, roadmap, difference between apps, which app, compare apps, remote control, single sign-on
updated: 2026-12-26
description: What is coming soon, what works in one app and not in another, and what AGI does not offer.
scope: public
---

## Which apps you can get

{{AVAILABILITY.summary}} The
[download page](https://agiworkforce.com/download) shows what you can install
today.

## Coming soon

These appear in the product with a **Coming soon** label.

- **Remote Control.** Pairing a phone to follow and steer your computer is
  coming soon.
- **Single sign-on for a workspace.** It is coming soon. Members keep signing in
  as they do today.
- **More connectors.** {{AVAILABILITY.connectors}} The
  [connectors page](https://agiworkforce.com/connectors) shows which ones.

## What differs between the apps

Each app is made for a different place, so some things work in one and not in
another. This table covers the web app, the CLI, the VS Code extension and the
Chrome extension.

| Feature                                 | Where it works | Where it does not    |
| --------------------------------------- | -------------- | -------------------- |
| Deep Research                           | Web, Chrome    | CLI, VS Code         |
| Making images                           | Web, CLI       | VS Code, Chrome      |
| Making video                            | Web, Chrome    | CLI, VS Code         |
| The library of your files               | Web, CLI       | VS Code, Chrome      |
| Connecting a new connector              | Web            | CLI, VS Code, Chrome |
| Workspace administration                | Web            | CLI, VS Code, Chrome |
| Your own provider key                   | CLI, VS Code   | Web, Chrome          |
| Clicking and typing in your own browser | Chrome         | Web                  |

{{#purchase}}

Your plan also matters. Making images and video, Deep Research and API access
depend on it, and Cloud models in the CLI and VS Code need
{{PLANS.developer_surfaces}}. The
[pricing page](https://agiworkforce.com/pricing) lists what each plan includes.

{{/purchase}}

## Limits inside each app

- **Web.** There is no offline mode. Our automated tests run in Chromium, so a
  fault in Firefox or Safari may reach us through your report first. See
  [System requirements](https://agiworkforce.com/help/system-requirements).
- **CLI.** Windows has no command sandbox. A command the agent runs there has
  your full user rights, so approve each one or use the CLI inside WSL.
- **VS Code.** The chat runs through the CLI on your computer, so it needs the
  CLI installed and a trusted workspace. Virtual workspaces are not supported.
- **Chrome.** The extension does not run in incognito windows. It never
  places an order that costs you money.

## What we do not offer

- HIPAA-covered workflows are not offered today.
- We do not offer EU or UK residency hosting. See
  [Security review of AGI for an enterprise](https://agiworkforce.com/help/enterprise-security).

## Answers can be wrong

AGI can make mistakes, in every app and with every model. Check an answer before
you rely on it, above all for health, legal or money matters.

## If something here is not what you see

Check the [status page](https://agiworkforce.com/status) first, then
[report the problem](https://agiworkforce.com/help/report-a-problem).
