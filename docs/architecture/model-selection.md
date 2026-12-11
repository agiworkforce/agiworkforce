# Model selection

Status: Current
Owner: Provider/platform
Last updated: 2026-12-09

What changes when a person changes the model, on each surface: provider and route, credentials,
capabilities, context, conversation state, attachments, memory, tools, agents, usage and the Free
stop, plans, errors and fallback, logs and analytics, and the other surfaces. This page traces the
decision through the code. It does not restate the policies it touches:

- Route admission, ranking, failover and billing by model: [`provider-routing.md`](provider-routing.md).
- One web chat turn end to end on the main endpoint: [`chat-turn-pipeline.md`](chat-turn-pipeline.md).
- Trust boundaries (Local, BYOK, Managed Cloud): [`trust-boundaries.md`](trust-boundaries.md).
- Catalog, family slots, Auto stages and the per-app capability and tool table:
  `knowledge-base/40-systems/model-catalog-and-routing.md` ("Differences between apps").

Line numbers were read at commit `5a92ab1ae6` on 2026-12-04 and rechecked on 2026-12-05 at
`a331aff2e6`. Five cited files changed in between; the citations into `ChatComposerNew.tsx`,
`freeTrialClient.ts` and `commandSetup.ts` were moved to the 2026-12-05 lines, and the changes to
`WebChatPage.tsx` and `streaming.rs` sit below every line cited from them. Each claim carries
its basis: **code** (file:line read for this page), **decision** (record id), **inferred** (reasoned from code, or a
search that found nothing; not run) or **unknown** (not traced). No claim on this page was verified
at runtime; no evidence record exists for the model-switch journey on any surface. The picker
paragraphs of 2026-12-09 (Choices under Auto, the web picker, what a new chat opens on, a chat's
routing choice) cite files and symbols by name, read at the working tree of that day, so they do not
drift with line numbers.

## Intended behaviour

| Rule                                                                                                                                                                                                                               | Source                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Three ways to pick: Auto model and route; a named model with an automatic route; a named model with a named route. A named model or route is never silently replaced; when nothing eligible remains the person gets a clear error. | D-2026-11-30-03                               |
| The picker and the backend read the same availability; no capability is advertised that the route lacks; no upgrade is offered when upgrading would not help.                                                                      | D-2026-11-30-11                               |
| Free's Auto stays on the everyday class and falls back to the Anthropic everyday family when the OpenAI route is unavailable; Free reaches the open-weight family only by picking it.                                              | D-2026-12-01-04 and its 2026-12-02 settlement |
| Past the proprietary share, a picked model runs only on usage credits; Auto never spends credits on a model nobody picked.                                                                                                         | D-2026-12-01-08                               |
| A limit notice names the reset time and never leaves Upgrade as the only way on.                                                                                                                                                   | D-2026-12-01-06                               |
| Free acceptance: Auto answers on the everyday class; the picker offers only Free models and shows the rest locked with the plan; a locked pick sends nothing.                                                                      | `docs/product/requirements.md` section 23.4   |
| Nothing moves a Local chat to BYOK or Managed Cloud without an explicit, consented fork.                                                                                                                                           | AGENTS.md section 6                           |
| Capabilities come from shared metadata, never from a model name; search, memory, MCP and code execution come from a route or the harness.                                                                                          | AGENTS.md section 10; `provider-routing.md`   |
| A capability that differs between surfaces is recorded in `audit/ledger/feature-surface-map.json`.                                                                                                                                 | AGENTS.md section 3                           |

## Plans, Auto and the picker choices

All of this is catalog data in `packages/ai/model-registry/catalog/routing-policies.json` (the
`auto` block) read by `packages/ai/routing`; none of it is restated in surface code. **code**

- **Plan to routing tier.** Routing knows six tiers: `free`, `basic`, `pro`, `max`, `enterprise`
  and `byok`. The Premium plan's stored key is `pro` (labels in
  `packages/contracts/types/src/billing-catalog.ts:179-219`), and Ultra, Team and Team Premium
  route as `max`, `pro` and `max` (`packages/ai/routing/src/auto.ts:740-743`).
- **Slots a plan reaches.** `tierAllowedSlots` lists them per tier; Free has four: two slots on the
  OpenAI fast family, one on the Anthropic fast family and one open-weight flash slot
  (`routing-policies.json:662`); Basic has six (`routing-policies.json:663-670`). `pickOnlySlots`
  keeps the two Qwen pick-only slots (`fast_qwen`, open-weight, and `advanced_qwen`, not
  open-weight in `models.curation.json`) out of Auto (`routing-policies.json:748`), so Free reaches
  the open-weight family only by picking it (D-2026-12-01-04). The knowledge-base page still says
  three slots for Free and five for Basic (`model-catalog-and-routing.md:167`); a correction to
  four and six is proposed to its owner.
- **Family slots.** A slot names a `family:<provider>/<family>` reference, and
  `packages/ai/model-registry/catalog/model-families.json` owns which model is live in each family,
  its promotion record and its fallback chain. A family change therefore reaches every slot,
  plan and surface at once, with no surface edit.
- **Auto and its bands.** The aliases are Auto plus one per band (economy, balanced, premium,
  `profileOrder`), and `tierMaximumProfiles` caps the band per tier: economy for Free and Basic,
  balanced for Premium, premium for Max, Enterprise and BYOK.
- **Choices under Auto.** `packages/contracts/types/src/routing-profile-choice.ts` defines Auto,
  Fast (`speed`, the economy band), Best (`quality`, the premium band) and Economy (`cost`, the
  economy band). The server maps the choice to its band alias (`request-processor.ts:4753`) and,
  for Fast only, puts the fastest slots first (`speedFirstSlots`,
  `packages/ai/routing/src/speed-first-slots.ts`). On Premium, Best asks for a band above the
  plan's cap, and the resolver clamps the requested band to the tier's maximum (`clampProfile`,
  `auto.ts:787`), so Best on Premium runs on the balanced band. A chat saved on a tier alias
  (`auto-premium`, `auto-economy`) opens on Auto and restores its choice
  (`routingProfileChoiceForAlias`).
- **The web picker (D-2026-12-02-25).** The first level is exactly Auto, Fast and More models
  (`apps/web/features/chat/components/Composer/ComposerFooter.tsx`). Fast is a paid-plan row;
  Free shows Auto and More models. Best and Economy are no longer rows but stay valid for a stored
  choice, a saved chat and API callers, and More models names a stored Best or Economy. More models
  opens the catalogue (`ModelCatalogue.tsx`): models in the plan can be used, higher ones read
  "Upgrade to use" with the plan's name and open the upgrade flow, which decides between purchase
  and waitlist. The free models, local models and Manage local models sit under More models.
  `effectiveRoutingProfile` gives the label and the send one value: Auto until a paid plan is known.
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
  composer or in voice settings, saves the chat's model and then applies the choice
  (`applyRoutingChoice`), so a failed save changes nothing. A chat with no saved model runs on Auto.
  Voice settings offer the same two choices as the picker (`PICKER_ROUTING_CHOICE_OPTIONS`) and a
  stored Best or Economy is shown as it is. The default for a new chat is the person's last choice
  (`last-picked-model.ts`: this device, kept across tabs by the storage event and, like the model
  store, erased on sign-out); saving a default in Settings writes that same default. Mobile, Chrome,
  VS Code and the CLI follow under `PICKER-AUTO-FAST-OTHER-SURFACES-01`; mobile keeps
  D-2026-11-12-07 until then.
- **Three meanings of "fast".** The Fast mode pill beside the picker asks a provider for its faster
  serving tier on the picked model, on paid plans only and billed to usage credits
  (`FAST_MODE_LABEL` and the pill in `ComposerFooter.tsx`; `request-processor.ts:2490-2529`). D-2026-11-28-14 says Fast never
  implies a provider's premium tier, so an explicit pill named Fast mode that requests one is an open
  conflict with the record (gap 12); Fast, the picker's row, is the `speed` routing choice above; and
  `fast` is a family tier in `model-families.json`. The knowledge-base page also names an
  unrelated "Instant" routing profile (`packages/ai/routing/src/profiles/index.ts`).

## Dependency diagram

Dashed edges are not traced in code (**unknown**).

```mermaid
flowchart TD
  Pick[Person changes the model] --> Client{Surface}
  Client -->|web and hosted desktop| WebStore[Web model store and conversation PATCH]
  Client -->|mobile| MobileResolve[Phone runs the TS resolver and sends the chosen model]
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
  Dispatch --> Failover[Managed failover, none for a Free turn outside the Free lane]
  Dispatch --> Prompt[System prompt names the serving model and who chose it]
  Dispatch --> Persist[Assistant row stores requested and served model]
  Persist -.-> Others[Other surfaces reading the conversation model]
```

## As implemented, per surface

### Web (and the public Desktop, which shows the hosted web app)

1. **Picker list.** Built once from the catalog for the `web/cloud-chat` profile at the Max tier,
   plus the Auto profiles and grey coming-soon rows (`apps/web/shared/stores/model-store.ts:139-209`,
   list call at 148). It reads catalog tier access, not route admission (region, qualification,
   kill switches), so it can offer a model the server refuses (**inferred**; matches
   `WEB-PICKER-OFFERS-UNSERVABLE-MODELS`). Locks come from `modelLock` (`apps/web/features/chat/lib/model-plan-admission.ts`) and the
   More models catalogue (`apps/web/features/chat/components/Composer/ModelCatalogue.tsx`). **code**
2. **Before the switch.** `evaluateModelCompatibility` checks history fit, images, tools and
   attachments against the target (`apps/web/features/chat/components/Composer/model-compatibility.ts:55-56,97`)
   and asks first when anything blocks (`ComposerFooter.tsx:1219-1243`); a warm prompt cache warning
   shows when prior turns hold one (`ComposerFooter.tsx:1840`). **code**
3. **Local and own-key modes.** The composer recognises `Local` and `DirectByok` provider modes
   (`apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2199-2216`). Local mode exists
   only when the host shell is the Tauri build (`packages/contracts/local-runtime/src/host-bridge.ts:690-692`);
   there, leaving a model running on the Mac goes through the fork dialog
   (`apps/web/features/chat/hooks/useLeaveLocalModel.tsx:31`). The public Electron app refuses
   on-device inference (`apps/desktop/electron/runtime/dispatcher.ts:3235-3242`). **code**. How a
   `DirectByok` turn is sent from web was not traced (**unknown**).
4. **Conversation state.** In a saved conversation the pick is written to the server first
   (`apps/web/features/chat/pages/WebChatPage.tsx:2283-2302`); a model change clears the pinned
   route (`apps/web/app/api/chat/conversations/[id]/route.ts:203-206,295,367`). Opening a
   conversation restores its model and says so when it was retired (`WebChatPage.tsx:2244-2254`,
   `model-store.ts:284-297`). A project default applies to new chats (`WebChatPage.tsx:2256-2273`).
   The new-chat default and last pick live in browser storage only (`model-store.ts:376-378`;
   `apps/web/features/chat/lib/last-picked-model.ts`), so they do not follow the person to another
   browser or app (**inferred**). Thinking stays the person's choice and is cleared only when the
   new model cannot reason (`model-store.ts:298-306`). **code**
5. **Free on the client.** A Free selection outside the Free set is reset to the Free default
   (`WebChatPage.tsx:1356-1376,1390-1400`). The hosted desktop's task runner keeps its own copy of
   that rule, which omits Auto and the promoted model (`apps/web/features/desktop-host/lib/desktop-chat-model.ts:11-20`). **code**
6. **Endpoint.** The model picks the endpoint: a provider offering key goes to
   `/api/models/free-quota/completions`, everything else to `/api/llm/v1/chat/completions`
   (`apps/web/features/chat/lib/free-quota-selection.ts:9-14`, called at
   `apps/web/lib/hooks/useChatStream.ts:5027`). **code**
7. **Request.** The body carries `model` and an optional `routing_profile`; no route id is sent, the
   server reads the conversation's pinned route (`useChatStream.ts:5029-5035,5103-5106`;
   `request-processor.ts:4891,8399`). The served model comes back in `X-AGI-Resolved-Model` and
   relabels the answer whenever it differs (`useChatStream.ts:5148-5151`). **code**

### Server, main endpoint (`/api/llm/v1/chat/completions`)

Used by web, mobile and Chrome for every model that is not a provider offering, and by the CLI's
managed session (`apps/cli/src/models/streaming.rs:509-519,565-566`). All paths below are in
`apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts` unless named. Order matters:
each step can replace Auto, or a named promoted model, with a concrete model before routing.

| Concern                      | What the selection changes                                                                                                                                                                                                              | Evidence                                                                                                   | Basis                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Defaults that replace Auto   | Workspace default model; Free default (the `free_workhorse` slot) unless the region refuses the free model, when the turn stays Auto; the training opt-out swap; an agent's model only while the request is still Auto                  | 4155-4162, 4578; 4241-4252, 4709-4720; `apps/web/lib/agents/agent-turn-config.ts:198-205`, applied at 5160 | code                                  |
| Named promoted model         | A Free account that names the promoted model while the promotion does not cover the turn is answered on the Free default; the row keeps the picked model as requested; no fallback reason is set for this swap                          | 4695-4706; `apps/web/lib/server/free-model-promotion.ts:253-264`; `assistant-turn-persistence.ts:317`      | code; no fallback reason **inferred** |
| Provider and credentials     | Managed trust mode only on this endpoint; the candidate transports are those with a funded managed key, filtered by the training opt-out                                                                                                | `apps/web/lib/server/managed-cloud-routing/routing-request.ts:94,156-192`; 5845-5847                       | code                                  |
| Admission                    | `resolveAutoRoute` judges plan, workspace route policy, region, retention, training and kill switches; a weakly classified Auto turn is demoted below premium; the decision is persisted as a trace                                     | 5676-5683; 5913-5935; 6007-6030                                                                            | code                                  |
| Refusals for a named model   | Workspace policy names the blocking dimension; region; a model not on the plan names the plan; otherwise `model_route_unavailable`                                                                                                      | 6071-6126; 3832-3851; 6199-6216                                                                            | code                                  |
| Capabilities and attachments | Images to a model that cannot read them are refused (`model_no_vision`); Free turns take text files only; connector tools need a model that takes tools; research needs the capability and window                                       | 6236-6247; 6005-6006; 4632-4634; 6375-6379                                                                 | code                                  |
| Context                      | Prompt estimates are capped at the model's window; an oversized message is refused with `message_too_long`                                                                                                                              | 2677-2683; 4280-4295, 8191                                                                                 | code                                  |
| Memory                       | Loaded by the person's memory and personalization choices; the model plays no part                                                                                                                                                      | 2988, 4570, 5450                                                                                           | inferred                              |
| Agent behaviour              | The system prompt names the serving model and whether the person, Auto, the workspace or the app chose it                                                                                                                               | `apps/web/lib/prompts/chat-system-prompt.ts:367-381`                                                       | code                                  |
| Usage and the Free stop      | Proprietary-share narrowing applies to Auto only; a picked model past the plan is refused with the alternative named, never swapped; Free windows stop the turn; the shared Free lane stops it with a Retry-After header                | 4389-4395; 7366-7376; 4064-4098; `apps/web/lib/services/free-lane/stage.ts:66-69,228-234`                  | code                                  |
| Errors and fallback          | A Free turn outside the Free lane gets no failover routes at all (Free Auto always is one); otherwise a pinned route is never left, an exhausted account moves a pick to another route of the same model and Auto once to another model | 8296-8301, 4727-4733; `managed-failover.ts:238-243,254-275`                                                | code                                  |
| Persistence and labels       | The assistant row stores the requested model (the picked one when a promotion substituted) and the served model; usage is labelled by model                                                                                             | `assistant-turn-persistence.ts:317`; `provider-routing.md` (billing follows the model)                     | code                                  |
| Logs and analytics           | Structured logs for Auto resolution and refusals; `routing_decision_traces`. No client analytics event fires on a model change                                                                                                          | 6218-6230; 6020-6030; a search of every app and package found none                                         | code; analytics **inferred**          |

`managed-failover.ts` and `assistant-turn-persistence.ts` sit next to `request-processor.ts`.

### Server, free-quota endpoint (`/api/models/free-quota/completions`)

Used by web and mobile when the picked model is a provider offering key. `chat-turn-pipeline.md`
does not cover it. Handler: `apps/web/lib/server/free-quota-turn.ts`. **code** unless marked.

- **Before the handler.** CSRF, active account, rate limit, request schema, and a refusal for a
  conversation kept out of training (`apps/web/app/api/models/free-quota/completions/route.ts:22-40`).
- **Refusals.** Web search or fetch, a provider that may train when the person opted out, a plan
  the offering does not admit, and an image the offering cannot read are refused before any
  provider request (`free-quota-turn.ts:727-771`).
- **Limits.** A refused or exhausted offering names an alternative Free model, falling back to the
  Free default for a text chat (`free-quota-turn.ts:780-803`); a per-account daily share is
  required and enforced, with the reset time (`free-quota-turn.ts:855-875`).
- **Persistence.** `serveFreeQuotaTurn` persists the assistant row only when a `freeAuto` argument
  is passed (`free-quota-turn.ts:722,1406-1438`), and the route never passes one
  (`route.ts:35-39`). Where the assistant row of a free-quota turn is saved was not traced
  (**unknown**).
- **Not traced:** context limits, memory beyond the memory command reader
  (`free-quota-turn.ts:150`), tools, the system prompt, logs beyond the refusal lines, and usage
  labelling (**unknown**).

### Mobile

- The picker store persists locally under `model-store` and starts on a local model
  (`apps/mobile/src/features/model-picker/store.ts:164-170,316`). The default cloud model for a
  plan is the plan's catalog default (`apps/mobile/src/features/model-picker/service.ts:236-241`). **code**
- A conversation's mode fixes the boundary: a Cloud model in a Local chat, or a local model in a
  Cloud chat, is refused with an instruction to start a separate chat
  (`apps/mobile/stores/chat/chatExecutionStore.ts:2207-2240`). **code**
- A provider offering key goes to the free-quota endpoint with its own attachment check
  (`chatExecutionStore.ts:2209-2210,2346-2371,3315-3334`; `apps/mobile/services/streaming.ts:834-862`). **code**
- For any other Cloud turn the phone runs `resolveAutoRoute` itself with
  `fallbackToAutoForCapabilityMismatch: true`
  (`apps/mobile/src/features/chat/utils/cloudDispatchRouting.ts:52-105`) and sends the model it
  chose, for Auto too (`chatExecutionStore.ts:2372-2409,3316,3336`). The receipt says "Auto chose"
  with the reason, including "the model you picked cannot handle this request"
  (`apps/mobile/src/features/chat/components/MessageBubble.tsx:820-832`;
  `packages/contracts/types/src/auto-route-explanation.ts:10`). **code**
- Switching provider inside a chat below Max asks for a new chat
  (`apps/mobile/src/features/model-picker/components/ModelPickerSheet.tsx:552-559`). **code**
- Mobile reads the served model only together with a fallback-reason header; with no fallback
  reason it reads nothing (`apps/mobile/src/features/chat/utils/fallbackNotice.ts:14-19`, called at
  `streaming.ts:761`). **code**
- **Not traced:** how the conversation's model is saved, context limits, memory, tools, the Free
  stop display and logs (**unknown**).

### Chrome

- The model list and Auto profiles come from `/api/llm/v1/models` and `/api/usage`
  (`apps/extension/src/features/cloud-bridge/freeTrialClient.ts:116-117,257-274`); a pick outside the
  admitted list is refused before sending
  (`apps/extension/src/features/cloud-bridge/managedChatHandler.ts:665-695`). **code**
- The extension resolves the route with capability fallback on
  (`apps/extension/src/features/cloud-bridge/managedChatRouting.ts:38-57`), sends Auto as Auto, and
  sends the routed model for a pick, so a capability mismatch replaces the pick
  (`managedChatHandler.ts:697-735,772`). The answer shows the reason only as a receipt or tooltip
  (`apps/extension/src/features/side-panel/bubbles.ts:474-483,621-622`). **code**
- **Not traced:** own-key and local modes, conversation state, context limits, memory, tools, the
  Free stop display and logs (**unknown**).

### VS Code

- `agi-workforce.selectModel` builds its list from the plan tier, the active route and the models
  on the machine (`apps/extension-vscode/src/core/commandSetup.ts:1307-1319`). It refuses a model
  across the chat's trust boundary, offers unlock for a plan-locked model, gates a provider change
  inside a chat below Max with an Upgrade prompt, warns of what the new model loses, and scopes
  the change to the chat (`commandSetup.ts:1305-1381`;
  `apps/extension-vscode/src/integrations/providerSwitchGuard.ts:28-43`;
  `packages/contracts/types/src/design-system/user-identity.ts:59-61`). **code**
- Cloud utility requests post to the managed endpoint with the model in the body
  (`apps/extension-vscode/src/utils/api.ts:1071-1113`). Whether the chat send uses the same path,
  and how it carries the selected model, was not traced (**unknown**).
- **Not traced:** own-key and local sends, context limits, memory, tools, the Free stop and logs
  (**unknown**).

### CLI

- `/model` switches inside the session's trust mode (`apps/cli/src/repl/slash_commands.rs:131-148`);
  without an argument it points to the interactive picker, which was not traced. A Managed session
  keeps a model its plan runs on the account; another mode is refused for an established transcript
  (`apps/cli/src/agent/mod.rs:1135-1193,1235-1275`). A Local session may select a cloud model, and
  the send is then blocked with the reviewed continuation command (`mod.rs:1200-1221,1821-1845`).
  A Managed session posts to `/api/llm/v1/chat/completions`
  (`apps/cli/src/models/streaming.rs:509-519,565-566`). Routing uses the Rust resolver, which has no
  organisation policy source (`POLICY-CLIENT-ROUTE-POLICY-01`). **code**
- **Not traced:** the Rust resolver itself, context limits, memory, tools and the Free stop
  (**unknown**).

### Other surfaces

Web restores a conversation's saved model when it opens one (`WebChatPage.tsx:2244-2254`). Whether
mobile, Chrome, VS Code or the CLI read that saved model when they open the same conversation was
not traced (**unknown**). Per-surface capability and tool differences are in the knowledge-base
page named at the top.

## Gaps

1. **Free Auto has no fallback outside the Free lane.** The server turns Free Auto into the
   `free_workhorse` model (`request-processor.ts:4709-4710`), which makes it a Free trial turn
   (4727-4733; `apps/web/lib/free-trial-config.ts:10-14`), and a Free trial turn outside the Free
   lane gets an empty failover list (8296-8301). The region case keeps Auto but is still a Free
   trial turn (4241-4252, 4727-4728). The policy grants Free an Anthropic everyday slot
   (`packages/ai/model-registry/catalog/routing-policies.json:662`), but this path never reaches the
   resolver with Auto, so the slot is unused (**inferred**). The lane is off unless the environment
   turns it on (`apps/web/lib/services/free-lane/mode.ts:3,14`); the deployed mode is **unknown**.
2. **Mobile sends Auto as a pick.** The server then reads the turn as the person's choice: the
   prompt says the user selected the model, proprietary-share narrowing is skipped, a costly turn
   is refused instead of downgraded, and failover never changes model (**inferred** from
   `chat-system-prompt.ts:367-368`, `request-processor.ts:4389-4395,7366`).
3. **A named pick is replaced on mobile and Chrome** when it lacks a capability; web refuses it.
   D-2026-11-30-03 asks for the refusal.
4. **A named promoted model is replaced on the server** once the promotion does not cover the turn
   (`request-processor.ts:4699-4706`). Web relabels the answer from `X-AGI-Resolved-Model`; mobile
   shows nothing because no fallback reason is set (**inferred**). D-2026-11-30-03 asks for a
   refusal or a disclosed swap.
5. **Mid-chat provider switching is gated to Max on mobile and VS Code only**, with no decision
   record and no row in `feature-surface-map.json`; VS Code's prompt offers Upgrade. The shared
   `packages/ui/unified-chat/src/components/ModelSelector.tsx:519-535` has the same gate, but no
   caller passes its upgrade handler (**inferred** from a search), so web and Chrome do not apply it.
6. **Two copies of the Free selectable rule** on the web client disagree (web step 5).
7. **The web picker reads catalog access, not admission** (web step 1).
8. **An agent's model is skipped** when a workspace default or the Free default has already
   replaced Auto (**inferred** from the order 4578, 4710, 5160).
9. **The new-chat default does not sync** between browsers and apps (**inferred**).
10. **No analytics** records a model change or a refused pick (**inferred**).
11. **The free-quota endpoint has no architecture page** beyond this section, and its assistant-row
    persistence was not located (**unknown**).
12. **The Fast mode pill and the picker's Fast.** The Auto and Fast picker is recorded
    (D-2026-12-02-25) and built on web; mobile, Chrome, VS Code and the CLI follow under
    `PICKER-AUTO-FAST-OTHER-SURFACES-01`. The pill, renamed Fast mode in the composer, still asks a
    provider for its faster, costlier tier, while D-2026-11-28-14 says Fast never implies a
    provider's premium tier. Whether the pill meets that decision is open question 27 in
    `audit/decisions/open-questions.md`.
