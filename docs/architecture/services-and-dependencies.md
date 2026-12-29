# Services and dependencies

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

This page is the map of what runs. It lists every service and application of AGI Workforce, says who
calls whom and how each internal call proves itself, and draws the four data flows a new engineer needs
first.

It does not own these facts, and links to them instead:

- Ports, secrets and every program that listens: `docs/MAC_STUDIO_SETUP.md`, "Every program that
  listens".
- Which outside company receives which data: `docs/compliance/vendor-register.md`.
- How each service is released and rolled back: [`release-architecture.md`](release-architecture.md).
- Where the infrastructure runs and what it needs: [`infrastructure.md`](infrastructure.md).
- Scheduled jobs, queues, workflows and webhooks:
  [`background-work-and-events.md`](background-work-and-events.md).
- Which data may cross between Local, own-key and Managed Cloud:
  [`trust-boundaries.md`](trust-boundaries.md).

Status words here describe the code on `main`. "Implemented on main" does not mean anybody has seen it
work; results of real runs are in `audit/ledger/verification-records.jsonl`.

## The system in one picture

People use one of six clients. Everything that needs an account goes through one web application, which
is also the whole HTTP API. Local and own-key model calls do not go through it.

```mermaid
flowchart LR
  person["People"]
  staff["Staff"]
  dev["Developers and customer systems"]
  clients["Six clients: web, desktop, mobile, CLI, Chrome, VS Code"]
  api["Web application and HTTP API"]
  local["Local model on the person's device"]
  ownkey["Model provider reached with the person's own key"]
  models["Model providers and gateways"]
  vendors["Identity, payments, email, storage, sandboxes, search"]
  apps["Connected apps: GitHub, Google, Slack and others"]

  person --> clients
  staff --> api
  dev -->|"API key, SCIM token"| api
  clients -->|"signed-in requests"| api
  clients -.->|"Local mode"| local
  clients -.->|"own key: CLI, VS Code, Desktop Code"| ownkey
  api --> models
  api --> vendors
  api <-->|"tools out, webhooks in"| apps
  api -->|"signed webhooks"| dev
```

## What runs, and where

The product is one deployable web application plus three small services around it. There is no separate
worker process and no message broker: background work runs inside the web application, and the queue is a
Postgres table. The improvement runner is a tool for our own engineering and not part of the product: it runs
outside the web application, asks it for work, and is switched off.

### Production today

Production runs on Vercel and Neon.

```mermaid
flowchart TB
  client["Clients"] --> edge["Vercel edge"]
  edge --> web["Web application and API (apps/web)"]
  cron["Vercel cron"] -->|"scheduled GET"| web
  web --> pg[("Postgres on Neon")]
  web --> kv[("Key-value store on Upstash")]
  web --> r2[("Object storage on Cloudflare R2")]
  client -->|"files, by signed URL"| r2
  client -->|"artifact frame"| sandbox["Artifact sandbox origin (infrastructure/sandbox)"]
  web -.->|"switched off"| scanner["Upload scanner (services/upload-scanner)"]
  web -.->|"coming soon"| relay["Signaling relay (services/signaling-server)"]
  relay -.-> pg
  relay -.->|"may this pairing continue"| web
```

The production database is recorded as paused until about 2027-01-01
(`docs/work/mac-studio-first-run.md`). While it is paused, signed-in work cannot be served, because
the database is a core dependency.

### The self-hosted stack

The same application is prepared to run on one machine from `infrastructure/self-host/compose.yaml`.
Moving production there is decided (D-2026-12-25-02 in
`docs/decisions/2026-12-25-zero-infrastructure-cost.md`) and prepared. It has not happened.

```mermaid
flowchart TB
  client["Clients"] --> cf["Cloudflare and its tunnel"]
  cf --> gateway["Gateway (Caddy)"]
  gateway --> web["Web application and API"]
  gateway --> relay["Signaling relay, optional"]
  scheduler["Scheduler"] -->|"scheduled GET, inside only"| web
  web --> pg[("Postgres with pgvector")]
  web --> redis[("Redis")]
  web --> scanner["Upload scanner, optional"]
  relay --> pg
  relay -->|"may this pairing continue"| web
  web --> r2[("Object storage on Cloudflare R2")]
  client --> sandbox["Artifact sandbox origin, a separate address"]
```

The gateway is the only way in. It removes every address and location header the visitor wrote, sets them
again from Cloudflare's, and answers 404 for the scheduled routes and the workflow callback, so those are
reachable only on the inner network (`infrastructure/self-host/Caddyfile`).

## Service catalogue

Owner names come from `docs/agent-context/lanes.json`. A dash means no lane covers the path yet.

### Deployable services

| Service               | Path                                                                                              | What it is for                                                                                                    | Runtime                                                               | Owner (lane)                                               |
| --------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------- |
| Web application       | `apps/web`                                                                                        | The website, the web product, the staff console, the status page and the whole HTTP API, plus all background work | Next.js on Node                                                       | Web lead (`web-ui`), with Backend/data (`web-api-billing`) |
| Signaling relay       | `services/signaling-server`                                                                       | Pairs a phone with a computer and forwards their signed messages over WebSocket                                   | Node, one process only                                                | Backend/data owner (`backend-services`)                    |
| Upload scanner        | `services/upload-scanner`                                                                         | Scans uploaded bytes for malware with ClamAV                                                                      | Node with clamd in one container                                      | Backend/data owner (`backend-services`)                    |
| Artifact sandbox      | `infrastructure/sandbox`                                                                          | A static page on another origin that renders model-written artifacts away from the signed-in session              | Static files                                                          | Frontend platform (`chat-artifacts`)                       |
| Gateway and scheduler | `infrastructure/self-host`                                                                        | On our own machine only: the front door, and the timer that Vercel provides today                                 | Caddy, and one Node script                                            | ---                                                        |
| Data stores           | `packages/platform/data-layer`, `packages/platform/key-value`, `packages/platform/object-storage` | Postgres, key-value and object storage behind one adapter each                                                    | Vendor services today; Postgres and Redis containers when self-hosted | Backend/data owner for the data layer; - for the others    |

| Service               | Exposes                                                                      | Calls                                                                                 | Data it holds                                                                                                     | Health check                                                            |
| --------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Web application       | Pages, `/api/**`, `/openapi.json`                                            | All stores, the relay, the scanner, every vendor                                      | None in the process. When self-hosted, workflow state lies on a volume                                            | `/api/version` (process answers), `/api/health` (dependencies too)      |
| Signaling relay       | WebSocket, `/pairings`, `/devices/:deviceId/revoke`, `/metrics` and `/admin` | Postgres; the web application's standing check                                        | Live pairings in memory; table `signaling_sessions`. It keeps no message, but it can read one while forwarding it | `/live`, `/ready`, `/health`                                            |
| Upload scanner        | `POST /scan`, and `/v2/**` when a source host list is set                    | clamd inside the container; object storage by signed URL for large files              | None kept. Files are spooled while they are scanned                                                               | `/health`, `/health/signatures`                                         |
| Artifact sandbox      | One HTML page with isolation headers                                         | Loads a few public script libraries. Its policy blocks every other network connection | None                                                                                                              | None of its own; the release step checks the headers                    |
| Gateway and scheduler | One local port; nothing                                                      | Web application, relay                                                                | Scheduler: the last run time of each job                                                                          | `/.well-known/agi-gateway`; scheduler log                               |
| Data stores           | Reached through the adapters only                                            | ---                                                                                   | Accounts, chats, files, memory, usage and billing state; see [`database.md`](database.md)                         | Database and key-value: `/api/health`. Object storage has no live probe |

| Service               | How it is deployed                                                                                                     | Status on 2026-12-26                                                                                                                                                                                                                                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web application       | By hand from a prebuilt Vercel deployment; `deploy-production.yml` and `deploy-staging.yml` are switched off on GitHub | Deployed: the merge of PR 732 with migrations through 0486. Everything merged after it (pull request 735 and later, with migrations 0487 and later) is on main and not deployed. A production build on Vercel stops while the legal pages describe our own server ([`release-architecture.md`](release-architecture.md), section 12) |
| Signaling relay       | `deploy-signaling-server.yml` (Railway, or Fly by hand), switched off on GitHub                                        | Implemented on main, switched off: Remote Control is Coming soon (`packages/contracts/types/src/remote-control-release.ts`). Whether an instance still runs at a vendor was not checked                                                                                                                                              |
| Upload scanner        | By hand with `services/upload-scanner/fly.toml`; no workflow exists                                                    | Implemented on main, not deployed. Production runs the built-in structural checks only (D-2026-12-01-10, `docs/security/upload-scanning.md`)                                                                                                                                                                                         |
| Artifact sandbox      | A second Vercel project, or Cloudflare when the switch in `docs/runbooks/artifact-sandbox-cloudflare.md` is made       | Deployed. Which host serves it is in [`infrastructure.md`](infrastructure.md#the-environments)                                                                                                                                                                                                                                       |
| Gateway and scheduler | `infrastructure/self-host/live.sh`                                                                                     | Implemented on main, not deployed                                                                                                                                                                                                                                                                                                    |
| Data stores           | Migrations with `pnpm db:migrate`; on our own machine `live.sh migrate`                                                | Neon, Upstash and R2 in production                                                                                                                                                                                                                                                                                                   |

### Applications that are not servers

| Application           | Path                                                                         | Status                                                                                                                                                                                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop (public)      | `apps/desktop/electron`                                                      | Implemented on main, never released. Shows the hosted web application; its device work runs locally ([`desktop.md`](desktop.md))                                                                                                                                                            |
| Desktop (Tauri)       | `apps/desktop/src-tauri`, `apps/desktop/src`                                 | Internal, not a second public product                                                                                                                                                                                                                                                       |
| Desktop (GPUI)        | `apps/desktop/gpui`                                                          | In progress, opt-in (`audit/plan/desktop-gpui-migration.md`)                                                                                                                                                                                                                                |
| Mobile                | `apps/mobile`                                                                | Implemented on main, in neither store                                                                                                                                                                                                                                                       |
| CLI                   | `apps/cli`                                                                   | One version is published on GitHub; the code on main is newer                                                                                                                                                                                                                               |
| Chrome extension      | `apps/extension`                                                             | Implemented on main; offered as available in `apps/web/lib/surface-status.ts`. The live store state was not checked                                                                                                                                                                         |
| VS Code extension     | `apps/extension-vscode`                                                      | Implemented on main; offered as available in the same file. The live Marketplace state was not checked                                                                                                                                                                                      |
| AGI Code program      | Outside this repository                                                      | Opened by Desktop when a person turns it on ([`agi-code.md`](agi-code.md))                                                                                                                                                                                                                  |
| Slack assistant       | `apps/web/lib/slack`, `apps/web/app/api/webhooks/slack`                      | Part of the web application; off until its Slack settings exist                                                                                                                                                                                                                             |
| Staff console, status | `apps/web/app/admin`, `apps/web/app/status`                                  | Part of the web application (`docs/runbooks/admin-surfaces.md`)                                                                                                                                                                                                                             |
| Improvement runner    | `tools/improvement-runner`                                                   | Implemented on main, switched off. Works on engineering tasks in a clone of this repository, on GitHub Actions or on a Mac (its `README.md`). The engine that hands them out is part of the web application, `apps/web/lib/improvement` (`docs/specs/product-improvement-engine/README.md`) |
| Internal tools        | `packages/guardian`, `tools/evals`, `tools/load-test`, `tools/skill-vetting` | Run by engineers and CI only                                                                                                                                                                                                                                                                |

The CLI also opens local programs of its own, for editors and for Desktop. They listen on the person's
machine and are listed in `docs/MAC_STUDIO_SETUP.md`.

## Who calls whom, and how the call proves itself

A call from one of our services to another carries a credential, and the receiver refuses without it. The
workflow callback is the application calling itself; the host keeps that address private instead
(`WEB-WORKFLOW-CALLBACK-PLATFORM-TRUST-01`).

| Caller to receiver                           | What it asks                                                                                                             | How it proves itself                                                                                                                                                                                    | When the receiver is down or refuses                                                                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Client to web application                    | Everything a person does                                                                                                 | Session, device or API key; see [`auth-and-authorization.md`](auth-and-authorization.md)                                                                                                                | The client shows an error; each surface page in `knowledge-base/30-surfaces/` says which                                                                                 |
| Timer to web application                     | `GET /api/cron/<job>`                                                                                                    | `Authorization: Bearer` with `CRON_SECRET`, checked by `verifyCronRequest` in `apps/web/lib/server/cron-auth.ts`                                                                                        | Vercel does not try again. The self-hosted scheduler does, only when it could not reach the application at all ([details](background-work-and-events.md#scheduled-jobs)) |
| Web application to relay                     | Create a pairing, claim it, revoke a device                                                                              | Bearer `SIGNALING_INTERNAL_SECRET`, checked by `internalCallerGuard` in `services/signaling-server/src/index.ts`                                                                                        | Pairing answers 503. A device revocation becomes a background job and is tried again                                                                                     |
| Relay to web application                     | `POST /api/pair/standing`: may these pairings continue                                                                   | The same secret, checked by `isRelayCaller` in `apps/web/lib/device-steps/pairing-standing.ts`                                                                                                          | Pairings run on the last confirmed answer for a bounded time, then close. In production without the address the relay serves none                                        |
| Phone or computer to relay                   | Join a pairing and pass messages                                                                                         | A pairing token that changes at each registration. Each message is signed with a secret the relay never holds, so it can read a message and cannot forge one ([`remote-control.md`](remote-control.md)) | The device reconnects with its latest token                                                                                                                              |
| Web application to scanner                   | Scan these bytes, or scan this stored object                                                                             | Bearer `UPLOAD_SCAN_WEBHOOK_TOKEN`                                                                                                                                                                      | The upload is refused when a scanner is configured or required                                                                                                           |
| Scanner to object storage                    | Read one large file                                                                                                      | A short-lived signed URL, only to a host on its list                                                                                                                                                    | The scan ends incomplete and is tried again. An incomplete scan never counts as safe                                                                                     |
| Client to object storage                     | Send or read one file                                                                                                    | A signed URL that the web application issued after its own checks                                                                                                                                       | The upload fails and no file is registered                                                                                                                               |
| Code sandbox to web application              | A model call from inside a cloud Code session                                                                            | A token made for that one session, checked by `verifyProviderProxyToken` in `apps/web/lib/e2b/provider-proxy-token.ts`                                                                                  | The Code turn fails. The sandbox never holds a provider key                                                                                                              |
| Web application to its own workflow callback | Run the next step of a durable workflow                                                                                  | On Vercel the platform keeps this route private. On our own machine the gateway refuses it from outside                                                                                                 | The step is delivered again, or a clean-up job ends the run                                                                                                              |
| Improvement runner to web application        | `/api/improvement/runner/**`: take a task, report its steps and result, report what became of pull requests and releases | Bearer `IMPROVEMENT_RUNNER_TOKEN`, checked by `assertRunner` in `apps/web/lib/improvement/runner-auth.ts`. Without a token of 32 characters or more nobody is admitted                                  | The runner stops its task when no heartbeat got through for the length of the lease, and asks for work again later                                                       |
| Outside company to web application           | Webhooks from Stripe, GitHub, Slack, Google, Apple and others                                                            | A signature or identity token for each sender ([webhooks received](background-work-and-events.md#webhooks-received))                                                                                    | Depends on the sender's own rules                                                                                                                                        |

Every route that never reaches the account gate is declared, with its reason, in
`packages/contracts/types/src/route-authentication.json`. A machine route that does reach the gate, such as
`/api/pair/standing` and the workspace-key routes, must not be listed. `pnpm check:route-account-gate` enforces both.

## Outside dependencies

`apps/web/lib/config/dependency-readiness.ts` (`PRODUCTION_DEPENDENCIES`) is the registry. Each entry
names the package that owns the adapter (`null` where none does), the settings it needs, its time limit, whether calls are tried
again, whether a circuit breaker guards it, what a person sees while it is down, and how it would be
replaced. Read it there; the table below only groups the entries.

| Importance   | Entries                                                                                                                                      | Meaning                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `core`       | `database`, `key_value`, `identity`, `context_engine`                                                                                        | Without it the product does not serve signed-in work. `context_engine` is our code |
| `degradable` | `billing`, `object_storage`, `artifacts`, `model_providers`, `web_search`, `transactional_email`                                             | One part refuses or narrows; the rest goes on                                      |
| `optional`   | `observability`, `code_execution`, `local_llm`, `push_delivery`, `signaling`, `paired_browser`, `connector_providers`, `marketing_analytics` | The feature is missing and says so                                                 |

Which companies stand behind these names, what data each receives and under what terms is in
`docs/compliance/vendor-register.md`. How one is replaced is in `docs/runbooks/vendor-migration.md`.
New code reaches a vendor through the owning package, never from a page or component; the older direct
uses are CAP-069 in `audit/registers/capability-gaps.csv`.

## Data flows

### A managed chat turn

[`chat-turn-pipeline.md`](chat-turn-pipeline.md) owns the detail, including stopping, failover and
durable runs.

```mermaid
sequenceDiagram
  participant C as Client
  participant W as Web application
  participant K as Key-value store
  participant D as Postgres
  participant P as Model provider
  C->>W: POST chat completions with an Idempotency-Key
  W->>W: Check identity, plan, workspace rules, safety
  W->>K: Rate limits and one turn slot
  W->>D: Store the user's message, place a usage hold
  W->>P: Request on the admitted route
  P-->>W: Tokens
  W-->>C: Server-sent events
  W->>D: Settle the hold, store the answer
  Note over W,D: A hold that no turn settled is released by the recover-reservations job
```

### A file upload to chat

This is the path for a file small enough to go into the message. Larger files take the intake described in
[`overview.md`](overview.md#chat-file-uploads).

```mermaid
sequenceDiagram
  participant C as Client
  participant W as Web application
  participant S as Private object storage
  participant V as Upload scanner
  participant D as Postgres
  C->>W: Ask for an upload address
  W->>W: Check identity, type, size
  W-->>C: Signed URL
  C->>S: Send the bytes
  C->>W: Complete the upload
  W->>S: Read the bytes back
  W->>W: Inspect type, active content, secrets
  opt A scanner is configured
    W->>V: Scan
    V-->>W: Safe or refused
  end
  W->>S: Keep a sealed copy, delete the first one
  W->>D: Register the file under the storage limit
  W-->>C: Attachment
```

A refused file is deleted and never registered. A caller whose browser origin storage would refuse, such as
the Chrome extension, sends the bytes through the web application instead
(`apps/web/lib/server/upload-transport.ts`).

### A local or own-key turn

```mermaid
flowchart LR
  person["Person"] --> client["CLI, VS Code, Desktop Code, or mobile in Local mode"]
  client --> guard["Egress rules on the device"]
  guard -->|"Local"| model["Model on the same device"]
  guard -->|"Own key, labelled with the provider"| provider["The person's own provider"]
  guard -.->|"refused"| cloud["AGI cloud"]
  client -->|"history"| disk["The device's own storage"]
```

The prompt, the files and the answer never reach our servers. Own-key use exists in the CLI and VS Code, and in
Desktop's local coding sessions, which run the CLI; mobile, web and Chrome do not offer it. Moving a
conversation to another boundary is always a visible choice.
The exact rules and the few account requests a device may still make in Local mode are in
[`trust-boundaries.md`](trust-boundaries.md).

### A payment event

```mermaid
sequenceDiagram
  participant S as Stripe
  participant W as Web application
  participant D as Postgres
  S->>W: POST /api/stripe-webhook, signed
  W->>W: Verify the signature, its age, test or live mode
  W->>D: Claim the event id
  alt New event
    W->>D: One transaction: change plan or credits, mark the event done
    W-->>S: 200
  else Already done
    W-->>S: 200, nothing repeated
  else Another delivery is still working on it
    W-->>S: 503 with Retry-After
  else Failed
    W->>D: Record the failure
    W-->>S: 500, so Stripe sends it again
  end
```

The browser returning from checkout never grants anything. When the plan has not started, the welcome page can ask
the server to look again (`apps/web/app/api/billing/resync/route.ts`), and the server applies only what Stripe
itself says was paid. An event that Stripe could not deliver is read back and applied by a daily job
(`apps/web/app/api/cron/replay-stripe-events/route.ts`). Both are on main and not deployed, and neither has run against
Stripe's test mode (`BILLING-STRIPE-EVENT-MISSED-01`). Plan rules are in
[`billing-and-pricing.md`](billing-and-pricing.md), credits in [`credits.md`](credits.md), and lost or late
events in [`background-work-and-events.md`](background-work-and-events.md#webhooks-received).

## Rules for a change

1. Search for the owner before adding a service. Behaviour shared by clients belongs in a package or in the
   web application's API, not in a new process.
2. A new service needs a health route, a credential for each internal caller, a row in the tables above, a
   row in `docs/MAC_STUDIO_SETUP.md` and a place in
   [`release-architecture.md`](release-architecture.md).
3. A new outside dependency needs an entry in `PRODUCTION_DEPENDENCIES` with a time limit and a failure
   behaviour, and a row in the vendor register before customer data reaches it.
4. The relay must stay one process: pairing, connection limits and live peers live in its memory.

## Checks and tests

| What is checked                                                          | Command or test                                                                                  |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Every listener and vendor in the code is in the setup guide              | `pnpm check:service-inventory`                                                                   |
| Every outside call has a deadline                                        | `pnpm check:dependency-deadlines`                                                                |
| Every signed-in route reaches the account gate                           | `pnpm check:route-account-gate`                                                                  |
| Local, own-key and managed paths stay apart                              | `pnpm check:trust-boundaries`, `pnpm check:rust-egress-boundary`                                 |
| Packages and applications import each other only in the allowed ways     | `pnpm check:boundaries`, `pnpm check:dependency-direction`                                       |
| The relay's pairing, limits and standing check                           | `services/signaling-server/__tests__`                                                            |
| The scanner's contract with the web application                          | `services/upload-scanner/__tests__`                                                              |
| The self-hosted stack's settings, scheduler and recovery                 | `self-host.test.mjs`, `scheduler.test.mjs` and `recovery.test.mjs` in `infrastructure/self-host` |
| The improvement runner, its sandbox and its calls to the web application | `pnpm test:improvement-runner`                                                                   |
| The sandbox page's headers are the same on both hosts                    | `infrastructure/sandbox/configure.test.mjs`                                                      |

## Known gaps

- `infrastructure/self-host`, `apps/desktop/electron`, `tools/improvement-runner` and most of `packages/platform`
  have no lane in `docs/agent-context/lanes.json`, so no owner is recorded for them there.
- Object storage, sandboxes, search, email and the relay have no live probe. Each registry entry says why in
  `liveProbeGap`, so an outage there is seen in failed requests, not in `/api/health`.
- `AUDIT-DEPENDENCY-DEADLINE-CALL-OMISSION-01`: the deadline check does not see every form of call.
- The self-hosted stack has been exercised on Linux with test data (`docs/runbooks/self-host.md`, "What was
  proven"), never with real visitors.

## Related documents

- `ARCHITECTURE.md`: the map of the repository.
- [`overview.md`](overview.md): data ownership and sync rules.
- `docs/standards/http-api-surface.md`: the public API and its credentials.
- `docs/runbooks/incident-response.md`: what to do when a service is down.
- `docs/runbooks/self-host.md`: operating the stack on our own machine.

The diagrams follow the context, container and deployment levels of the C4 model
(<https://c4model.com/diagrams>, read 2026-12-26).
