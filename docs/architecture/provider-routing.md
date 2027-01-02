# Provider routing

Status: Current
Owner: Provider/platform
Last updated: 2026-12-26

This page is the product contract for routing and UI labels. What a model change does on each surface, the plan tiers, the Auto choices and the picker are in [`model-selection.md`](model-selection.md); provider classes for BYOK and local are in [`byok-provider-strategy.md`](byok-provider-strategy.md). What the words model, route, operator and qualification mean, and which file holds each, is in [`model-registry.md`](model-registry.md). What to do when a provider is down is in [`provider-outage.md`](../runbooks/provider-outage.md).

The sections How a route is chosen, Outbound limits, retries and circuit breaking, Regional rules, Changing the route at run time and Seeing what providers are doing were read against the code on 2026-12-26. The rest was last read as a whole on 2026-12-05.

This page describes `main`. Production can serve an older catalog and older ranking rules: compare the commit in
[`release-architecture.md`](release-architecture.md), "Current state", before you say what a customer gets.

## How a route is chosen

One function decides, for Auto and for a model the person named: `resolveAutoRoute` in `packages/ai/routing/src/auto.ts`. It works in two steps. First it drops every route that is not allowed. Then it ranks what is left. Price never brings back a route that a rule dropped.

```mermaid
flowchart TD
  Ask["A request: a named model or Auto, the plan, the workspace rules"] --> Admit{"Is this route allowed?"}
  Admit -->|"no: plan, switched off, region, legal, workspace, terms, retention, training, capability"| Refuse["Dropped, with the reason kept"]
  Admit -->|yes| Rank["Rank the allowed routes"]
  Rank --> Primary["First route, plus up to four fallbacks"]
  Primary --> Call["Provider adapter makes the call"]
  Call -->|"fails before the first token"| Next{"May this turn move?"}
  Next -->|yes| Recheck["Check the next route again, then call it"]
  Next -->|no| Tell["The person gets a clear error"]
  Call -->|answers| Trace["Decision trace, cost and health are recorded"]
```

The routes of one model are ranked in this order (`rankRoutes`):

1. not held open by a breaker;
2. AGI holds a working key for it;
3. the route our staff chose at run time, if any;
4. least observed trouble (failures and slow first tokens);
5. for a closed-weight model, its creator's own route;
6. lowest expected cost for this request;
7. the model's default route, then the route id, so that a tie always resolves the same way.

After that, a chat stays on the route that holds its prompt cache if that route is healthy and costs only a little more, unless our staff chose another route. The Rust resolver in `crates/agiworkforce-model-registry/src/lib.rs` ranks routes for the CLI and the retained Tauri app. The files in `packages/ai/routing/src/__tests__/fixtures` hold the decisions both must give.

A helper call on a chat, such as its title, follow-up questions, memory or a summary, first tries a small model of the provider that the chat's model belongs to. When that provider has none, it takes the usual order (`utilitySlotsBeside` in `apps/web/lib/server/managed-cloud-routing/admission.ts`). On Auto, a summary or a memory update made during a turn follows the model that answers the turn, and a title or a follow-up question takes the usual order.

On Managed Cloud, Auto never chooses a model of a provider with headquarters in China, not as a first choice, not as a fallback and not for a helper call. Such a provider is off until a person turns it on by name, and Auto names nobody. A model the person picks is served as before. A workspace's default model and the model of an agent somebody else shared are not the person's pick: from such a provider they are skipped and the turn stays on Auto. The list is `AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS` in `packages/contracts/compliance/src/provider-jurisdiction.ts`; every managed request carries it (`buildManagedCloudRoutingRequest`), and the phone, Chrome and the shared chat hook pass it when they resolve a route themselves.

Fallbacks are limited to four, and an Auto plan keeps at most two of them on the same model before it offers another model (`MAX_FALLBACK_ROUTES` and `MAX_SAME_MODEL_FALLBACKS_BEFORE_SUBSTITUTION`).

## Provider capability matrix

This matrix records what AGI may claim in Local/BYOK/Managed modes. Provider SDK details can change; surfaces must read capability metadata instead of hardcoding provider assumptions.

Legend: `Yes` means AGI may expose the capability when provider credentials and model metadata allow it. `Partial` means model/endpoint-specific. `Managed only` means the capability must stay behind explicit Managed consent. `No claim` means AGI must not market or imply it without a provider/account contract.

| Route class                            | Responses           | Chat Completions | Reasoning      | Tools   | Native tools | Vision         | Files            | Structured output | Server state | ZDR compatibility                                                                                   |
| -------------------------------------- | ------------------- | ---------------- | -------------- | ------- | ------------ | -------------- | ---------------- | ----------------- | ------------ | --------------------------------------------------------------------------------------------------- |
| OpenAI native                          | Yes                 | Yes              | Partial        | Yes     | Partial      | Partial        | Partial          | Yes               | Partial      | No claim unless the account contract says so; Local/BYOK defaults keep `store: false`.              |
| Anthropic native                       | No                  | Yes              | Partial        | Yes     | Partial      | Partial        | Partial          | Yes               | Partial      | No claim unless the account contract says so; prompt-cache and retention settings must be explicit. |
| Google native                          | No                  | Yes              | Partial        | Yes     | Partial      | Partial        | Partial          | Partial           | Partial      | No claim unless the account contract says so.                                                       |
| xAI native                             | No                  | Yes              | Partial        | Yes     | Partial      | Partial        | Partial          | Partial           | No           | No claim unless the account contract says so.                                                       |
| OpenAI-compatible providers            | No                  | Yes              | Partial        | Partial | No           | Partial        | No               | Partial           | No           | No claim; strip unsupported Responses/native parameters.                                            |
| Vercel AI Gateway or AGI-managed proxy | Depends on upstream | Yes              | Partial        | Partial | Partial      | Partial        | Partial          | Partial           | Managed only | Managed only; never default for Local or strict BYOK.                                               |
| Local Ollama/LMStudio                  | No                  | Yes              | Model-specific | Partial | No           | Model-specific | Local files only | Partial           | Local only   | Local privacy boundary, not provider ZDR.                                                           |

The harness wiring behind these rules is generated into
[`docs/generated/provider-capability-matrix.md`](../generated/provider-capability-matrix.md).
Routing policy, privacy claims and the ZDR position stay here as prose; they
are not derivable from the catalog.

## Enforcement Rules

- Local and BYOK routes must default to no provider-side storage unless a user explicitly enables a provider feature that requires it.
- OpenAI native routes should prefer Responses only when capability metadata says the model and endpoint support it and privacy defaults are proven by tests.
- OpenAI-compatible providers must use Chat Completions-style payloads unless their metadata explicitly says otherwise.
- Native provider tools must be modeled separately from AGI tools so UI copy can say which system executes the action.
- File upload, generated-file, and Code Interpreter-style features must attach `ComputeSession`, `GeneratedFile`, and `ArtifactManifest` metadata before surfacing in Web/Desktop/Mobile.
- OpenAI Code Interpreter container-file citations are adapted in `@agiworkforce/providers-openai` only after caller-supplied file materialization provides URI, byte count, checksum, privacy mode, provider mode, storage scope, owner, and source context.
- Surfaces show capability labels from shared metadata; they do not infer capabilities from model-name substrings.
- Staff kill switches for a model (`model.`), a transport (`provider.`) or one route (`model_route.`), set through `/api/admin/feature-flags/kill-switches`, are routing admission inputs (`AutoRoutingRequest.switchedOff`). Chat admission, every managed failover hop and every `admitManagedCloudRoute` call read them, and a model the user named is refused rather than swapped. A call that is not a chat completion and has one model on one provider (image generation, every image job attempt, video generation, speech, transcription, live voice, the embeddings API and retrieval embeddings, the output classifier) is admitted with the `fixed_model` kind, which judges exactly that registry route under the same per-account rules and switches; route handlers do it through `buildManagedRouteGateResponse`. The image and video request classifier is a `utility` call that asks for image input when an edit carries an image. The response-budget evaluator is outside the route registry and skips while its transport or operator is switched off. The read fails closed (`readInferenceKillSwitches`): an instance that has never read the flag store refuses the call, one that has read it before treats every subject a held switch names as closed while the store is unreadable, and an unreadable stored row closes only what it names. A failover hop re-judges the turn's read plus every switch closed for everyone in the definitions the instance holds, which are at most the definition cache lifetime old (`FEATURE_FLAG_DEFINITION_CACHE_TTL_MS`, 30 seconds by default); per-subject overrides changed during a turn take effect on the next one.
- Managed failover never leaves the plan the resolver admitted, and admits each hop again when it is chosen: `explainManagedHopAdmission` judges the hop's registry route by the routing owner's own rules (`explainRouteAdmission`) against the turn's policy snapshot (`processed.routingPolicy`), so a transport block beats a model allow, and ZDR, the legal exclusion, a region pin and the cost guard hold on every hop. A turn with no snapshot does not rotate. A route the person pinned (`processed.pinnedRouteId`) is never left. An exhausted provider account (`billing_exhausted`) moves an unpinned turn to another route of the same model, a named pick included, and Auto once to another model. The OpenRouter route-retry, which dispatched outside the plan, was removed: a model with one admitted managed route has no failover until a second route is qualified in the catalog.

- An address an operator sets for a provider (a `*_BASE_URL` variable) must be on the list of managed
  provider hosts and may not point into a private network. One exception: a site that itself runs on this
  machine, by its `NEXT_PUBLIC_APP_URL`, and is not a production deployment may use a model on this
  machine (`validateProviderBaseUrl` in `apps/web/lib/egress-policy.ts`). That is how the written tests in
  `docs/qa/` reach the test model. Qwen and Z.ai (`zhipu`) are held to one region: any other remote host set for them is
  ignored, although the shared list has it (`allowedManagedHosts` in
  `apps/web/lib/services/provider-adapter-service.ts`). Two gaps are open: `WEB-PROVIDER-ADDRESS-GATEWAYS-UNCHECKED-01` and
  `WEB-PROVIDER-ADDRESS-SDK-READS-REFUSED-01`.

## Model identity and serving routes

The catalogs under `packages/ai/model-registry/catalog/` are authoritative for
what follows; this section is the prose contract over them, and
[`execution-plan-contract.md`](execution-plan-contract.md) holds the staged
rollout.

Every compiled route carries its dimensions separately: `developer` (who built
the model), `operator` (who runs inference: the transport, or the single pinned
downstream operator of a gateway route), `gateway` (null when direct),
`downstream` (`pinned` with the operators a gateway route is held to, or
`unconstrained`), `processingLocations` and `storageLocations` (null when
unpublished). A transport is a gateway when `provider-governance.json` gives it
`kind: gateway`; `endpointOperators` there maps a pinned endpoint slug to its
operator id. Each route also carries `qualification` (`qualified`, `restricted`,
`unreviewed` or `disabled`, with reason codes, review day and source), the
strictest of its own record and every operator it can reach; managed admission
requires `qualified` in TypeScript, Rust and `validateRouteSelection`, and BYOK
is never held by it. `commercialStatus` means commercial terms only. The
endpoints model vendors run from a country of concern are refused by their
recorded `operatorJurisdiction` (the legal exclusion) or a qualification hold
(`qwen`, `legal_pending`), not by a list in the web app. A `legalOnly` entry in
`residencyAdmission.exemptRoutes` lets one named route past both and past nothing else
(D-2026-12-22-02). A closed-weight model ranks its creator's own route before price;
an open-weight one is served through OpenRouter (D-2026-12-22-01).

An organisation restricts routes on those same dimensions, never on one
"provider" or "region" rule. The `inference` block of the workspace controls
(`packages/contracts/types/src/enterprise/workspace-controls.ts`) holds allow and
block lists for developers, operators and gateways and allow-lists for
processing and storage locations, at the workspace and at each role, group,
project, device and person override; allow-lists intersect and block lists
union, so a lower layer only tightens, and an empty allow-list allows nothing
(`allowedGateways: []` is direct connections only). `readRouteAccessPolicy`
merges it with the workspace model policy into one admission input, and
`evaluateRouteAccess` (`packages/ai/routing/src/model-policy.ts`, mirrored by
`evaluate_route_access` in the registry crate and pinned by
`route-access-conformance.json`) is the only evaluator: a model block wins; then
operator (own or any pinned downstream), gateway, unknown-operator and location
rules, which no model allow overrides; then developer rules, which an explicit
model allow excepts; then the allow-lists. An unknown operator or unpublished
location is refused under any rule on it. A pick a restriction forbids is
refused with the blocking dimension (`routeAccessRefusalFor`), never
substituted. Members' clients are never sent the block; it is enforced on the
server for managed traffic (the CLI and desktop have no policy source yet,
`POLICY-CLIENT-ROUTE-POLICY-01`).

What the catalog holds closed survives a rollback: every unqualified or blocked
route is promoted into `mandatory_inference_restrictions` the first time an
instance runs that catalog, the kill-switch read unions the active rows (routes,
models, developers, operators, gateways) with the flag switches, and a row is
lifted only by an audited platform-admin action under a new, monotonic revision
(`/api/admin/feature-flags/mandatory-restrictions`).

A canonical model (`models.curation.json`) has one developer, resolved from
`catalog/developers.json`, and one or more serving routes compiled from
`model-routes.json`, `harnesses.json` and `gateways.json`. The developer answers
who trained the model; the route answers where a request executes, at what
price sheet, under which commercial status, data retention and cache class. A
host that serves other developers' models (Groq, OpenRouter, Cheaper Inference,
DeepInfra, Together, Novita, NVIDIA NIM) is never a developer, and Alibaba
Model Studio is the provider that serves Qwen alongside third-party models.

Routing order is fixed: workspace policy, commercial status, trust mode,
harness reachability, lifecycle stage, zero data retention and required
capabilities admit a route; only then do health, credentials and expected cost
rank the survivors. The contract (D-2026-11-30-03) is that an explicit selection
rotates only through routes of the same model and is refused, with the reason,
when none is left, while Auto may change both model and route. The code does not
meet it everywhere yet: mobile and Chrome replace a pick that lacks a capability,
and the server replaces a named promoted model once the promotion does not cover
the turn ([`model-selection.md`](model-selection.md) gaps 3 and 4). Free's Auto
stays on the everyday class, and a Qwen slot listed in `pickOnlySlots` serves only
a person who picked it (D-2026-12-01-04; `routing-policies.json`). Managed traffic
admits models at lifecycle stage `registered` or later; a discovered upstream
model stays internal.

A few models think before they answer unless they are told not to. Their catalog row says so in
`reasoning.chatThinkingDefault`, and the thinking switch starts on for them (D-2026-12-23-01).

Prices, discounts, quotas and expiries are route metadata: a gateway discount
policy prices its routes at list minus the guaranteed minimum, a promotional
allocation is a quota pool with an expiry in `apps/web/config/free-pools.json`,
and an exhausted allocation is a routing event (`quota_exhausted`), never a
credential failure. The operator Routes tab renders all of it; the chat picker
shows each model with its guidance, capability icons, price band and plan lock.

Billing follows the model, cost follows the route. A managed settlement debits
the model's official price, the sheet on its own developer's route
(`LLMCostCalculator.calculateListCost`), and records the served route's price
as provider cost on the same ledger event, so a cheaper host is the company's
saving, never a change in what the user pays. Plan usage is shown as a share of the plan with
its reset time, never in credits; credits are shown only for credits a user bought or was given
(D-2026-12-01-09, `packages/contracts/types/src/credits.ts`). A usage row is labelled by the
model, not the route. On OpenRouter
a managed request sorts providers by price and carries the registry route's
price as `max_price`; a zero-retention workspace also sets `zdr`, and a route
whose retention is conditional is refused for that workspace unless its harness
honours the requirement per request.

## Prompt caching by route

Providers cache prompts in different ways, so caching is decided per route, not
once for every provider (D-2026-11-30-18 and -19 in
`docs/decisions/2026-11-30-recorded-founder-instructions.md`).

**Shared contract.** `packages/contracts/types/src/prompt-cache-plan.ts` builds
one plan per request: a tenant-scoped cache key, the privacy class, the
zero-retention gate, a `single_use` flag for requests nothing repeats (titles,
summaries), which get no breakpoint, and the four-breakpoint ceiling. It holds
each dialect's two lifetimes (Anthropic 5 minutes and 1 hour, OpenAI 30 minutes
and 12 hours). `chooseCacheLifetime` picks per layer: the layer every user is
sent (tools, shared system text) gets the long lifetime only when traffic is too
thin to keep a short entry warm, and one user's stable prefix gets it when that
user came back to the same model often enough for `longCacheLifetimePays`. A zero-retention,
Temporary Chat or single-use request never gets the long lifetime.

**Registry.** Every route in `model-routes.json` carries a `cacheClass`:
`provider_implicit_prompt_cache`, `provider_explicit_prompt_cache`,
`gateway_prompt_cache` or `no_provider_cache`. A model's catalog row carries
`promptCacheMinimumTokens`, `explicitPromptCache`, `zeroRetentionPromptCache`,
cache read and write prices (the 1-hour and 12-hour writes priced separately)
and `cachePolicy.effortUpdates` where the provider changes effort by message.
`routeCachesOnlyWhenMarked` tells an adapter whether a route needs markers.
Auto's route affinity keeps a chat on the route that holds its cache, paying a
bounded premium for it only when the route's class keeps a cache
(`packages/ai/routing/src/auto.ts`).

**Per provider.**

| Route                                            | How the provider caches                                                                                                                                                                                                                                                                                               | What AGI sends                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anthropic, direct and Anthropic-compatible hosts | Opt-in breakpoints; prefix order tools, system, messages; reads look back 20 blocks; hour-long entries must precede five-minute ones                                                                                                                                                                                  | A marker at the end of the system text every user is sent, which covers the tools too (on the last tool when there is no such point), read by every conversation in the workspace; one on the end of the user's stable instructions; a five-minute conversation breakpoint on the last block the person wrote, ahead of the turn context; an anchor on an earlier person turn so long tool loops stay readable; the hour-long lifetime only on hosts that document it. A request the provider refuses for its markers is sent again without them. `packages/ai/provider-protocol/src/anthropic-payload-policy.ts`, `packages/ai/providers/anthropic/src/index.ts` |
| Anthropic per-message effort                     | An effort change sent as a system message inside `messages` keeps the cached prefix; a top-level change does not                                                                                                                                                                                                      | Sent only when the model's `cachePolicy.effortUpdates` is set and the client resends each reply's applied effort (`replays_reply_effort`: web, the hosted desktop and mobile; not Chrome or VS Code, `CLIENTS-REPLY-EFFORT-NOT-REPLAYED-01`)                                                                                                                                                                                                                                                                                                                                                                                                                      |
| OpenAI Responses                                 | Automatic prefix caching, a cache key, explicit breakpoints, 30-minute and 12-hour lifetimes; on the newer models, top-level `instructions` are billed uncached                                                                                                                                                       | The tenant-scoped `prompt_cache_key` and breakpoints; the system text as a developer message at the start of the input; the turn context (time, the turn's guidance) as a developer message after the user message, so the cached prefix holds only what the next turn repeats; an effort change as a configuration update item when the catalog allows it. `packages/ai/providers/openai/src/translate-responses.ts`                                                                                                                                                                                                                                             |
| Google direct                                    | Automatic only, matched from the first token in the order thinking settings, tools, system instruction, conversation. The current generation lets separate chats share a prefix; on earlier generations it is best effort and gives no guarantee, and only they offer a stored cache, which bills storage by the hour | Nothing to mark. The request keeps that order and repeats an earlier step byte for byte (`packages/ai/providers/google/src/__tests__/prompt-cache-prefix.test.ts`). Text that holds for one turn, such as recalled memory, still sits in the system instruction ahead of the history (`GOOGLE-TURN-TEXT-BEFORE-HISTORY-01`)                                                                                                                                                                                                                                                                                                                                       |
| DeepSeek, Moonshot, Zhipu, Groq                  | Automatic                                                                                                                                                                                                                                                                                                             | Nothing extra; DeepSeek skips OpenAI's cache key                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| xAI                                              | Automatic; a cache key improves hits                                                                                                                                                                                                                                                                                  | The tenant-scoped `prompt_cache_key`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| OpenRouter                                       | Passes `cache_control` to the upstream unchanged                                                                                                                                                                                                                                                                      | Markers for routes whose class needs them, with the conversation entry on the last person text; the hour-long lifetime only for Anthropic upstreams. `packages/ai/providers/openrouter/src/cache-control.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Vercel AI Gateway                                | Caches marker-only upstreams only when asked                                                                                                                                                                                                                                                                          | `caching: 'auto'` for routes whose class needs markers, unless the plan refuses caching or the request is single-use. `packages/ai/providers/vercel-gateway/src/provider-options.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

**Connected tools on Claude.** Tools render ahead of everything Anthropic caches, so a connector
schema picked for one question, or loaded halfway through a turn, would rewrite the whole prefix.
Where a model's `cachePolicy.deferredTools` is set, the tool loop keeps the list the same for every
chat, step and resume: the tools everyone is sent, then the account's own directory of connected
tools, then every connector schema declared with `defer_loading`, which Anthropic leaves out of the
prompt. The shared marker then sits on the last tool everyone is sent, since no other account reads
past the directory. A schema is loaded where a tool result names it: after the question for the
tools its words plainly need, and after a directory call for the rest. A question that names no
connected tool loads none. Such a turn starts on the gated page fetch, because the provider-run one
has to leave at the first outside result. Any other provider, and a failover to one, is sent the
loaded schemas as ordinary tools (`apps/web/app/api/llm/v1/chat/completions/lib/deferred-tools.ts`).

**Hosts for open-weight models.** OpenRouter is the first route for them (founder, 2026-12-22). Each
route names its approved hosts cheapest first, with the gateway's fallbacks off. OpenRouter's own
cheapest-host sort (`:floor`) is not used: it draws from every host, including ones the legal
exclusion and the subprocessor page rule out, and it spreads a chat over hosts that do not share a
prompt cache. `pnpm --filter @agiworkforce/model-registry check:gateway-hosts` compares the order with
today's public prices, at no cost, and lists cheaper hosts that would need approval first.

**Turn context after tool results.** A client that runs its own tools (the CLI, VS Code, Chrome)
sends each step as a new request ending in tool results, so the turn context has no message of the
person's to join. In the user role it can read as an empty message from them; that is the suspected
cause of a reply that says so, not one a before and after run has shown. On Anthropic's own API it
is a `system` message after the results, for models with `cachePolicy.effortUpdates` (Anthropic,
"Mid-conversation system messages", read 2026-12-26); on OpenAI Responses a `developer` message;
elsewhere, the gateways that serve Claude included, a user message that says to carry on from the
results. The conversation breakpoint stays on the last result. Only a block the server marked
(`TextBlock.turnContext`) takes those roles, never text that looks like one. `packages/ai/provider-protocol/src/turn-context.ts`

**What holds on every provider** (their caching pages, read 2026-11-29 and 2026-11-30). Caches
match by prefix, so anything that changes per request (time, request ids, per-turn guidance) sits
after the last stable block. Tool definitions are part of the prefix: changing their set, order or
bytes ends the hit, and on Anthropic so does a `tool_choice` change. Editing an earlier turn in
place, as compaction does, invalidates everything after it unless a breakpoint sits before the
rewritten part. An entry exists only once the first response has started (Anthropic, Alibaba,
Bedrock), so the first request of a fan-out goes alone. Usage fields differ in shape: OpenAI's
`input_tokens` includes cached reads and writes, Anthropic's excludes both. A cache key must carry
no secret or personal data, and a longer lifetime keeps the prompt longer, so it is a retention
choice as much as a price one.

**Billing.** Usage parsers keep cache reads and writes apart, and writes by
lifetime: Anthropic's 5-minute and 1-hour split, OpenAI's 12-hour writes, the
cached-token fields of Google, Moonshot, Groq and the Vercel gateway. Each is
priced at the model's catalog rate for that kind of token.

**Purchase fees and sales tax.** A gateway that sells prepaid credits can keep a share of each purchase,
and AGI pays sales tax on what it buys, that fee included; no usage report names either. In
`provider-governance.json`, `creditPurchaseFee` holds a gateway's share and `buyerSalesTax` the one tax
rate with the providers that charge it (it follows AGI's billing address), and `recordProviderCostEvent` adds them to AGI's cost of every event on that provider, with
the fee and the tax each kept apart in the row's metadata. Customer charges, the provider's own reported cost, workspace spending limits, free
promotion credits and the daily charge-against-cost check never include them; the economics report and
the per-plan daily breaker, which measure what AGI pays, do. Routing does not rank by them.

Known gaps: the Rust Anthropic body sends every breakpoint at the 5-minute
default (`RUST-ANTHROPIC-CACHE-TTL-PARITY-01`), and no single test checks every
route's request against its cache class
(`MODELS-ROUTE-CACHE-CLASS-REQUEST-TEST-01`).

## Cost-aware Auto (task-family stage)

Auto resolves a family floor before it resolves a price. `classifyTaskFamily`
labels the request from structural signals only, the family's `qualityFloor` in
`routing-policies.json` partitions the already-admitted slot set into the
candidates that meet the floor and the rest, and only the first group is
reordered. Ordering is by the expected cost of the route each slot's model
would actually dispatch on, so a model whose only routes lack an available
credential carries no price and sinks behind every priced candidate instead of
leading on a price nothing can charge. The authored order breaks ties and
orders anything the floor cannot classify, and the result is always a
permutation of the admitted set, never a narrowing of it.

Difficulty still lifts the floor. Reasoning, coding, agentic, computer-use and
long-context families keep their `balanced` or `premium` minimum band; simple
chat and web-grounded answers may sit on `economy`. A family that authors no
band inherits the band of its own first authored slot. Continuity survives the
stage while the conversation's current model still meets the floor and costs no
more than `CONTINUITY_COST_RATIO_LIMIT` times the cheapest floor-meeting
candidate; past that the cheaper leader takes the turn. A model the user named
explicitly is untouched by all of this.

`AGI_ROUTING_TASK_FAMILY_STAGE` is a kill switch, not a launch switch. Unset
runs the stage; `0`, `false` or `off` restores the authored order everywhere in
one edit. Each resolution carries the decision inputs on
`taskFamilyDecision`: the family, the floor band, every candidate with its
route and expected microUSD, and the slot and route that were taken.

## Jev-assisted response budget for Auto

The [Jev Auto routing specification](../specs/jev-auto-routing/spec.md) owns an
implemented response-budget assessment for eligible Managed web Auto turns,
behind the `routing.response_assessment` (shadow) and
`routing.response_assessment_apply` feature flags, both off by default. It uses
the Gateway evaluation transport to infer response shape, then deterministic
policy sets the generation ceiling. It never changes a named model request.
Jev-driven model selection remains a proposal in the
[architecture](../specs/jev-auto-routing/plan.md).

## Outbound limits, retries and circuit breaking

This is what stops one bad provider from failing every chat, and what stops us from hammering a provider that is already in trouble. It applies to Managed Cloud chat turns on the web server. A local model never moves by itself. In the CLI an own-key session on Auto, or one given a fallback chain, can move to another model the person's keys reach (`apps/cli/src/agent/chat.rs`). It never moves to our Cloud by itself (`TRUST_MODE_CONTRACTS` in `packages/contracts/types/src/trust-mode-contract.ts`).

**Our own ceiling per route.** `rateLimits` in `packages/ai/model-registry/catalog/routing-policies.json` sets requests and tokens a minute for each provider and model pair. It is our choice, not a provider's published limit, and today it holds one default for every route. The first route of a turn is always sent and counted. A fallback that is over its ceiling is skipped. The count is shared by all servers through the key-value store (`packages/ai/routing/src/rate-limits.ts`).

**Waiting for the first token.** Each call has a deadline for its first token and the turn has a budget for all calls together, longer for a model that thinks (`apps/web/lib/deadline-policy.ts`). When our own deadline ends a call, the turn ends too. It is not sent elsewhere, because the longest and dearest turns would then be paid twice.

**Trying the same route again.** Only before the first token, and only for an error marked retryable. An overloaded provider gets a few tries, anything else one more (`MAX_OVERLOAD_RETRIES`, `MAX_SAME_ROUTE_RETRY_ATTEMPTS`). The wait doubles each time with some randomness. When the provider names a wait (`Retry-After`), that wait is used, and a wait past the ceiling means no retry. A rejected key or a prompt that is too long is never retried.

**Moving to another route.** `apps/web/app/api/llm/v1/chat/completions/lib/managed-failover.ts` decides.

| What the provider answered                                          | A model the person named              | Auto                                   |
| ------------------------------------------------------------------- | ------------------------------------- | -------------------------------------- |
| Connection failed, server error, overloaded, timed out, no capacity | Another route of the same model       | Another route, then another model      |
| Rate limited, or this route's quota is spent                        | Another route of the same model       | Another route, then another model      |
| Our key was rejected                                                | Another provider; this one is skipped | The same                               |
| Our account there has no money                                      | Another route of the same model       | The same, or one move to another model |
| The model refused for safety                                        | Never moves                           | Never moves                            |
| The request itself was refused (400)                                | Moves only when a gateway refused it  | May move, on the first call only       |

Free is the exception. A Free turn on a picked model gets no second route unless the Free lane is on (`AGI_FREE_LANE_MODE`, off by default) or bought credits pay; only the retries on the same route apply. A Free turn left to Auto tries the other route of the Free default model, then the plan's second family (`freeAutoFallbacks`). It moves only when what is left of its Free hold covers the call (`withinFreeHold` in `managed-failover.ts`). Both are decided by `failoverRoutes` in `apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts`; gap 1 in [`model-selection.md`](model-selection.md) lists the turns that stay where they are.

A turn never moves after text has reached the person, or after a provider has started a tool call that needs an answer. A route the person pinned is never left. Every move is checked again against the workspace rules and the switches that hold at that moment. The turn has one reservation, and it is charged for the model that answered.

**Breakers.** A breaker remembers failures across requests, so the next person does not rediscover them. The error decides which breaker counts it (`resilienceScopeForCategory` in `packages/ai/routing/src/breaker-profiles.ts`):

| Scope    | Counts                                   | Effect while open                               |
| -------- | ---------------------------------------- | ----------------------------------------------- |
| Provider | Server errors, overload, timeouts        | Every route on that provider moves to the end   |
| Key      | Rate limits, rejected key, empty account | Every route that uses that key moves to the end |
| Model    | Unknown model, prompt too long           | That model on that provider moves to the end    |

A breaker goes from closed to degraded, then to open, then to half open, when one real request tests the route. The numbers for an API key, a signed-in session and a local server are in `DEFAULT_BREAKER_PROFILES`, and the environment names that change them are listed in `packages/ai/routing/README.md`. Two answers are not tested by half open, because only a person can change them: an account with no money, and a route the provider excludes under our own data settings. If every candidate is held open, the first one is still tried, so a breaker never leaves a person with no attempt. State lives in the shared key-value store and ages out on its own; nobody can force a breaker closed from the console.

**What this does not give you.** A model with one allowed managed route has nowhere to go (`ROUTING-SINGLE-MANAGED-ROUTE-NO-FAILOVER-01`), Free's Auto has one second family to go to (`tierFallbackSlots` in `routing-policies.json`), which a client that sends the Free model by its id does not get, and all OpenRouter routes share one prepaid account, so they stop together when it is empty.

## Regional rules

Five rules can refuse a managed route because of place. They look at who runs the model and where, never at who trained it. A person's own US-only setting is separate: on the plans in `providerPolicies.usOnly` it refuses every model of the providers listed there, wherever it runs.

| Rule                | When it applies                                                      | What it refuses                                                                               |
| ------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Home region         | Every managed request                                                | A provider that publishes a list of regions without ours in it                                |
| Legal exclusion     | Every managed request                                                | A route run by a company from, or processed in, a country on the list in `residencyAdmission` |
| Unpinned gateway    | Every managed request                                                | A gateway route that does not name its hosts, because the gateway could then pick any company |
| Named region        | A workspace whose region differs from the region we run in           | A route not documented to run in that region, or that publishes nothing                       |
| Workspace locations | A workspace whose rules list allowed processing or storage locations | A route outside the list, or one that publishes no location                                   |

The rules are in `packages/ai/routing/src/route-ranking.ts` and `evaluateRouteAccess`; the lists are in `routing-policies.json` and `provider-governance.json`. The founder can let one named route past the legal exclusion (`exemptRoutes`). Two closed chat models use this today (D-2026-12-22-02). Two video routes are listed without `legalOnly`, so the unpinned-gateway rule skips them too. A workspace can still block any of them. This list is the owner's working rule, not a legal opinion.

A workspace pinned to the region we already run in gets no extra processing check (`POLICY-REGION-SETTINGS-MIGRATION-01`), so do not tell a customer that such a pin alone restricts where inference runs.

## Changing the route at run time

A staff operator can choose which provider serves one model, for everyone, without a deploy (D-2026-12-08-09). Implemented on main; no recorded result says it has been used in production. It never changes the model, never adds a route the catalog does not allow, and never touches a person's own key or a local model.

- **Where.** `/admin`, section `models`, Routing control (`apps/web/features/admin/components/RoutingControlPanel.tsx`), served by `apps/web/app/api/admin/routing/route.ts`. It lists only models with at least two allowed managed routes.
- **Who.** Engineering can propose. Only the CEO role can apply or undo, after confirming their identity again and typing the model and provider.
- **Steps.** `off`, then `cohort` (staff and named accounts), then a percentage of people, then `all`. Going wider than the cohort needs enough recent requests on the new route and results close to the current one. The allowed gaps are settings, not code. If health cannot be read, the step is refused.
- **Storage.** A feature flag named `routing.route.<model>` in `feature_flag_definitions`. The flag names the provider; anything that is not a compiled route of that model is ignored and the normal ranking stands.
- **Speed.** Servers pick it up when their flag cache expires, half a minute by default.
- **Undo.** `off` returns to the normal ranking. Roll back restores the step before the last change, and refuses when something else changed in between.
- **Proof.** The preview on the same page shows the decision your own next request would get, without calling a provider. Every change writes an audit record.

Changing the **model** in a family is not possible at run time. It is a catalog change and a deploy ([`model-lifecycle.md`](../runbooks/model-lifecycle.md)).

To stop something instead of moving it, use the kill switches for a model, a provider or one route, on the same page. A mandatory restriction is the stronger form: it survives a rollback to an older version.

## Seeing what providers are doing

| Question                                   | Where to look                                                                                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Is a provider or key failing now?          | `/admin`, section `models`, Routing health: breaker state, failure rates, first-token time and empty accounts per provider, then per route. Read only                           |
| Why did this turn use that route?          | One row in `routing_decision_traces`: what was asked, the candidates, the reasons, the route, the outcome, the time and the cost                                                |
| Are answers failing or slow overall?       | The chat and first-token objectives in `apps/web/lib/server/slo/catalogue.ts`, split by region, provider and model; `/api/cron/evaluate-slo-burn` pages when they burn too fast |
| Is a new model worse than the current one? | `/api/cron/evaluate-model-rollout` compares canary and shadow groups. No slot has either today                                                                                  |
| What does each route cost us?              | `provider_cost_events`, and `/admin`, section `money`                                                                                                                           |
| Which call failed, inside one request?     | The span around each provider call (`withProviderSpan` in `packages/ai/provider-runtime/src/tracing.ts`), where the host has tracing installed                                  |

An account of ours that is empty, or that refuses our key, sends one warning a day, by mail and to the pager where one is set, until it works again (`apps/web/lib/server/incident/provider-account.ts`). An empty one also writes the error log line `managed_account_unfunded` and shows on the health page. The warning is on `main` and not deployed.

What you will not be told: two trace gaps are open. After a move, the trace keeps the first route with the answer of the second (`ROUTING-TRACE-SERVED-ROUTE-01`), and a turn the person stopped never closes its trace (`ROUTING-TRACE-STOPPED-TURN-OPEN-01`). The provider's own error type is not logged (`MODELS-PROVIDER-ERROR-TYPE-NOT-CARRIED-01`).

## Rollout: observed health, region, canary, shadow and the decision trace

Every rollout stage is on by default and withdrawn by a kill switch, because a
stage whose inputs are absent is already a no-op: a route nothing has been
observed about carries no penalty, a slot that declares no canary serves its
promoted model, and a slot that declares no shadow mirrors nothing.
`AGI_ROUTING_OBSERVED_HEALTH`, `AGI_ROUTING_CANARY` and `AGI_ROUTING_SHADOW` are
the operator switches, and the `routing.observed_health`, `routing.canary` and
`routing.shadow` feature flags are the same switches without a deploy.

Observed health now reaches the serving path with the capability the request
actually carries. `capabilitiesInUse` is derived from the turn, tools or a
structured response format, the capability-health store is read for the routes
the first pass named, and only a recorded loss triggers a second resolution, so
a turn with no tools and a fleet with no recorded loss costs nothing.

Region is an admission input, not a ranking one. `region` is the residency
region this deployment processes in, read from the catalog's own governance
record for managed cloud, and a route whose transport publishes a region list
without it is refused. A transport that publishes nothing is admitted: an
unpublished region is an evidence gap rather than a known violation, and an
account that pins a region is strict about that gap (`residencyRegion`). A
model has no region of its own: a route is judged by its own transport, so an
independently hosted model never inherits its developer's direct-API location.

Canary membership is the request-id hash against the slot's `trafficFraction`
unless a `routing.canary.<slot>` flag exists, in which case that flag's
targeting and percentage ramp decide the cohort. The shadow half runs after the
served answer: the mirrored request is metered as platform cost, recorded under
the shadow scope, capped per slot per day, and its answer is discarded.

Every decision is persisted as a structured trace in `routing_decision_traces`
(0212), completed with the turn's outcome, latency and cost, and deleted on a
bounded window. The hourly `/api/cron/evaluate-model-rollout` compares each
canary and shadow cohort with the promoted model serving the same slot in the
same window, records the result in `model_rollout_benchmarks` per lifecycle
stage, and pages on call through `pageOnCall` when the candidate is worse on
quality, latency or cost.

## How this is tested

- Choosing and refusing: `packages/ai/routing/src/__tests__/auto-route-conformance.test.ts` with its Rust twin `crates/agiworkforce-model-registry/tests/auto_route_conformance.rs`, `packages/ai/routing/src/__tests__/creator-first-routes.test.ts` and `packages/ai/routing/src/__tests__/operator-route-order.test.ts`.
- Regions and qualification: `packages/ai/routing/src/__tests__/inference-region-admission.test.ts` and `packages/ai/routing/src/__tests__/route-qualification.test.ts`.
- Limits and breakers: `packages/ai/routing/src/__tests__/rate-limits.test.ts` and `packages/ai/routing/src/__tests__/breaker-profiles.test.ts`.
- Moving between routes: `apps/web/app/api/llm/v1/chat/completions/lib/managed-failover.test.ts` and the files beside it that start with the same name.
- The route control: `apps/web/lib/server/managed-cloud-routing/__tests__/route-health-gate.test.ts` and `apps/web/app/api/admin/routing/__tests__/route.test.ts`.

No recorded drill has switched off a real provider.
