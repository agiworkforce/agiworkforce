---
id: models-and-reasoning
title: Pick a model, and control how hard it thinks
path: /models
category: models
tags: model picker, choose model, auto, switch model, extended thinking, reasoning effort, thinking budget, vision, image output, video output, tools, model unavailable, retired model, prompt cache
updated: 2026-11-16
description: How to pick a model by name, what the capability badges mean and how to control thinking effort.
scope: public
---

## Picking a model by name

The model control under the composer lists every model your plan and trust mode
make available, grouped and searchable by name. Each entry carries what it can
do: **Vision**, **Tools**, **Search**, **Image output**, **Video output**,
**Reasoning**.

In the web app, **Auto** keeps the model a chat started on while it remains
suitable and available within your plan. If Auto moves the chat to another
model, that reply shows a receipt line. An explicit choice is never silently
replaced with a different provider.

## What the badges mean

{{#purchase}}
- **Needs Premium**, or another plan: the model exists but your plan does not include it.

{{/purchase}}
- **Coming soon, not yet available**: it is in the catalog but not live.
- **Unavailable right now**: it is live but not answering at the moment.
- **Auto (free), community models, capacity varies**: the free routing lane,
  whose capacity is not guaranteed.

## Thinking and effort

How reasoning is controlled depends on the model. Some have no reasoning
control, some always reason, some expose an on/off **Extended thinking**
switch, and some a set of effort levels. The control under the composer says
which applies: "Always on for this model", "Extended thinking is off for this
model", or an effort slider whose description line says what the selected level
does, such as "Reasoning and speed in balance."

## Switching mid-conversation

Within the same trust boundary you can switch models in the middle of a
conversation; the provider label updates before the next request. The control
says that the next answer may use more of your limit after a switch, because
the new model reads the whole conversation again.

Continuing a Local chat on your own provider key is different: it is an explicit
continuation with context selection, a payload preview, your consent, and a
label naming the destination provider.

## A model that was retired

If a conversation was saved with a model that has been retired, the chat says so
in place, new messages use Auto, and the notice names the successor and offers to
switch to it only when your plan can use it.

## How many there are

Providers ship and retire models constantly, so the picker in the product is the
current source of truth, never a number in a document. The provider-key catalog
counts, and what they measure, are in
[Providers and models](https://agiworkforce.com/help/providers-and-models).
