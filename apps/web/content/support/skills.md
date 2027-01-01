---
id: skills
title: Use a skill in a chat
path: /skills
category: chat
tags: skills, skill, use a skill, slash command, mention, manage skills, chrome side panel, tool-capable model, skill refused
platforms: web, desktop, mobile, cli, chrome
updated: 2026-12-05
description: How to pick a skill for a message, how the assistant offers skills on its own and what to do when a skill is refused.
scope: public
---

## Pick a skill for a message

A skill is a saved set of instructions the assistant can load for a task. On the
web and in AGI Desktop, type `/` or `@` in the message box and choose a skill
from the list. The `/` list groups your own skills under **Your skills** and the
built-in ones under **Skills**. The plus menu has a **Skills** row too, and
**Manage skills** opens your skill settings. Until you have a skill of your own, that
row says **See skills**.

Choosing a skill adds a chip with its name to your message. Use the chip's remove
button if you change your mind, then send the message as usual.

Skills are included with a {{PLAN.free}} account. On {{PLAN.free}}, the skills
that make Word, PowerPoint, Excel or PDF files are offered as on every other plan.
A workspace administrator can switch Skills off for the
workspace; see [Workspace policy](https://agiworkforce.com/help/workspace-policy).

## Let the assistant choose

You do not have to pick a skill. On a turn that uses tools, the assistant is
offered the list of skills and decides for itself whether to load one.

## In AGI Mobile and the CLI

In AGI Mobile, choose **Use in chat** on an installed skill, or type `@` in the
message box and pick one. Skills are not available in a Local chat on the phone.

In the CLI, type `/` and the skill's name, then your request.

## In the Chrome side panel

Open the plus menu in the side panel and choose **Skills**. The list shows only
the skills you own; **Manage skills** opens your skill settings on the web.
Choosing a skill adds it to your next message.

## When a skill is refused

The chat tells you why a skill could not be used.

- **The selected skill is not available.** Pick the skill again from the list, or
  check **Manage skills** to see whether it is switched on.
- If the chat says the selected model cannot load skills, choose a model that
  supports tools and send again.
- If it says a skill needs something turned on first, turn on what it names and
  send again. The `/` list shows what a skill needs next to its description, and
  you can still choose it.
