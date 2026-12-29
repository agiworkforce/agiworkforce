---
id: workspace-policy
title: Workspace policy: features, models and exceptions
path: /workspace/policy
category: administration
tags: policy, workspace policy, feature controls, disable feature, model policy, connector policy, reasoning effort, allowed countries, surfaces, retention, exceptions, override
updated: 2026-12-29
description: What a workspace policy controls, including exceptions, retention, spend and audit.
scope: public
---

## What policy controls

A workspace policy narrows what its members can do. Four things can be set:

- **Feature access**: each of Work, Code, Research, Skills, Plugins, Hooks,
  Browser, Computer use, Remote Control, Schedules, Event triggers, Projects,
  Connected apps in artifacts and Fast mode can be switched for the workspace.
  All are on by default, Fast mode included, until a policy turns one off.
- **Default model**: the model members start on.
- **Highest reasoning level**: a ceiling on how hard a model may think, chosen
  from none, minimal, low, medium, high, xhigh and max. Left unset, there is no
  reasoning limit.
- **Where work may run**: the countries and the surfaces the workspace permits.

Model policy and connector policy have their own pages: which models and
providers are permitted, and which integrations are.

## Exceptions

Policy can be overridden for a role, a directory group, or a single user, and an
override can only narrow what the workspace allows. Where several overrides apply
to the same person, the most restrictive value wins: an exception cannot be used
to widen access past what the workspace itself allows.

If the workspace turns Work off, an override that turns it on for one team
changes nothing: that team still has no Work. To let only one team use a feature,
leave it on for the workspace and turn it off for the other roles, groups or
people.

## Retention and legal holds

The data page carries retention settings per domain and the record of what
retention has already deleted, plus legal holds that suspend deletion for
material under investigation. A hold takes precedence over a retention window.

An enforced window counts from the last use. For a chat that is a message, a
star, the archive, another model or a move into or out of a project. For a
project it is a change of the project, a chat put into it, any use of its chats
and a new source. Renaming or pinning a chat does not count for either.

## Spend

A workspace spend limit caps managed cloud consumption, and usage analytics
attribute what was spent to a member, a model and a provider. A Code task that is
already running carries on with its current turn after the limit is reached.

## Audit

Policy changes are administrative events, so they land in the audit trail with
everything else and can be exported or streamed to a SIEM. If you are asked to
prove when a control was turned on, that is where the answer is.

## What members see

A member does not see the console, but they do meet the policy: a feature turned
off is absent rather than failing, and a model the workspace does not permit
does not appear in the picker.
