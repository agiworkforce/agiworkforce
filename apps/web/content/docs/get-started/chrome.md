---
title: Get started with Chrome
description: Add the extension, sign in, and let the assistant read the page you are on or act on it for you.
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
- **Act on a page.** The assistant can click, type, fill in forms and move between pages to finish a task you give it.

The side panel asks once for your approval to work on websites, and that approval covers ordinary sites. A bank, health or similar site asks separately. A site you block is never read or acted on.

Answers come from Cloud, metered the same way as on the web. The extension does not take your own provider keys. Pairing the extension with Desktop is an optional local road for approved handoffs; the chat itself still answers from Cloud. Desktop is {{STATUS.desktop}}.

## Approvals in the browser

The extension has its own setting, under the message box, with two choices:

| Setting       | What it does                                                                                                                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Auto**      | The default. It works on its own and asks only before the steps listed below.                                                                                                                      |
| **Ask first** | It asks before every step that acts on a page. Reading an ordinary page does not ask. **Allow for this task** on a question stops it asking about ordinary steps of that kind until the task ends. |

On Auto, it stops and asks before:

- a payment or a subscription
- deleting or cancelling something of yours
- the final Submit, Send, Apply or Post
- signing in, giving an app access or changing a permission
- downloading a program or another file that can run code
- any step on a bank, health, password manager or similar site

Ordinary steps run without a question: clicking, typing, moving to the next page of a form, ticking a terms box and downloading a document. When a page needs a file from you, you choose it on a card.

If your own message clearly asks for one of these steps, Auto does not ask again: "fill it in and submit it" covers the final Submit. If you tell it to work without asking you, that covers every step in the list except a delete or a payment, including steps on a bank or health site. A delete needs you to ask for that delete, and a payment always asks. To keep the last step for yourself, say so: "fill it in but do not submit".

On either setting, it never types a password, card number or one-time code, and it is built to stop before a purchase. It hands those steps to you. It can miss an unusual checkout page, so watch it on any page with your card. You can stop a task at any time.

[Approvals](/docs/code/approvals) covers the approval settings of the other apps.

## Related

- [Chrome extension](/help/chrome-extension) in the help center.
- [Get started on the web](/docs/get-started/web) for everything that does not need the side panel.
