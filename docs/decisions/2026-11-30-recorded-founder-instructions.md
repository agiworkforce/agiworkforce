# Founder instructions recorded from the 2026-11-28 to 2026-11-30 program

Status: Current
Owner: Founder, recorded by the program handover
Last updated: 2026-11-30

Instructions the founder gave in the working program of 2026-11-28 to 2026-11-30 that, until this
record, existed only in the program's private notes. Each keeps its original date. Where the code or
another repository document already enforces or states it, that owner is named and wins on detail.
Pricing, plan economics and counsel matters are deliberately left out: prices are in
`2026-11-28-global-usd-catalog.md`, and legal questions wait for counsel. Open work these
instructions create is in `audit/` (rows named below); calls still waiting on the founder are in
`audit/decisions/open-questions.md` and `audit/decisions/founder-actions.md`.

## Models, providers and routing

- **D-2026-11-30-01 Model-, provider-, gateway- and cloud-agnostic (2026-11-29).** AGI keeps every
  international model and inference provider wherever its use is legally and contractually
  permitted, including DeepSeek, Qwen, GLM, Kimi, MiniMax, Mistral and Sarvam AI, and may use
  Together AI, Fireworks AI or any other provider that offers competitive prices, reliable service,
  sound data protection and permitted commercial use. A route that is unsuitable today is disabled
  or restricted; the model and the integration are kept.
- **D-2026-11-30-02 The developer is not the operator (2026-11-29).** An independently hosted
  open-weight model does not inherit the restrictions of its developer's own API. A route is
  judged by its inference operator, gateway, downstream providers, processing location, retention,
  training policy, commercial licence and the law that applies. Zero data retention is preferred
  when it costs nothing extra, and is never treated as proof of compliance on its own. Ordinary
  users get no blanket US-only restriction where none is legally or contractually required, and
  never configure regions themselves. Owner: `docs/architecture/provider-routing.md` ("Model
  identity and serving routes") and `packages/ai/model-registry/catalog/provider-governance.json`.
- **D-2026-11-30-03 Three ways to pick, and a pick is kept (2026-11-29).** Auto model with Auto
  provider; a named model with an automatic provider; a named model with a named provider. A named
  model or provider is never silently replaced; when nothing eligible remains the user gets a clear
  error, never a weaker route. The existing Style control and design stay. The request contract
  carries a chosen route; the picker control for a named provider is not built (CAP-102).
- **D-2026-11-30-04 Auto is the cheapest eligible route by total cost (2026-11-29).** Auto meets
  the task's quality, reliability, capability, privacy and latency needs at the lowest total cost:
  input, output, caching, gateway fees, tools, retries and regional premiums. Direct providers are
  preferred when they are cheaper overall; gateways stay where they add something. No surcharge,
  premium regional route or dedicated infrastructure is added without a real requirement, and a
  cost an enterprise customer's requirements create is charged to that customer's agreement, not
  spread over other users. Adding a provider must never let a route cost more than the customer is
  charged for it. Not built yet: CAP-104 and CAP-105.
- **D-2026-11-30-05 Enterprise restrictions are separate dimensions (2026-11-29).** Model
  developer, inference operator, gateway, processing location and storage location are separate
  restrictions, configurable at organization, workspace, group or user level within permission
  boundaries, alongside zero retention, no third-party gateways, no external tools or connectors,
  dedicated endpoints, company-owned credentials and local inference. A customer who does not need
  a restriction never gets it. No regional, privacy, security or compliance guarantee is advertised
  unless the infrastructure, agreements and code support it. Owner: route access evaluation and
  the `inference` block of workspace controls; open rows are the `POLICY-` rows of
  `audit/registers/known-flaws.md`.
- **D-2026-11-30-06 One policy for every attempt (2026-11-29).** Retries, fallbacks, background
  tasks, delegated agents and tool calls run under the same effective policy. A model allowlist
  never admits a blocked operator or gateway, and a retry never escapes a regional, privacy,
  retention, budget or organization restriction. Migrations keep restrictions a customer chose and
  tell them apart from historical defaults. All six apps apply the same rules within their trust
  boundaries, and whatever cannot be enforced in a local or customer-managed environment is said
  plainly. Guard: `check:inference-admission`.
- **D-2026-11-30-07 Change any part without a redesign (2026-11-29).** Models, providers, gateways,
  deployments and regions are added, removed, re-priced or switched off centrally and at once; one
  model can be served by several providers; direct, gateway, cloud-hosted, self-hosted, BYOK and
  local execution sit behind the same registry and routing. A configuration rollback never lifts a
  newer mandatory restriction (migration 0453). No parallel architecture is built where the
  existing one can be corrected.
- **D-2026-11-30-08 One subscription catalog (2026-11-29).** The active plans are Free, Basic,
  Premium, Max, Ultra, Team Standard, Team Premium and Enterprise, plus Local and BYOK access.
  Retired plan keys are migrated to their canonical plan and survive only at the billing and
  migration boundaries. An unknown or retired plan key never grants entitlements and never reads
  as Free; it is refused with a typed error. Owner: the shared plan parser and
  `check:retired-plan-keys`.
- **D-2026-11-30-09 MiniMax on AGI Cloud (2026-11-29).** MiniMax's M3 model is approved for managed
  inference through an authorized commercial provider or gateway, never through a customer's BYOK
  credential. A newer MiniMax model is evaluated alongside it.
- **D-2026-11-30-10 Hosted open-weight routes (2026-11-29).** A US-hosted route for DeepSeek's V4.1
  Flash is approved, and suitable DeepSeek, Qwen, GLM, Kimi and MiniMax models get hosted routes
  wherever a legitimate one exists. Where inference, logging, retention and subprocessors actually
  run is verified, never assumed from the host's nationality. Adding a provider means registering
  its capabilities, reusing or adding an adapter, writing its commercial and security policy,
  configuring credentials and verifying it, not changing the picker, billing or chat.
- **D-2026-11-30-11 The picker tells the truth (2026-11-29).** The picker and the backend read the
  same availability: plan, mode, managed and BYOK credentials, restrictions, provider health,
  capabilities, commercial authorization and privacy policy. A model on AGI Cloud is usable; a
  BYOK-only model says so and offers key setup; a local model shows its device needs; an
  unavailable model says so. No upgrade is suggested when upgrading would not make the model
  available, and no capability is advertised that the route does not provide.
  Open row: `WEB-PICKER-OFFERS-UNSERVABLE-MODELS`.
- **D-2026-11-30-12 Newest versions only (2026-11-30).** The catalog keeps only the newest model of
  each family. An older version is retired through `retired-models.json`, which keeps history
  readable, once its successor has passed the model gate; a working model is not removed before
  that. A model with a published shutdown date within two months leaves at once instead
  (D-2026-12-09-01, `2026-12-09-two-month-shutdown-window.md`).

## Media, skills and tools

- **D-2026-11-30-13 Current GPT image models (2026-11-29).** The GPT Image 2.6 pair (Sunburst for
  detailed work and precise editing, Flare for faster iteration) replaces the older GPT image
  models in the picker. Earlier conversations and generated images stay intact.
- **D-2026-11-30-14 Image intent and media defaults (2026-11-29).** AGI generates an image when a
  rendered image is what the user asked for, and tells that apart from editing an upload,
  changing an earlier image, finding photographs, analysing an image, making a chart, a document
  or an app. A chat on any model can reach an image provider the plan and settings allow, without
  switching chat models. An explicit image model is respected; otherwise the default image and
  video models the user sets in Settings apply, then the automatic catalog slot.
- **D-2026-11-30-15 Capabilities are discovered, not keyword-gated (2026-11-29).** Spreadsheets,
  presentations, images, analysis, search and connected apps activate from what the user is trying
  to do, loading instructions and tools progressively; a simple question loads nothing extra, and
  an activated skill must run, not only be announced. Fixes go into the shared architecture, not
  model-specific patches, and provider differences are normalised in adapters without discarding
  provider-specific information.
- **D-2026-11-30-16 No custom GPTs (2026-11-29; scope amended 2026-11-30).** AGI has no public
  GPT-style store, directory or marketplace, and parity work leaves them out. The builder and
  private or workspace-shared agents are not excluded: they are AGI Agents (D-2026-11-30-31), which
  supersedes the original wording "no GPT store, builder or private GPTs".
- **D-2026-11-30-17 Show model name (2026-11-29).** A Settings switch, off by default, hides the
  model and effort line under each answer; the details stay in the message menu, and change
  notices (Auto moved, a refusal, a usage limit) still show.

## Caching and context

- **D-2026-11-30-18 Prompt caching per provider (2026-11-29).** Caching follows each provider's own
  rules; OpenAI's behaviour is never applied to the others. Stable layers (system prompt, custom
  instructions, personality, tool definitions, skill instructions) are candidates for the longer
  lifetime and changing context for the shorter one, chosen by measured reuse, the provider's
  prices, privacy settings and retention rules. On OpenAI's newer models, reusable
  instructions go in developer messages at the start of the input, because top-level
  `instructions` are billed uncached. Billing tells cache reads from writes at each lifetime.
- **D-2026-11-30-19 Anthropic caching is its own design (2026-11-30).** Anthropic caching is opt-in
  with explicit breakpoints, a tools, system, messages prefix order, a twenty-block lookback,
  hour-long entries before five-minute ones, and per-message effort; the architecture supports
  each provider's mechanism rather than one shared assumption. How it is built:
  `docs/architecture/provider-routing.md` ("Prompt caching by route").
- **D-2026-11-30-20 Cost- and cache-aware context management (2026-11-28).** When continuing a long
  conversation becomes needlessly expensive, AGI offers Compact, New chat or Continue in one line
  above the composer, remembers the answer, and asks again only when something material changes.
  Settings: Automatic (the default once answer quality is shown to hold), Ask before compacting,
  and Full context. Compaction never deletes history: it reduces only what is sent, keeps
  instructions, facts, decisions, attachments and recent messages, retrieves exact earlier wording
  when needed, never summarises summaries, and never lets history or a summary outrank system
  instructions or permissions. The policy is per model and cost-based, not one limit for all; Free
  and Basic are helped most, higher plans get more room, BYOK users get the same savings, and Local
  uses it for memory and latency. Cache affinity counts in routing but never above privacy,
  quality or a named model. Cache lifetimes follow expected reuse, not plan; nothing is sent just to
  keep a cache warm, and an estimated cache state is never shown as a fact. Not built (CAP-097).

## Surfaces

- **D-2026-11-30-21 Effort names are the provider's (2026-11-29).** The effort control shows the
  provider API's effort values for the selected model (for example none, low, medium, high, xhigh
  and max), each with a one-line plain description, so experienced users are not confused and new
  ones learn them. Quick, Balanced and Deep are dropped; Auto stays; the capped-effort note uses
  the same values ("Ran at high, not xhigh."). Owner: `effortLadderFor` in
  `packages/contracts/types/src/reasoning-settings.ts`.
- **D-2026-11-30-22 Voice keeps a full composer and a model choice (2026-11-29).** The voice view
  has a typed input with Send, attachments, a microphone toggle, End and a model selector: typed
  turns use the chat model picker, and the model that answers spoken turns that need search, tools
  or thinking is chosen per session and can change during the call.
- **D-2026-11-30-23 Composer layout (2026-11-29).** In Image mode only the image model selector
  sits inside the composer; Image, ratio, Style and Transparent stay on the row below and collapse
  to icons on one row when narrow, and the disclaimer above the composer in Image mode is
  deliberate. In the normal composer, Style moves to the row below with Project and Auto, and that
  row is inset to the composer's inner edges.

## Cloud computer agent

- **D-2026-11-30-24 Build a persistent agent with its own cloud computer (2026-11-30).** The founder
  asked for AGI's answer to a persistent agent with its own cloud Linux computer and said to start
  Phase 0. Phase 0 took the plan's recommended defaults: E2B Desktop as the only host, Managed Cloud
  models only, one machine with separate Linux users for the agent and the browser, the user
  taking over for passwords, payments and CAPTCHA, and a provisional name until the founder picks
  one for the product names registry. The spec is `docs/specs/cloud-computer-agent/README.md`; its
  open calls are in `audit/decisions/founder-actions.md`.

## AGI Agents

- **D-2026-11-30-31 Persistent AGI Agents (2026-11-30).** AGI Agents are AGI's equivalent of
  ChatGPT's dots, Grok Bot, Meta's Muse, Claude Duet, agentes.chat and comparable products, at a
  comparable level of capability, continuity, autonomy and ease of use. They are persistent
  personal and team assistants that understand the person's context, take ownership of tasks and
  follow through. A person creates and names an agent and sets its role, standing
  responsibilities, instructions, connected tools, permissions and model preference. Agents
  remember preferences, decisions, previous work and unfinished tasks across conversations, and the
  person controls what an agent remembers and what is shared with other agents or team members.
  Agents plan and complete multi-step tasks with connected apps, websites, files and the browser or
  computing environment the job needs; work in the background, on schedules, by monitoring and on
  events; follow up on unfinished work; and bring back results, meaningful updates and decisions
  that need the person. It is easy to see what each agent is working on, has completed and is
  blocked on; a person can pause, resume, redirect or stop an agent, which acts on its own within
  the permissions already granted and asks when it needs a decision, information or more
  authorization. There is a general personal assistant and specialists (research, coding,
  operations, sales) that delegate and coordinate with clear task ownership and boundaries around
  shared information. Agent identity, memory, instructions and task history stay the same when the
  model or provider changes; the experience stays connected across AGI's apps, with execution
  designed around Local, BYOK and Managed Cloud. The leaders' shared capabilities are the baseline,
  the strongest idea of each is adopted, and everything is adapted to AGI's existing product and
  design. Scope: persistent agents, private or shared inside a workspace; no public GPT-style
  store, directory or marketplace (D-2026-11-30-16 amended). The spec is
  `docs/specs/agi-agents/README.md`; the cloud computer (D-2026-11-30-24) is one of its execution
  environments, and its open calls are the spec's section 10. Build order, from the founder the same
  day: "compare what everyone offers, and we will build which is common in everyone first". What
  all five named products offer is built first, then what four of five offer, then the rest; the
  tiers are in the spec's section 2. The cloud computer is in the first tier.

## Spending safety and product scope (2026-11-28)

- **D-2026-11-30-25 Every expensive operation is authorized, bounded and settled.** Each managed
  operation that can cost AGI money has an authorization, a reservation, a budget, a time limit,
  cancellation and settlement; when authorization cannot be established it stops rather than
  spends. What the customer was charged and what AGI paid are recorded separately. A customer is
  never charged twice because a provider failed or AGI retried, and those costs are still recorded,
  monitored and capped. Usage counts the same across the six apps, and switching app, device,
  provider or execution environment never escapes a limit. No migration or change that removes a
  spending protection is deployed. Owner: `D-2026-11-28-10` and the managed usage ledger.
- **D-2026-11-30-26 Enterprise is never financially unlimited.** Every organization has an
  enforceable spending ceiling or an explicitly authorized overage arrangement; the organization
  spending gate fails closed, and an unpaid or invoiced organization cannot run up unrestricted
  provider costs.
- **D-2026-11-30-27 Reuse before buying data APIs.** Rich answers reuse the existing search, maps,
  charts, weather, documents, code execution and cards first, and finish the renderers that need no
  paid API (calculators, timers, converters, charts, diagrams, tables, writing blocks, connector
  cards, audio). Google Places content is shown and kept only as its terms allow; no hosted
  non-commercial weather plan serves production; market data is not displayed publicly without
  display and redistribution rights; live scores, prices, ratings and availability are never
  invented. No paid data API, mapping subscription or self-hosted geocoder is added for
  feature-count parity or without the founder's approval. Vendor facts:
  `docs/research/data-providers-2026-11-28.md`.
- **D-2026-11-30-28 Local and BYOK.** Genuinely local functionality that costs AGI nothing is never
  charged for, and works without unnecessary cloud dependencies; cloud services a local or BYOK
  user does use (sign-in, sync, storage, connectors, cloud execution) have clear limits and
  entitlements.
- **D-2026-11-30-29 Compare like with like, and keep quality.** AGI is compared with ChatGPT or
  Claude on the same model, prompt, effort, context and tools, and each difference is traced to
  its cause (prompts, configuration, reasoning budget, context, tools, search, rendering, streaming,
  routing, memory, orchestration or a missing feature); first-party-only capabilities are documented
  rather than imitated. Answers are judged on completeness, correctness, relevance, usefulness,
  visual quality, latency and cost together; responses are not lengthened or decorated to win a
  comparison, and quality is not cut only to save money. A costlier prompt must earn its cost.
- **D-2026-11-30-30 Approval boundaries.** No new paid service, paid infrastructure, price change or
  open checkout without the founder's approval; allowance, price, entitlement and vendor proposals
  come separately for approval. An internal founder view of spend and revenue reconciles recorded
  costs with provider invoices, and never presents repository estimates or local test traffic as
  production figures.

## What this supersedes

- The managed-inference half of decision 1 in `2026-09-04-region-neutral-data-residency.md`
  ("every managed-inference route runs in the United States") for ordinary users (D-2026-11-30-02).
  Storage location and the rule that no page claims a residency option AGI does not offer stand.
- The Quick, Balanced and Deep effort labels (D-2026-11-30-21).
- The original wording of D-2026-11-30-16 ("no GPT store, builder or private GPTs"), narrowed to
  no public store, directory or marketplace by D-2026-11-30-31.
