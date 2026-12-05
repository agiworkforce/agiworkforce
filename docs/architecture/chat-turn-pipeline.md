# Chat turn pipeline

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-04

One Managed Cloud chat turn, from the request to the streamed answer, the stored messages and the
settled usage. The route is `POST /api/llm/v1/chat/completions` in `apps/web`, an
OpenAI-compatible endpoint that also accepts developer API keys holding the `inference:write`
scope. Local and strict BYOK turns never reach it
(`trust-boundaries.md`). How identity and workspace are resolved is in `auth-and-authorization.md`,
what context the turn carries is in `memory-and-context.md`, and what a plan includes and how usage
is priced is owned by `billing-and-pricing.md` and `credits.md`; this page states mechanism only.

## What owns what

| Stage                                      | Owner                                                                                                                                                                                                                                                                            |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entry, gate order, dispatch, stream choice | `apps/web/app/api/llm/v1/chat/completions/route.ts`                                                                                                                                                                                                                              |
| Phase names for timing and traces          | `apps/web/app/api/llm/v1/chat/completions/lib/turn-phases.ts` (`CHAT_TURN_PHASE`)                                                                                                                                                                                                |
| Authentication, rate limits, entitlement   | `apps/web/app/api/llm/v1/chat/completions/lib/auth-gate.ts` (`runAuthGate`)                                                                                                                                                                                                      |
| Per-plan concurrent turn ceiling           | `apps/web/app/api/llm/v1/chat/completions/lib/turn-slot.ts` over `acquireManagedTurnSlot` in `apps/web/lib/rate-limit.ts`                                                                                                                                                        |
| Kill switch, workspace policy, spend cap   | `apps/web/lib/managed-compute-gate.ts`                                                                                                                                                                                                                                           |
| Parse, admit, route, reserve, assemble     | `apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts` (`processRequest`)                                                                                                                                                                                           |
| Conversation and agent binding             | `apps/web/app/api/llm/v1/chat/completions/lib/conversation-turn-admission.ts`                                                                                                                                                                                                    |
| Writing the user message                   | `persistConversationMessage` in `apps/web/app/api/chat/conversations/[id]/messages/lib/persist-message.ts`                                                                                                                                                                       |
| Secret detection on the outgoing request   | `apps/web/app/api/llm/v1/chat/completions/lib/secret-handling-gate.ts`                                                                                                                                                                                                           |
| Paid holds and settlement                  | `apps/web/lib/services/managed-usage-request-service.ts`, `apps/web/lib/services/managed-usage-accounting-service.ts`                                                                                                                                                            |
| Free holds and settlement                  | `apps/web/lib/services/free-trial-service.ts` (`beginFreeTrialRequest`, `settleFreeTrialRequest`)                                                                                                                                                                                |
| Provider adapters and failover             | `apps/web/app/api/llm/v1/chat/completions/lib/adapter-providers.ts`, `apps/web/app/api/llm/v1/chat/completions/lib/adapter-factory.ts`, `apps/web/app/api/llm/v1/chat/completions/lib/managed-failover.ts`, `apps/web/app/api/llm/v1/chat/completions/lib/provider-deadlines.ts` |
| Plain streamed answer                      | `apps/web/app/api/llm/v1/chat/completions/lib/stream-transform.ts` (`buildAdapterStreamResponse`, `settleStreamBilling`)                                                                                                                                                         |
| Tool loop and agentic stream               | `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts`, `apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts`, `apps/web/app/api/llm/v1/chat/completions/lib/managed-agent-stream.ts`                                                                            |
| Deep Research                              | `apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts`                                                                                                                                                                                                                  |
| Durable agent and research runs            | `apps/web/lib/workflows/cloud-agent-workflow.ts`, `apps/web/lib/workflows/start-cloud-agent-workflow.ts`                                                                                                                                                                         |
| Non-streamed answer and error bodies       | `apps/web/app/api/llm/v1/chat/completions/lib/response-builder.ts`                                                                                                                                                                                                               |
| Assistant message storage                  | `apps/web/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence.ts` (`persistAssistantTurn`)                                                                                                                                                                            |
| Learning memory after the turn             | `apps/web/lib/services/managed-auto-memory-service.ts`                                                                                                                                                                                                                           |
| Releasing abandoned holds                  | `apps/web/app/api/cron/recover-reservations/route.ts`                                                                                                                                                                                                                            |

Models chosen through a provider offering key go to a sibling route,
`apps/web/app/api/models/free-quota/completions/route.ts`, selected by the client in
`apps/web/features/chat/lib/free-quota-selection.ts`; this page does not cover it.

## Data flow

Each phase below is named in `CHAT_TURN_PHASE` and timed on the `chat.turn` span.

### 1. Admission before any work

1. **Auth gate.** CORS preflight, a rate limit by network address, then a required `Bearer`
   credential verified by `getClerkAuthUser` with the API key scope `inference:write`. The
   effective subscription lookup starts in parallel. Then the CSRF check, a rate limit by account
   and plan, terms standing (not for API keys), the adult eligibility gate, and the managed
   surface check. A lapsed paid plan continues as Free with a notice rather than being refused.
2. **Turn slot.** `withManagedTurnSlot` holds one of the plan's concurrent turn slots for the life
   of the response and releases it when the stream ends.
3. **Workspace gates.** The managed-compute kill switch, then in parallel the workspace model and
   provider policy, the workspace spend cap and the workspace controls. All run before anything is
   reserved, so a refused turn spends nothing.

### 2. Preparing the request (`processRequest`)

1. **Identity of the turn.** The `Idempotency-Key` header names the turn; an API call without one
   gets a generated key. The body is size-capped, parsed and validated.
2. **Ownership and safety** run in parallel: the conversation must belong to the caller in the
   active workspace (an agent's thread binds the agent from the conversation, never from the
   request), and the safety classifier runs on the input.
3. **User message.** When the request carries `user_message`, the conversation is not temporary and
   a conversation id is present, the user's message is written before any provider call. If that
   write fails the turn is refused and no model request is sent.
4. **Attachments, memory policy and context.** Attachments are hydrated and the turn's context is
   resolved (`memory-and-context.md`).
5. **Route selection.** Auto routing, the Free lane, the workspace model policy and region pin
   decide the model and route through managed admission. The route is the admitted decision, never
   a substitute chosen later.
6. **Tools and skills.** Saved allow, ask and deny verdicts are read before the catalog is built,
   so a denied tool is never offered.
7. **Hold.** A paid turn checks its balance and places a hold with `reserveManagedUsageRequest`
   (SQL `public.reserve_managed_usage_request_with_limits_microusd`, or the extra-usage variant),
   keyed by the turn's idempotency key and fingerprinted by its request hash. A Free turn places its
   hold with `beginFreeTrialRequest` after the context is compacted, sized to the turn.
8. **Assembly.** Custom instructions and the system layers are placed by instruction precedence,
   then `compactContextWindow` fits the transcript to the routed model's window.

If `processRequest` throws after a hold exists and before the hold is handed to a response, the
hold is released as failed (`releaseUnownedReservation`).

### 3. Dispatch

1. **Secret gate.** A request that contains a high-confidence credential is blocked with its hold
   refunded, or has the credential redacted, as the account's secret-handling policy says.
2. **Provider-start mark.** `markManagedUsageProviderStarted` records the external side-effect
   boundary before any provider or tool call. A crash after this point is left to lease recovery,
   and a concurrent retry with the same key cannot take a second lease.
3. **Stream shape.** One of:
   - **Deep Research**: a bounded plan, search and cited-synthesis loop (`apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts`).
   - **Tool turn**: when the routed model takes tools and the turn has any, the tool loop runs every
     call through the tool-call gate and streams through `buildManagedAgentStream`. Pauses for
     approval, input or a device are checkpointed to the run.
   - **Plain stream**: `buildAdapterStreamResponse` over the provider adapter.
   - **Non-streamed**: the whole provider response is drained before anything is written.

   Agent and research turns can run as a durable workflow, and fall back to the request-scoped
   stream when the workflow transport is cooling down, cannot start, or produces no first event in
   time. Managed failover may rotate to
   another admitted route only before the first byte reaches the client. Streams carry an SSE
   heartbeat (`apps/web/app/api/llm/v1/chat/completions/lib/sse-heartbeat.ts`).

### 4. Settlement and storage

For the plain stream, in `apps/web/app/api/llm/v1/chat/completions/lib/stream-transform.ts`:

1. When the provider stream ends, `settleStreamBilling` computes the provider cost from the
   reported usage (the provider's own reported cost only when it falls within a sanity band of the
   catalog estimate) and the billed amount from the catalog, records the spend, and finalizes the
   hold (`public.finalize_managed_usage_request_microusd`). A failure to settle a paid turn is
   logged as critical and fails the stream.
2. Then the assistant message is written with `persistAssistantTurn` into `web_messages`, scoped
   through the conversation row, and the post-turn hook runs `recordManagedAutoMemoryTurn`.
3. A client Stop is not a provider failure. `settleStreamBilling` settles a stopped turn that
   delivered output as completed (`resolveBilledOutcome`), priced on the prompt estimate and the
   delivered text when the provider has not reported counts yet (`stoppedTurnUsage`), and the
   partial answer is stored. A stop before any output, and a provider stream that throws without
   a client stop, settle through the same function as failed: the hold is refunded in full, and
   for a thrown stream what the attempt cost is recorded as absorbed spend, never charged.
4. Failures before the stream starts are refunded by `refundFailedReservation` in
   `apps/web/app/api/llm/v1/chat/completions/route.ts`: a secret block, a conversation run
   conflict, an agent run that could not be created, a failed provider-start mark, a provider error before the first byte once
   failover has no route left, and an unsupported provider.

The tool and research streams settle through `settle` in `apps/web/app/api/llm/v1/chat/completions/lib/managed-agent-stream.ts`, which
finalizes a paid hold through `finalizeObservedManagedUsage` or a Free hold through
`settleFreeTrialRequest`, and store the assistant turn the same way. A temporary chat stores no
messages (`canPersistAssistantTurn`). Holds that no turn finalized are released by the
`recover-reservations` cron after their lease expires.

## Invariants and their guards

| Invariant                                                                            | Enforced by                                                                     |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Every paid model call holds cost against a budget before the provider runs           | `pnpm check:provider-call-reservation`                                          |
| Every managed call dispatches on a route from managed admission                      | `pnpm check:inference-admission`                                                |
| A hold replays safely under the same key                                             | `pnpm check:usage-reservation-replay`                                           |
| Every table with a deduplication key keeps it unique and enforced                    | `pnpm check:idempotency`                                                        |
| Ledger postings are replay-safe; money is integer minor units                        | `pnpm check:ledger-postings`, `pnpm check:money-paths`                          |
| An allowance belongs to the account, not to the surface it was used from             | `pnpm check:usage-pool-is-shared`                                               |
| Tool approval mode comes from the account policy, and tool results stay contained    | `pnpm check:tool-gate-approval-mode`, `pnpm check:tool-gate-result-containment` |
| The managed safety floor applies to every managed generation                         | `pnpm check:managed-safety-floor`                                               |
| Providers emit the canonical stream vocabulary, and SSE readers frame events one way | `pnpm check:stream-protocol`, `pnpm check:sse-readers`                          |
| The transcript wire and the stored conversation columns do not drift                 | `pnpm check:conversation-graph`                                                 |
| One resolver orders the system message                                               | `pnpm check:prompt-layer-assembly`                                              |
| Every user-authenticating route reaches the account gate                             | `pnpm check:route-account-gate`                                                 |

## Known gaps

- `BILLING-CHAT-HOLD-SIZED-BEFORE-ASSEMBLY-01`: the paid hold is placed before the system preamble,
  tool inventory and memory are added and before compaction, so a large turn can be held at a
  fraction of its cost.
- `BILLING-FAILED-TOOL-TURN-BILLS-PARTIAL-01`: a tool turn that fails after output bills the
  partial output while a plain stream that fails after output bills nothing; the owner has not
  decided which is right.
- `BILLING-UNBOOKED-RESERVATION-LEFT-RESERVING-01`: a hold whose settlement hits a retryable
  database error leaves the request reserving, and same-key retry is unsafe.
- `BILLING-FREE-DAY-COUNTER-SERIALISES-01`: every metered Free admission locks one shared daily row,
  which caps Free throughput below the scale target.
- `ROUTING-SINGLE-MANAGED-ROUTE-NO-FAILOVER-01`: several chat models have one admitted route, so
  failover has nowhere to go.
- `WEB-STREAM-RESUME-WAIT-WINDOW-01`: resume gives up after about a second and replays only a
  finished turn.
- `WEB-CHAT-PIPELINE-IMPORT-CYCLE-01`: `apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts` and `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts` import
  each other through attachment hydration.

## Not verified here

Written from source at this commit. No turn was run, and the durable-workflow settle step was not
traced line by line; the workflow's own tests (`apps/web/lib/workflows/__tests__/`) and
`apps/web/lib/workflows/cloud-agent-workflow.settle.test.ts` are its executable description.
