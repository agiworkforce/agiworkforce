---
id: managed-cloud
title: AGI managed cloud
path: /docs
category: managed-cloud
tags: managed cloud, hosted, open by default, waitlist, usage, metered, capacity, quota, limit
updated: 2026-12-26
description: How AGI managed cloud works: access, usage, running out of capacity, where data is hosted and training.
scope: public
---

## Open by default

The {{PLAN.free}} plan on AGI managed cloud is open by default. Sign in and start:
it has no waitlist and needs no invite code.

{{#purchase}}

A self-serve paid plan starts at checkout when
paid upgrades are open to your account; while they are not, it needs an access
code, and without one you join the upgrade waitlist. The {{PLAN.team}} plan is
one of those self-serve plans, billed per seat. The {{PLAN.enterprise}} plan,
with SCIM directory sync, is a contract conversation rather than a self-serve
checkout. {{AVAILABILITY.single_sign_on}}

{{/purchase}}

## How usage works

Managed cloud usage is metered. Usage is reported as a percentage of your
allowance and a reset time.

{{#purchase}}

A paid plan carries a capacity allowance, and the
usage view in Settings shows how much of your current allowance you have used and
when it resets. On the {{PLAN.free}} plan the usage view shows only **Upgrade**, never a
meter.

{{/purchase}}

## Running out of capacity

When your allowance is exhausted, managed cloud requests stop until the allowance
resets. Local mode and your own key are unaffected by managed-cloud capacity because they do
not run on AGI-operated provider access.

## Where AGI managed cloud data is hosted

Our primary database and sign-in service are in the United States. We run the
database ourselves, on one server. The other
providers that handle hosted data, and the region each one gives, are listed on
[/subprocessors](https://agiworkforce.com/subprocessors); some are listed as Global edge. We do not offer
EU or UK residency hosting. Local conversations never leave your device in
the first place.

## Training

AGI does not use customer conversation content to train AGI-owned models.

{{#purchase}}

{{POSITIONING.trustBoundary}}

{{/purchase}}
