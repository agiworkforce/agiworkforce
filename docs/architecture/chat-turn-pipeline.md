# Chat turn pipeline

Status: Current
Owner: Repository maintainers
Last updated: 2027-01-01

One Managed Cloud chat turn, from the request to the streamed answer, the stored messages and the
settled usage. The route is `POST /api/llm/v1/chat/completions` in `apps/web`, an
OpenAI-compatible endpoint that also accepts developer API keys holding the `inference:write`
scope. Local and strict BYOK turns never reach it
(`trust-boundaries.md`). How identity and workspace are resolved is in `auth-and-authorization.md`,
what context the turn carries is in `memory-and-context.md`, and what a plan includes and how usage
is priced is owned by `billing-and-pricing.md` and `credits.md`; this page states mechanism only.
What happens inside a task after it starts (steps, pauses, checkpoints, recovery) is in
`agent-runtime.md`.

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
| Whether the turn becomes a task            | `apps/web/app/api/llm/v1/chat/completions/lib/turn-work-mode.ts` (`resolveTurnWorkMode`) over `detectWorkTask` in `packages/ai/routing/src/work-task.ts`                                                                                                                         |
| Server skills and Code Mode in the turn    | `apps/web/app/api/llm/v1/chat/completions/lib/mcp-skill-offer.ts`, `apps/web/app/api/llm/v1/chat/completions/lib/code-mode-offer.ts`                                                                                                                                             |
| Bought credits paying for a Free turn      | `apps/web/app/api/llm/v1/chat/completions/lib/credit-turn.ts` (`creditsPayForTurn`)                                                                                                                                                                                              |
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

1. **Auth gate.** CORS preflight, a broad rate limit before authentication, then a required `Bearer`
   credential verified by `getClerkAuthUser` with the API key scope `inference:write`. The
   effective subscription lookup starts in parallel. Then the CSRF check, a rate limit by account
   and plan, terms standing (not for API keys), the adult eligibility gate, the monthly limit of the
   key's developer project (API keys only), and the managed surface check. A lapsed paid plan
   continues as Free with a notice rather than being refused. The limits themselves are in
   `docs/standards/api-rate-limits.md`.
2. **Turn slot.** `withManagedTurnSlot` holds one of the plan's concurrent turn slots for the life
   of the response and releases it when the stream ends. The slot is held under the turn's request id, or its
   run id for a run that goes on, so a cancel gives it back at once (`releaseManagedTurnSlotsOf` in
   `apps/web/lib/managed-turn-slots.ts`). When no slot is free, an answer that runs in the same chat is what
   refuses the message, with 409; otherwise the 429 names a running chat in its sentence and in
   `error.running_chat` (`refusalNamingRunningAnswer` in `lib/turn-place-refusal.ts`), and web, desktop and
   phone lead there.
3. **Workspace gates.** The managed-compute kill switch, then in parallel the workspace model and
   provider policy, the workspace spend cap and the workspace controls. All run before anything is
   reserved, so a refused turn spends nothing.

### 2. Preparing the request (`processRequest`)

1. **Identity of the turn.** The `Idempotency-Key` header names the turn; an API call without one
   gets a generated key. A key that begins with `council:` is refused, because that name marks the run of a
   council, which another answer may run beside. An API call that failed can be sent again with the same key and body: each attempt
   is booked under a name of its own (`managedUsageAttemptKey` in
   `apps/web/lib/services/managed-usage-request-service.ts`; on main, not deployed). The body is
   size-capped, parsed and validated.
2. **Task or chat.** The request's `work_mode` is settled here, before anything else depends on it.
   See "Choosing a task" below.
3. **Ownership and safety** run in parallel: the conversation must belong to the caller in the
   active workspace (an agent's thread binds the agent from the conversation, never from the
   request), and the safety classifier runs on the input.
4. **User message.** When the request carries `user_message`, the conversation is not temporary and
   a conversation id is present, the user's message is written before any provider call. If that
   write fails the turn is refused and no model request is sent. A message that replaces an earlier turn
   (`replaces_message_ids`) waits longer, because that turn is then deleted for good: see "Replacing and
   continuing a turn" below.
5. **Attachments, memory policy and context.** Attachments are hydrated and the turn's context is
   resolved (`memory-and-context.md`). A file the turn names is held first, so that a draft elsewhere can no
   longer discard it (`holdNamedChatFile`, on main, not deployed; the rule is in
   `docs/specs/large-file-uploads/spec.md`, "Attached and never sent").
6. **Route selection.** Auto routing, the Free lane, the workspace model policy and region pin
   decide the model and route through managed admission. The route is the admitted decision, never
   a substitute chosen later.
7. **Tools and skills.** Saved allow, ask and deny verdicts are read before the catalog is built,
   so a denied tool is never offered. Connector tools are added at dispatch, see "Connector tools,
   server skills and Code Mode" below.
8. **Hold.** A paid turn checks its balance and places a hold with `reserveManagedUsageRequest`
   (SQL `public.reserve_managed_usage_request_with_limits_microusd`, or the extra-usage variant),
   keyed by the turn's idempotency key and fingerprinted by its request hash. When an API key's request is
   paid with credits, the hold is refused once the key's developer project has spent its monthly limit. The
   requests still running count, and the one that reaches the limit is still let through (migration 0497, on
   main and not applied). A Free turn places its
   hold with `beginFreeTrialRequest` after the context is compacted, sized to the turn. Who pays is
   decided once and does not change inside the turn. Letting bought credits pay for a turn on Free is
   implemented on main, switched off, awaiting migration 0488 and not deployed (`credits.md`).
9. **Assembly.** Custom instructions and the system layers are placed by instruction precedence,
   then `compactContextWindow` fits the transcript to the routed model's window.

**Choosing a task.** No surface offers a task as a separate choice (D-2026-12-24-01 in
`docs/decisions/2026-12-13-chat-and-work-are-one.md`). The composer sends `work_mode: "auto"` and
`resolveTurnWorkMode` decides, once for each turn:

- A turn that names a mode itself keeps it. Only a few sends still do, such as approving a plan. A request
  that names none, such as an API call, gets no task and no work-mode header.
- Deep Research, a request for an image, and a workspace that has switched tasks off stay chat.
- Otherwise `detectWorkTask` reads the last user message. It answers yes for an explicit request in
  words, read in every language the product ships, or for an English message that asks for a deliverable
  through several actions. It is a set of patterns, not a model call, so it costs nothing and the same
  message always gets the same answer.
- A yes on a plan without tasks is answered in chat, and the `X-AGI-Work-Withheld` response header says
  why, so the client can explain it.
- A yes on a plan with tasks sets the mode to `agiwork` and the person's message as the goal. If a later
  gate would refuse the task, `demoteAutoPromotedWork` turns it back into chat, because the person asked
  the server to decide, not for a task.

When the client sent `auto`, the `X-AGI-Work-Mode` response header names what was chosen. Tests:
`apps/web/app/api/llm/v1/chat/completions/lib/turn-work-mode.test.ts` and
`apps/web/app/api/llm/v1/chat/completions/lib/request-processor.auto-work-mode.test.ts`.

If `processRequest` throws after a hold exists and before the hold is handed to a response, the
hold is released as failed (`releaseUnownedReservation`).

**Replacing and continuing a turn.** Implemented on main, not deployed.

- **A message that replaces an earlier turn.** Its question is saved, and the earlier turn deleted for good,
  in one transaction and only once the new answer has begun. Until then a Stop, a refusal or a failure leaves
  the earlier turn as it was, and nothing of the new one is stored. A failed save gives the hold back.
  - **Without a run**, the route saves it after the provider's first chunk of a plain stream, and after the
    whole answer when nothing is streamed (`replaceEarlierTurn` in `route.ts`). Deep Research still saves it
    before its first model call (`WEB-RESEARCH-STOP-LOSES-EARLIER-TURN-01`).
  - **With a run**, the question travels with the request (`replacingQuestion`) and the tool loop saves it
    before the first thinking, word, plan or tool call goes out, or before a pause is stored
    (`giveUpEarlierTurn` in `lib/replaced-turn.ts`). It reads a recorded Stop first. Both transports do so,
    and a step that runs again finds it done. The browser takes a reply it can read for the end of the
    earlier turn, so the route answers only then (`untilEarlierTurnGivenUp`): with the stream, with 499 after
    a Stop, or with what ended the turn. A limit or a refusal of the provider answers as it does before a turn
    starts: its own status, when it resets and what helps (`newTurnRefusedFrame`, `lib/turn-refusal-reply.ts`).
    Anything else is a 502.
  - A page reloaded before that finds the earlier turn. It asks for a running answer because an earlier load
    left an unsent message, and reads the chat again until the question is there (`TURN_MAY_RUN_EVENT`). The
    words of that message go back to the box only once the server says that the chat is not being answered.
- **Continue.** The stream carries only the new part. The server reads the saved answer
  (`readContinuedAssistantContent` in `apps/web/lib/server/assistant-content-edits.ts`) and stores both parts
  joined, also when the turn stops for an approval and goes on later. A part that ends without a word never
  goes over a saved answer (`SAVED_TEXT_KEPT_SQL` in `assistant-turn-persistence.ts`).

### 3. Dispatch

1. **Secret gate.** A request that contains a high-confidence credential is blocked with its hold
   refunded, or has the credential redacted, as the account's secret-handling policy says.
2. **Provider-start mark.** `markManagedUsageProviderStarted` records the external side-effect
   boundary before any provider or tool call. A crash after this point is left to lease recovery,
   and a concurrent retry with the same key cannot take a second lease.
3. **Connector tools, server skills and Code Mode.** The route loads the caller's connector tools up to
   the plan's ceiling and names what did not fit in `X-AGI-Connector-Tools-Dropped`. A request made with an
   API key gets them only when it sends `connector_tools_enabled: true`, because an app built on a key may
   answer other people than its owner (on main, not deployed). Then:
   - **Server skills.** When an offered connector publishes skills, `offerMcpSkillsToTurn` adds a skill
     tool whose description lists them, fenced as text written by someone else, and one system message in
     our own words that points at it. The skill's body is read only if the model asks for it. Such a turn
     counts as holding outside content from the start, so the stricter ranks of the tool-call gate apply
     to every later call. A skill from a Google service is offered only when the turn is routed for Google
     user data.
   - **Code Mode.** When the turn can already run code in the sandbox and has at least one connector tool
     that only reads, `offerCodeModeToTurn` adds one tool that runs a short script over those reads.
     Google user data and health or bank tools are never callable from a script.

   Neither has a feature flag: each appears only when what it needs is already in the turn. What each may do
   is owned by `docs/security/security.md`, section 1, and how they work by `extensions.md`.

4. **Stream shape.** One of:
   - **Deep Research**: a bounded plan, search and cited-synthesis loop (`apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts`).
     When the person chose their files as a source, the plan and the report say if they matched nothing,
     could not be searched, or were left out in a temporary chat (`ResearchFileOutcome` in
     `research-sources.ts`; on main, not deployed). A plan waits in its message for Start or Cancel. Cancel is
     saved first (`PATCH` on the message), no later save takes it back, and `processRequest` refuses to start a
     plan that was cancelled, started or replaced, before anything is counted (`researchPlanStartRefusal` in
     `apps/web/app/api/chat/conversations/[id]/messages/lib/research-plan-decision.ts`). Only the page that
     asked for a plan counts down to its start. Retry of a research that ended without a report is no Start:
     with Start again on a cancelled plan it carries `retries_run`, which a countdown never sends, and what
     became of the plan does not stand in its way. A client that is too old to say so is refused on a
     cancelled plan that nothing followed, with what to do. Cancel is refused once the research has begun.
   - **Tool turn**: when the routed model takes tools and the turn has any, the tool loop runs every
     call through the tool-call gate and streams through `buildManagedAgentStream`. Pauses for
     approval, input or a device are checkpointed to the run.
   - **Turn without tools in a saved chat, on web, desktop and mobile**: runs as a tool turn does, with
     the same run, journal, Stop and limits, so a reload or a closed page does not end the answer and another
     tab can follow it (`plainTurnOutlivesReader` in `route.ts`), bounded by `CHAT_TOOL_LOOP_BUDGET_MS`. It
     takes one provider step, and a second only to repair a page whose script does not parse. A Free hold
     covers one step at full length, so the repair runs in what the answer left of it. From the moment a repair
     is due the answer is whole: whatever ends the repair (no room left, an empty reply, a provider that fails
     or breaks off, the time of the run) ends the turn as finished and charged, with the notice that the page
     does not run (`endUnfinishedStep` in `lib/tool-loop.ts`). The same goes for a repair the safety layer
     stops or that runs out of room in the middle, and a code block it leaves open is closed before the
     notice. That a step is our repair is state of the turn (`pageRepair` in `turn-trust-context.ts`, saved
     with each checkpoint) and never read from a message, since a person can type the same words. A message or
     tool result that joins the step makes it an ordinary one, also after a restore (`joined`). The repair itself is never charged, on either
     transport: a paid turn books it as an absorbed row, a Free turn beside its charge when it settles, and the
     operation ledger of the durable run leaves it out of the bill. `answersWithoutTools` keeps its
     billing that of a plain stream: a failure of the provider is not charged within the day for uncharged turns
     (section 4, point 6) and its cost is booked as absorbed, estimated when the provider sent no count. A stop by our own limit is charged for what was
     delivered (`failureIsUncharged` in `lib/turn-charge.ts`). On main, not deployed.
     A turn with tools that failed is charged for what it used, unless it delivered nothing at all: no text, tool
     event, source, card or file (`lib/turn-delivery.ts`; the durable run reads it from its journal, and is
     charged when the journal cannot say). Research that failed with no source and no report counts the same.
     A chat answer that nobody reads ends sooner when it falls silent, because it takes one of the plan's
     answers: after the time a turn of that model may take to its first word, 40 seconds for one that does not
     reason long, and after the longest gap a tool call may leave when it has tools (`unreadSilenceMs` in
     `lib/provider-deadlines.ts`, watched in `apps/web/lib/services/cloud-agent-run-cancellation.ts`). It is
     unread once its stream was given up and no page has asked for new events since. A reader who left before
     the response was ready counts as gone as well: the server neither reads nor cancels such a body, so
     `withManagedTurnSlot` cancels it (`cancelBodyNobodyReads` in `lib/turn-slot.ts`). A page that follows a turn
     never stands for the reader of its stream, so plans without a ceiling record their open turns too
     (`lib/managed-turn-slots.ts`). A task and a research run are left to work alone.
   - **Plain stream**: `buildAdapterStreamResponse` over the provider adapter, for what nothing can follow: a
     temporary chat, the API and the other surfaces. Also for a turn that replaces an earlier one in a chat
     without versions, because the earlier turn is given up only once the provider answers. It is refused while
     the account's runs take every answer its plan allows at a time (`admitRunlessTurn`).
   - **Non-streamed**: the whole provider response is drained before anything is written.

   Agent and research turns can run as a durable workflow, and fall back to the request-scoped
   stream when the workflow transport is cooling down, cannot start, or produces no first event in
   time. Managed failover may rotate to
   another admitted route only before the first byte reaches the client. What the
   client then reads is described under "Stream protocol".

### 4. Settlement and storage

For the plain stream, in `apps/web/app/api/llm/v1/chat/completions/lib/stream-transform.ts`:

1. When the provider stream ends, `settleStreamBilling` computes the provider cost from the
   reported usage (the provider's own reported cost only when it falls within a sanity band of the
   catalog estimate) and the billed amount from the catalog, records the spend, and finalizes the
   hold (`public.finalize_managed_usage_request_microusd`). A failure to settle is logged as critical and
   does not take the answer back: the turn is saved and ends as delivered, and lease recovery settles the
   open hold (on main, not deployed).
2. Then the assistant message is written with `persistAssistantTurn` into `web_messages`, scoped
   through the conversation row, and the post-turn hook runs `recordManagedAutoMemoryTurn`.
3. A run does not listen to its reader, so a Stop reaches it by its id. A Stop before the run was named looks
   for it by the request id for about 15 seconds, tries a cancel that failed in passing again in that time, and
   says so when it stays unsure (`cancelRunOfStoppedSend`, on web and mobile, in the workspace of the chat; the
   Desktop window has its own in `use-server-turns.ts`). A closed page, a reload, a lost connection and a Stop
   look the same to the server, so where the page can come back to its run (`readerCanComeBack` in `route.ts`)
   only a recorded cancel ends the turn before the model is asked. Everywhere else a request that is gone by
   then starts no run, or has its run closed as cancelled, and its hold is given back. A request id sent again,
   as the phone does when it reconnects, gets 409 `idempotency_in_progress` or `idempotency_replay`, on Free
   as on a paid plan.

   Whether the server hears that a request is gone depends on the host:

   | Host                                                   | `request.signal` when the reader leaves                                                                                                                                                                                                                              |
   | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | A Next.js server of our own (`next dev`, `next start`) | Aborts when the connection closes (`next/dist/server/web/spec-extension/adapters/next-request.js`). A proxy in front has to pass the close on; that was not checked                                                                                                  |
   | Vercel, as deployed                                    | Does not abort. Cancellation is opt-in, on the Node.js runtime, through `supportsCancellation` in `vercel.json`, which this repository does not set ([Vercel's reference](https://vercel.com/docs/functions/functions-api-reference#cancel-requests), of 2026-12-16) |

   So on Vercel a turn with a run is stopped by its id alone, and a turn without one is not stopped at all
   (`WEB-STOP-WITHOUT-RUN-ON-VERCEL-01`). The setting stays off until it is proven here: Vercel then may
   terminate the invocation of every matching function, listening or not, and a run that fell back to the
   request-scoped stream lives in that invocation (`after` in `route.ts`).

4. A client Stop is not a provider failure. `settleStreamBilling` settles a stopped turn that
   delivered output as completed (`resolveBilledOutcome`) and the partial answer is stored. When the
   provider has not reported its final counts yet, `stoppedTurnUsage` prices the prompt counts the
   provider opened the answer with (`openingUsage`, which the Anthropic adapter sends), or else the
   prompt estimate, and the thinking and text it had written. A stop before any answer, and a
   provider stream that throws without a client stop, settle through the same function as failed:
   the hold is refunded in full, and what the attempt cost is recorded as absorbed spend, within the
   day of point 6.
5. Failures before the stream starts are refunded by `refundFailedReservation` in
   `apps/web/app/api/llm/v1/chat/completions/route.ts`: a secret block, a conversation run
   conflict, an agent run that could not be created, a failed provider-start mark, a provider error before the first byte once
   failover has no route left, a replaced turn that could not be saved, and an unsupported provider.
   Where the provider had already worked on the call (an answer read whole before it is sent, a call we or the
   caller left), `settleUndeliveredCall` in `lib/undelivered-call.ts` settles it as failed with what it had used.
6. **An account's uncharged turns have a daily allowance** (`apps/web/lib/services/uncharged-day.ts`), a fixed
   share of the plan's weekly allowance. A turn that gave the person nothing stays uncharged while what the
   account was not charged for that UTC day, before this turn, is under it, so the first one of a day always is.
   After that the turn is charged what it cost, never above its hold, and uses the plan's windows.
   `finalizeManagedUsageRequest` and `settleFreeTrialRequest` ask, so every path that books absorbed spend for a
   turn obeys it; a provider step that gave nothing inside a longer run asks by itself
   (`ungivenStepStaysUncharged`). Each turn is counted once, however often it is settled. Without an answer from
   the key-value store the turn is charged. A failure of the provider or of our account with it is counted and
   never charged (`providerFailedByItself`): a status 5xx other than a gateway timeout, 401, 402 or 429, or its
   overload event. So is a background call nobody asked for.
   Neither is a replaced durable step, nor a council call the platform lost, moved or ended: nobody left it.
7. Where no counts came, an uncharged call is booked at an estimate: the prompt, and the thinking and text that
   had arrived. That holds for the plain stream, the tool loop, Deep Research, scheduled and Slack runs and the
   calls of an artifact, in the cost ledger and on the shared Free day. A call the provider refused has cost
   nothing and is booked nowhere.
8. Each call of a council settles by the same points (`makeCall` in `apps/web/lib/council/model-call.ts`):

   | How the call ended                                         | Who pays                                            | Booked at                                 |
   | ---------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------- |
   | It answered                                                | The account, at the list price of its counts        | Its counts                                |
   | The person stopped it after they could read some of it     | The account, for what it used, never above its hold | Its counts, or the estimate of point 7    |
   | The person stopped it before that                          | Nobody, within the day of point 6                   | Its counts, or the estimate               |
   | It took too long, or its reply was no use                  | Nobody, within the day                              | Its counts, or the estimate               |
   | The provider failed by itself                              | Nobody                                              | What had arrived                          |
   | The provider refused the request                           | Nobody                                              | Nothing                                   |
   | The council went to another workflow, or the run was ended | Nobody                                              | Its counts, or the estimate               |
   | Its process went away                                      | Nobody                                              | The hold: nobody knows how far it had got |

   What the person could read is what the council had saved while it still ran; a reply in the council's own
   notation shows nothing while it is written (`readableDraft`). It is kept on the stopped task before it is
   charged (`keepStoppedText`), and a text that cannot be kept is not charged as read. The agent shows it as
   stopped. It is no result: no later agent, review, decision or second council reads it, because all of them go
   by the task's status (`hasResult`). The start of a final answer is also the text of the chat message, under
   the line that says that the council was stopped, as a stopped chat keeps its partial answer. Who ended a call comes from its heartbeat
   (`renewTask` in `task-store.ts`): a request to stop on a run that is still open, or a stopped agent, is the
   person. Searches and sandbox time of a call are charged as they run, whatever becomes of it. Quick Write
   and project memory edits that are stopped or run out of time book the same estimate within the day.

9. **A second try the app makes by itself is never charged when it is empty too.** After an empty answer the
   chat page sends the same message once more, under a key of its own and with `X-AGI-Automatic-Retry`
   (`packages/contracts/cloud-contracts/src/second-try.ts`). `processRequest` asks `admitSecondTry`
   (`uncharged-day.ts`) before it holds anything or asks a model. With room in the day the turn runs, its hold
   carries `secondTry`, and a turn that gives nothing stays uncharged also when the day was spent meanwhile; an
   answer is charged like any other. Without room, or without an answer from the key-value store, the reply is
   the end of an empty turn: no hold, no model call, no cost, nothing counted. An account has one such try under
   way at a time, and what it cost is in the day's total before the next one is admitted, so whoever sets the
   header can go past the allowance by one turn at most. The header does nothing for an API key or a request that
   is not streamed. A Retry the person presses never carries it.

The tool and research streams settle through `settle` in `apps/web/app/api/llm/v1/chat/completions/lib/managed-agent-stream.ts`, which
finalizes a paid hold through `finalizeObservedManagedUsage` or a Free hold through
`settleFreeTrialRequest`, and store the assistant turn the same way. A temporary chat stores no
messages (`canPersistAssistantTurn`). Holds that no turn finalized are released by the
`recover-reservations` cron after their lease expires.

### Where a message stands in its chat

The rules are in `apps/web/app/api/chat/conversations/[id]/messages/lib/message-thread.ts`, and the clients
read a chat by the same ones (`packages/contracts/cloud-contracts/src/message-thread.ts`).

- Each message names the one before it (`parent_id`). Versions of an edited message or a regenerated answer
  share a parent. The conversation keeps the last message of the version on show
  (`active_leaf_message_id`).
- A chat that never had versions carries no parents and is read by time. Its parents are written the first
  time one is needed, without deleted messages, and never in a chat that already has versions
  (`conversationIsUnbranched`, `stampLinearParents`).
- Deleting a message joins its neighbours. Deleting a version shows the newest one left. The answer names a
  new last message only when the delete moved it, so a second tab stays on the version it is reading (on
  main, not deployed).
- A tab that reads a chat again sends the version it holds (`x-agi-transcript-version`) and gets 304 when
  nothing changed (on main, not deployed).

## Stream protocol

A streamed answer is a server-sent event stream (`Content-Type: text/event-stream`) of OpenAI
`chat.completion.chunk` objects, ended by `data: [DONE]`. A client written for the OpenAI wire format can
read it and ignore everything below. The public description is the `stream` parameter in
`apps/web/public/openapi.json`.

### What is on the wire

| Part                    | What it is                                                                                                                                                                                        | Owner                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Response headers        | Facts decided before the first byte: the model that answered, the run and workflow ids, the work mode, dropped tools, notices. `X-Accel-Buffering: no` stops a proxy from holding the stream back | `SSE_RESPONSE_HEADERS`, `addWorkModeHeaders` and the header helpers in `route.ts`        |
| Text                    | `choices[0].delta.content`                                                                                                                                                                        | `packages/ai/provider-protocol/src/openai-wire-compat.ts`                                |
| Extensions on the delta | Keys beginning `x_`: tool status and results, search results, generated files, approval and input requests, research state, a plan, a failure                                                     | The public ones are listed in `openapi.json`; the rest are for our own apps              |
| `x_agent_event`         | A versioned event with a session, a turn, a sequence number and a time. It carries steps, approvals and tool progress in the shared vocabulary generated from the Rust protocol                   | `packages/ai/provider-protocol/src/agent-event-envelope.ts`, `lib/agent-event-stream.ts` |
| `x_stream_error`        | Why the turn failed after the stream had begun: a message, a code, and whether a retry can help. The public description does not mention it yet                                                   | `stream-transform.ts`, `tool-loop.ts`                                                    |
| `x_run_detached`        | The stream ends here but the task goes on; it names the run to follow                                                                                                                             | `apps/web/lib/workflows/durable-stream-bounds.ts`                                        |
| Comment lines           | `: keepalive`, sent when nothing else was sent for `SSE_HEARTBEAT_INTERVAL_MS`, so proxies and clients can tell a slow model from a dead connection. A durable turn also opens with a comment     | `lib/sse-heartbeat.ts`                                                                   |
| `envelope`              | An identity and an increasing sequence number added to each chunk. Today only the streams of a resumed run and of a replayed turn carry it; the first stream of a turn does not                   | `lib/stream-envelope.ts`                                                                 |

Paths without a folder are in `apps/web/app/api/llm/v1/chat/completions/`.

### Failures

- Before the first byte, a failure is an ordinary JSON error with its own HTTP status.
- After it, the status is already 200, so the failure travels as `x_stream_error` and the stream still
  ends with `[DONE]`. The chunk that carries it may have the finish reason `stop`. **A reader looks for
  `x_stream_error`; it never judges success from the status or the finish reason alone.**
- A provider that ends cleanly with no text at all is reported the same way, never as an empty answer. It is
  settled as a failed turn too, streamed or not, on Free and paid plans: the account is not charged and our cost
  is booked as absorbed, within the account's day for uncharged turns ("Settlement and storage", point 6). Three
  empty turns are always charged: a block by the provider's safety layer, a stop by the reader after counts
  arrived, and a developer API call that ended cleanly or sent its reasoning, because its caller writes the whole
  request (`callerOwnsEmptyAnswer` in `lib/turn-charge.ts`).
- A connection that closes without `[DONE]` is a drop, not an ending.

### Resuming

| What was dropped                                                                    | How the client catches up                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A plain answer                                                                      | `POST /api/llm/v1/chat/completions/runs/{turnId}/resume/stream` with the conversation and a cursor: the last sequence and the number of characters already shown. The server replays the rest of the stored answer. It can do so only once the turn is stored, so a client that asks early gets 404 |
| A turn with a run (tools, task, research, any saved chat on web, desktop or mobile) | `GET /api/llm/v1/chat/completions/runs/{runId}?after=<sequence>` returns the stored events after that number as JSON pages, whoever is still running the task                                                                                                                                       |
| A run waiting for a person                                                          | The approve, input, device, caller and resume routes start a new stream for the same run (`docs/standards/http-api-surface.md`, "Long-running turns")                                                                                                                                               |

A temporary chat stores nothing, so a dropped answer there cannot be replayed.

### Rules for a reader

1. Read the stream with `readServerSentEvents` or `ServerSentEventDecoder` from
   `@agiworkforce/client-runtime` (`packages/client/client-runtime/src/sse.ts`). It handles every line
   ending, multi-line data, comments, a frame split across reads, and a limit on frame size. Do not split
   the body by hand: `pnpm check:sse-readers` fails a TypeScript client that does. It does not read the
   Rust clients.
2. Ignore an extension key or an agent event you do not know. New ones are added without a new version.
   A version number above the one you know means: use the fields you understand and skip the rest.
3. Apply an agent event once. Its identity is session, turn and sequence, so a replayed event is
   recognised after a reconnect (`createAgentEventLedger` in `apps/web/lib/streaming/agent-event-id.ts`).
4. When chunks carry an `envelope`, stop showing text at a gap in the sequence and resume, because later
   text no longer continues what is on the screen.
5. Take any comment line as proof of life, never as content.

Emitters have a rule too: a provider adapter translates its vendor's stream into the shared `StreamChunk`
vocabulary and does not invent its own (`pnpm check:stream-protocol`). The behaviour is tested in
`apps/web/app/api/llm/v1/chat/completions/lib/sse-heartbeat.test.ts`,
`apps/web/app/api/llm/v1/chat/completions/lib/stream-envelope.test.ts`,
`apps/web/app/api/llm/v1/chat/completions/runs/[runId]/resume/stream/route.test.ts` and
`packages/client/client-runtime/src/__tests__/sse.test.ts`.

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

- One call can still pass a usage limit by its own cost.
- `BILLING-FAILED-TOOL-TURN-BILLS-PARTIAL-01`: a tool turn that fails after output bills the
  partial output while a turn without tools that fails after output bills nothing; the owner has not
  decided which is right.
- `ROUTING-SINGLE-MANAGED-ROUTE-NO-FAILOVER-01`: several chat models have one admitted route, so
  failover has nowhere to go.
- `WEB-STREAM-RESUME-WAIT-WINDOW-01`: the web client gives up on a replay after about a second and the
  server replays only a stored turn, so an answer dropped in the middle can end as an error or cut off.
- `WEB-FAILED-TURN-KEEPS-TOOL-CHARGES-01`: a request that fails after a paid web search or sandbox run is
  released, but those charges stay.
- `WEB-DEEP-RESEARCH-REFUSED-RUN-COUNTED-01`: some refusals of a Deep Research turn do not give the counted
  run back.
- `WEB-STOP-WITHOUT-RUN-ON-VERCEL-01`: on Vercel a Stop in a temporary chat or in a turn that replaces an
  earlier one leaves the provider call running.
- `WEB-RESEARCH-STOP-LOSES-EARLIER-TURN-01`: a Deep Research that replaces an earlier turn gives that turn up
  before its first model call, so a Stop right after it began does not bring the turn back.
- `WEB-UNREAD-ANSWER-ON-VERCEL-01`: on Vercel a silent answer whose page was closed keeps the plan's place
  until its time limit.
- `WEB-CHAT-PIPELINE-IMPORT-CYCLE-01`: `apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts` and `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts` import
  each other through attachment hydration.

## Not verified here

Written from source on 2026-12-04. On 2026-12-26 the admission gate, "Choosing a task", the connector,
skill and Code Mode offers, "Replacing and continuing a turn", "Where a message stands in its chat" and
"Stream protocol" were read against the code; of the settlement section only the first and the fourth point
were reread. No turn was run, and the durable-workflow settle step was not
traced line by line; the workflow's own tests (`apps/web/lib/workflows/__tests__/`) and
`apps/web/lib/workflows/cloud-agent-workflow.settle.test.ts` are its executable description.
