---
title: Get started with Chrome
description: Add the extension, sign in, and let the assistant read the page you are on or act on sites you approve.
updated: 2026-12-26
---

The Chrome extension is {{STATUS.chrome}}. It opens {{NAME.company}} in Chrome's side panel, next to the page you are reading.

## Install and sign in

1. Open the [Chrome extension page](/chrome-extension) and choose **Add to Chrome**.
2. Open the side panel and sign in with your {{NAME.company}} account. A free account is enough.

The extension does not run in incognito windows.

## What it can do

- **Chat** in the side panel with the same account, chats and projects as the web app.
- **Read the page.** Capture the page you are on, the text you selected, or other open tabs into the conversation.
- **Act on a page.** On sites you approve, the assistant can click, type and fill in forms.

Answers come from Cloud, metered the same way as on the web. The extension does not take your own provider keys. Pairing the extension with Desktop is an optional local road for approved handoffs; the chat itself still answers from Cloud. Desktop is {{STATUS.desktop}}.

## Approvals in the browser

Driving a page is never treated as a read. **Auto**, the default, does the task on its own and asks before a payment, deleting or cancelling something, the final Submit or Send, signing in, giving an app access, a download that can run code, or a step on a bank, health or similar site. If your own message clearly asked for that send or delete, it does not ask again; a payment always asks. **Ask first** asks before each step that acts on the page. Reading an ordinary page does not ask, and you can allow a kind of ordinary step for the rest of the task. The extension is built to stop before a purchase and hand it back to you, but it can miss an unusual checkout page, so watch it on any page with your card. [Approvals](/docs/code/approvals) explains the approval settings that every app shares.

## Related

- [Chrome extension](/help/chrome-extension) in the help center.
- [Get started on the web](/docs/get-started/web) for everything that does not need the side panel.
