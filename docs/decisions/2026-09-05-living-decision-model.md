# Living decision model

Status: Active
Owner: Fable (architect) with the founder
Last updated: 2026-12-05

Every major product or architecture decision is recorded here in one shape: question, evidence,
current implementation, options, decision, why, tradeoff, reversibility, revisit trigger. Early
entries are not permanent truth; the revisit trigger says what evidence reopens them. New entries
go at the top. Model names are omitted by rule; families and slots only.

## D-2026-09-06-17 Users pay a model's official price in credits; the company keeps the routing saving

- Question: what a managed user is billed when a request is served through a cheaper host than
  the model's own developer, what the ledger records, and in what unit the user sees it.
- Evidence: the founder's 2026-09-06 direction: charge the same official price to users, save
  by dispatching through hosts and marketplaces that discount the same model, and show balances
  and history in AGI Credits rather than dollars. OpenRouter's Providers tab lists the same GLM
  5.3 Flash at half price on Novita, DeepInfra and Z.ai and the OpenAI flagship at half price on
  OpenAI Flex; Cheaper Inference guarantees a minimum discount per request; Experiential Labs
  routes a slug through a provider waterfall at zero markup. In the repo the settlement debited
  the served route's price, the ledger's "retail" figure was the served provider's route price
  rather than the developer's list price, the billing screen printed credit cents as dollars,
  and every usage row named the route it was reserved against.
- Current implementation: the registry prices every route, the router ranks admissible routes by
  expected cost, the ledger separates billed cents from provider cost, and the top-up unit is
  fifty credits per dollar.
- Options: bill the served route's price (the user shares the saving); bill list and record
  route cost as cost of goods; bill list with a per-plan discount.
- Decision: bill the model's official price, the price sheet of its own developer's route, in
  every managed settlement and reservation; record the served route's price as the provider
  cost of goods on the same event; show balances, history and top-ups as credits at fifty per
  dollar; label a usage row by the model, never by the route. On OpenRouter every managed request
  asks for price-sorted providers and carries the registry route's price as max_price, so a
  dearer host is refused rather than billed, and a zero-retention workspace also sets zdr. A
  marketplace or gateway route whose retention is conditional stays refused for a
  zero-retention workspace unless its harness honours the requirement per request.
- Why: the user buys the model, the company buys the compute; a ceiling the marketplace enforces
  is the only price a ledger can promise; an enterprise's retention guarantee is not for sale.
- Tradeoff: a route priced above list (an Experiential Labs waterfall ceiling) bills the user
  less than it costs and only wins on failover; a registry price that lags a marketplace rise
  refuses the OpenRouter route until the sync runs, and failover moves on.
- Reversibility: high; the split is one field on settlement and one formatter on the screen.
- Revisit trigger: a plan is sold at a discount to list; a marketplace stops honouring
  max_price; the founder sets a different credit unit.

## D-2026-09-06-16 A model's developer is not its provider, and a discovered model is not a public one

- Question: how the catalogue represents who trained a model, who serves it, what each serving
  route may bill and promise, and when a model an upstream API lists becomes something a managed
  user can pick.
- Evidence: the 2026-09-06 ecosystem research (docs/research) and the founder's own accounts: the
  same open weights are served by five or more hosts at prices that differ by an order of
  magnitude; OpenRouter and Vercel already separate model author from hosting provider; Alibaba
  Model Studio holds 265 expiring promotional allocations that are independent per model id,
  bill onward to pay-as-you-go unless the console's free-quota-only switch is on, and signal
  exhaustion with AllocationQuota.FreeTierOnly; Cheaper Inference sells discounted capacity whose
  discount is a request parameter with a documented refusal; NVIDIA's developer endpoints are
  not production licensed. In the repo, provider doubled as developer, so open-weight OpenAI models filed under
  Groq and the picker rail mixed serving hosts with model makers; marketplace routes carried
  hardcoded discounted prices; a 403 from an exhausted Alibaba allocation classified as a
  credential failure and would have parked every Alibaba route.
- Current implementation: models.curation.json plus routes, harnesses, gateways, governance and
  lifecycle stages already compile into one registry; the router already applies workspace
  policy, commercial status, trust mode, harness and health before cost, and offers same-model
  routes before any substitution.
- Options: a second provider-first registry; per-provider model entries; keep the registry and
  add the missing identities and policies.
- Decision: keep the registry. Every model identity now carries a developer resolved from
  catalog/developers.json (a first-party provider inherits it, a host resolves through the
  author segment of the upstream id, a synced OpenRouter entry keeps its author); the picker
  rail groups by developer and the model card lists serving routes with credential-backed
  availability and free-inventory state. Managed traffic admits only models at lifecycle stage
  registered or later, so a discovered upstream model never reaches a managed picker. A gateway
  may declare a discount policy (request field plus minimum percent); a route on it is priced at
  list reduced by that minimum, the request carries the field, and the gateway's refusal is a
  capacity signal, never overload. Alibaba allocations are quota pools of window allocation with
  an expiry, exhaustion classifies as quota_exhausted and marks the pool spent, and every
  allocation stays ineligible for the company free lane until the founder turns free-quota-only
  on per model and records the terms review. New hosts (DeepInfra, Together, Novita) enter as
  gateway definitions with sourced governance and experimental_only routes until the founder
  confirms their commercial terms; Alibaba Model Studio routes for the DeepSeek flash and pro families and the Kimi family are live on the existing managed account. NVIDIA NIM stays a BYOK harness.
- Why: the user chooses intelligence and the product manages eligible compute; hard policy
  precedes economics; nothing free is assumed commercial; no price or discount lives in a
  component.
- Tradeoff: three new providers are inert until keys and terms arrive; the Anthropic-dialect
  marketplace routes carry no discount control and are priced at list; Alibaba snapshot ids are
  not yet modelled as separate quota-bearing routes.
- Reversibility: high; each identity, policy and route is one catalog record.
- Revisit trigger: a provider publishes a programmatic quota read; the founder signs a reseller
  agreement; observed marketplace bills diverge from the priced ceiling.

## D-2026-09-05-15 The Electron shell needs a transport to the Rust capability layer

- Question: how the shipped desktop product reaches the automation, local voice, permission and
  MCP capabilities that exist in the Tauri host.
- Evidence: the desktop reconnaissance of 2026-09-05 (read from code) found that the shipped
  Electron build attaches a renderer whose invoke path mocks nearly every Tauri command in
  JavaScript (apps/desktop/src/lib/tauri-mock.ts), so the automation tree, the native
  accessibility drivers, keyboard and mouse control, the vision loop, the OS permission checks and
  thirty local voice commands in apps/desktop/src-tauri have no transport from the product users
  install; what works today in the shell is screenshot to chat, quick ask, the global chord into
  our own composer with cloud transcription and one cleanup call, and the cloud account; the
  launch decision of 2026-09-04 names the Electron shell as the product and the Rust layer as the
  capability substrate.
- Current implementation: two runtimes with no bridge; system wide dictation fail closed and
  unshipped by the code's own flaw record; computer use actions never reach the audit log; the
  action router's documented connector-first tier is a read-only HTTP GET.
- Options: ship the Tauri app as the product; port capabilities into Electron with native
  modules; run the Tauri host as a sidecar the shell launches and talks to over a local
  authenticated socket with the same command names, so the renderer's invoke routes to it.
- Decision at the time: the Tauri app was proposed as the desktop product and the Electron shell
  would have been retired after a parity week. **Superseded by D-2026-09-15-04:** Electron is the
  only public Desktop product and Tauri is retained only for internal value. The sidecar option was
  dropped on evidence: macOS permission grants attach to one signed bundle, and the Tauri bundle already
  declares accessibility, screen recording, apple events, camera and microphone usage strings on
  one executable, so a sidecar would need its own signature and duplicate every prompt. The Tauri
  release pipeline already ships signed, notarized, updater verified builds for macOS, Linux and
  Windows with SBOMs; the Electron shell ships a manually redownloaded macOS image with no auto
  update and no other target. The four Electron only features (quick ask, screenshot to chat,
  dictation chord, tray) are one to five days each to port on the shared renderer. Prerequisite
  before cutover: wdio specs on the real binary for dictation, voice and computer use, which do
  not exist today.
- Why: the Rust layer holds every capability the flagship promises and the shell holds the
  account and update plumbing; a bridge is smaller than either rewrite, and the wiring guard
  already enforces the command surface both sides must agree on.
- Tradeoff: two processes to sign, notarize and update; a socket to secure; a second permission
  prompt if the sidecar binary is the one that needs the grant.
- Reversibility: medium; the transport is one module on each side.
- Revisit trigger: the spike result, or a platform change that lets one runtime host both.

## D-2026-09-05-14 Billing exhaustion degrades gracefully for Auto, honestly for a pinned model

- Question: what the product does when the platform's own account at a provider is out of money.
- Evidence: the lead's live run at 21:46 UTC on 2026-09-05 resolved a coding request to a
  frontier route whose provider answered 400 "credit balance is too low"; failover classified it
  billing_exhausted, which is in the never-rotate set so an unfunded account does not spend
  elsewhere in silence; the transcript showed "Failed: 400" followed by raw provider JSON and a
  Retry that could not succeed; the unit economics doc (held privately under D-2026-12-02-18)
  shows spend is capped per dollar by the reservation ceilings regardless of provider.
- Current implementation: never rotate on billing_exhausted; the failure row prints the error
  text as received.
- Options: keep never-rotate for every request; rotate for every request; rotate only when the
  user did not pin a model, and say so.
- Decision: the third. An Auto request rotates once to the next admitted route and the receipt
  names what served; a pinned model fails with plain copy naming the model as unavailable for a
  platform-side reason, with switch and retry links; every observation is recorded in the
  credential scope as unfunded so the operator console can alert; the resolver avoids an unfunded
  provider for new Auto requests through observed health, never through admission; no failure row
  anywhere renders raw provider text.
- Why: the user's goal is the product; the spend concern that motivated never-rotate is already
  held by the per dollar ceilings, and the operator concern is met by making the state visible
  rather than by failing users.
- Tradeoff: a burst of Auto traffic can move to a dearer provider until an operator funds the
  first; the ceilings bound the cost of that hour.
- Reversibility: high; a one line set membership change restores never-rotate.
- Revisit trigger: an unfunded state lasting longer than a day, or a cost spike attributable to
  the rotation.

## D-2026-09-05-13 Admission for models no tier list names is derived, not absent

- Question: what a managed plan may run when the registry holds hundreds of models the curated
  tier lists never mention.
- Evidence: the catalogue projection built for D-09 returned 18 of 388 chat models on every
  plan; tierAllowedModels names 18, and the access check answers false for the other 370, so the
  same registry that grew by 349 entries in a day is invisible to the web picker and refused on
  send; the private unit economics doc shows spend is capped per dollar by the reservation
  ceilings and the premium share, not per model.
- Current implementation: an allow list per tier consulted by the picker, request-processor and
  managed-failover through one function.
- Options: keep the allow list (a catalogue of 18); invert it into an override list admitting
  everything unnamed; derive admission for unnamed models from registry facts.
- Decision: derive. A named model keeps its list verdict; an unnamed chat model is admitted at
  the lowest plan whose named models' blended price range already covers it (derived from the
  list at runtime, no threshold literal), and only when its route's commercial status permits
  managed traffic; BYOK-only and experimental routes are admitted at no plan and appear nowhere
  on web; routers without a price of their own admit at pro. Display price bands are quartiles over
  the servable population, not the whole registry.
- Amendment (same day): measured on the registry, 356 of the 370 unnamed chat models are BYOK-only
  routes from the gateway sync and 14 are managed-eligible, so the web catalogue lands at 32, not
  hundreds; a band mapping calibrated against the 18 named models disagreed on 8 and always gated
  higher than the product's own pricing, which is why the named-ceiling rule replaced it. D-09's
  measure is restated as managed-eligible growth: adding managed-eligible models changes the
  catalogue and nothing on the face; BYOK-only entries belong to the CLI and the unpublished VS
  Code extension key lanes. The public Electron Desktop has no provider-key lane.
- Why: the ceilings make spend safe by construction, the commercial status field already encodes
  the contract question, and the rule lives in the one function every enforcement point calls.
- Tradeoff: a long tail of models a user can pick by hand with no curation of quality; Auto stays
  the default and the receipt names what served.
- Reversibility: high; removing the derived branch returns to the allow list.
- Revisit trigger: cost or support anomalies attributable to hand picked long tail models, or a
  founder decision on reseller agreements that changes commercial status at scale.

## D-2026-09-05-12 Explicit tool requests are enforced, ambient toggles stay silent

- Question: what the harness owes the user when the text asks for a tool, and what a persistent
  toggle means when the model does not use it.
- Evidence: the lead's live run on 2026-09-05 asked for Python and got invented output with no
  execution call (the initial code tool choice was the bare "required", satisfied by the search
  tool the toggle had forced, and the intent regex missed "use Python to compute"); earlier in
  the day search adherence measured about a third of turns invoking an offered search tool;
  claude.ai keeps web search as a persistent default-on preference, chatgpt.com reaches search
  through Work and the plus menu, neither treats the toggle as a per turn command.
- Current implementation: search adherence forces the search tool through tool choice on the first
  step when the toggle is on or the text asks; code execution had no equivalent; the "search
  returned nothing" notice fired on every toggle-on turn.
- Options: trust the model; enforce only when the text asks; enforce for the toggle and the text.
- Decision: enforce for both, per tool, through the adapter's tool choice by name (never a bare
  "required"), with adherence telemetry per tool; the web search toggle is a persistent default
  preference, and a toggle-only search that finds nothing shows no notice, while a text request
  that finds nothing keeps the notice; plan gated execution says the plan, never the tool.
- Why: the product promise ("Web search: On", "use Python") is the harness's to keep on every
  provider, which is also the model neutral way to make cheap models behave.
- Tradeoff: one forced tool call on the first step even when a stronger model would have chosen
  it anyway; a phrase list to maintain in one config object.
- Reversibility: high; the enforcement is a per tool stage with the phrase list as data.
- Revisit trigger: adherence telemetry shows forced calls hurting answer quality on a task type.

## D-2026-09-05-11 Three resilience scopes, not one breaker

- Question: what a failure should close: the provider, the credential, or the model on that route.
- Evidence: OmniRoute separates provider breaker, credential cooldown and model lockout
  (docs/research/omniroute-learnings-2026-09-05.md); today's spend incident showed a capped key
  pinning a whole provider closed while other keys and models on it were healthy.
- Current implementation: 84eaf9dc3, b9e077d80 and 642b32800 split the route health store into
  provider, credential and route scopes, classify each error category to one scope, select the
  breaker profile from the provider's trust mode in the registry, and skip a cooling credential in
  failover the way an open breaker is skipped.
- Options: one provider breaker with tuned thresholds; three scopes with one profile; three scopes
  with a profile per credential class.
- Decision: three scopes with a profile per credential class (static key, session token, local
  runtime), all thresholds from one config object and env names, none inline.
- Why: a rate limit on one key is not a provider outage, and a rejected model id is not a key
  problem; closing the wrong scope strands healthy capacity.
- Tradeoff: three snapshots to read per candidate; the route preview should surface which scope
  excluded a candidate (follow-up on the preview reasons).
- Reversibility: high; scopes default to the previous shared thresholds under new env names.
- Revisit trigger: a provider publishes per key rate limit headers the runtime can read directly.

## D-2026-09-05-10 Tool support loss is learned, not edited

- Question: how the system learns that a model stopped honouring tool calls, and who acts on it.
- Evidence: the 2026-09-05 system map (removed from the tree; retrievable from git history) found the capability flag
  is compile time only, the liveness probe sends no tools, and the governor's withdrawal lasts one
  turn and is never written back; the day's sandbox incident showed a per turn signal exists.
- Current implementation: static capability in the catalog; per turn withdrawal in the tool turn
  governor; route health store tracks errors and latency, not capabilities.
- Options: a catalog edit cadence driven by support tickets; a durable per route capability
  observation in the route health store fed by the governor and ranked by the resolver; a periodic
  probe that sends a trivial tool.
- Decision: the durable observation, with the probe as a cheap second signal; the catalog keeps the
  declared capability and gains an observed field the registry never overwrites by hand.
- Why: routing already ranks by observed health; capability is the same shape of fact.
- Tradeoff: one more state written on the request path; a noisy model can be demoted by its own
  users' prompts, so the threshold is per route per hour, not per call.
- Reversibility: high; the ranking input is optional and defaults to the declared flag.
- Revisit trigger: a vendor publishes machine readable capability status per model.

## D-2026-09-05-09 Model selector shape

- Question: how hundreds of models feel simple on the composer while power users keep control.
- Evidence: both leaders show a few models with an effort or mode control and no catalogue; the
  coding tool the founder pointed at groups a catalogue by provider behind favourites and search;
  the gateway sync added 349 entries in one day and broke every flat rendering it touched; the
  private unit economics doc shows two paid tiers buy budget, not a wider model list, which the
  picker must say.
- Current implementation: a flat list with search, an effort row and capability glyphs; the switch
  dialog was removed in 0c2b851c7; Auto keeps the conversation's model (D-06).
- Options: modes over models only; a provider grouped catalogue as the primary picker; Auto first
  with a short curated list and the catalogue behind a disclosure grouped by provider with search
  and favourites, tier ceilings named inline.
- Decision: the third; every layer reads the registry (family slots for the curated list, provider
  groups for the disclosure, tier ceilings from the billing catalog), so adding a hundred models
  changes the disclosure's contents and nothing on the composer face. Supersedes the deferral in
  D-03; the earlier grouped picker brief is reshaped to this before any UI work starts.
- Why: it is what the evidence and the founder's stated preference both point at, and it is the
  only shape that survives catalog growth without a design change.
- Tradeoff: two clicks to reach a specific synced model; favourites and search make that one.
- Reversibility: medium; the composer face contract is small, the disclosure is a component.
- Revisit trigger: picker open rate and depth telemetry after two weeks of use, or a leader
  shipping a catalogue on the composer face.

## D-2026-09-05-08 Free inference from user connected accounts

- Question: should users connect their own free provider capacity, and how simply.
- Evidence: the OmniRoute clone aggregates about 1.5B free tokens a month across 38 pools for a
  single user proxy, but sixteen of its providers forbid proxying or third party access and several
  are consumer scrapes (docs/research/omniroute-learnings-2026-09-05.md); our terms workbook
  (docs/research/free-inference-tos-workbook-2026-09-01.md) found one clean company pool candidate.
- Current implementation: free lane with a hard terms gate (packages/ai/routing/src/free-auto.ts);
  BYOK in the released CLI, with VS Code support coming soon; the public Electron Desktop and web
  app are Managed Cloud only and have no provider-key custody path.
- Options: company pool only; bring your own account with client held keys; web key custody.
- Decision: pending Stage 1 market research on OAuth and account linking mechanisms; the company pool
  keeps the hard terms gate regardless; consumer scrapes and rate limit evasion are out.
- Why: the value is real for users but only under the user's own agreement with the provider.
- Tradeoff: fewer free tokens than a permissive proxy; no exposure to terms breaches.
- Reversibility: high; the lane is a router stage plus a settings surface.
- Revisit trigger: a provider publishes an OAuth or account linking path for third party clients.

## D-2026-09-05-07 Native search gap and grounding cost

- Question: why a run looped searches and where the Google spend came from.
- Evidence: the lead's live run searched 21 times in one turn; the provider had no per turn search
  cap while another provider carried one; tool carrying requests pinned failover to a capped
  provider; grounding is billed per request beyond a monthly pool (ledger 2026-09-05).
- Current implementation: cap from AGI_NATIVE_SEARCH_MAX_USES, stateless search rotates off a capped
  provider, monthly pool counter with priced overflow, one same provider retry, sourced pricing file
  for both search backends (commits 09b1e2f80, 3bb332c19, 9ad957bd0, ea9cc2c4c, e5c0959af).
- Options: leave uncapped; cap per turn; route all search through one backend.
- Decision: cap per turn, pool then the cheaper backend, price every search call in COGS.
- Why: unbounded native search is the only path to dollars at current token volumes.
- Tradeoff: a hard cap can stop a legitimate long research turn; research mode keeps its own limit.
- Reversibility: high; env backed numbers.
- Revisit trigger: provider pricing changes or the pool count proves too low in production.

## D-2026-09-05-06 Auto stays on the conversation's model

- Question: should Auto reroute every message or keep the conversation's model.
- Evidence: the resolver had a tested continuity gate that the web path never fed
  (request-processor.model-continuity.test.ts); a switch resets the provider prompt cache and
  rebills the prefix; leaders route per message or per request without a continuity promise.
- Current implementation: web passes the conversation's model and task type each turn, escalation
  only on a failure signal, a structured log on any pinned switch (3914c1d54, 949b55fb8); desktop Rust
  wiring pending.
- Decision: pinned by default, escalate one rung on failure, never sideways or down.
- Why: cache continuity is money and consistency; quality moves only up.
- Tradeoff: a conversation that started on a small model stays there until something fails.
- Reversibility: high; a router input.
- Revisit trigger: measured cache hit data shows pinning is not the cheaper choice for a task family.

## D-2026-09-05-05 Registry onboarding of gateway catalogs

- Question: how new models and gateways enter the system without app code.
- Evidence: 428 models fetched from a gateway's public endpoint, 79 excluded by the retired and stale
  family deny set, 349 kept, merged additively at compile time; gateways.json plus a factory adapter
  covers OpenAI and Anthropic compatible endpoints (137874204, 5fbce2ad6, ed108d8e6).
- Decision: script owned synced catalogs merged under curated entries; gateways declared in data;
  the integrity guard's deny set applies at sync time.
- Tradeoff: heuristic quality and speed fields on synced entries until evaluated.
- Reversibility: high.
- Revisit trigger: the registry schema gains evaluation driven promotion.

## D-2026-09-05-04 Sign in and sign up shape

- Question: what the auth pages should look like.
- Evidence: measured ChatGPT auth pages (providers first as 52px pills, 32px heading, one switch
  line, muted footer); Claude leads with a provider button and a code step.
- Decision: our own components on the identity port's client hooks, provider catalogue in
  client-runtime, same design on web and the desktop shell (a62853607, 95b3244d3, 9031a173c).
- Reversibility: medium (vendor hooks isolated in one adapter file).
- Revisit trigger: a second identity provider lands.

## D-2026-09-05-03 Model selector

- Question: how hundreds of models should feel simple while power users keep control.
- Evidence: pending Stage 1 market research; the lead observed both leaders expose few models with
  effort or mode controls, a coding tool exposes a provider grouped catalogue with favourites and
  model cards; ours lists models flat with a switch dialog (removed in 0c2b851c7).
- Current implementation: flat list with search, effort row and capability glyphs.
- Options: modes over models; provider grouped catalogue behind an advanced view; intent first with
  Auto and a small curated set, catalogue behind a disclosure.
- Decision: deferred until the market and economics docs land; the earlier grouped picker brief is
  a candidate, not a plan.
- Revisit trigger: Stage 2 synthesis.

## D-2026-09-05-02 Review gate for visible UI

- Decision: no visible UI commits before the lead's screenshot review; briefs carry the gate first
  and tie commits to an approval message (two breaches today, corrected post hoc).
- Revisit trigger: none.

## D-2026-09-05-01 Guards run against the worktree

- Question: why clean pushes fail.
- Evidence: nine push attempts today failed on other agents' in flight files (untracked docs in a non
  tier folder, an unwired module, a root capture folder, a package without its registrations).
- Decision: push at quiet points; briefs name the registrations a new package or doc needs; consider
  a tracked only mode for the worktree scanning guards.
- Revisit trigger: the tracked only mode lands or pushes keep failing on WIP.
