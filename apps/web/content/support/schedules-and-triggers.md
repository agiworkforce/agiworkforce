---
id: schedules-and-triggers
title: Schedule a task, or run it on a trigger
path: /chat/schedules
category: work
tags: schedule, scheduled task, cron, recurring, timezone, trigger, webhook, gmail, google calendar, github, run history, automation
updated: 2026-12-27
description: How to create a schedule or a trigger, what an unattended run means and the limits that apply.
scope: public
---

## Create a schedule

The schedules page creates a recurring task from four things: a name,
instructions describing the text task to run, a note on why it runs, and when it
runs. A timezone is part of the schedule, so a daily brief fires at the local
hour you meant. A schedule can be created active or saved inactive and switched
on later.

Schedules can be filtered by project and by status, and each one has a run
history you can open to see what happened on previous runs.

## Triggers instead of a clock

A schedule can also be attached to an event:

- **Gmail**, which fires when the mailbox changes and waits until the mailbox
  watch is registered for it.
- **Google Calendar**, which waits until the calendar watch is registered.

{{AVAILABILITY.connectorApps}} A Gmail or Google Calendar trigger requires
its connector, so neither can be set up without it.

- **GitHub**, which fires for the repositories your GitHub App installation
  covers.
- **Anything else**, through a signed webhook addressed to its own channel.

A trigger that is still waiting for its watch to register says so rather than
reporting itself as live.

## What an unattended run means

The form states it plainly: an unattended run can fail or be skipped, and
behaviour may change. Treat a scheduled task as something to check the history
of, not something to rely on silently.

## Editing and deleting

Editing a schedule warns before discarding unsaved changes. **Delete Schedule**
asks first, and deleting a trigger is a separate confirmation.

Deleting a project pauses its scheduled tasks and takes the project off them. A
run that waits for your approval ends.
Resume a task to run it without the project.
A one-time task whose time has passed cannot be resumed until you edit it and give it a new time.

## Limits

Scheduled tasks are included from the {{PLAN.schedules_minimum}} plan up, and how many
you can keep depends on your plan; plans below it and accounts that use only their own key have none. A
workspace administrator can turn Schedules and Event triggers off for a managed workspace.
