# Model selection

Status: Current
Owner: Provider/platform
Last updated: 2026-12-29

What changes when a person changes the model, on each surface: provider and route, credentials,
capabilities, context, conversation state, attachments, memory, tools, agents, usage and the Free
stop, plans, errors and fallback, logs and analytics, and the other surfaces. This page traces the
decision through the code. It does not restate the policies it touches:

- Route admission, ranking, failover and billing by model: [`provider-routing.md`](provider-routing.md).
- One web chat turn end to end on the main endpoint: [`chat-turn-pipeline.md`](chat-turn-pipeline.md).
- Trust boundaries (Local, BYOK, Managed Cloud): [`trust-boundaries.md`](trust-boundaries.md).
- What a model, a route, a family slot and a plan table are: [`model-registry.md`](model-registry.md).
- Catalog, family slots, Auto stages and the per-app capability and tool table:
  `knowledge-base/40-systems/model-catalog-and-routing.md` ("Differences between apps").

The code on `main` was read on 2026-12-26, and part of it is not deployed yet. Citations name a file and a
function, constant or component, never a line, because lines move. Each claim carries its basis:
**code** (read for this page), **decision** (record id), **inferred** (reasoned from code, or a
search that found nothing; not run) or **unknown** (not traced). No claim on this page was verified
in a running app; no evidence record exists for the model-switch journey on any surface.

## Intended behaviour

| Rule                                                                                                                                                                                                                               | Source                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Three ways to pick: Auto model and route; a named model with an automatic route; a named model with a named route. A named model or route is never silently replaced; when nothing eligible remains the person gets a clear error. | D-2026-11-30-03                               |
| The picker and the backend read the same availability; no capability is advertised that the route lacks; no upgrade is offered when upgrading would not help.                                                                      | D-2026-11-30-11                               |
| Free's Auto stays on the everyday class and falls back to the Anthropic everyday family when the OpenAI route is unavailable; Free reaches the open-weight family only by picking it.                                              | D-2026-12-01-04 and its 2026-12-02 settlement |
| A Free account that bought credits may pick models Free does not include; the credits pay for those turns.                                                                                                                         | D-2026-12-24-06                               |
| Past the proprietary share, a picked model runs only on usage credits; Auto never spends credits on a model nobody picked.                                                                                                         | D-2026-12-01-08                               |
| A limit notice names the reset time and never leaves Upgrade as the only way on.                                                                                                                                                   | D-2026-12-01-06                               |
| Free acceptance: Auto answers on the everyday class; the picker offers only Free models and shows the rest locked with the plan; a locked pick sends nothing.                                                                      | `docs/product/requirements.md` section 23.4   |
| Nothing moves a Local chat to BYOK or Managed Cloud without an explicit, consented fork.                                                                                                                                           | AGENTS.md section 6                           |
| Capabilities come from shared metadata, never from a model name; search, memory, MCP and code execution come from a route or the harness.                                                                                          | AGENTS.md section 10; `provider-routing.md`   |
| A capability that differs between surfaces is recorded in `audit/ledger/feature-surface-map.json`.                                                                                                                                 | AGENTS.md section 3                           |

## Plans, Auto and the picker choices

All of this is catalog data in `packages/ai/model-registry/catalog/routing-policies.json` (the
`auto` block) read by `packages/ai/routing`; none of it is restated in surface code. **code**

- **Plan to routing tier.** Routing knows five tiers: `free`, `premium`, `max`, `enterprise`
  and `byok` (labels in `BILLING_PLAN_PRICING`,
  `packages/contracts/types/src/billing-catalog.ts`), and Ultra, Team and Team Premium
  route as `max`, `premium` and `max` (`ROUTING_TIER_BY_PLAN` in `packages/ai/routing/src/auto.ts`).
- **Slots a plan reaches.** `tierAllowedSlots` lists them per tier; Free has four: two slots on the
  OpenAI fast family, one on the Anthropic fast family and one open-weight flash slot
  (`tierAllowedSlots` in `routing-policies.json`). `tierFallbackSlots` ends each
  managed tier's Auto list: it is the fast Anthropic slot, which Auto reaches only when the routes before
  it cannot answer (D-2026-12-29-03; `fallbackCandidateSlots` in `packages/ai/routing/src/auto.ts`). `pickOnlySlots`
  keeps the two Qwen pick-only slots (`fast_qwen`, open-weight, and `advanced_qwen`, not
  open-weight in `models.curation.json`) out of Auto (`routing-policies.json`), so Free reaches
  the open-weight family only by picking it (D-2026-12-01-04).
- **Bought credits on Free.** A Free account with a credit balance can pick a model above its plan,
  and the turn then runs under the credit plan (`turnNeedsCredits` and `creditsPayForTurn` in
  `apps/web/app/api/llm/v1/chat/completions/lib/credit-turn.ts`, `CREDIT_MODEL_TIER` in
  `billing-catalog.ts`). Auto on Free stays on Free's models. Implemented on main, switched off until
  the release switch behind `payPerUseReleased` is on
  (`apps/web/lib/services/prepaid-credit-service.ts`), and it needs a migration that production does
  not have yet.
- **Family slots.** A slot names a `family:<provider>/<family>` reference, and
  `packages/ai/model-registry/catalog/model-families.json` owns which model is live in each family,
  and its promotion record. Every fallback chain is empty today. A family change therefore reaches
  every slot, plan and surface with no surface edit, each at its own next release.
- **Auto and its bands.** The aliases are Auto plus one per band (economy, balanced, premium,
  `profileOrder`), and `tierMaximumProfiles` caps the band per tier: economy for Free,
  balanced for Premium, premium for Max, Enterprise and BYOK.
- **Choices under Auto.** `packages/contracts/types/src/routing-profile-choice.ts` defines Auto,
  Fast (`speed`, the economy band), Best (`quality`, the premium band) and Economy (`cost`, the
  economy band). The server maps the choice to its band alias (`autoAliasForRoutingProfile`) and,
  for Fast only, puts the fastest slots first (`speedFirstSlots`,
  `packages/ai/routing/src/speed-first-slots.ts`). On Premium, Best asks for a band above the
  plan's cap, and the resolver clamps the requested band to the tier's maximum (`clampProfile` in
  `auto.ts`), so Best on Premium runs on the balanced band. A chat saved on a tier alias
  (`auto-premium`, `auto-economy`) opens on Auto and restores its choice
  (`routingProfileChoiceForAlias`).
- **The web picker (D-2026-12-12-05 to 08).** `ComposerFooter.tsx` in
  `apps/web/features/chat/components/Composer/` opens with a title, a search field and one collapsed
  Filters row. Auto comes first, then the free models, then on a paid plan one row per provider with
  the rest behind it. Fast is no longer a row: it is a filter named Quick, shown only on a paid plan
  while Auto is selected, and it sets the same `speed` choice. Best and Economy are not offered but
  stay valid for a stored choice, a saved chat and API callers. All models opens the catalogue
  (`ModelCatalogue.tsx`), where a model above the plan is shown locked with the plan's name. Free and
  signed-out people see Auto and the free models, and reach the rest through All models. Local models
  appear where the host has them. `effectiveRoutingProfile` gives the label and the request one value:
  Auto until a paid plan is known.
- **What a new chat opens on.** `use-new-chat-default-model.ts` resolves it once: the person's last
  choice (model and routing choice, recorded by the model store's setters through
  `last-picked-model.ts` on any page), else a running promotion, else the default saved in settings,
  else Auto. A model the app set for a chat, a project or a plan correction is never taken as a
  choice. A project that names a default model decides the model; the routing choice is still the
  last pick.
- **A chat's routing choice.** It is saved with the chat in its existing `model` field, so it
  follows the chat to every device and survives sign-out with no new column: Best is
  `auto-premium`, Fast and Economy share the economy band and are `auto-economy`, Auto is `auto`
  (`conversationModelForRoutingChoice`; read back by `routingProfileChoiceForAlias`, where
  `auto-economy` reads as Fast, so a chat an API caller saved as Economy opens as Fast: same band,
  only the slot order differs). Every path that creates a chat (the first message, voice, image,
  video, retry) saves it through `savedModelForNewChat`, and picking Auto or Fast in a chat, in the
  picker or in voice settings, saves the chat's model and then applies the choice
  (`applyRoutingChoice`), so a failed save changes nothing. A chat with no saved model runs on Auto.
  Voice settings offer the same two choices as the picker (`PICKER_ROUTING_CHOICE_OPTIONS`) and a
  stored Best or Economy is shown as it is. The default for a new chat is the person's last choice
  (`last-picked-model.ts`: this device, kept across tabs by the storage event and, like the model
  store, erased on sign-out); saving a default in Settings writes that same default. Mobile, Chrome,
  VS Code and the CLI follow under `PICKER-AUTO-FAST-OTHER-SURFACES-01`; mobile keeps
  D-2026-11-12-07 until then.
- **Three meanings of "fast".** First, the picker's Quick filter, which is the `speed` routing choice
  above and costs nothing extra. Second, `fast`, a family tier in `model-families.json`. Third, Fast
  mode, which asks a provider for its faster and dearer serving tier on the picked model, on paid
  plans only, billed to usage credits (`fastTierFor` and `fastModeRefusal` in `request-processor.ts`,
  the pill in `ComposerFooter.tsx`). Fast mode is Implemented on main and offered nowhere today: the
  pill shows only for a model whose catalog row has `fastTier`, and none has (D-2026-12-23-02). An
  API request that asks for it is refused with a plain message. Whether it may come back under that
  name is open question 27 (gap 12).

## Dependency diagram

Dashed edges are not traced in code (**unknown**).

```mermaid
flowchart TD
  Pick[Person changes the model] --> Client{Surface}
  Client -->|web and hosted desktop| WebStore[Web model store and conversation PATCH]
  Client -->|mobile| MobileResolve[Phone runs the TS resolver and sends the chosen model, or Auto on Free]
  Client -->|Chrome| ChromeResolve[Extension runs the TS resolver, Auto stays Auto]
  Client -->|VS Code| VsGuard[Trust boundary, plan lock and switch-loss checks]
  Client -->|CLI| CliSwitch[Session switch inside its trust mode]
  WebStore --> Endpoint{Is the model a provider offering key}
  MobileResolve --> Endpoint
  Endpoint -->|yes| FreeQuota[Free-quota completions route]
  Endpoint -->|no| Server
  ChromeResolve --> Server
  VsGuard -.->|managed chat send| Server
  CliSwitch -->|managed| Server
  CliSwitch -->|own key or local| Rust[Rust resolver and provider adapters]
  FreeQuota --> FreeQuotaChecks[Offering decision, plan, training, image, daily share, named alternative]
  Server[Chat completions request processor] --> Defaults[Workspace default, Free default, promotion swap, agent model]
  Defaults --> Admission[resolveAutoRoute with plan, policy, region, training, kill switches]
  Admission --> Caps[Capability checks: vision, tools, research, context window]
  Admission --> Usage[Reservation, proprietary share, Free stop]
  Admission --> Trace[Routing decision trace and logs]
  Caps --> Dispatch[Provider adapter on the admitted route]
  Usage --> Dispatch
  Dispatch --> Failover[Managed failover, on Free only for Auto or in the Free lane]
  Dispatch --> Prompt[System prompt names the serving model and who chose it]
  Dispatch --> Persist[Assistant row stores requested and served model]
  Persist -.-> Others[Other surfaces reading the conversation model]
```

## As implemented, per surface

### Web (and the public Desktop, which shows the hosted web app)

1. **Picker list.** Built once from the catalog for the `web/cloud-chat` profile at the Max tier,
   plus the Auto profiles and grey coming-soon rows (`buildAvailableModels` in
   `apps/web/shared/stores/model-store.ts`). It reads catalog tier access, not route admission
   (region, qualification, kill switches), so it can offer a model the server refuses (**inferred**;
   matches `WEB-PICKER-OFFERS-UNSERVABLE-MODELS`). The All models list comes from the server, which
   does ask admission (`apps/web/lib/server/model-catalogue.ts`). Locks come from `modelLock`
   (`apps/web/features/chat/lib/model-plan-admission.ts`). **code**
2. **Before the switch.** `evaluateModelCompatibility` checks history fit, images, tools and
   attachments against the target (`apps/web/features/chat/components/Composer/model-compatibility.ts`)
   and `handleSelectModel` in `ComposerFooter.tsx` asks first when anything blocks. A line says that
   switching starts a new prompt cache when earlier turns hold one (`CACHE_RESET_HINT_TEXT`). **code**
3. **Local and own-key modes.** The composer recognises the `Local` and `DirectByok` provider modes
   (`apps/web/features/chat/components/Composer/ChatComposerNew.tsx`). Local mode exists only when the
   host shell is the Tauri build (`HostShell` in
   `packages/contracts/local-runtime/src/host-bridge.ts`); there, leaving a model running on the Mac
   goes through the fork dialog (`apps/web/features/chat/hooks/useLeaveLocalModel.tsx`). The public
   Electron app refuses on-device inference for chat (`LOCAL_INFERENCE_UNSUPPORTED` in
   `apps/desktop/electron/runtime/dispatcher.ts`). **code**. How a `DirectByok` turn is sent from web
   was not traced (**unknown**).
4. **Conversation state.** In a saved conversation the pick is written to the server first
   (`handleConversationModelChange` in `apps/web/features/chat/pages/WebChatPage.tsx`); a model change
   clears the pinned route (`selectedRouteId` in
   `apps/web/app/api/chat/conversations/[id]/route.ts`). Opening a conversation restores its model and
   says so when it was retired (`describeModelSubstitution` in `model-store.ts`). A project default
   applies to new chats (`activeProjectDefaultModelId` in `WebChatPage.tsx`). The last pick lives in
   browser storage only (`apps/web/features/chat/lib/last-picked-model.ts`), so it does not follow the
   person to another browser or app (**inferred**). Thinking is the person's choice and has its own
   store. **code**
5. **Free on the client.** A Free selection outside the Free set is reset to the Free default
   (`selectableOnFree` in `WebChatPage.tsx`), unless bought credits can pay. The hosted desktop's task
   runner keeps its own copy of that rule, which leaves out the promoted model and credits
   (`apps/web/features/desktop-host/lib/desktop-chat-model.ts`). **code**
6. **Endpoint.** The model picks the endpoint: a provider offering key goes to
   `/api/models/free-quota/completions`, everything else to `/api/llm/v1/chat/completions`
   (`chatCompletionEndpoint` in `apps/web/features/chat/lib/free-quota-selection.ts`). **code**
7. **Request.** The body carries `model` and an optional `routing_profile`; no route id is sent, the
   server reads the conversation's pinned route. The served model comes back in `X-AGI-Resolved-Model`
   and relabels the answer whenever it differs (`apps/web/lib/hooks/useChatStream.ts`). **code**

### Server, main endpoint (`/api/llm/v1/chat/completions`)

Used by web, mobile and Chrome for every model that is not a provider offering, and by the CLI's
managed session (`managed_chat_endpoint` in `apps/cli/src/models/streaming.rs`). Names below are in
`apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts` unless another file is given.
Order matters: each step can replace Auto, or a named promoted model, with a concrete model before
routing.

| Concern                      | What the selection changes                                                                                                                                                                                                                                                                                                                                                                                                                                    | Evidence                                                                                                                                                                                                | Basis                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Defaults that replace Auto   | In order: the workspace default model, when it is live, the workspace policy allows it and Auto may choose its provider (a retired one answers on its successor, and otherwise the turn stays on Auto); the Free default (the `free_workhorse` slot) unless the region refuses it, when the turn stays Auto; the training opt-out swap; an agent's model, only while the request is still Auto (a shared agent's only when Auto may choose its provider)      | `applyWorkspaceDefaultModel`, `applyFreePlanDefaultModel`, `freeModelRefusedInRegion`; `agentModelFor` in `apps/web/lib/agents/agent-turn-config.ts`                                                    | code                                  |
| Named promoted model         | A Free account that names the promoted model while the promotion does not cover the turn is answered on the Free default; the row keeps the picked model as requested; no fallback reason is set for this swap                                                                                                                                                                                                                                                | `selectedModel` beside `namesFreeModelPromotionModel` (`apps/web/lib/server/free-model-promotion.ts`); `assistant-turn-persistence.ts`                                                                  | code; no fallback reason **inferred** |
| Bought credits on Free       | A model above Free is paid for by credits when the release switch is on and the account holds a balance; otherwise the plan refusal below applies                                                                                                                                                                                                                                                                                                             | `creditsPayForTurn` in `credit-turn.ts`                                                                                                                                                                 | code                                  |
| Provider and credentials     | Managed trust mode only on this endpoint; the candidate providers are those with a managed key, filtered by the training opt-out                                                                                                                                                                                                                                                                                                                              | `buildManagedCloudRoutingRequest` in `apps/web/lib/server/managed-cloud-routing/routing-request.ts`                                                                                                     | code                                  |
| Admission                    | `resolveAutoRoute` judges plan, workspace route policy, region, retention, training and kill switches; a weakly classified Auto turn is demoted below premium; the decision is persisted as a trace                                                                                                                                                                                                                                                           | `demoteLowConfidencePremiumSelection`, `buildWebCloudAutoRoutingRequest`, `persistRoutingDecision`                                                                                                      | code                                  |
| Refusals for a named model   | A retired model is refused first, and the answer names its successor when the plan includes it. Then in order: the workspace rule that blocked it; training; region; a model not on the plan names the plan; a model only a kill switch stops says the problem is ours; otherwise `model_route_unavailable`                                                                                                                                                   | `retiredModelResponse`, `workspacePolicyRefusalFor`, `modelMayTrainRefusal`, `modelNotAvailableInRegionResponse`, `modelNotOnPlanResponse`, `modelRoutePausedResponse`, `modelRouteUnavailableResponse` | code                                  |
| Capabilities and attachments | Images to a model that cannot read them are refused (`model_no_vision`), and so are too many images for the route; connector tools need a model that takes tools; research needs the capability and the window                                                                                                                                                                                                                                                | `turnCarriesImagesTheModelCannotRead`, `maxImagesPerRequest`, `explicitModelCallsTools`, `researchModeAllowed`                                                                                          | code                                  |
| Context                      | The smallest of the model's window, the plan's cap and, on some plans, the price step bounds the turn. A long message is refused with `message_too_long`; a full chat offers a new one or is compacted, by plan                                                                                                                                                                                                                                               | `resolveChatContextBudget` in `packages/contracts/types/src/chat-context-budget.ts`; `messageTooLongResponse`, `contextWindowFullResponse`                                                              | code                                  |
| Memory                       | Loaded by the person's memory and personalization choices; the model plays no part                                                                                                                                                                                                                                                                                                                                                                            | `chatTurnMemoryFor`                                                                                                                                                                                     | inferred                              |
| Helper calls                 | Titles, follow-up questions, memory updates and summaries of a chat first try a small model of the provider that the chat's model belongs to, when that provider has one among the slots helpers may use. When it has none, or that model cannot answer, another provider writes them (`LEGAL-HELPER-CALL-PROVIDERS-01`)                                                                                                                                      | `utilitySlotsBeside` in `apps/web/lib/server/managed-cloud-routing/admission.ts`                                                                                                                        | code                                  |
| Agent behaviour              | The system prompt names the serving model and whether the person, Auto, the workspace or the app chose it                                                                                                                                                                                                                                                                                                                                                     | `ModelSelection` and `servingModelFor` in `capability-preamble.ts`; the text in `apps/web/lib/prompts/chat-system-prompt.ts`                                                                            | code                                  |
| Usage and the Free stop      | Proprietary-share narrowing applies to Auto only, and when it leaves Auto no model the refusal names the spent share and the workspace rule that excludes the rest (`auto-refusal.ts`); a picked model past the plan is refused with the alternative named, never swapped; Free windows stop the turn; the shared Free lane stops it with a Retry-After header                                                                                                | `withProprietaryShareSpent`, `unaffordablePickResponse`, `freeTrialBudgetReachedResponse`; `buildFreeCapacityUnavailableResponse` in `apps/web/lib/services/free-lane/stage.ts`                         | code                                  |
| Errors and fallback          | On Free outside the Free lane, a turn left to Auto is routed as Auto again with the Free default first: it tries that model's other route, then the Anthropic everyday family. Any other Free turn gets no failover routes; only a promoted turn may move, once, to the Free default. On every plan a pinned route is never left. An exhausted account moves Auto once to another model and, except on a Free turn, a pick to another route of the same model | `freeAuto`, `freeAutoRoutingRequest`, `failoverRoutes`; `turnIsAuto`, `billingRotationScope` and `promotionFallbackAttempt` in `managed-failover.ts`                                                    | code                                  |
| Persistence and labels       | The assistant row stores the requested model (the picked one when a promotion substituted) and the served model; usage is labelled by model                                                                                                                                                                                                                                                                                                                   | `requestedModel` in `assistant-turn-persistence.ts`; `provider-routing.md` (billing follows the model)                                                                                                  | code                                  |
| Logs and analytics           | Structured logs for Auto resolution and refusals; `routing_decision_traces`. No client analytics event fires on a model change                                                                                                                                                                                                                                                                                                                                | `persistRoutingDecision`; a search of apps and packages found no such event                                                                                                                             | code; analytics **inferred**          |

`credit-turn.ts`, `capability-preamble.ts`, `managed-failover.ts` and `assistant-turn-persistence.ts`
sit next to `request-processor.ts`.

### Server, free-quota endpoint (`/api/models/free-quota/completions`)

Used by web and mobile when the picked model is a provider offering key. `chat-turn-pipeline.md`
does not cover it. Handler: `apps/web/lib/server/free-quota-turn.ts`. **code** unless marked.

- **It serves nothing today.** Every offering is refused because its provider is held; see
  [`free-quota-models.md`](../runbooks/free-quota-models.md).
- **Before the handler.** CSRF, active account, rate limit, request schema, and a refusal for a
  conversation kept out of training (`apps/web/app/api/models/free-quota/completions/route.ts`).
- **Refusals.** Web search or fetch, a provider that may train when the person opted out, a plan
  the offering does not admit, and an image the offering cannot read are refused before any
  provider request (`serveFreeQuotaTurn`).
- **Limits.** A refused or exhausted offering names an alternative Free model, falling back to the
  Free default for a text chat; a per-account daily share is required and enforced, with the reset
  time.
- **Persistence.** `serveFreeQuotaTurn` persists the assistant row only when a `freeAuto` argument
  is passed, and the route never passes one. Where the assistant row of a free-quota turn is saved was not traced
  (**unknown**).
- **Not traced:** context limits, memory beyond the memory command reader
  (`readFreeQuotaMemoryCommand`), tools, the system prompt, logs beyond the refusal lines, and usage
  labelling (**unknown**).

### Mobile

- The picker store persists locally and starts on a local model
  (`DEFAULT_LOCAL_MODEL_ID` in `apps/mobile/src/features/model-picker/store.ts`). A Free
  account starts its Cloud chats on Auto and keeps a model the person picks; on another plan the
  default is the plan's catalog default (`getDefaultCloudModelIdForTier` in
  `apps/mobile/src/features/model-picker/service.ts`). **code**
- A conversation's mode fixes the boundary: a Cloud model in a Local chat, or a local model in a
  Cloud chat, is refused with an instruction to start a separate chat (`executionModeForConversation`
  in `apps/mobile/stores/chat/chatExecutionStore.ts`). **code**
- A provider offering key goes to the free-quota endpoint with its own attachment check
  (`isFreeQuotaChat` in the same file; `apps/mobile/services/streaming.ts`). **code**
- For any other Cloud turn the phone runs `resolveAutoRoute` itself with
  `fallbackToAutoForCapabilityMismatch: true` (`resolveMobileCloudDispatch` in
  `apps/mobile/src/features/chat/utils/cloudDispatchRouting.ts`). For a named model it sends the
  model that came out; the receipt then gives the reason, including "the model you picked cannot
  handle this request" (`autoRouteReceipt` in
  `apps/mobile/src/features/chat/components/MessageBubble.tsx`;
  `packages/contracts/types/src/auto-route-explanation.ts`). For Auto it sends Auto, so the server
  chooses and can move to another model; the phone's own answer only sizes the turn's options,
  and finding none does not stop the turn, except a picture, which goes to the media path
  (`isAutoSelection` in `chatExecutionStore.ts`). **code**
- Switching provider inside a chat below Max asks for a new chat (`guardProviderSwitch` in
  `apps/mobile/src/features/model-picker/tierGuard.ts`). **code**
- On Auto the reply takes the name of the model the server says is answering, from the
  resolved-model header and again when a later step changes it (`onServedModel` in
  `apps/mobile/services/streaming.ts`). For a named model the phone reads it only together with a
  fallback reason (`readModelSubstitution` in
  `apps/mobile/src/features/chat/utils/fallbackNotice.ts`). **code**
- **Not traced:** how the conversation's model is saved, context limits, memory, tools, the Free
  stop display and logs (**unknown**).

### Chrome

- The model list and Auto profiles come from `/api/llm/v1/models` and `/api/usage`
  (`getManagedModelAccess` in `apps/extension/src/features/cloud-bridge/freeTrialClient.ts`); a pick
  outside the admitted list is refused before sending (`model_not_admitted` in
  `apps/extension/src/features/cloud-bridge/managedChatHandler.ts`). **code**
- The extension resolves the route with capability fallback on (`resolveChromeManagedChatRoute` in
  `apps/extension/src/features/cloud-bridge/managedChatRouting.ts`), sends Auto as Auto, and sends the
  routed model for a pick, so a capability mismatch replaces the pick (`executeChromeManagedChat`).
  The answer shows the reason only as a receipt or tooltip (`explainAutoRouteReason` in
  `apps/extension/src/features/side-panel/bubbles.ts`). **code**
- **Not traced:** conversation state, context limits, memory, tools, the Free stop display and logs
  (**unknown**). Chrome has no own-key or local mode.

### VS Code

- `agi-workforce.selectModel` builds its list from the plan tier, the active route and the models
  on the machine (`apps/extension-vscode/src/core/commandSetup.ts`). It refuses a model across the
  chat's trust boundary, offers unlock for a plan-locked model, gates a provider change inside a chat
  below Max with an Upgrade prompt, warns of what the new model loses, and scopes the change to the
  chat (`guardProviderSwitch` in `apps/extension-vscode/src/integrations/providerSwitchGuard.ts`;
  `canSwitchProviderInThread` in `packages/contracts/types/src/design-system/user-identity.ts`).
  **code**
- Cloud utility requests post to the managed endpoint with the model in the body
  (`apps/extension-vscode/src/utils/api.ts`). Whether the chat send uses the same path, and how it
  carries the selected model, was not traced (**unknown**).
- **Not traced:** own-key and local sends, context limits, memory, tools, the Free stop and logs
  (**unknown**).

### CLI

- `/model` switches inside the session's trust mode (`apps/cli/src/repl/slash_commands.rs`); without
  an argument it points to the interactive picker, which was not traced. A Managed session keeps a
  model its plan runs on the account (`switch_model_on` in `apps/cli/src/agent/mod.rs`), and a model
  that would cross to another mode is refused for an established session (`switch_to_route`). A Local
  session may select a cloud model, and the send is then blocked with the reviewed continuation
  command. A Managed session posts to `/api/llm/v1/chat/completions`. Routing uses the Rust resolver,
  which has no organisation policy source (`POLICY-CLIENT-ROUTE-POLICY-01`). **code**
- **Not traced:** the Rust resolver itself, context limits, memory, tools and the Free stop
  (**unknown**).

### Other surfaces

Web restores a conversation's saved model when it opens one. Whether
mobile, Chrome, VS Code or the CLI read that saved model when they open the same conversation was
not traced (**unknown**). Per-surface capability and tool differences are in the knowledge-base
page named at the top.

## Gaps

1. **Not every Free turn has a second model.** Auto on Free now has one (Implemented on main with tests,
   not deployed). A client that sends the Free default by its id is read as a pick and gets no other
   route. Web, Chrome and mobile now ask for Auto where they, not the person, choose
   (`WEB-FREE-MODEL-ID-NO-FALLBACK-01`); a browser or phone that kept the id from an earlier version
   still sends it until the person picks again. An Auto turn also keeps its model when
   its chat is pinned to a route, when its region or its training setting already moved it (`freeAuto`
   in `request-processor.ts`), when its prompt is long enough for the second model's higher price
   step (`pricingStepsUpForPrompt` in `packages/ai/routing/src/auto.ts`), when the call could cost
   more than the turn holds on Free (`withinFreeHold` in `managed-failover.ts`), or when an operator
   paused that provider for Free (`providersPausedForFree` in
   `apps/web/lib/early-access/free-usage-program.ts`). The Free lane is
   off unless `AGI_FREE_LANE_MODE` turns it on (`apps/web/lib/services/free-lane/mode.ts`); the
   deployed mode is **unknown**.
2. **Mobile sends Auto as a pick on paid plans.** The server then reads the turn as the person's choice: the
   prompt says the user selected the model, proprietary-share narrowing is skipped, a costly turn
   is refused instead of downgraded, and failover never changes model (**inferred** from `chat-system-prompt.ts`, `withProprietaryShareSpent` and `failoverRoutes`).
3. **A named pick is replaced on mobile and Chrome** when it lacks a capability; web refuses it.
   D-2026-11-30-03 asks for the refusal (`CLIENTS-CLIENT-SIDE-MODEL-SUBSTITUTION-01`).
4. **A named promoted model is replaced on the server** once the promotion does not cover the turn.
   Web relabels the answer from `X-AGI-Resolved-Model`; mobile shows nothing because no fallback
   reason is set (**inferred**). D-2026-11-30-03 asks for a refusal or a disclosed swap.
5. **Mid-chat provider switching is gated to Max on mobile and VS Code only**, with no decision
   record and no row in `feature-surface-map.json`; VS Code's prompt offers Upgrade. The shared
   `packages/ui/unified-chat/src/components/ModelSelector.tsx` has the same gate, but no
   caller passes its upgrade handler (**inferred** from a search), so web and Chrome do not apply it.
6. **Two copies of the Free selectable rule** on the web client disagree (web step 5).
7. **The web picker reads catalog access, not admission** (web step 1).
8. **An agent's model is skipped** when a workspace default or the Free default has already
   replaced Auto (**inferred** from the order of the calls and `agentModelFor`).
9. **The new-chat default does not sync** between browsers and apps (**inferred**).
10. **No analytics** records a model change or a refused pick (**inferred**).
11. **The free-quota endpoint has no architecture page** beyond this section, and its assistant-row
    persistence was not located (**unknown**).
12. **Fast mode and the picker's Quick.** Fast mode, the provider's faster and dearer tier, is offered
    on no model today but its code remains. D-2026-11-28-14 says Fast never implies a provider's
    premium tier, so its name and return are open question 27 in `audit/decisions/open-questions.md`.
    The other apps do not yet offer Auto and Quick the way web does
    (`PICKER-AUTO-FAST-OTHER-SURFACES-01`).
13. **Not every app reads what the server says.** Only web reads the served-model frame, the
    usage-limit frame and the effort headers (`CLIENTS-SERVED-MODEL-AND-LIMIT-FRAMES-WEB-ONLY-01`).
14. **Chrome and the CLI can choose for Auto from the catalog they were built with.** An older Chrome
    build can refuse a message when none of its models is on the server's list. In a managed chat the
    CLI sends Auto itself (`request_model` in `apps/cli/src/agent/chat.rs`), but it names a model when it
    hands work to a cloud Code session (`cloud_code_model` in `apps/cli/src/lib.rs`) or runs a background
    trigger (`apps/cli/src/daemon.rs`), and the server may no longer serve that one
    (`AUTO-LOCAL-PICK-NOT-ON-SERVER-01`).

## Related documents

- [`model-registry.md`](model-registry.md) and [`model-lifecycle.md`](../runbooks/model-lifecycle.md):
  what a model row says and how it changes.
- [`credits.md`](credits.md) and [`billing-and-pricing.md`](billing-and-pricing.md): how credits and
  plan usage are charged.
