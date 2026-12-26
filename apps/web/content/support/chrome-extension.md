---
id: chrome-extension
title: The Chrome extension
path: /chrome-extension
category: surfaces
tags: chrome, browser extension, browser companion, side panel, capture page, screenshot, tabs, browser automation, computer use
platforms: chrome
updated: 2026-12-26
description: What the Chrome extension does, how it automates the browser and what to use without it.
scope: public
---

## Availability

The Chrome extension, agiworkforce, is {{STATUS.chrome}}. Open the
[Chrome extension page](https://agiworkforce.com/chrome-extension) and choose
**Add to Chrome**.

## What the extension does

It opens AGI in a browser side panel next to the page you are reading, with a
keyboard command to open the panel and another to capture the current page into
the conversation. It holds access to every website from the moment you install
it, and Chrome's site-access setting can still limit it. A site you block is
never read or acted on.

## Browser automation

The composer's `/browser` command exists only on surfaces whose capabilities
allow browser automation, which is what the extension provides.

**Auto**, the default, does the task on its own and asks before a payment,
deleting or cancelling something, the final Submit or Send, signing in, giving
an app access, a download that can run code, or a step on a bank, health or
similar site. If your own message clearly asked for that send or delete, it
does not ask again; a payment always asks.

**Ask first** asks before each step that acts on the page. Reading an ordinary
page does not ask, and you can allow a kind of ordinary step for the rest of
the task.

## Managed cloud from the extension

Managed chat in the Chrome side panel works on every cloud plan, {{PLAN.free}}
included, and is metered the same way as the web app. The extension does not
accept provider keys, and neither do web, mobile or desktop; using your
own key is a CLI and VS Code capability.

## Without the extension

The web app runs in the same browser and covers everything except the
page-capture and side-panel workflow.
