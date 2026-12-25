---
id: usage-and-credits
title: Usage limits, credits and top-ups
path: /pricing
category: billing
tags: usage, limit, quota, capacity, allowance, reset, credits, top up, buy credits, overage, ran out, rate limit, out of capacity
updated: 2026-12-05
description: How usage is measured, what happens when an allowance runs out and how credits and concurrency limits work.
scope: public
---

## How usage is measured

Managed cloud usage is metered. For paid plans with included allowances,
Settings, Usage shows each window as the share used and when it resets. A
{{PLAN.free}} account sees an Upgrade prompt there instead of a meter. Plan usage
is never shown in credits: credits appear only for credits you bought or were
given.

In the CLI on a paid plan, `agi usage` prints the plan, each window as a
percentage used with its reset time, and any purchased credits; on {{PLAN.free}} it
shows the plan and an Upgrade link. A session on a local model or your own key is refused
there, because those sessions are not metered.

Enterprise allowances and billing follow the workspace contract. Use **View
workspace usage** to see organization consumption; the contract determines the
applicable allowance rather than a personal-plan percentage bar.

## When the allowance runs out

Managed cloud requests stop until the allowance resets. Local mode and your own key are
unaffected, because they do not run on AGI-operated provider access: neither one
draws on a managed allowance.

On the {{PLAN.free}} plan, cloud usage also shares one daily limit across every
Free account, and that limit grows with the number of accounts using Free that
day. When it is reached, Free cloud requests stop until midnight UTC, and the
message says when they resume.

## Credits

Credits are a prepaid balance you can buy and spend on managed usage, separate
from the plan allowance. **Top-up purchase** takes a custom amount in whole
dollars. The **Credit history** list shows every purchase, bonus and spend
against the balance.

Credits bought on the web expire 12 months after purchase, or 6 months after
purchase when bought in Japan, and you get a reminder before they do: 30 days
ahead, or 7 days ahead for credits bought in Japan. Credits bought in the App
Store or Google Play don't expire.

## Keeping going past a limit

Settings, Billing carries **Keep going after a usage limit**: "Spend your
credits when a usage limit stops you." With no balance it says "Buy credits
above to use this", because the switch has nothing to spend. Turning it on means
managed usage continues out of credits once the plan allowance is exhausted
rather than stopping.

## Concurrency, not just volume

Plans also differ in how many responses can be generating at once. Hitting that
ceiling is not the same as exhausting your allowance: it clears as soon as an
in-flight response finishes.

## Free routing

The free lane is offered as **Auto (free) · community models, capacity varies**.
Its capacity is not guaranteed, which is what "capacity varies" means, so a free
request can be refused when a paid one would not be.
