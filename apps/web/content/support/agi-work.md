---
id: agi-work
title: Run a task with AGI Work
path: /agi-work
category: work
tags: agi work, work, agent, task, autonomous, session dock, outputs, progress, sources, approvals, work history, deliverables
updated: 2026-12-24
description: How AGI Work runs a multi-step task, shows progress, asks for approvals and keeps past sessions.
scope: public
---

## What AGI Work is

AGI Work is for a task rather than a question: you describe a multi-step job and
what it should deliver, and the session plans, works and produces files. There
is no separate mode. Write the goal in the ordinary composer and a message that
needs several steps can run as a task by itself. To ask for one directly, open
the **+** menu and choose **Run as task**. It applies to the next message only.

## Watching a session

A running session opens a dock beside the conversation with four sections:

- **Progress**: the steps the session planned. Before it plans, the section says
  steps appear once the session plans its work.
- **Sources**: the pages the session reads as it searches.
- **Outputs**: the files the session produced, each with **Open** and
  **Download**.
- **Context**: the connectors the session used, empty until one is called.

A plain chat gets the same dock titled **Chat details**, listing the files
created in that chat, and does not claim to be a Work session.

## Approvals during a session

What a session may do on its own follows your Tool Approvals setting. The
website starts with **Run actions without asking** for eligible tools. You can choose
**Ask before every action** or **Run read-only actions without asking** instead.
When automatic approvals are active, the session shows a notice and a link to
review them. Sends and posts, changes in connected apps, unknown tools, spending
money, deletes that cannot be undone, saved Ask and Deny choices, and workspace
restrictions still apply.

## Finding past sessions

**Work history** at the tasks page lists previous sessions. Opening one and
choosing to run it again loads that session's goal into a new AGI Work chat for
you to review and send, rather than re-running it unattended.

## Availability

{{#purchase}}

AGI Work is a paid-plan feature, included on {{PLANS.agi_work}}.

{{/purchase}}

A workspace administrator can turn AGI Work off for a managed workspace.

{{#purchase}}

The pricing page carries the current details.

{{/purchase}}
