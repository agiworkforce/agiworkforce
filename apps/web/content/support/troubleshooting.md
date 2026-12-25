---
id: troubleshooting
title: Troubleshooting: when something does not work
path: /support
category: troubleshooting
tags: troubleshooting, not working, error, failed, broken, stuck, unsupported browser, supported browsers, javascript, cannot send, no response, offline, retry, unavailable, contact support, search failed, search unavailable, cli login, agi login, device code, extension, stuck response, response never finishes, conversation disappeared, missing chat, lost conversation, app crashes, crash, not responding, freezes
updated: 2026-12-13
description: What to check when a page, chat, message, file, tool, model, voice, search, the CLI or an extension does not work.
scope: public
---

## Start here

Most failures name themselves on screen. Read the message before changing
anything: AGI distinguishes "this is switched off", "your plan does not include
this", "this model cannot do this" and "this is broken", and the fix is
different for each.

Check the status page before investigating your own account.

## I cannot finish signing up

Follow the steps in
[Create an account and send your first message](https://agiworkforce.com/help/signing-up).
The age confirmation screen comes before chat, and the article lists what to try
when sign-up stalls.

## The page says this browser is too old

AGI runs in current versions of Chrome, Edge, Firefox and Safari. A browser too
old to run it shows a notice at the top of the page naming those browsers, and
a browser with JavaScript turned off shows a notice asking you to turn it on.

## A chat will not load

"Chat could not be displayed" with **Try again** means the conversation failed
to render, or, when it adds "Could not reach the server.", that the request
failed on the way. Either way your messages are already saved, so retrying or
opening another conversation loses nothing. "You are offline" means the browser
lost its connection: reconnect and try again.

## A message will not send

- "Your previous message was still starting, so this one is back here. Send it
  again." Send it once more; nothing was lost.
- "Your queued message was not sent: you switched chats before the reply
  finished." It was saved as a draft in the original chat. Its attachments were
  not kept, so re-attach them.
- A plan-limited refusal names the plan, not a fault. Where Settings shows a usage
  meter, check it for the current allowance and reset time.

## A usage limit stopped my message

The notice names the limit and, where it has a reset time, says when use resumes.
Read it before changing anything. Local mode and your own key are unaffected by a managed
limit.

## A file was not attached

The composer refuses a file instead of sending your message without it, and names
the file and the reason, such as too large, a type it cannot read, or too many
files. Convert, split, or paste the contents as text.

## A tool or connector did nothing

{{AVAILABILITY.connectors}} The connector steps below need a connected connector.

Under the website's Run actions without asking default, eligible tools run automatically.
A session still waits before a send or post, a change in a connected app, a tool AGI
does not know, spending money, a delete that cannot be undone, a saved Ask choice,
or a workspace restriction. Check the approval prompt, the connector's
**Recent calls** log, and its per-tool permissions: a tool set to
**Never run this tool** is refused by your own setting.

## A model is missing from the picker

The badge says which case it is: **Coming soon** (not live yet) or
**Unavailable right now** (live but not answering).

{{#purchase}}

**Upgrade** means your plan does not include the model.

{{/purchase}}

A workspace model policy can also remove models entirely, in which
case they do not appear at all.

## A retired model

A conversation saved with a model that no longer exists says so in place and
continues on a named replacement. Nothing is lost, and you can pick a different
model.

## Voice will not start

The message names the cause: microphone denied, no microphone available, the
browser cannot open a voice connection, or the connection failed or dropped.
Grant the microphone permission in site settings, or try again on a network that
allows the connection.

## Search did not run

A web search that could not run shows as a failed search step in the reply, and
the answer is written without live results. The model is told the search did
not run and why, and is instructed to say which parts it could not confirm, so
check the step before relying on anything time-sensitive. If the composer shows
search as off for the model you picked, that model has no search path here, so
pick one that has.

Searching your own conversations with Shift+Ctrl+F (Shift+Cmd+F on macOS) reports a failed request as
"Search could not be completed" with a Retry button and never as no matches; if
the search window itself cannot open, it shows "Search unavailable" instead, so
close it and open it again.

The help center's search tells an index that could not be loaded apart from a
query that matched nothing, so "nothing matched" really means nothing matched.

## An app I want is not released yet

Desktop is {{STATUS.desktop}}. Mobile is {{STATUS.mobile}}. A client without a
release has no installer to download, so open
[AGI Chat](https://agiworkforce.com/chat) in your browser instead.
[Installing the desktop and mobile apps](https://agiworkforce.com/help/install-desktop-and-mobile)
shows where to look for the release.

## A response is stuck or never finishes

While a reply is being written, the send button becomes a stop button labelled
"Stop the current response". Stop the reply, then regenerate it from the
message's actions or send your message again. A reply that failed shows its
error under the message, so read it before trying again. If replies stall in
every chat, check the status page, then try another model.

## A conversation disappeared

- An archived chat leaves the sidebar. Settings holds an **Archived chats** list
  that restores it.
- A deleted chat stays in **Recently deleted** for 30 days, and you can restore
  it from there.
- A temporary chat is never written to your conversation history.
- Saved conversations belong to the account and workspace you used, so check
  that you are signed in with the same ones.

Searching your conversations with Shift+Ctrl+F (Shift+Cmd+F on macOS) also
looks inside messages, which helps when you have forgotten a chat's title.

## The desktop or mobile app crashes or stops responding

Desktop is {{STATUS.desktop}} and mobile is {{STATUS.mobile}}, so a crash in a
build you were given is a pre-release problem. Send a report from the app as
[Report a problem](https://agiworkforce.com/help/report-a-problem) describes,
and use [AGI Chat](https://agiworkforce.com/chat) in your browser meanwhile.

## The CLI will not sign in

The CLI is {{STATUS.cli}}, and these steps apply to an installed CLI.

`agi login` with no provider signs in to your AGI account. It shows a link and
a code, opens the link in your browser, and waits while you approve the code
there, signed in to the same account. If the wait stops with "The sign-in code
expired." or "Authorization timed out", the code was not approved in time: run
`agi login` again for a fresh one.

`agi auth-status` lists every credential the CLI holds and how each one
authenticates; "No authentication configured." means nothing is stored yet.
`agi doctor` runs the local preflight checks. The CLI keeps credentials in the
operating system's credential store, or in owner-only files on Linux or when the
keyring is turned off, and a credentials file that other accounts on the machine
can read is refused, with the command that fixes it.

## An extension will not connect

The Chrome extension is {{STATUS.chrome}}.
If you need to install the Chrome extension, open the
[Chrome extension page](https://agiworkforce.com/chrome-extension) and choose
**Add to Chrome**.

The VS Code extension is {{STATUS.vscode}}. To install it, open the
[VS Code extension page](https://agiworkforce.com/vscode-extension) and choose
**Install for VS Code**. If AGI Code cannot find the CLI, run **Install AGI CLI**
from the Command Palette.

## Still stuck

Email {{CONTACT.email}}. Include your **User ID** from Settings, Account,
and the **Organization ID** too if the problem is workspace-wide. The support
page lists the available channels and response commitments.
