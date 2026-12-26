# Domain events

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

The catalogue of durable business events: how an event is named, what its payload may
carry, who may read it and how long the record is kept. It is a contract. Part of it is
in use today and part of it is not, and "What is emitted today" below says which.
The test `packages/contracts/cloud-contracts/src/__tests__/domain-events.test.ts` compares this file
with `DOMAIN_EVENTS` in `packages/contracts/cloud-contracts/src/domain-events.ts`, so an event added to
the catalogue without a mention here fails that test rather than going undocumented.

This page does not describe how work moves between parts of the system. That is jobs,
schedules, triggers and webhooks, in `docs/architecture/background-work-and-events.md`.
Product analytics events are a separate vocabulary with their own consent rules.

## What is emitted today

There is no event bus and no event table. One module emits catalogued events:
`apps/web/lib/audit-domain-events.ts`. When server code records a security audit event with
`recordAuditEvent` (`apps/web/lib/security-audit.ts`), a small map (`AUDITED_DOMAIN_EVENTS`) says
whether that audit event is also a domain event. If it is, an envelope is built, and its name, its id
and its data class are written into the audit record as `domain_event`, `domain_event_id` and
`domain_event_data_class`. The rest of the envelope is not stored. A refused or failed action does not
become an event unless the map allows that outcome.

| Emitted now                                              | When                                                                         |
| -------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `identity.session.started`, `identity.session.completed` | sign in, sign out                                                            |
| `identity.data.exported`                                 | a data export                                                                |
| `workspace.member.granted`, `workspace.member.revoked`   | a member joins or is removed, by a person, by SSO or by a directory          |
| `workspace.policy.changed`                               | a policy or setting is changed, by a workspace administrator or by our staff |
| `billing.subscription.changed`                           | a plan change                                                                |
| `billing.credits.exceeded`                               | a spending limit is reached                                                  |
| `connector.grant.granted`, `connector.grant.revoked`     | a connector is added or removed                                              |
| `skill.install.completed`                                | a skill is installed                                                         |
| `trust.egress.denied`                                    | a request to a provider or host is refused                                   |

Every other event in the catalogue is declared and not emitted. The list, with the reason for each, is
`RECORDED_GAPS` in `scripts/check-domain-event-emitters.mjs`. The reason given for the consequential
ones is that no audit event is written for them yet. Do not build anything that waits for one of them.

`pnpm check:domain-event-emitters` keeps this honest. It fails when a module builds envelopes without
being named as an emitter, when an emitter uses a name the catalogue lacks, when an event is neither
emitted nor in the list of gaps, and when an event in that list is emitted after all.

What follows is the contract every emitter and consumer must keep. Where a rule needs a store of
events or a consumer that keeps keys, no code does it yet: today the audit record is the only sink.

## The name

`<namespace>.<object>.<verb>`, all lower case, with the verb drawn from
`DOMAIN_EVENT_VERBS`. The closed verb set is what makes the convention
checkable: `deleted` and `removed` are the same event and only one of them is a
name. `domainEventName()` is the only way to mint one and throws on anything
else.

## The envelope

`DomainEventEnvelopeSchema` is the stored shape. Beyond the name and the
subject it carries:

- `correlationId` joins the event to the operation that produced it, and
  `causationId` to the event that produced it, so a chain is reconstructable
  from storage alone.
- `retentionClass` and `dataClass` are read from the catalogue by
  `createDomainEventEnvelope()`, never passed in by the producer. A producer
  that chose its own retention would be choosing how long its own mistakes are
  kept.
- `dedupeKey` is what a consumer stores to answer "have I already handled
  this". It defaults to the event id; a producer that may legitimately re-raise
  an event supplies a key of its own so a retry and a re-raise are told apart.

Producers mint envelopes with `createDomainEventEnvelope()`. Nothing else may
build one, and the guard above reads the source for it: the builder is where the catalogue's retention and classification
reach the record.

## Immutability

An event is written once. `domainEventFingerprint()` is a stable serialization
of everything the envelope asserts, insensitive to key order and to absent
optional fields, and `assertDomainEventUnchanged()` is what a store calls on a
second delivery of an id it already holds. An identical fingerprint is a
redelivery to drop; a different one is a producer bug and is refused rather than
silently overwriting what consumers have already read. Both functions are tested; no
product code calls them yet, because no store of events exists.

## Idempotent consumption

A consumer must keep the `dedupeKey` of everything it has handled and drop a
repeat. The key is stable across redeliveries of the same event, which is what
makes at-least-once delivery safe to build on. `apps/web/lib/server/idempotency.ts`
is the same contract at the HTTP edge.

## Data classification

`dataClass` says what the payload may carry, which is what decides where a copy
of the event may go.

| class      | the payload may carry                                  | a sink must be cleared for      |
| ---------- | ------------------------------------------------------ | ------------------------------- |
| `none`     | identifiers, timestamps and enumerated states          | nothing beyond operational data |
| `account`  | account-level attributes such as plan, credits or role | account data                    |
| `personal` | data identifying a person                              | personal data                   |
| `content`  | text or files a user authored                          | user content                    |

`piiFields` names the envelope and payload keys that identify a person. The
only envelope field that always does is `actor.userId`; a subject id identifies
the object, which for these events is a conversation, a workspace or an audit
record. Anything further is a payload key the event is required to carry and is
named as one.

## Consumers

`DOMAIN_EVENT_CONSUMERS` is the closed set of sinks. A sink not named on an
event must not read it.

| consumer            | what it is                                                                 |
| ------------------- | -------------------------------------------------------------------------- |
| `audit-log`         | the tenant-visible audit trail; every consequential event owes it a record |
| `siem-export`       | the enterprise SIEM feed, for security-relevant events                     |
| `product-analytics` | consented product measurement                                              |
| `notifications`     | anything that raises a notification for an account                         |
| `read-model`        | a projection the product reads back                                        |

## Retention

`retentionClass` is the audit vocabulary from `@agiworkforce/types`
(`AUDIT_RETENTION_CLASSES`), not a second one: `operational` is the only class a
retention sweep may shorten, and `AUDIT_RETENTION_RULES` holds the minimum days
for each. A consequential event is never `operational`.

## Version migration

`DOMAIN_EVENT_SCHEMA_VERSION` is the shape stored rows are written against, and
the envelope pins `schemaVersion` to it. A reader that meets a higher version
refuses the row rather than interpreting it, which is why the schema uses a
literal rather than a range.

Raising the version is a two-step change, never a rewrite of stored rows:

1. Add the new field as optional, raise `DOMAIN_EVENT_SCHEMA_VERSION`, and
   widen the envelope's `schemaVersion` to accept both. Producers start writing
   the new version; consumers handle both.
2. Once no row of the old version remains inside the longest retention class in
   use, narrow `schemaVersion` back to a literal and make the field required.

Stored events are immutable, so a migration never backfills them. A field that
old rows cannot supply stays optional for as long as those rows are kept.

## The catalogue

| event                          | concept           | consequential | data class | PII fields                             | retention   | consumers              |
| ------------------------------ | ----------------- | ------------- | ---------- | -------------------------------------- | ----------- | ---------------------- |
| `chat.conversation.created`    | conversation      | no            | content    | `actor.userId`                         | operational | read-model             |
| `chat.conversation.archived`   | conversation      | yes           | none       | none                                   | security    | audit-log              |
| `chat.conversation.deleted`    | conversation      | yes           | none       | none                                   | security    | audit-log              |
| `chat.conversation.restored`   | conversation      | yes           | none       | none                                   | security    | audit-log              |
| `chat.conversation.purged`     | conversation      | yes           | none       | none                                   | compliance  | audit-log              |
| `chat.message.created`         | message           | no            | content    | `actor.userId`                         | operational | read-model             |
| `project.project.created`      | project           | no            | content    | `actor.userId`                         | operational | read-model             |
| `project.project.deleted`      | project           | yes           | none       | none                                   | security    | audit-log              |
| `project.knowledge.created`    | project           | no            | content    | `actor.userId`                         | operational | read-model             |
| `memory.entry.created`         | memory            | no            | content    | `actor.userId`                         | operational | read-model             |
| `memory.entry.deleted`         | memory            | yes           | none       | none                                   | security    | audit-log              |
| `schedule.run.started`         | schedule          | no            | none       | none                                   | operational | read-model             |
| `schedule.run.completed`       | schedule          | no            | none       | none                                   | operational | read-model             |
| `schedule.run.failed`          | schedule          | yes           | none       | none                                   | security    | audit-log              |
| `skill.install.completed`      | skill             | yes           | none       | none                                   | security    | audit-log, siem-export |
| `connector.grant.granted`      | connector         | yes           | none       | none                                   | security    | audit-log, siem-export |
| `connector.grant.revoked`      | connector         | yes           | none       | none                                   | security    | audit-log, siem-export |
| `artifact.version.created`     | artifact          | no            | content    | `actor.userId`                         | operational | read-model             |
| `artifact.share.published`     | artifact          | yes           | none       | none                                   | security    | audit-log, siem-export |
| `workspace.member.granted`     | workspace         | yes           | personal   | `actor.userId`, `payload.memberUserId` | compliance  | audit-log, siem-export |
| `workspace.member.revoked`     | workspace         | yes           | personal   | `actor.userId`, `payload.memberUserId` | compliance  | audit-log, siem-export |
| `workspace.policy.changed`     | workspace         | yes           | none       | none                                   | security    | audit-log, siem-export |
| `billing.subscription.changed` | subscription      | yes           | account    | `actor.userId`                         | compliance  | audit-log              |
| `billing.credits.exceeded`     | credit-bucket     | yes           | account    | `actor.userId`                         | security    | audit-log              |
| `billing.reservation.resolved` | usage-reservation | no            | account    | `actor.userId`                         | operational | read-model             |
| `identity.session.started`     | audit-event       | yes           | personal   | `actor.userId`, `payload.ipAddress`    | compliance  | audit-log, siem-export |
| `identity.session.completed`   | audit-event       | yes           | personal   | `actor.userId`, `payload.ipAddress`    | compliance  | audit-log, siem-export |
| `identity.data.exported`       | audit-event       | yes           | personal   | `actor.userId`, `payload.ipAddress`    | compliance  | audit-log, siem-export |
| `trust.egress.approved`        | audit-event       | yes           | none       | none                                   | security    | audit-log, siem-export |
| `trust.egress.denied`          | audit-event       | yes           | none       | none                                   | security    | audit-log, siem-export |

Owners by namespace are in `DOMAIN_EVENT_OWNERS`: `apps/web/lib/services` for
`chat`, `project`, `memory`, `schedule`, `skill`, `connector`, `artifact` and
`workspace`, `apps/web/lib/server/payments` for `billing`, `apps/web/lib/identity` for
`identity` and `apps/web/lib/security` for `trust`. An owner is the code that decides
when the event has happened. It is not the code that writes it today: that is the one
module named above. Each owner is a path rather than a team name, so a rename fails the
test instead of leaving a reader with a name nobody answers to.

## Adding an event

1. Add it to `DOMAIN_EVENTS` with its verb, data class, consumers and retention.
2. Add its row to the table above.
3. Emit it. If the action already records an audit event, map that event in
   `AUDITED_DOMAIN_EVENTS`; if not, record the audit event first, because a consequential
   event owes one. If nothing can emit it yet, do not add it: the list of gaps only shrinks.
4. Run `pnpm check:domain-event-emitters` and the contract test.

Whether the product will need a stored event stream, rather than events carried by the
audit record, is not decided. Until it is, "consumer" in this page means a sink that
is allowed to read the event, not a program that is subscribed to it.
