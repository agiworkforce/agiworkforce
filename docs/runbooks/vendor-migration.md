# Vendor migration

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

What it takes to replace each third-party dependency, and which of them can be
replaced today without a code change. This is the operational companion to
`docs/standards/deprecation-policy.md`, which governs the notice a customer is
owed when a format changes.

Read the seam before believing a row. Where a provider sits behind a factory,
swapping it is configuration. Where it does not, the row says so and names the
work, because a vendor-neutral claim that is not true is worse than an honest
lock-in.

This page answers only "how do we replace it". Which outside company receives
which data, why, and where its terms are is `docs/compliance/vendor-register.md`.
What fails without a dependency is
`apps/web/lib/config/dependency-readiness.ts`.

**Where production is.** Today it runs on Vercel, Neon, Upstash and Cloudflare
R2. Moving the web app, the database, the key-value store and the scheduler to
our own machine is decided (D-2026-12-25-02) and prepared, not done.
`docs/MAC_STUDIO_SETUP.md` has the steps and `docs/runbooks/self-host.md` the way
back. "Proven" below names where it was proven; it never means production.

## The seam, per dependency

| Dependency                | Interface                                                         | Adapters that exist today                                                   | Swappable by       |
| ------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------ |
| Database                  | `DatabaseAdapter` in `packages/platform/data-layer`               | Neon, plain Postgres                                                        | configuration      |
| Auth                      | `IdentityProvider` in `packages/platform/identity`                | Clerk                                                                       | writing an adapter |
| Key-value + rate limiting | `KeyValueStore` in `packages/platform/key-value`                  | Upstash, Redis, in-memory                                                   | configuration      |
| Object storage            | `ObjectStore` in `packages/platform/object-storage`               | S3-compatible, in-memory                                                    | configuration      |
| Search                    | `SearchProvider` in `packages/platform/data-layer`                | Postgres lexical plus pgvector                                              | writing an adapter |
| Vector store              | `EmbeddingProvider` in `packages/platform/data-layer`             | pgvector, through the same adapter                                          | writing an adapter |
| Observability             | OpenTelemetry export, `apps/web/lib/observability/otel-config.ts` | any OTLP collector                                                          | configuration      |
| Error reporting           | `packages/platform/observability`                                 | Sentry                                                                      | writing an adapter |
| Email                     | `apps/web/lib/support/handoff/resend-client.ts`                   | Resend                                                                      | code change        |
| Billing                   | `apps/web/app/api/stripe-webhook`                                 | Stripe                                                                      | code change        |
| Durable runs              | the `workflow` library, through `apps/web/lib/workflows`          | Vercel's own store, or a local store on one machine                         | configuration      |
| Background jobs           | the `background_jobs` table, `apps/web/lib/jobs/job-service.ts`   | our own Postgres                                                            | nothing to move    |
| Scheduled jobs            | cron routes listed in `vercel.json`                               | Vercel cron, or `infrastructure/self-host/scheduler.mjs`                    | configuration      |
| Analytics                 | `apps/web/lib/server/product-analytics.ts`                        | our own Postgres                                                            | nothing to move    |
| Hosting                   | the container in `apps/web/Dockerfile`                            | proven weekly off-platform; the whole product: `docs/runbooks/self-host.md` | see below          |
| CDN and public entry      | none                                                              | Vercel's edge today; a Cloudflare tunnel on our own machine                 | see below          |

## The rows that are configuration today

**Database.** `createDatabaseClient` picks the adapter. The portability drill
runs the whole application against a plain Postgres container with no platform
services, weekly, in `.github/workflows/web-container-drill.yml`, so this is
measured rather than asserted. Moving a live deployment is a data migration
(`pnpm db:migrate`) plus a connection string, not a code change.

**Key-value.** `AGI_KV_PROVIDER` selects `upstash`, `redis`, `memory` or `none`,
and `resolveKeyValueRuntime` builds the store and the rate limiter from it. A
deployment with a plain Redis gets the sliding-window limiter instead of the
vendor's; behaviour is the same, the implementation is ours.

**Object storage.** `AGI_STORAGE_PROVIDER` selects the adapter. The S3 adapter is
written against the S3 API rather than one vendor's console, so any
S3-compatible store works with an endpoint and credentials.

**Observability.** Traces and metrics go out over OTLP. Pointing them at a
different collector is an endpoint and a header.

**Durable runs.** `WORKFLOW_TARGET_WORLD` picks where the `workflow` library keeps
a run. `infrastructure/self-host/compose.yaml` sets it to `local`, with the files
on a volume, and `apps/web/lib/server/local-workflow-recovery.ts` queues unfinished
runs again when the app starts. This was proven on Linux on 2026-12-25
(`docs/runbooks/self-host.md`, "What was proven"), not on a Mac and not in
production. Two limits: the library calls its local store a development tool, and
it works for one machine only. A second machine needs another store, which nobody
has written. Without durable runs a cloud agent still runs inline
(`CloudAgentTransportKind` in
`apps/web/lib/workflows/start-cloud-agent-workflow.ts`), but an inline run ends
with the request that started it. Runs that are open during a move do not travel
between the two stores; let them finish first.

**Scheduled jobs.** The schedule is `vercel.json` on both homes. On our own machine
`infrastructure/self-host/scheduler.mjs` reads the same file and calls the same
routes with the cron secret. Never leave both schedulers on: two homes would send
mail and charge cards twice.

## The rows that need an adapter written

**Auth.** `IdentityProvider` is the interface and Clerk is the only
implementation; `resolveIdentityProvider` picks one from `AGI_IDENTITY_PROVIDER`
(`packages/platform/identity/src/factory.ts`). The migration is in two halves,
and the second is the expensive one:

1. Write the adapter and add its name to `IDENTITY_PROVIDERS`. The interface is
   not small: besides verifying a session token it reads and suspends users,
   lists and revokes sessions, issues sign-in tokens, lists organisation
   memberships, manages second factors, passwords and email addresses, and
   supplies the session middleware.
2. Move the accounts. Clerk exports users, and password hashes are exportable in
   a form other providers accept, but every session is invalidated and every
   user signs in again. Organisation membership and roles live in our own tables
   (`organization_members`), not the provider's, so those survive untouched.
   Device credentials are ours as well.

Do not start the second half before the first is in production behind a flag.

**Search and vector.** `SearchProvider` and `EmbeddingProvider` already exist and
are implemented over Postgres full text and pgvector, so a managed search vendor
is a new adapter rather than a rewrite of the call sites. The embedding width is
fixed by the column declaration (`RETRIEVAL_EMBEDDING_DIMENSIONS`), so a provider
with a different width needs a migration and a full re-index, which is the real
cost of that move and not the adapter.

**Error reporting.** The scrubbing and the client wrapper are ours; only the
transport is Sentry's. An adapter alongside `sentryFetchAdapter.ts` is the shape.

## The rows that need a code change

**Email.** Transactional email goes out through one Resend client with the
endpoint written into it. Every caller already goes through
`sendTransactionalEmail`, so the seam exists at the call sites even though the
implementation is single-vendor: introducing a provider interface behind that one
function is the whole change, and no caller moves.

Incident alerting does not wait for that change. `notifyIncident` tries the
email, the pager webhook and the incident channel, and when none of them carried
the alert it falls through to `sendOutOfBandAlert`
(`apps/web/lib/server/incident/out-of-band.ts`), which posts to
`INCIDENT_OUT_OF_BAND_WEBHOOK_URL`. That endpoint must not be hosted by this
deployment and must not be reached through the email vendor, or it is a fourth
copy of the same dependency rather than a fallback. See
`docs/runbooks/incident-communication.md`.

**Billing.** Stripe is not abstracted, and abstracting it is not obviously
correct. Subscriptions, tax, invoicing, webhooks and the customer portal are
deeply vendor-shaped, and an interface wide enough to cover a second provider
would be a rewrite of the billing domain rather than an adapter. The realistic
migration is a parallel implementation with a cutover, not a swap, and the
credit ledger, the entitlement tables and every price are already ours rather
than the vendor's, which is the part that would otherwise be unrecoverable.

## The rows with nothing to move

**Analytics.** Product analytics is first party. Surfaces post events to
`/api/analytics/events`, which checks consent and writes them to
`public.product_analytics_events` in our own database
(`apps/web/lib/server/product-analytics.ts`). No analytics vendor holds the
data, so there is nothing to move.

**Hosting.** The weekly container drill boots the production image with no
platform services and asserts the portability contract. On 2026-12-25 the app,
Postgres, Redis, the scheduler, durable runs and the relay ran together on Linux from
`infrastructure/self-host/`; the steps for the machine itself and part of the backup path were
tested with stand-ins (`docs/runbooks/self-host.md`, "What was proven"). It has never run on a Mac, and
the real database has not been moved. That is the limit of the claim.

**CDN and public entry.** On Vercel the edge is part of the platform. On our own
machine all traffic enters through a Cloudflare tunnel, so Cloudflare becomes a
dependency for every request and has no second implementation. Replacing it means
new DNS records and another way in; no application code changes. Vercel's bot check
does not come along: `infrastructure/self-host/compose.yaml` turns it off.

## Other outside services

These have a smaller seam or none. The register has one row for each.

| Service                               | Where the code meets it                                                         | How to replace it                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Model providers and gateways          | `packages/ai/model-registry`, `packages/ai/provider-runtime`                    | Another route in the registry (`docs/runbooks/model-lifecycle.md`)                                               |
| Code sandboxes (E2B)                  | `apps/web/lib/e2b`                                                              | Code change behind one runner boundary                                                                           |
| Web and image search                  | `apps/web/lib/web-search/web-search-providers.json`                             | A provider entry with its adapter                                                                                |
| Place search                          | `apps/web/lib/places`                                                           | Another provider behind the same interface                                                                       |
| Map geocoding                         | `AGI_MAP_GEOCODER_URL`                                                          | Configuration. Production refuses the public server, so without the address the feature is off                   |
| Weather, exchange rates, stock quotes | `apps/web/lib/services`                                                         | Weather has a chain of providers; exchange rates have one; quotes stay off without a key                         |
| Push messages                         | `apps/web/lib/services/push-notification-service.ts`, `web-push-service.ts`     | Expo carries phone messages and is a code change; browser push has no vendor of ours                             |
| App stores and purchase checks        | `apps/web/lib/server/mobile-iap-store-verification.ts`                          | Not replaceable                                                                                                  |
| Outside alarm                         | `apps/web/lib/observability/uptime-heartbeat.ts`                                | Any service that accepts a ping at an address                                                                    |
| Site analytics with consent           | The public measurement id                                                       | Remove the id. PostHog code exists and is held off                                                               |
| Connected apps                        | `packages/contracts/types/src/connector-release.ts` and the connector directory | Each is a person's own account; it is removed, not replaced                                                      |
| Source code and releases              | GitHub                                                                          | Prepared for a private repository, own runners and an own download store (`docs/runbooks/private-repository.md`) |

## How to replace one

1. Read its row here and in the register. Write down what data the new company would receive.
2. A new vendor or a new recurring cost is the founder's decision (`AGENTS.md` section 10).
3. Build or configure the adapter. Run the adapter's own tests and the app's tests against it.
4. Update the subprocessor page and its policy version before data flows
   (`docs/compliance/README.md`). Section 05 of the DPA sets the notice for customers.
5. Move the data, then switch. Keep the old service until the new one has carried real work.
6. Revoke the old keys, have the old copy deleted, and update the register and this page.

## Data formats a customer holds

A per-user export exists at `apps/web/app/api/user/export/route.ts`, carries a
`format_version`, and is tested for completeness against the erasure inventory,
so a section that stops being exported fails a test rather than going quiet.

Two gaps, stated plainly because a claim of portability that is not true is worse
than no claim:

- **There is no importer.** The export is a portability artefact, readable by the
  customer and by another tool. Nothing in this repository reads it back.
- **There is no organisation-level export.** The format is per user. An
  enterprise moving a whole workspace has no single artefact to take with them.

Both are on the roadmap rather than in the product. Until they ship, no public
page may describe the product as offering workspace export or import; the claim
tests under `apps/web/__tests__` exist to catch exactly that.
