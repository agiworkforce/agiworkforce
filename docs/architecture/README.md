# Architecture documents

How the system is built and why: what runs, who owns which data, how a request, a model call, a payment
and a background job travel, and where the trust boundaries are.

`ARCHITECTURE.md` at the repository root is the compact map; this folder holds the
depth behind it. How a feature works for a person is in `knowledge-base/`, the rules code must follow are in
`docs/standards/`, step-by-step procedures are in `docs/runbooks/`, and the reason for a choice is a record in
`docs/decisions/`. Work still being designed has a folder in `docs/specs/`.

**New here?** Read these five, in this order: [`overview.md`](overview.md),
[`services-and-dependencies.md`](services-and-dependencies.md), [`trust-boundaries.md`](trust-boundaries.md),
[`chat-turn-pipeline.md`](chat-turn-pipeline.md) and [`database.md`](database.md).

## The whole system

| Document                                                         | What it answers                                                                                      |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [`overview.md`](overview.md)                                     | Who owns each kind of data, how devices stay in step, how files and flags work                       |
| [`services-and-dependencies.md`](services-and-dependencies.md)   | What runs, who calls whom, how internal calls prove themselves, with diagrams of the main data flows |
| [`background-work-and-events.md`](background-work-and-events.md) | Scheduled jobs, the queue, durable workflows, events, webhooks, retries and recovery                 |
| [`infrastructure.md`](infrastructure.md)                         | Where the product runs today and on our own machine: hosting, network, environments, limits          |
| [`release-architecture.md`](release-architecture.md)             | What can be released, in which order, from which build, and what to do when a release is wrong       |
| [`trust-boundaries.md`](trust-boundaries.md)                     | Which app may use a local model, a person's own key or our cloud, and what may cross between them    |

## The managed cloud request

| Document                                                 | What it answers                                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [`auth-and-authorization.md`](auth-and-authorization.md) | Who a request acts for, in which workspace, and what it may do                                          |
| [`chat-turn-pipeline.md`](chat-turn-pipeline.md)         | One chat turn, from the request to the streamed answer, the stored messages and the settled usage       |
| [`memory-and-context.md`](memory-and-context.md)         | What a turn knows beyond the message: memory, past chats, project files, search, compaction             |
| [`administration.md`](administration.md)                 | Every administrative control: who may use it, what protects it, and whether it can be undone            |
| [`switchable-services.md`](switchable-services.md)       | Who does each paid job, how the founder changes it in the console, and what stays the same for a person |

## Data

| Document                                         | What it answers                                                                                                                                                                    |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`database.md`](database.md)                     | How Postgres is reached, how customers are kept apart, how the schema changes, and the main tables                                                                                 |
| [`cache-rules.md`](cache-rules.md)               | Every cache: its source, key, lifetime and what clears it                                                                                                                          |
| [`derived-state.md`](derived-state.md)           | Every stored value that is computed from another one, and how it is rebuilt                                                                                                        |
| [`data-and-analytics.md`](data-and-analytics.md) | Product analytics: which events and metrics exist, where they come from and who may see them                                                                                       |
| [`RETENTION_MATRIX.md`](RETENTION_MATRIX.md)     | Every store of user or workspace data, what erases it and how long it may live. Generated from `apps/web/lib/services/deletion-manifest.ts`: change that file, never this document |

## Models and agents

| Document                                                   | What it answers                                                                                     |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [`model-registry.md`](model-registry.md)                   | Which models we know, and how one model is described                                                |
| [`model-selection.md`](model-selection.md)                 | What changes when a person changes the model, in each app                                           |
| [`provider-routing.md`](provider-routing.md)               | How a request gets its provider and route, and what the interface may call it                       |
| [`byok-provider-strategy.md`](byok-provider-strategy.md)   | The kinds of providers a person can use with their own key, and local runtimes                      |
| [`execution-plan-contract.md`](execution-plan-contract.md) | A design in progress for one value that describes how a request runs, and its cost for each success |
| [`agent-runtime.md`](agent-runtime.md)                     | How an agent task runs: engines, states, tool calls, waiting for a person, stopping                 |
| [`extensions.md`](extensions.md)                           | Tool servers, connectors, plugins, skills and hooks: trust, permission and support in each app      |

## Money

| Document                                           | What it answers                                                                              |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`billing-and-pricing.md`](billing-and-pricing.md) | How plans are priced and payment is collected                                                |
| [`credits.md`](credits.md)                         | What a credit is, how it is charged, and in which order allowances are used                  |
| [`cost-accounting.md`](cost-accounting.md)         | How we record what we pay, spread shared cost and check the numbers. Method only, no figures |

## Apps

| Document                                               | What it answers                                                                                                                                       |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`web-frontend/`](web-frontend/README.md)              | Everything a person sees on the website and in the signed-in web app: structure, navigation, look, components, every page, how it is built and tested |
| [`desktop.md`](desktop.md)                             | The public Electron app, its settings, and the retained internal builds                                                                               |
| [`desktop-local-runtime.md`](desktop-local-runtime.md) | How the desktop app reaches the computer: services, permissions, path rules                                                                           |
| [`agi-code.md`](agi-code.md)                           | The four programs behind the name AGI Code, their sessions and their plan rules                                                                       |
| [`remote-control.md`](remote-control.md)               | How a phone steers a coding session on a computer. Coming soon, switched off                                                                          |
| [`render-layer.md`](render-layer.md)                   | Draft specification from August 2026 for showing and editing answers. Its competitor facts are dated; check before use                                |

AGI Mobile, AGI CLI, AGI Extension and AGI Code for VS Code have no page here. Each app's own page, with what it does and does not do, is in
`knowledge-base/30-surfaces/`.

## Dated snapshot

| Document                                             | What it is                                                                                                                                      |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| [`code-knowledge-graph.md`](code-knowledge-graph.md) | A source map from November 2026, with paths and claims as they were then. It never overrides the pages above. For a current graph use `pnpm kg` |

## Rules for this folder

- Two owners settle questions between pages: [`overview.md`](overview.md) for which copy of the data is the real one
  and what an event means, and [`trust-boundaries.md`](trust-boundaries.md) for what may cross between Local, own-key and
  managed cloud.
- A page describes the code on `main` today. State what is switched off, not deployed or not verified.
- Point to the file and symbol that holds a number, a price or a model name. Do not copy it.
- A table that a program can produce belongs in `docs/generated/`. The pages, tokens, icons and components of the
  web app are listed in [`docs/generated/web-frontend/`](../generated/web-frontend/routes.md).
- A new page needs the standard header, a row here and a row in
  `docs/company/documentation-map.md`.
  `docs/standards/documentation.md` has the full rules.
