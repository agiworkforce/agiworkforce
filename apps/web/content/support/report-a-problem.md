---
id: report-a-problem
title: Report a problem or send feedback
path: /support
category: troubleshooting
tags: report a bug, bug report, report a problem, send feedback, feedback, feature request, something is broken, diagnostics, screenshot, contact support, ticket
updated: 2026-12-26
description: How to tell the AGI team something is broken, or what you would like, from each app, and what a report includes.
scope: public
---

## Send a report from the web app or AGI Desktop

Open your account menu, choose **Get help**, then **Send feedback**. In AGI
Desktop you can also choose **Send Feedback** from the Help menu.

Pick **Something is broken**, **Feature request** or **General feedback**, then
describe what happened and what you expected. A good report names what you
clicked, what you saw, and whether it happens again.

You can also open the same form from **Settings**, **Help**, **Report a bug**.

You can add a screenshot with **Capture screen** or **Upload image**. A
screenshot can be PNG, JPEG or WebP and must be under 4 MiB. A capture that is
larger is made smaller before it is sent. Blur anything private first.

## When you are offline

A report you send without a connection is saved in this browser and goes out
when you are back online. The same happens when AGI cannot take it for a moment.
Reports that wait are listed at the top of the form, where you can read them,
send them now or delete them.

Up to 20 reports wait for up to 14 days, only under the account that wrote them.
Logging out removes them. When your session ends by itself they are kept for 7
days, and come back when you sign in again. A large screenshot may be left out of
a saved report, and the form says so.

A report AGI does not accept stays in the list, marked, for 14 days after that, so
you can copy your words, send it again or delete it. When the time of a report is
up it is removed, and the form says so once.

## What a bug report includes

Every report includes the AGI release that served it, your browser type, the
AGI page you were on and, when a conversation is open, that conversation's ID.
Your prompt and conversation content are not attached. A report from AGI Desktop
also includes the app's version, your operating system and its version, and your
processor type.

When you choose **Something is broken**, the **Attach diagnostics** switch is on
by default. Diagnostics add your build, platform, language, time zone, window
size, whether you were online and the last few errors this browser recorded.
Turn the switch off before you send to leave them out. Secrets in recorded
errors are redacted before the report is stored.

When you are signed in, a bug report is also emailed to the AGI support inbox
with your message and any diagnostics you attached; sent while signed out, it
is only stored.

If your account is suspended or needs a second sign-in step, you can still send a
report. It is stored without your account.

## Report from other apps

- **AGI Mobile:** open Settings, tap the info button at the top, then
  **Report App Issue**. In an older app version it is a row of Settings. In
  Local mode it opens your email app instead.
- **AGI CLI:** type `/bug` followed by a description, or `/feedback` for
  anything else. Start with `/feedback feature` for a feature request. `/bug`
  attaches a short diagnostics report; start with `/bug --no-diagnostics` to
  leave it out.
- **VS Code extension:** run **AGI Code: Help** from the Command Palette and choose
  **Send feedback**. Use **Export diagnostics** in the same menu to save a
  redacted report you can attach to an email.
- **Chrome extension:** open the extension options and choose **Write a
  report** under **Report a problem**. **Export diagnostics** in the options
  saves a redacted report.

These apps also keep a report they cannot send and send it later. Logging out of
the mobile app, the Chrome extension or the VS Code extension deletes what you
wrote there and had not sent.

## See where your report stands

When you are signed in, **Settings**, **Help** lists the problems you reported,
each with its status, from received to fixed. When a fix is released for the app
you reported from and you still have the problem, choose **It still happens**
and the team looks at it again.

## When you need an answer

The team reads feedback in its inbox and may answer with a ticket you can read
in Settings, Help. To ask for a reply yourself, raise a ticket there or email
{{CONTACT.email}}. Include
your **User ID** from Settings, Account. The support page lists the response
commitment for each plan.
