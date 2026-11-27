---
id: "DOC-70-qa-fable-architecture-2026-11-25"
type: "plan"
title: "Fable architecture assessment, 25 November 2026"
last_reviewed: "2026-11-25"
revision: "qa/web 6e86917682"
---
# AGI Workforce architecture assessment (brief sections 6 to 11)

Model used: Fable 5.2 (`(model name)-2`). 25 November 2026. No code changed.

Abbreviations, all under `/mnt/user-data/uploads/qa-web/`: CR `.qa-stage/completions-route.ts`; RP `.qa-stage/request-processor.ts`; ADM `.qa-stage/conversation-turn-admission.ts`; RUN and EXE `apps/web/lib/services/cloud-agent-run-service.ts` and `cloud-agent-execution-service.ts`; PROMPT and MANIFEST `apps/web/lib/prompts/chat-system-prompt.ts` and `prompt-manifest.ts`; SKILL `apps/web/lib/services/skill-catalog-service.ts`; STORE `apps/web/shared/stores/web-chat-store.ts`; PAGE `apps/web/features/chat/pages/WebChatPage.tsx`; COMP `.../Composer/ChatComposerNew.tsx`; DOCK `.../work-session/taskDockSummary.ts`; AUTO, POLICY, PRICING `packages/ai/routing/src/auto.ts`, `model-policy.ts`, `pricing.ts`; CAT `packages/ai/model-registry/catalog/`; USAGE `apps/web/lib/services/managed-usage-request-service.ts`; E2B `apps/web/lib/e2b/runtime.ts`.

Not provided, so statements about them are inferences: `buildCapabilityPreamble`, `resolveChatSystemPrompt`, `servingModelFor`, `adapter-providers.ts`, the tool loop, `compute-metering`, `@agiworkforce/skills`, the artifacts store, the database schema.

## 1. What exists today

### 1.1 Chat and Work

The server already has one entry point; the mode is a request flag.

- `work_mode` sits beside `agi_work_goal`, `agi_work_plan`, `agi_work_plan_approval` (RP:794-797).
- Three branches: research (run created at CR:568), the tool loop (run created at CR:898-900 as `agiwork` or `chat`), and a single-turn stream with no run row (CR:1238 onward; `beginCloudAgentRun` has only those two call sites, although CR:170-173 says state is journaled "either way").
- The flag changes: a Pro entitlement check (RP:1486-1500, RP:3538); a kill-switch check (RP:5218-5219); forced streaming, search and code execution plus a system message to "always call an appropriate available tool before responding" (RP:1463-1478, RP:4424); routing task type `agentic` (RP:1040); forced tool loop (CR:894-898); no first-event budget on the durable transport (CR:944).
- Admission is sound: one run per `(user_id, request_id)` (RUN:764-800), a per-conversation advisory lock (ADM:35-58), 409 for a second active run (CR:286-304). The request id is the `Idempotency-Key` header (RP:3411-3418) and the usage reservation key (RP:6153).
- An operation ledger keyed `(run_id, operation_key)` has an input hash, leases, a replay cap and `outcome_unknown` for an unsafe operation whose holder died (EXE:206-350, EXE:315-332).
- Run states already cover a unified lifecycle (RUN:74-85), with approval, input, device and pause checkpoints (RUN:1424-3089) and steering (RUN:2806).

Structural problems:

1. Three sources of truth for the mode: the composer bucket (STORE:81-83, STORE:122), a persisted map (STORE:777, STORE:1951-1958, STORE:2022-2051) and a server value derived from the earliest run (STORE:625-629), combined at STORE:2318-2323. Client rules set the mode from a preselected project (COMP:1218-1236, now new chats only) and a settings default (COMP:1238-1242). This produced "ran as chat, shown as Work".
2. Plan approval is a client-side regenerate. The plan is assistant message metadata (PAGE:6315-6316); "Start work" rolls the message back and resends the user message with `agiWorkPlan` (PAGE:6403-6413); cancel is a metadata edit saved from the browser (PAGE:6319-6358). One task is two requests, two idempotency keys, two reservations, and the `planning` and `awaiting_approval` states are not used for it. Inference: the plan generator is in the tool loop.
3. The right panel is computed from every message, not one run: steps accumulate (DOCK:384-390), status is the last message with activity (DOCK:383), outputs are every artifact (DOCK:357), and it opens whenever the composer is in Work (DOCK:106-118). Inference: this explains ticks before "Start work" and the empty Outputs section.
4. Entitlement is attached to the label: free accounts are refused Work (RP:4405-4420) though free chat includes search, skills, files and code execution (RP:4413).
5. The mode changes the cached prefix: a system message is unshifted to the front (RP:1470) and tools are switched on (RP:1467-1469).
6. A new message is admitted while a run is parked on a person, because the active-run query checks executor-held states only (RUN:802-824).
7. The sandbox reserves its planned lifetime before creation (E2B:854-857, E2B:925-937) and maps 402 or 429 to `over-quota` (E2B:943-946): the refusal seen at 9.4 credits.

### 1.2 Identity and capability awareness

- From prompt version 8 there is a sound identity text (PROMPT:360-367) and per-turn sentences naming model and model developer (PROMPT:368-407). The pinned version is 6 (PROMPT:1168), whose identity is still "You are AGI Workforce, an AI assistant." (PROMPT:25). Inference: without a rollout variant, the default prompt states no model or creator.
- No template names the inference provider (the nearest is the router wording, PROMPT:385-388).
- Capability facts are computed in five places: product capability facts (RP:6475-6491, RP:2277-2317), the chat setup block (RP:2319-2376), the tool inventory (RP:6512-6517), the connector catalog, built in the route after the prompt (CR:815-865), and the skill offer (RP:5441-5450). Phrases are prompt text keyed by capability id (PROMPT:316-341).
- Memory state, chat setup and serving model are built into one preamble (RP:6518-6559); only the clock is removed (RP:2049-2060); the rest joins the stable prefix (RP:2107-2138, RP:6575-6583). Hence the 9,000-token rewrite when memory was turned on. The manifest requires a byte-identical prefix (MANIFEST:18-22).
- The tools array varies by turn: clarify by heuristic (RP:1275-1297), the skill tool only on a match (RP:1100-1107).

Problems: the six states in the brief are not modelled as one object; prompt, UI and execution can disagree; state changes invalidate the cache.

### 1.3 Runtime skills

- The catalog loads from `.agents/skills` (SKILL:192, SKILL:232-237), the developer skills tree, narrowed by an audience manifest (SKILL:239-259), with a 60-second cache (SKILL:52).
- Loading is lazy in outline: a `skill` tool and a short listing (RP:1081-1108); body and files through the tool (SKILL:505-519).
- Implicit offer matches the last user message only and skips VS Code, CLI and API (RP:1073, RP:1086-1100).
- Dependency checks cover tools and MCP servers, only for an explicitly selected skill (SKILL:121-146, RP:5498). Environment and platform default to the web server process (SKILL:486-502), not the sandbox.
- The panel shows a skill only as a tool entry (DOCK:416-424).

Problems: product and developer skills are separated by a filter, not by location; no package, credential, runtime or permission checks; no version or activation record; no dedicated events; the offer changes a system message and the tools array per turn.

### 1.4 Model catalog and selection

- Creators: `developers.json` (CAT/developers.json:4). Models: `models.curation.json`, where `provider` means the first-party vendor and prices sit on the model. Routes: `additionalRoutes` with provider, harness, upstream id and per-million prices (CAT/model-routes.json:5-18). The access policy separates vendor from transport (POLICY:22-40).
- Price has no currency, unit, effective date or source field, only free-text notes (CAT/model-routes.json:17). Seven additional routes have no `pricing` object (counted by script).
- Unknown price becomes zero: `entry.inputCost ?? 0` (PRICING:62-63) and `route.pricing.inputPerMillion ?? 0` (AUTO:988-989), and the ranker sorts on it (AUTO:1144-1157). A model with no entry is correctly infinite (AUTO:1623-1632).
- Retired ids are remapped across creators, for example `(model name)` to the (model name) family (CAT/models.curation.json:598-603).
- The client holds one global persisted model (STORE:710, STORE:1017, STORE:2144) and a second model store (PAGE:1262-1288). The server treats what arrives as "picked" (RP:3532-3537) after a workspace default (RP:3531). Conversations carry `model` and `selected_route_id` (STORE:619-620, RP:3811).
- On a credit shortfall the server substitutes a cheaper model unless a route is pinned (RP:6053-6111), explicit choice or not.

Problems: precedence is implicit in client code; the server cannot tell an explicit conversation choice from a remembered one; price is not a record; some routes can rank as free.

### 1.5 Sarvam

No Sarvam entry exists in the provided files. OpenAI-compatible marketplace routes of the same shape exist (CAT/model-routes.json:50-56). Dispatch needs an `ADAPTER_PROVIDERS` entry (CR:186-192).

### 1.6 Region

- Routing has a processing region and a workspace residency pin (AUTO:236-264; RP:4709), developer-jurisdiction admission by data region (RP:3277-3283; AUTO:1326-1338), a tier-gated `usOnly` preference (RP:4715; CAT/routing-policies.json:532-535) and an owner decision keeping Auto off certain vendors (AUTO:192-197).
- Client time zone is used for time only (RP:808-813, RP:6523).
- The reservation records provider, model and route id (USAGE:126-148) in micro-USD (USAGE:138).

Problems: no catalog-ordering region, billing country, currency, execution-region or price-version record appears in these files (absence here, not proof for the repository).

## 2. Recommended design

### 2.1 One conversation, turn-scoped runs, escalation by evidence

The client stops choosing a mode. The server decides per turn how much machinery is needed, from what the model does.

| Entity | Identity | Truth held by |
|---|---|---|
| Conversation | conversation id | server |
| Turn | user and assistant message ids (RP:814-823) plus idempotency key | server |
| Run | `cloud_agent_runs.id`, one per turn | server |
| Operation | `(run_id, operation_key)`, input hash | server (EXE) |
| Approval | checkpoint on the run: plan, tool, input, device | server (RUN) |
| Artifact | artifact id plus version, `produced_by` run and operation, owned by the conversation | server |
| Composer | next-turn options only | client |

A new `lane` column on the run records `answer`, `tools`, `task` or `research`.

1. Every turn starts as `answer`, with the conversation's stable tool set advertised and nothing forced. The "always call a tool" instruction is deleted.
2. A tool call moves the turn to `tools`, as `loopInputs.shouldRun` does now (CR:882-898).
3. The turn becomes `task` when the model calls a new `start_task` tool (goal, steps, deliverable) or a threshold is crossed: sandbox started, a file deliverable produced, more than N tool steps. `task` turns on the durable transport without a first-byte budget, plan and progress events, and the panel.
4. A legacy `work_mode: 'agiwork'` is a hint that pre-selects `task`; it no longer decides entitlement.

This costs no extra model call, is auditable from the journal, and a simple answer never opens a panel. The existing task classifier keeps choosing the model, not the lane.

Lifecycle merge:

- Plan approval becomes a `plan` checkpoint on the same run (`planning`, `awaiting_approval`, `running`): one request id, one reservation, resumable from any surface. Recommended default: ask only when the plan contains a consequential action or exceeds a cost threshold. Tool approvals stay as they are (CR:1059-1069).
- A message during an executor-held run is a steer (RUN:2806). During a human-held run it answers the pending input or supersedes the run (RUN:3128) before admission; extend the admission query to see human-held runs.
- Every turn gets a run row, so the single-active-turn guard, reconnect and attribution are uniform. This adds a transaction to the fastest path: gate on measured latency and keep today's path as fallback.
- The panel reads one run's journal by run id, appears for `task` or when the run has sources or outputs, and shows the plan as pending until approval.
- A revision writes a new version of the same artifact id, attributed to the new run.
- The title is regenerated once when the first run records its goal summary (already read at DOCK:386-388).
- Entitlement moves to capabilities (code execution, durable runs, device steps, connectors). A turn that cannot escalate explains why in the thread and still answers.
- Sandbox: reserve a slice and extend while running; refuse with "needs X credits, Y left". A shorter funded lifetime is already supported (E2B:951-953).

### 2.2 Capability snapshot and identity

One server object per user, workspace, surface and conversation, with a content hash:

- `identity`: product and operator from configuration; resolved model, creator, inference provider, route; how the model was chosen.
- `capabilities[]`: id and the ladder `supported`, `discoverable`, `available_now`, `connected`, `authorized`, with a reason and remedy when false. Authorization is per action class (read, write, send) from the tool permission policy.
- `environments`, `entitlements`, `region` (2.6), `skills` (2.3).

"Used" is read from the run journal and operation ledger, never asserted by the snapshot.

Consumers: UI through one endpoint, the prompt renderer, the tool catalog builder, routing (the router already takes a capability document, AUTO:265-266, AUTO:568-576) and the permission gate, which stays the authority. `ChatSetup` and the product capability facts become inputs. A contract test fails when a capability id lacks a prompt phrase or the reverse.

Prompt layout:

1. Stable prefix: identity rules, behaviour, product description. Same bytes for everyone on a prompt version and surface.
2. Conversation-stable block: project and custom instructions, as today.
3. Tools array: a sorted, deterministic function of the snapshot, identical on every turn of a conversation. `skill`, `start_task` and clarify are always present where supported; long-tail connector tools load on demand.
4. Session state: a short block from the snapshot (model, creator, provider, memory, connectors, environments, skill index), placed with the turn time after the history. It is never cached and costs a few hundred tokens per turn, in exchange for no rewrite on a toggle.

A snapshot change that alters the tools array still costs one rewrite; record the snapshot hash on the run. Cache ordering differs by provider, so verify point 3 per provider.

Add an inference-provider sentence, mentioned only when asked, and pin a prompt version that carries the identity and serving-model sections.

### 2.3 Runtime skills

- Product skills move to their own directory, manifest and lock; developer skills stay in `.agents/skills`. The audience filter becomes a second guard.
- Manifest: id, version, content hash, one-line description, activation conditions (intents, file types, capability ids, surfaces, plans), dependencies (tools, connectors with scopes, sandbox packages, runtimes), licence and provenance.
- The index lists skills whose dependencies are at least discoverable, plus a short "needs setup" group, in session state.
- The body arrives as the result of the always-present `skill` tool and is cached with the history. Record `(conversation, skill, version, hash)`; a repeat call returns "already loaded" unless compaction removed it.
- Dependencies are checked at load against the snapshot and the real execution environment, with a structured failure and remedy.
- Journal events: `skill.offered`, `skill.loaded`, `skill.dependency_unmet`, `skill.completed`, `skill.failed`.
- Loading grants nothing (already stated at PROMPT:827-832); the gate must never treat a skill as a source of tools or credentials.

### 2.4 Catalog and selection

Records: Creator (name, logo, jurisdiction); Model (creator id required, exact ids, capabilities, lifecycle, replacement); Provider (data policy, published regions); Route (model, provider, upstream id, harness, execution regions, status; the first-party route becomes explicit); Price sheet (route, currency, unit, input, output, cache read and write, tiers, effective dates, source URL, verified date, status `known`, `unknown` or `stale`). The build compiles these into the registry view the router reads now and fails when an active route has no price sheet.

Unknown price: remove both `?? 0` defaults. An `unknown` route is excluded from cost ranking and the economical default, and is selectable only explicitly, labelled "price unavailable".

A server resolver returns the choice and its source:

1. Explicit selection stored on the conversation, if eligible.
2. The user's last valid explicit selection, timestamped, written only on an explicit pick, never by a fallback.
3. User default, then workspace default (order to be decided; workspace policy always constrains).
4. Cheapest eligible route on a published reference workload.

The client sends a model only when the user picked one in this conversation, and otherwise displays what the server resolved.

Cost: per request, as `routeExpectedCents` (AUTO:981-1000); for the "economical" label, a fixed reference mix. A missing cache price falls back to the input price; a missing input or output price makes the sheet `unknown`.

Fallback: the same model on another allowed route; another model only when the source is not explicit. On a credit shortfall an explicit model is refused with the cheaper option offered. Record actual model, provider, route and price sheet version on usage and message. Replace cross-creator canonicalization with a visible "retired, suggested replacement" record.

### 2.5 Sarvam AI Token Factory

Read from https://docs.sarvam.ai/api/token-factory.md on 25 November 2026, to re-verify at implementation: one OpenAI-compatible API at `https://api.sarvam.ai/v2` with `POST /v2/chat/completions`; the curl example uses an `api-subscription-key` header; listed ids include `sarvam-105b`, `sarvam-105b-conversations`, `glm5.3`, `glm5.3-flash`, `(model name)`, `deepseekv4.1-flash-1017`; prices are in rupees per million tokens, some introductory to the end of 2026. That page did not state streaming, tool calling, usage fields, rate limits or hosting region.

- One provider id with a harness in the existing OpenAI-compatible family, an adapter table entry, and a key in the existing secret store.
- Add creator `sarvam`. Its own models get a first-party route; other creators' models are routes under their real creators.
- Rupee prices need the currency field from 2.4; do not convert in the catalog.
- Until its regions are verified, the route cannot serve a residency-pinned workspace (the strict rule already refuses unpublished regions, AUTO:254-263).
- Creator rules apply whatever the host.
- Capability flags are set per route from verified behaviour.
- Fixture tests now; live verification blocked until a credential exists.

### 2.6 Region

| Field | Authority | May affect |
|---|---|---|
| Catalog region | user setting, else billing country, else network hint | ordering only |
| Language, locale | user setting, else browser | display only |
| Billing country | billing system | price list, tax |
| Display and billing currency | billing system | display, invoices |
| Provider availability | catalog routes and governance | admission |
| Residency constraint | workspace pin or plan | admission |
| Execution region | the route actually used | records |
| Creator-origin preference | user setting | ordering only |

Ordering fields never admit or refuse; admission fields are never inferred from language, time zone or network location; each value carries its source.

Pricing layers stay separate: provider cost in its own currency; normalized cost with a dated exchange-rate id; customer charge in credits; plan limits; regional retail price list; tax and rounding. Each billable execution records model, provider, route, price sheet version, exchange-rate id, execution region and catalog version.

## 3. Alternatives rejected

| Alternative | Reason |
|---|---|
| Keep the mode, switch it automatically in the composer | Same defect class: client state diverging from the server, repeated on six surfaces |
| A classifier call before each turn | Latency and cost on every turn; a wrong call over-builds or under-delivers |
| One engine, all turns durable | Durable start is slower, hence the existing budget and breaker (CR:944-950) |
| Capability state in the stable prefix | Each toggle rewrites the prefix |
| A state-change log stored in the transcript | Byte stability then depends on hidden messages surviving compaction and edits |
| Prompts or capability text in the database | Breaks the manifest's review and prefix contract (MANIFEST:18-22) |
| All skill bodies in the prompt | Context cost |
| One model record per provider offering | Loses creator identity |
| Unknown price treated as the dearest known price | Still bills an unverified number |
| Billing country or execution region from locale or network | Forbidden by the brief; wrong for travellers |

## 4. Migration

Additive columns; the server accepts old and new requests throughout; each stage sits behind a flag whose off position is the rollback.

| Stage | Change | Rollback |
|---|---|---|
| 0 | Remove the zero-price defaults; add nullable `lane`, `selection_source`, `capability_snapshot_hash` to runs and backfill `lane` from `work_mode`; record price version and execution region on usage | Columns unused |
| 1 | Snapshot endpoint; UI reads it in shadow and logs disagreements | Flag off |
| 2 | New prompt version (session state after history, stable tools); run row for every turn | Re-pin the prompt; flag off |
| 3 | Lane escalation, `start_task`, plan checkpoint, panel reads the run | Flag off |
| 4 | Web removes the Chat and Work control; then one surface at a time | Per-surface flag |
| 5 | Stop writing the client mode maps and drop them in the store migration (STORE:2205-2219) | Not reversible; last |

Catalog track, independent: price-sheet schema compiled beside the old one and diffed until identical; resolver; Sarvam; region context.

Preserving history: runs keep `work_mode` and nothing is rewritten; old Work turns show a historical attribution from the run or `sendReplay.workMode` (DOCK:360). Old plan metadata stays readable; a plan pending at cut-over keeps the old path until answered. Old outputs keep their ids, with `produced_by` backfilled where a message links one. A retired model resolves through its replacement record and the user is told once.

Data migrations: the run and usage columns above, conversation selection timestamp, user last selection and defaults, region preferences, skill activation table, catalog schema version.

## 5. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Duplicate submission | One idempotency key per turn; plan approval no longer makes a second request; lock and 409 stay |
| Side effects on retry or reconnect | Every tool call through the operation ledger; unsafe operations surface `outcome_unknown` and are not replayed; reconnect reattaches to the journal |
| Double charge | One reservation per turn with provider-step reservations under it (USAGE:941); durable fallback cancels before restarting (CR:970-980) |
| Cost of an always-present tool set | Small core plus on-demand loading; measure tokens per turn before and after |
| Runaway escalation | Per-plan ceilings on steps, sandbox time and spend; the run pauses for the user |
| Cache invalidation | Snapshot hash on the run; alert on cached-token ratio; test that two accounts with different toggles get equal prefix bytes |
| Entitlement bypass | Enforced per capability at the gate and at escalation, on the server; plan-by-capability matrix test |
| Prompt and execution disagree | Same snapshot feeds both; the gate decides |
| Skill supply chain | Separate directory, lock, licence record; skills cannot add tools |
| Wrong provider or region after fallback | Fallback passes the same admission; actual route recorded and shown |
| Old clients | `work_mode` accepted as a hint; contract tests per surface |

## 6. Acceptance tests

Chat and Work:
- One thread, no mode control: a factual question (`answer`, no panel); a search question (`tools`); "make a spreadsheet" (`task`, one output); "change column B" (new version, same artifact id, new run).
- Approve a task from a second surface after closing the first: one run, one reservation, no repeated tool call.
- Same idempotency key sent twice while streaming: one run, one charge.
- Worker killed during an unsafe tool call: `outcome_unknown`, no replay, user informed.
- No completed steps shown while a run awaits approval.
- A free account asking beyond its plan gets an answer and an explanation; no gated capability ran.
- A pre-migration conversation opens with its outputs and Work attribution.

Identity and capability:
- "Who made you?" on one model per creator through two providers: product and operator from configuration, model and creator correct, never another company's product as the host.
- Toggling memory leaves the next turn's cached-token count unchanged apart from history growth.
- Disconnecting a connector changes the UI, the "What can you do?" answer and the tools array together, and the gate refuses the tool.
- A read-only connection reports a write as not authorized.

Skills:
- First turn carries only the index; the body appears after the tool call; no second load in the same conversation.
- A missing package or connector yields a named dependency, a remedy and `skill.dependency_unmet`.
- No developer skill id in the runtime index (build test).
- Loading a skill changes no permission verdict.

Catalog and selection:
- Build fails for an active route with no price sheet; an `unknown` route is never the economical default.
- Each precedence source wins exactly when those above are absent or ineligible; a fallback never overwrites the last selection.
- An explicit model with insufficient credits is refused with an offer.
- One model through two providers shows one creator row and two priced provider options.
- The usage row of a fallback turn names the route that served it.

Sarvam:
- Fixtures cover streaming, cancellation, error mapping, usage parsing and declared tool calls.
- A Sarvam-hosted model from another organisation appears under that creator.
- A rupee price displays in rupees and bills through a recorded exchange-rate id.
- Live check recorded as blocked.

Region:
- Changing language or time zone changes no billing country, currency or execution region.
- A residency pin refuses a route with unpublished regions, with a reason.
- Changing catalog region reorders the selector and removes nothing admissible.
- Every billable row has model, provider, route, price version, exchange-rate id and execution region.

## 7. Open questions for the owner

1. What Pro buys once the Work label is gone.
2. Plan approval default: always, never, or above a cost or consequence threshold.
3. A follow-up while a run awaits approval: supersede or keep both.
4. Sandbox reservation slice size and the short-credit wording.
5. Order of user default and workspace default; may a workspace force a model.
6. Unknown price: selectable with a warning, or not selectable.
7. Credit shortfall with an explicit model: refuse with an offer (recommended) or substitute.
8. Reference token mix for "economical".
9. May Auto use other creators' models hosted by Sarvam, given the 8 September decision (AUTO:192-197).
10. Regional retail prices, exchange-rate source, rounding.
11. May catalog region default from a network hint.
12. Accept one extra transaction on every plain turn, and its latency budget.
13. Operator wording for identity answers (now "a product of AGI Automation LLC", PROMPT:360).
