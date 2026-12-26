# Deprecation policy

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-05

How something stops existing without breaking whoever depended on it. This covers the public HTTP
surface, the CLI, the API contract that installed client builds speak, plans and prices, and the
storage and export formats a customer can hold a copy of.

It does not cover internal code. Inside the repository there is no deprecation period: an unused
abstraction is deleted, and `AGENTS.md` section 9 forbids keeping a speculative compatibility layer
around for one.

## What counts as breaking

| Change                                                         | Breaking |
| -------------------------------------------------------------- | -------- |
| Adding an endpoint, a command, a response field                | no       |
| Accepting a new optional request field                         | no       |
| Widening an accepted value                                     | no       |
| Removing an endpoint, a command, a response field              | yes      |
| Narrowing an accepted value or tightening a scope              | yes      |
| Changing the meaning of an existing field                      | yes      |
| Changing a default that alters an existing caller              | yes      |
| Removing a field from an export format                         | yes      |
| Raising the minimum API contract version installed builds need | yes      |

A change is breaking based on what a caller observes, not on how the code looks. Renaming a field
and keeping the old one populated is not breaking; keeping the old name and quietly changing what
it holds is. `docs/standards/http-api-surface.md` sends every breaking HTTP change here.

## The stages

1. **Announce.** The replacement exists and works before anything is marked deprecated. A
   deprecation with no migration path is an outage with notice. The `CHANGELOG.md` entry names the
   replacement and the removal date.
2. **Warn in the product, not only in a document.**
   - A deprecated HTTP endpoint answers with a `Deprecation` header (RFC 9745) and a `Sunset`
     header (RFC 8594) carrying the removal date, which may not be earlier than the deprecation
     date (https://www.rfc-editor.org/rfc/rfc9745.html, read 2026-12-05). No shared helper emits
     these headers yet (searched 2026-12-05); the first HTTP deprecation adds one beside the
     version headers in `apps/web/lib/error-handler.ts`, not at the route.
   - A deprecated CLI command, flag or file format prints a one-line notice to stderr, never to
     stdout, so a script that pipes output is not corrupted by the warning. The CLI does this once
     per session for legacy hook event names and plugin formats
     (`apps/cli/src/features/hooks/hooks.rs`, `apps/cli/src/features/plugins/plugins.rs`).
3. **Wait.** The minimum notice period below runs from the announcement, not from the first warning
   a given caller happens to see.
4. **Remove.** The code is deleted, not left behind guarded by a flag. The removal is its own
   `CHANGELOG.md` entry.

The monthly documentation pass in `docs/runbooks/post-launch-maintenance.md` lists every
deprecation whose removal date falls in the coming month, so a removal is never late or early by
accident.

## Minimum notice

| Surface                                        | Minimum notice                |
| ---------------------------------------------- | ----------------------------- |
| Public HTTP endpoint or response field         | 180 days                      |
| API key scope semantics                        | 180 days                      |
| Minimum API contract version for client builds | Proposed, not decided (below) |
| CLI command or flag                            | 90 days                       |
| Export or import format field                  | 180 days                      |
| Price change on a paid plan                    | Takes effect only at renewal  |
| Internal package entrypoint                    | none                          |

Two things shorten the clock, and nothing else does: a security defect that cannot be fixed
compatibly, and an upstream provider withdrawing something the surface only ever proxied. Both are
announced as removals with the reason stated, and both still ship the replacement first where one
is possible.

## Installed client builds

Desktop, mobile, the CLI and the extensions send the API contract version they were built against
on every request (`packages/contracts/types/src/client-handshake-contract.json`). The server holds
the current version and the oldest one it still serves (`API_CONTRACT_VERSION` and
`MINIMUM_SUPPORTED_API_CONTRACT_VERSION` in `packages/contracts/cloud-contracts/src/client-handshake.ts`).
A build older than the minimum is refused with `CLIENT_UPDATE_REQUIRED` (HTTP 426) and told the
version it needs; a build between the minimum and the current version keeps working and is told an
update is optional (`resolveClientUpgrade` in `packages/contracts/types/src/client-capability-manifest.ts`).

One broken release can be refused without touching the contract: `AGI_MINIMUM_CLIENT_VERSIONS` on the
web deployment names the oldest build of an installed app that is answered, such as
`cli=0.0.11,chrome=0.0.6`. None is set by default, a build that sends no version is still served, and
the release feeds always answer so an old build can update itself
(`apps/web/lib/client-version-floor.ts`). Never name a new contract version in a client before the
server that accepts it has been live, and is in every version we could roll back to: a server that
does not know the version refuses that client.

Raising the minimum is the deprecation of every older installed build, and a user cannot be made to
update on the day it happens: store review and staged rollouts delay the new build. The notice
therefore starts only when the replacement build is live on every store and download channel that
ships the surface. The length of that notice is not decided: 90 days after the replacement is live
everywhere is a proposal on this page, backed by no decision record, and goes to the founder before
the minimum is first raised. On 2026-12-05 one contract version exists and the minimum equals it, so the
minimum has never been raised.

## Plans and prices

A price change is announced by email and in the product, takes effect only at renewal, and leaves
the subscriber a right to cancel first; the subscriber email is built before any repricing
(D-2026-12-02-21 in `docs/decisions/2026-12-02-founder-decisions.md`). Prices themselves are
owned by the billing catalog, never by this page.

## Model lifecycle is not deprecation

A model leaving the catalog is governed by `packages/ai/model-registry/catalog/model-families.json`
and the promotion gates in `AGENTS.md` section 4, not by this policy. A newer release in an
existing family is a one-record promotion that retains the predecessor and a bounded fallback
chain, so a caller that named the family slot keeps working. A catalog row carries the provider's
`deprecation_date`, and once that date passes `isModelLive` in
`packages/contracts/types/src/model-catalog.ts` reports the model unavailable. Retirement is two
moves in `packages/ai/model-registry/scripts/family-slots.mjs`: deprecate, which keeps the model
resolvable while it announces it is going, then remove into `retired-models.json`, which stops the
ID being reintroduced; removal cannot skip the deprecation. Most family fallback chains
are empty today, so recovery from a bad promotion is a rollback to the previous model
(`knowledge-base/40-systems/model-catalog-and-routing.md`). Do not route a model retirement through
the stages above; run the family promotion and let the slot do its job.

## Data a customer holds

An export format is a contract with a customer who has a file on their own disk, and they cannot
be asked to re-export. A field is therefore never removed from an export without the full notice
period, and an importer accepts every version of the format it has ever written.
`docs/runbooks/vendor-migration.md` covers the formats and how to move between providers.
