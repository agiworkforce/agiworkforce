---
title: Models and Auto
description: How the model list is built, how Auto picks a model for each message, and when to pick a model yourself.
updated: 2026-12-26
---

{{NAME.company}} works with models from many developers, served by many providers. You can let **Auto** choose for each message or pick a model by name. Both follow the same rules about your plan, your workspace and where your data may go.

## One list of models

Every app reads the same catalog. Each model in it carries its facts: what it can take in and produce, its context size, whether it can call tools, reason, search or see images, and which providers can serve it. The apps decide which controls to show from those facts, never from a model's name.

The model control under the composer shows the models your plan and route make available, with badges such as **Vision**, **Tools**, **Search** and **Reasoning**. Providers add and retire models often, so the picker in the app is always the current list. [Pick a model, and control how hard it thinks](/help/models-and-reasoning) explains each badge.

## How Auto chooses

Auto runs for every message. In order, it:

1. **Removes what you cannot use.** Models outside your plan, models your workspace blocks, and routes that break a privacy rule for the request are dropped before anything is ranked.
2. **Reads the task.** Simple chat and writing get a lower-cost tier. Coding, reasoning and agent work get the most capable tier your plan allows. Long documents get a middle tier.
3. **Keeps the conversation's model when it can.** If the model already serving the chat is still allowed and suitable, Auto stays on it. That keeps answers consistent and keeps the provider's cache warm.
4. **Takes the first healthy, affordable option.** Providers that are failing or slow are moved down. On paid plans, if the best choice cannot answer, Auto falls back to the next one.

In the web app, when Auto moves a chat to a different model, that reply shows a short receipt line saying so.

## What your plan changes

Your plan sets the highest tier Auto may reach and which models it may use. On the {{PLAN.free}} plan, Auto answers with the everyday model included in that plan. If that model cannot answer, you see an error and can try again or pick another model the plan includes. A higher plan lets Auto reach more capable models for the tasks that need them. [Pricing](/pricing) lists what each plan includes.

## Picking a model yourself

When you pick a model by name, it stays that model until you change it. Auto never swaps it for a model from another provider without telling you. The same rules still apply: if the model is outside your plan or blocked by your workspace, you will see why instead of an answer from something else.

Switching models in the middle of a chat is allowed. The next message starts a fresh prompt cache, so it can take a little longer.

## Thinking effort

Some models always reason, some have an **Extended thinking** switch, and some offer effort levels. The control under the composer shows which applies to the model you are on.

## From the API

The gateway takes `model: "auto"` or a model id from `GET /models`. `POST /route/preview` tells you which route Auto would take for a task without running it. See [Use the OpenAI SDKs](/docs/api/openai-sdks).

## When a model is retired

Every model in `GET /models` carries a `deprecation_date`, empty until a retirement is scheduled. In the app, a model that is leaving is marked as retiring, and a chat saved on a retired model tells you which model new messages will use.
