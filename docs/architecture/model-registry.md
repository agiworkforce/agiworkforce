# Model registry

Status: Current
Owner: Provider/platform
Last updated: 2026-12-26

The model registry is the one place that says which AI models AGI knows, who made each one, who
runs it, what it costs, what it can do and whether it may be used. Every app reads it. This page
explains its words, its files and how one model is described in it.

This page describes `main`. Production can serve an older catalog and older ranking rules: compare the commit in
[`release-architecture.md`](release-architecture.md), "Current state", before you say what a customer gets.

It does not cover:

- how a request picks a model and a route: [`provider-routing.md`](provider-routing.md);
- what a person sees when they change the model: [`model-selection.md`](model-selection.md);
- how to add, promote, roll back or retire a model: [`model-lifecycle.md`](../runbooks/model-lifecycle.md);
- how to add a gateway: [`add-a-gateway.md`](../development/add-a-gateway.md);
- what each capability means in the product:
  `knowledge-base/20-features/076-model-capability-registry/README.md`.

This page names no model and gives no price, because both change often. Read them from the files.

## What it is made of

People edit the files in `packages/ai/model-registry/catalog/`. One program,
`packages/ai/model-registry/scripts/compile.mjs`, checks them against each other and against
`packages/ai/model-registry/schema/registry.schema.json`, then writes the generated files. Nobody
edits a generated file.

```mermaid
flowchart LR
  subgraph Inputs["Edited by people: packages/ai/model-registry/catalog"]
    Curation["models.curation.json: models"]
    Families["model-families.json: family slots"]
    Routes["model-routes.json: extra routes"]
    Harnesses["harnesses.json and gateways.json: how to call"]
    Governance["provider-governance.json: data terms"]
    Policies["routing-policies.json: plans and Auto"]
    Retired["retired-models.json: models that left"]
  end
  Synced["models.synced.json and models.openrouter-synced.json: imported rows"]
  Inputs --> Compile["scripts/compile.mjs: checks, then writes"]
  Synced --> Compile
  Compile --> Registry["generated/registry.json and registry.ts"]
  Compile --> ModelsJson["packages/contracts/types/src/models.json"]
  Compile --> Rust["Rust copies in two crates"]
  Registry --> Routing["packages/ai/routing: Auto and admission"]
  ModelsJson --> Lookup["model-catalog.ts: lookups for every app"]
  Routing --> Web["Web server, mobile, Chrome"]
  Lookup --> Web
  Lookup --> Pickers["Pickers and model pages"]
  Rust --> CliDesktop["CLI and the retained Tauri app"]
```

| Command                                           | What it does                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm sync:models`                                | Compiles the inputs and writes every generated file. It calls no provider             |
| `pnpm sync:models:check`                          | Fails when a generated file differs from what the inputs give. CI runs it             |
| `pnpm models:families`                            | Reports each family slot, its active model and any candidate, with the gates it fails |
| `pnpm --filter @agiworkforce/model-registry test` | Runs the package's tests and the drift check                                          |

The compiler prints how many models exist and how many sit at each lifecycle stage. Use that output,
not a number in a document.

## The words, one by one

Most confusion about models comes from using one word for several things. "Which provider is it?" can
mean who trained the model, who runs it, or who bills us. The registry keeps those apart.

A **model** is what a person picks. A **route** is one way to reach that model. A model has at least
one route, and each route has its own operator, price, data terms and limits on use. A route id is
`<provider>/<model key>`.

| Concept            | What it means                                                                                              | Edited in (under `catalog/`)                                                                                                     | Compiled field                                                                                          | What holds it                                                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Model identity     | The key we use, the id the provider uses, the shown name, whether the weights are public                   | `models.curation.json` `models`                                                                                                  | `models.<key>.identity`                                                                                 | `pnpm check:model-id-literals` stops an id being typed anywhere else                                                                          |
| Family             | A line of models that replace each other                                                                   | `model-families.json` `families`                                                                                                 | `identity.family`, `families`                                                                           | `packages/ai/model-registry/tests/model-families.test.mjs`                                                                                    |
| Version            | The generation number inside the family, read from the provider id by `apiModelIdPattern`                  | `model-families.json` `active.generation`                                                                                        | `identity.version`                                                                                      | The compiler refuses a slot whose recorded generation does not match the id                                                                   |
| Family slot        | Which model of a family is live now                                                                        | `model-families.json` `active`                                                                                                   | `families`                                                                                              |
| Routing slot       | Which family Auto uses for one kind of work and plan (`docs/runbooks/model-lifecycle.md`, Let Auto use it) | `routing-policies.json` `auto.slots`                                                                                             | `policies.auto`                                                                                         |
| Developer          | Who trained or released the model                                                                          | `developers.json`                                                                                                                | `identity.developer`, `route.developer`                                                                 | `packages/ai/model-registry/tests/developer-identity.test.mjs`                                                                                |
| Inference provider | Whose API our request goes to, also called the transport                                                   | `harnesses.json` `provider`; `model-routes.json` for extra routes                                                                | `route.provider`, `route.gateway` when it resells others                                                | `pnpm check:model-registry-integrity`                                                                                                         |
| Hosting provider   | Whose machines run the model, also called the operator                                                     | `provider-governance.json` `endpointOperators`; `model-routes.json` `upstreamPin`                                                | `route.operator`, `route.downstream`                                                                    | `packages/ai/model-registry/tests/route-dimensions.test.mjs`                                                                                  |
| Inference engine   | The software that serves the weights                                                                       | Not recorded for a hosted route (see below)                                                                                      | None; the nearest are `harness.protocol`, `harness.apiFamily` and `route.quantization`                  | Nothing                                                                                                                                       |
| Region             | Where the request is processed and where content is stored                                                 | `provider-governance.json` `inferenceLocation`, `storageLocations`, `residencyRegions`; `model-routes.json` `upstreamPin.region` | `route.processingLocations`, `route.storageLocations`, `governance`                                     | `packages/ai/model-registry/tests/residency-admission.test.mjs`                                                                               |
| Price              | What a provider charges us, for the model and for each route                                               | `models.curation.json` `costOverride`; `model-routes.json` `pricing`; `gateways.json` `discount`                                 | `pricing.<key>`, `route.pricing`, `route.discount`                                                      | Compiler checks; `pnpm check:pricing-drift` compares with a public snapshot, by hand only                                                     |
| Capability         | What the model or the route can do                                                                         | `models.curation.json` `capabilitiesOverride`; `harnesses.json` `features`                                                       | `capabilities.<key>`, `capabilityClasses`, `harness.features`                                           | `pnpm check:capability-boundaries`; schema                                                                                                    |
| Limits             | How much text, how many images and how long an answer                                                      | `models.curation.json` `contextOverride`, `maxOutputTokens`, `imageInput`; `harnesses.json` `mediaInput`                         | `limits.<key>`, `harness.mediaInput`                                                                    | `packages/ai/routing/src/__tests__/model-object-limits.test.ts`                                                                               |
| Availability       | Whether it can be used at all today                                                                        | Several files (see Availability)                                                                                                 | `lifecycle.availability`, `lifecycle.stage`, `route.qualification`, `route.commercialStatus`            | `packages/ai/routing/src/__tests__/route-qualification.test.ts`                                                                               |
| Entitlement        | Which plans may use it                                                                                     | `models.curation.json` `tierAllowedModels` and `tierPolicy`; `routing-policies.json` `tierAllowedSlots`                          | `policies.auto`; `canAccessModelForSubscriptionTier` in `packages/contracts/types/src/model-catalog.ts` | `packages/ai/routing/src/__tests__/tier-table-coverage.test.ts`; `packages/contracts/types/src/__tests__/fixtures/plan-tier-conformance.json` |

**Who may change what.** The provider/platform owner edits any catalog input in a pull request. Three
changes need the founder first: which model holds a family slot (D-2026-12-08-06), `commercialStatus`
on a reseller, because it says a commercial agreement exists, and a named exception to the legal
exclusion (D-2026-12-22-02). Data terms in `provider-governance.json` need a source link and the day
it was read.

### The inference engine is not recorded

An inference engine is the program that loads the weights and answers, such as the ones people run on
their own servers. For a hosted route the registry does not know it: no field holds it, and most
hosts do not publish it. What is known is the wire protocol we speak, the adapter package that speaks
it and, when the host publishes it, the number format of the weights (`route.quantization`). Two
routes of one open-weight model can therefore behave differently for a reason the registry cannot
show. The only engines AGI names are the local ones: harnesses in the `local-text` group of
`harnesses.json`, and the on-device runtimes in `LocalRuntimeName`
(`packages/platform/local-llm/src/types.ts`).

## A worked example

Take an open-weight chat model whose developer sells its own API and which other companies also host.
To find a real one, look in `packages/ai/model-registry/catalog/model-routes.json` for a model with an
`additionalRoutes` entry that has an `upstreamPin` with two `endpoints`, and check that its row says
`openWeight: true`. Follow it in this order.

1. **The row.** `models.curation.json` has one entry under `models`. It gives the name people see, the
   id the developer's API expects (`apiModelId`), `openWeight: true` with the `license`, the price on
   the developer's own API (`costOverride`), the capabilities and the limits. It also carries
   `lifecycle.stage` and the source of that stage.
2. **The family.** `model-families.json` has a slot whose `active.modelKey` is this model. Routing
   policy never names the model: it says `family:<provider>/<family>`, so replacing the model changes
   one record.
3. **The developer.** `developers.json` turns the row's provider into the company that trained it. The
   compiler writes it to `identity.developer` and to every route.
4. **The default route.** The compiler builds `<provider>/<model key>` from the row and the matching
   harness. Its operator is the developer itself, `gateway` is null and `isDefault` is true. Managed
   Cloud may still refuse it, for example because of where the company operates. A person using
   their own key is not held to that managed rule.
5. **The gateway route.** `model-routes.json` adds a second route through a gateway. `upstreamPin`
   lists the exact hosts the gateway may use, the region they run in and the page that says so. The
   compiler looks up each host in `endpointOperators` and writes `downstream: pinned` with the
   operators. With two hosts, `operator` is null, because either may answer.
6. **Its terms.** The route has its own `pricing`, `cacheClass`, `commercialStatus` and data
   retention. `provider-governance.json` says whether the gateway trains on inputs and where it stores
   them.
7. **The plan.** `tierAllowedModels` and `tierPolicy.minTier` say which plan may pick it, and
   `tierAllowedSlots` says which plans' Auto may use the slot.
8. **The answer.** A request asks the resolver (`resolveAutoRoute` in
   `packages/ai/routing/src/auto.ts`). It drops every route that is not allowed, ranks the rest, and
   returns one route and a short list of fallbacks. The bill follows the model; our cost follows the
   route.

So the same model has one identity, one developer and one family, and two providers, up to three
operators, two prices and two sets of data terms.

## Families and versions

A family slot holds the model that is live now (`active`), the one before it (`previous`), a fallback
chain, the promotion record and a history. The rules for moving a slot are the `policy` block of
`model-families.json`: which gates must pass, how much price or context may change, and that a preview
model never takes a stable slot.

Two facts about today, both readable in that file:

- Every fallback chain is empty. The chain may hold only models still in the catalog, and older
  versions are retired when a new one takes the slot (D-2026-11-30-12). Do not rely on it for an
  outage: what Auto tries next is in `routing-policies.json` (see Entitlement).
- Most active records carry an `ownerExemption`: a dated decision that lets a model serve without the
  safety screen or the comparison test. An exemption is permission, not evidence that a test passed.

## Capabilities and compatibility

The registry names each capability once, in two classes (`capabilityClasses` in the compiled file):

- **Model capabilities** (`intrinsic`): input and output kinds, streaming, structured output, function
  calling, reasoning and similar.
- **Route capabilities** (`routeDependent`): web search, deep research, code execution, computer use,
  agentic work and prompt caching. The model alone never provides these. A provider feature or an AGI
  harness must implement it, and the harness feature must be marked `implemented`.

`null` means nobody has verified it. Treat it as "not offered". Apps read a shorter list of flags,
built by `COMPAT_CAPABILITY_SOURCES` in `packages/contracts/types/src/model-catalog.ts`.

Where to look for one kind of compatibility:

| Question                     | Model side                              | Route side                                                                                   | Product page (under `knowledge-base/20-features/076-model-capability-registry/`) |
| ---------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Can it call tools?           | `functionCalling`, `toolSchemaSupport`  | `features.parallelToolCalls`; [generated matrix](../generated/provider-capability-matrix.md) | `F076-04-tool-calls-and-multi-step-tool-use.md`                                  |
| Can it answer in a schema?   | `structuredOutput`                      | `responseFormats` on the harness or the route                                                | `F076-05-structured-json-and-schema-answers.md`                                  |
| Can it read images or files? | `imageInput`                            | `mediaInput` on the harness: image count, document types, pages                              | `F076-02-picture-and-document-input.md`                                          |
| Can it hear or speak?        | `audioInput`, `audioOutput`, `realtime` | The harness of the voice route                                                               | `F076-03-voice-input-and-spoken-replies.md`                                      |
| Can it search or run code?   | Never enough alone                      | `features.webSearch`, `features.codeExecution`; generated matrix                             | `F076-04-tool-calls-and-multi-step-tool-use.md`                                  |

The generated matrix lists the wired features, `responseFormats` and `mediaInput` of every harness. A route
can declare its own `responseFormats`. The matrix does not print `requestParameters`; read those in
`harnesses.json`. A capability in the registry says
what the provider documents and what the adapter implements. It does not say that anyone has seen it
work in an app; the evidence records do.

## Limits

`limits.<key>` holds the context window, the largest input and the largest output. When a provider
announces a model without a window, `contextWindowUnpublished` records that with the page and the day,
so nothing guesses a number. The size of a chat is also capped by the plan: `chatContext` in
`packages/contracts/types/src/billing-catalog.ts`, applied by
`packages/contracts/types/src/chat-context-budget.ts`. The smaller of the two wins.

## Prices

Prices are in the files, never in a document. There are three kinds:

- the **model price**, on the developer's own API, which is what a customer's usage is charged from;
- the **route price**, which is what that route costs us;
- **changes**: price bands by input size (`inputTokenPricingTiers`), dated windows (`schedule`) and
  promotional prices with an end date (`promoExpiresAt`).

`packages/ai/routing/src/pricing.ts` (`effectiveModelPricing`) picks the price that applies now. How a
turn becomes a charge is in [`billing-and-pricing.md`](billing-and-pricing.md), and how costs are kept
is in [`cost-accounting.md`](cost-accounting.md). No scheduled job compares our prices with the
providers' pages (`MODEL-PRICING-DRIFT-UNSCHEDULED-01`).

## Availability

"Is this model available?" has five separate answers. A request passes only when all of them say yes.

| Answer                 | Values                                                                                                                                                                                                     | Where                                                                                                   | Who changes it                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Offered                | `live`, `coming_soon`, `preview`, `unavailable`                                                                                                                                                            | `lifecycle.availability`                                                                                | Catalog edit and deploy                                             |
| Known well enough      | From `discovered` to `removed`; Managed Cloud needs `registered` or later                                                                                                                                  | `lifecycle.stage`; order and allowed moves in `packages/ai/model-registry/scripts/lifecycle-stages.mjs` | The probe, promotion and retirement tools                           |
| Allowed by data review | `qualified`, `restricted`, `unreviewed`, `disabled`; Managed Cloud needs `qualified`                                                                                                                       | `route.qualification`, the strictest of the route and every operator it can reach                       | Catalog edit with a source; a lifted hold needs an admin action too |
| Allowed commercially   | `agi_direct`, `customer_byok`, `authorized_marketplace`, `free_commercial`, `experimental_only`, `blocked`; Managed Cloud needs a route marked `agi_direct`, `authorized_marketplace` or `free_commercial` | `route.commercialStatus`                                                                                | Founder decision, then catalog edit                                 |
| Working now            | Healthy, degraded, open or half open; also switched off by an operator                                                                                                                                     | `packages/ai/routing/src/route-health-store.ts`; kill switches                                          | The product, or an operator, without a deploy                       |

A model also leaves by date: once `deprecation_date` has passed, `isModelLive` answers no. In practice
it leaves earlier, two months before (D-2026-12-09-01).

A route with no finding compiles as `qualified` with an empty source
(`POLICY-QUALIFICATION-DEFAULTS-01`). So `qualified` can mean "reviewed and fine" or "nothing recorded
against it". Read `qualification.source` to tell them apart.

`packages/ai/routing/src/model-availability.ts` gives one plain reason for a model on each trust mode:
plan, region, retired, workspace policy, missing key or no route. Use it for any list of models, so
the list cannot offer what the server refuses. The web picker does not use it yet
(`WEB-PICKER-OFFERS-UNSERVABLE-MODELS`).

## Entitlement

The registry says which plans may use a model, in two tables that must agree: `tierAllowedModels` for
models a person picks and `tierAllowedSlots` for what Auto may choose. The plans themselves, and what
else they include, are in `packages/contracts/types/src/billing-catalog.ts`.

`tierFallbackSlots` gives one plan's Auto a last resort: slots that end its list and no other plan's.
Auto reaches them only when nothing before them can serve the turn. The compiler refuses a slot that
the plan does not allow, or that people may only pick by hand (`validateAutoPolicy` and
`validatePickOnlySlots` in `packages/ai/model-registry/scripts/compile.mjs`). Today only Free has one.

Two things sit on top. A person on Free who bought credits can pick models that Free does not include
(D-2026-12-24-06; Implemented on main, switched off until `payPerUseReleased` answers yes). A
workspace can narrow the list for its members but never widen it.

## What can go wrong

| What happens                                 | What you see                         | What to do                                                                          |
| -------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------- |
| An input was edited and not compiled         | `pnpm sync:models:check` fails       | Run `pnpm sync:models` and commit the generated files, including the Rust ones      |
| A generated file was edited by hand          | The same check fails                 | Move the change to the input                                                        |
| An id was typed in app code                  | `pnpm check:model-id-literals` fails | Use a slot or a lookup from `model-catalog.ts`                                      |
| A person can see a model and is refused      | An error that names the reason       | Walk the five availability answers above for each route                             |
| A provider moved the model under the same id | Nothing fails here                   | The weekly probe only shows that it answers; quality needs an evaluation run        |
| TypeScript and Rust answer differently       | A conformance test fails             | Change both resolvers; fixtures are in `packages/ai/routing/src/__tests__/fixtures` |

## What the registry does not hold

- The serving engine of a hosted route.
- Quality scores. `benchmarks` exists in the schema and is empty for every model, so no product text
  may call Auto benchmark-based.
- Models that run inside a phone. They are in `packages/platform/local-llm/src/catalog.ts`.
- Models that a local server or a customer's own gateway reports. Apps discover those at run time.
- Live health, which is in the shared key-value store.
- The model of an engineering task of the product improvement engine. Its runner gives the `claude`
  program a role name, and that program picks the model (`MODEL_ALIASES` in
  `tools/improvement-runner/src/engines/claude.ts`). Implemented on main, switched off.

## Tests

`packages/ai/model-registry/tests/registry-contract.test.mjs` and
`packages/ai/model-registry/tests/schema-validation.test.mjs` check the compiled shape.
`packages/ai/model-registry/tests/plan-floors.test.mjs` and
`packages/ai/routing/src/__tests__/tier-table-coverage.test.ts` check plans.
`packages/ai/routing/src/__tests__/free-auto-fallback.test.ts` checks the last resort of Auto on Free.
`packages/ai/routing/src/__tests__/auto-route-conformance.test.ts` and
`crates/agiworkforce-model-registry/tests/auto_route_conformance.rs` replay the same decisions in both
languages.

## External references

Read 2026-12-26.

- Anthropic, how a model id names a fixed version:
  https://platform.claude.com/docs/en/about-claude/models/model-ids-and-versions
- OpenAI, the words active, deprecated and shutdown:
  https://developers.openai.com/api/docs/deprecations
