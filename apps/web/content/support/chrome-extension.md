---
id: chrome-extension
title: The Chrome extension
path: /chrome-extension
category: surfaces
tags: chrome, browser extension, browser companion, side panel, capture page, screenshot, tabs, browser automation, computer use, auto, ask first, permission mode, approvals
platforms: chrome
updated: 2026-12-26
description: What the Chrome extension does, when it asks before it acts and what to use without it.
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
it, and Chrome's site-access setting can still limit it. Before it reads or acts
on a page, the panel asks once for your approval to work on websites. A bank,
health or similar site asks separately. A site you block is
never read or acted on.

## Auto and Ask first

The setting under the message box decides how often the extension asks while it
works in your browser.

- **Auto** is the default. It clicks, types and moves between pages without
  asking, and stops to ask before the steps in the next section.
- **Ask first** asks before every step that acts on a page. Reading an ordinary
  page does not ask. **Allow for this task** on a question stops it asking about
  ordinary steps of that kind until the task ends.

## What Auto still asks before

- Spending your money, including a cost that repeats each month.
- Deleting or cancelling something of yours.
- The final Submit, Send, Apply or Post.
- Signing in, giving an app access or changing a permission.
- Downloading a program or another file that can run code. An ordinary document
  downloads without a question.
- Any step on a bank, health, password manager or similar site.

If your own message clearly asks for one of these steps, Auto does not ask
again. "Fill it in and submit it" covers the final Submit. If you tell it to
work without asking you, that covers every step above except a delete or
spending money, including steps on a bank or health site. A delete needs you to
ask for that delete, and spending money always asks. To keep the last step for
yourself, write "fill it in but do not submit".

The extension is built to stop before an order that costs you money, on either
setting. It leaves that step, passwords, card numbers and one-time codes to you.
It can miss an unusual order page, so watch it on any page with your card.

## The browser command

The composer's `/browser` command exists only on surfaces whose capabilities
allow browser automation, which is what the extension provides.

## Managed cloud from the extension

Managed chat in the Chrome side panel works on every cloud plan, {{PLAN.free}}
included, and is metered the same way as the web app. The extension does not
accept provider keys, and neither do web, mobile or desktop; using your
own key is a CLI and VS Code capability.

## Without the extension

The web app runs in the same browser and covers everything except the
page-capture and side-panel workflow.
