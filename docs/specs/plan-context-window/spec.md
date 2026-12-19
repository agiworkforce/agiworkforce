# Context window by plan, and New chat with a summary

Status: Shipped on web, desktop and mobile; pending move of lasting content (decided E38 in `docs/decisions/2026-12-04-engineering-decisions.md`, amended by
D-2026-12-07-01 in `docs/decisions/2026-12-07-founder-decisions.md`)
Owner: Platform lead
Last updated: 2026-12-07

Each plan gets a per-chat context cap held in the billing catalog. On a model with a long-context
price step a Free chat follows the step; on any other model it keeps a flat cap. From four fifths
of its budget a Free chat shows a card above the composer while it still takes messages; at the cap
the turn is refused before any provider call, so a full chat costs nothing. The card offers **New
chat with summary**, **New chat** and **Upgrade to continue here**. New chat with summary opens a fresh conversation
that is headed "Continued from <title>", links back to the original, and carries a summary of the
original as context. Paid plans keep automatic compaction in the same chat. No plan crosses a
model's long-context price threshold unless the plan is meant to pay for it.

This directory holds `spec.md` (this file), `plan.md` (the approach, migration, rollout and
risks) and `tasks.md` (the work packages in lane order).

## Why

- In a capture the brief dates 2026-12-05, the founder showed ChatGPT Free's "Context window full" card. It offers New chat
  with an automatic summary, or Upgrade to continue in the same chat. He asked for the same
  behaviour by subscription plan, and for token- and cost-saving behaviour to be the default.
- Today a Free chat has no context cap. Its history is trimmed or summarised silently. Two models
  that Free can reach charge more past 100K and 272K input tokens. Paid Auto already moves a prompt
  that would cross a threshold to a flat-priced backup model, but Free has no such backup, and a
  manual model pick on a paid plan has none either (`docs/research/context-window-limits-2026-12-04.md`).
- Ledger S81.12 says each plan's context limit is "enforced per request". Its only evidence is a
  display: `getPlanContextWindowTokens` in `packages/contracts/types/src/model-catalog.ts` feeds the
  pricing page and the mobile plans page, and no request path reads it.

## What the leaders do (research note, 2026-12-04)

| Question       | ChatGPT                                                            | Claude                                                        | Gemini                                      |
| -------------- | ------------------------------------------------------------------ | ------------------------------------------------------------- | ------------------------------------------- |
| Free window    | 27K (Instant)                                                      | "Up to 1M" on the pricing page; Free behaviour unknown        | 32K                                         |
| Cheapest paid  | 54K Instant, 256K reasoning                                        | Same window on every paid plan, by model                      | 128K                                        |
| Top paid       | 128K Instant, 400K reasoning                                       | 1M on the newest models                                       | 1M                                          |
| Free chat full | Blocking card: New chat with a summary, or Upgrade                 | unknown                                                       | No notice documented (inferred: truncation) |
| Paid chat full | A "maximum length" notice is documented; a summary card is unknown | Summarises earlier messages in the same chat; uses more usage | Same as Free                                |

The leaders agree that windows grow with the plan. ChatGPT is the only one with a documented Free
card. For paid plans, Claude compacts in place and Gemini keeps going; what ChatGPT's paid plans
show beyond the "maximum length" notice is unknown. The card wording and the "Continued from" link
come from the founder's screenshot only.

## Requirements

### R1. A context cap per plan, held as configuration

- `BillingPlanProductLimits` in `packages/contracts/types/src/billing-catalog.ts` gains one field,
  `chatContext`, with these parts:
  - `maxInputTokens`: a number, or `'model-window'` (the model's own window is the only bound);
  - `priceStepMaxInputTokens` (optional): the cap on a model that has a long-context price step,
    in place of `maxInputTokens`, so the chat follows the step and this is the most it may reach;
  - `offerNewChatAtShare` (optional, `'new-chat'` plans): the share of the effective budget from
    which the chat offers a new chat while it still takes messages;
  - `longContextPricing`: `'stay-below'` (input stays under every long-context price threshold of
    the model) or `'metered'` (the plan's usage pays the higher rate, as Claude's paid plans
    document);
  - `whenFull`: `'new-chat'` (refuse and offer the card) or `'compact'` (summarise in place).
- Values:

  | Plan                                 | `maxInputTokens` | `longContextPricing` | `whenFull` |
  | ------------------------------------ | ---------------- | -------------------- | ---------- |
  | Free                                 | 32,000 (a)       | stay-below           | new-chat   |
  | Basic                                | 128,000          | stay-below           | compact    |
  | Premium, Team                        | 256,000          | stay-below           | compact    |
  | Max, Ultra, Team Premium, Enterprise | model-window     | metered              | compact    |
  | Local, BYOK                          | model-window     | metered              | compact    |

  (a) Free, from D-2026-12-07-01: on a model with a long-context price step the cap is
  `priceStepMaxInputTokens`, set to Basic's 128,000 so Free never holds a longer chat than a paid
  plan, and the step bound below applies under it. One everyday model's step is at 100,000 input
  tokens, so its Free budget is 70,000 less the tool definitions; another's is at 272,000, so its
  Free budget is the 128,000. A model with no price step keeps the flat 32,000. `offerNewChatAtShare`
  is 0.8 on Free and unset on every other plan.

  The flat 32,000 follows Gemini's 32K, the higher of the two documented free windows. Basic follows Gemini's
  cheapest paid window. Premium follows ChatGPT's paid reasoning window. The top plans follow
  Claude's and Gemini's 1M. Local and BYOK never reach the managed route, and they are listed so
  that no reader special-cases them.

- The unit is the assembled input that `planContextTrim` measures: system prompt, memory and
  reference blocks, history and the latest message. The reply allowance is not counted. Tool
  schemas are not counted against the cap, but they are counted against a price threshold.
- One resolver, `resolveChatContextBudget`, in a new
  `packages/contracts/types/src/chat-context-budget.ts`, returns the effective input budget for one
  plan and one concrete model as the smallest of:
  1. the model budget: the window minus the reply allowance minus the fixed reserve;
  2. the plan cap (`priceStepMaxInputTokens` on a model with a price step, when the plan sets it);
  3. on a `stay-below` plan, the model's lowest long-context threshold, times a headroom ratio for
     estimator error, minus the tool-schema tokens.

  It also says which of the three bound the budget (`limitedBy`) and returns the plan's `whenFull`
  and `offerNewChatAtShare`. `offerNewChatAtTokens` turns the share into the estimated input from
  which a new chat is offered.
  `contextBudgetTokens` and its reserve constants move from
  `apps/web/features/chat/components/Composer/model-compatibility.ts` into the same module, so the
  web, the server and the clients read one copy.

- Every caller of the model window for sizing reads the resolver instead:
  - `planContextTrim` and `fitsModelContextWindow` (`context-window.ts`);
  - managed failover, so a fallback is skipped when the trimmed conversation does not fit its own
    budget (`managed-failover.ts`);
  - the attachment turn budget (`attachment-turn-budget.ts`);
  - the web composer's model-switch check (`model-compatibility.ts`), which takes the plan and, on
    a plan that refuses a full chat, warns "This chat is too long for <model> on your plan. It
    would be full there." before the switch;
  - Auto routing: `planRoutingInputBudgets` gives the router each reachable model's budget on a
    plan that refuses a full chat (`inputBudgetTokensByModel` on the routing request). A model the
    chat has outgrown is passed over, so Auto neither moves a long chat to it nor keeps the chat on
    it while another model still fits. When none fits, routing ignores the budgets and admission
    refuses the chat as full. Both checks stop at nine tenths of the budget, because they size the
    messages alone. The Rust resolver takes no budget: a CLI turn names no conversation and is
    trimmed, never refused (R2 rule 5);
  - `getPlanContextWindowTokens`, so the pricing page and the mobile plans page state the capped
    figure.

  The resolver runs after routing has picked a concrete model, so paid Auto's price-tier backup
  keeps working. A free-model promotion turn's `ContextSizing` is capped by the resolver, not
  replaced.

- The cap is a per-chat feature limit and not a usage amount. No usage meter is added anywhere.

### R2. What happens at the cap

Order of checks at admission, after the prompt is assembled and before compaction, the Free hold
or any provider call:

1. If the latest user message alone exceeds the effective budget, the turn gets the existing
   `message_too_long` (New chat would not help). When the plan, not the model, is the bound, the
   message says so and does not suggest a larger model (R2 copy).
2. If the history plus the latest message fits, the turn proceeds. On a plan with
   `offerNewChatAtShare`, a turn in a saved or temporary conversation whose assembled input has
   passed that share of the plan's own budget is sent whole and answered with the response header
   `X-AGI-Context-Window` (R4), so the client can offer a new chat before the chat is full.
3. If the plan is `compact`, the existing compaction runs against the effective budget. Its
   fallback is still the mechanical trim with a visible marker.
4. If the plan is `new-chat` and the turn belongs to a saved or temporary conversation, the turn
   is refused with `context_window_full`. Nothing is trimmed, summarised or sent. A paid
   reservation already taken is released at zero, as `message_too_long` does today.
5. If the plan is `new-chat` and the request names no conversation (the CLI, the API), the
   history is trimmed mechanically to the effective budget, with the marker. No card can be shown
   there, so no turn is refused.

- **Free (`new-chat`)** gets the card, from four fifths of its budget as an offer and at the cap as
  the only way on. There is no automatic compaction for Free: each compaction is a billed summary
  call, and ChatGPT Free blocks rather than compacting.
- **Paid (`compact`)** keeps automatic compaction in the same chat, following Claude. Paid plans
  never see the card in this change.
- **Inside one turn**, the tool loop's per-step trim runs against the effective budget on every
  plan, which extends the trim that today runs only on promotion turns. A step that cannot fit is
  trimmed mechanically. The next turn's admission then applies rules 1 to 5. No new stream frame
  is added.

Copy, each under one line at 320 px (experience contract, principle 13), in our own words. The
buttons name what happens next, so the card's sentence is one short clause for every variant:

| Where                                         | Text                                                                    | Buttons                                                                    |
| --------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Card, saved chat                              | This chat is full.                                                      | New chat with summary, New chat, and Upgrade to continue here when offered |
| Card, temporary chat                          | This chat is full.                                                      | New chat (blank, temporary), and Upgrade to continue here when offered     |
| Card, chat with a Local or own-key message    | Full. This chat can't be summarized.                                    | New chat (blank), and Upgrade to continue here when offered                |
| Card, from four fifths of the budget          | This chat is almost full.                                               | The same buttons, and Dismiss                                              |
| `error.message` (read alone by old clients)   | This chat is full. Start a new chat to keep going.                      | none                                                                       |
| Continuation header                           | Continued from <original title> (a link)                                | none                                                                       |
| Header, original untitled                     | Continued from an earlier chat (the whole line is the link)             | none                                                                       |
| Header, original deleted or not readable      | Continued from an earlier chat (no link)                                | none                                                                       |
| Summary disclosure label                      | Summary                                                                 | none                                                                       |
| Summary could not be written                  | Couldn't summarize this chat.                                           | Try again, New chat, and Upgrade to continue here when offered             |
| `message_too_long` when the plan is the bound | This message is too long for this chat. Shorten it or send it in parts. | none                                                                       |

- **New chat with summary** calls the continuation (R3). **New chat** opens a blank chat of the same
  kind and calls nothing; on a full chat it carries the refused text as its draft. While a summary
  is being prepared the blank New chat waits, so the summarized chat does not open over it.
- **Dismiss** appears only while the chat still takes messages. It hides the offer for the rest of
  that chat in the open page; a reload or a full chat shows the card again.
- **Upgrade to continue here** opens the existing Upgrade dialog. The label says what upgrading
  does for this chat (a paid plan summarises in place, so the chat goes on) and never names a plan
  (D-2026-12-07-01). The server shows it only when a self-serve plan above the current one has a
  larger cap (`SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER`).
- The card shows no token count, percentage or meter (D-2026-12-02-06), and no reset time, because
  nothing resets.

### R3. New chat with a summary

- **Who writes it.** The compaction summariser in `context-compaction.ts`, with the same utility
  route admission, secret redaction, source bound and summary cap. It gets a continuation entry
  point and does not copy the summariser.
  - **Input:** the original's active path, newest content kept when the bound cuts. When the
    original has a valid cached compaction summary, that summary is passed as the prior summary and
    only the messages after its boundary are sent.
  - **Billing:** charged to the person's own plan usage under a usage-ledger key derived from the
    new conversation id (namespace `conversation_continuation`). The ledger refuses a duplicate key
    and fails a reused key that arrives with a different body, so a double click never pays twice.
    On Free, the call goes through the Free windows (`reserveBackgroundUsage`).
- **Where the summary lives.** On the new conversation's own row, in a column
  `continuation_summary`, with a flag `continuation_summary_untrusted`. Prompt assembly injects it
  as a fenced block ahead of the history. It uses the existing summarised-history tags, and the
  untrusted tag when the summarised span held tool output from outside the trust boundary, so the
  tool gate still sees it. It is never stored as a message, so clients that predate it render
  nothing new. It is readable under the header's Summary disclosure, so nothing hidden steers the
  model.
- **Lineage.** A column `continued_from_conversation_id` (uuid, null, references
  `web_conversations(id)` with `on delete set null`, indexed) in migration
  `0464_conversation_continuation.sql`, with `down/0464_conversation_continuation.down.sql`. The
  column is set only by the server, at creation, and never changes afterwards. Conversations are
  soft-deleted, so the foreign key only matters at a hard purge. The wire therefore resolves the
  link on every read (R4).
- **What the new chat inherits.** It takes the original's model selection, selected route,
  project, organisation, standing instructions and trust mode. The title is the normal automatic
  title. The text the person was trying to send moves into the new chat's draft and is not sent.
- **Temporary chats.** No summary is written or stored. New chat opens a plain new temporary chat
  with no link, and the continuation endpoint refuses a temporary source.
- **Privacy.**
  - The summary is the person's own content, stored only in their new conversation under its owner
    and tenant (row-level security unchanged). It appears in the data export, and it goes with the
    row on delete, purge, and account or organisation erasure.
  - Deleting the original clears the link; the continuation keeps its own summary, which the person
    can read and delete with that chat (inferred to match ChatGPT, not documented).
  - The summary never leaves the original's trust boundary. The route serves Managed Cloud
    conversations only, and the summary is written on the managed utility route. A source that
    holds any Local or BYOK message is refused with `400 continuation_unavailable`, as scheduled
    runs refuse a Local chat. Every label a client may store counts, the most restrictive winning
    as for an artifact's origin: `metadata.privacyMode` `local` or `byok`, `metadata.providerMode`
    `Local` or `DirectByok`, and a Local or BYOK model id on the message, in its metadata or on the
    chat itself.
  - Each message is redacted for secrets whole, before the source bound cuts it, so no fragment of
    a credential reaches the summariser.
  - Turns refused as full (the client's stored error reply with `errorCode`
    `context_window_full` and the user message before it) are left out of the summary.
  - The summariser reads the newest 24,000 characters of the path (the compaction source bound).
    Reading the whole chat would raise the cost of every New chat, so the bound stays (decided
    2026-12-05 after the wave 12 runtime run: summaries were readable and described the chat, and
    only a detail placed in the oldest message was absent, as the bound implies). Revisit if a
    recheck finds a summary that misses the chat's point.
  - **Source bound.** A continuation keeps the newest text when the bound cuts, as above. In-place
    compaction on a paid plan reads the other way: every dropped message is read within the same
    24,000 characters, so a long span is not summarised from its first few messages alone. Each
    message gets an equal share, a short message's unused share goes to the longer ones, and a
    message over its share keeps its start and its end with `[…]` between them, where a
    request and its conclusion usually sit. Secrets are removed from each message whole before
    this excerpt is cut (the patterns key on a credential's prefix or closing line, so a fragment
    cut from the middle would no longer match), and the prior summary is redacted the same way.
  - **Summary output cap.** The summariser is asked for at most 150 words, and the provider is
    capped at 800 output tokens and the stored text at 2,000 characters
    (`MAX_COMPACTION_SUMMARY_CHARS`). A summary the provider stopped at its cap (`length` or
    `max_tokens`), or one over 2,000 characters, is never stored cut mid-sentence: it is cut back
    to its last complete sentence (its last whole word when it holds none) and ends with
    `[Summary shortened to fit.]`, which counts inside the 2,000. The marker tells the reader and
    the model that the record is partial. A summary left with nothing before the marker is
    empty, so it is a failed summary (`503 continuation_summary_failed`, nothing charged).

### R4. API contract

- **Almost full.** An admitted turn on a plan with `offerNewChatAtShare` whose input has passed
  that share carries the response header `X-AGI-Context-Window` with the JSON
  `{ "stage": "almost_full", "continue_with_summary": true, "show_upgrade_cta": true }`
  (`ContextWindowNoticeSchema`, `packages/contracts/cloud-contracts/src/context-window-notice.ts`).
  It is a header because it is decided at admission, before the first stream frame. The web client
  stores it on the answered message (`metadata.contextWindow`), so the offer survives a reload.
- **Capped turn.** The response is HTTP 400 with the standard error envelope, built before any
  provider call:

  ```json
  {
    "error": {
      "type": "invalid_request_error",
      "code": "context_window_full",
      "message": "This chat is full. Start a new chat to keep going.",
      "context_window": { "continue_with_summary": true, "show_upgrade_cta": true }
    }
  }
  ```

  - `CONTEXT_WINDOW_FULL_CODE` and `isContextWindowFullCode` live in `billing-catalog.ts`.
  - The code is deliberately **not** added to `MANAGED_QUOTA_BLOCKS`. Chrome (`side_panel.ts`,
    `freeTrialClient.ts`), VS Code (`utils/api.ts`) and mobile (`chat/[id].tsx`) turn every code
    in that map into a usage-limit or paywall card that offers Upgrade alone. That would break
    D-2026-12-01-06 and hide New chat.
  - It is not added to `error-taxonomy.json`: that file classifies the uppercase registry codes
    (`check:error-model`), and no lowercase chat code, `message_too_long` included, is in it.
  - `ContextWindowFullDetailsSchema` (zod) lives in
    `packages/contracts/cloud-contracts/src/conversations.ts`.

- **Continuation.** `POST /api/chat/conversations/{id}/continuations`
  (`managedCloudConversationContinuationsPath`).
  - Request (`ManagedCloudCreateConversationContinuationRequestSchema`): `{ id: uuid, draft?: string
up to MANAGED_CLOUD_MAX_DRAFT_LENGTH }`. The client generates `id` once per click. It reuses the
    `id` only to resend the same request after a network failure with no answer. Try again
    after any error response is a new click with a new `id`, because the usage ledger answers
    `idempotency_replay` for a key that was released or whose outcome is unknown, not only for
    one that completed.
  - `201` returns `{ conversation: ManagedCloudConversationWire }` with `continued_from` set.
  - A replay whose conversation exists returns `200` with it.
  - A replay with no conversation returns `409 continuation_not_created`; the client starts over
    with a new `id`.
  - `409 continuation_in_progress` while the first request is still running.
  - **Id rules.** The client picks the new chat's id, so the server never writes over a chat the
    caller already holds under it. A source the caller cannot read, a deleted one included, answers `404`;
    a temporary source and a Local or BYOK source are refused (`400 continuation_unavailable`).
    Both come before the id is looked up. After those, the id
    is read across every chat of the caller's, deleted and other workspaces included: the chat
    this request made from this source answers `200`; any other chat holding the id answers
    `409 idempotency_conflict`, so a client can never take over or resurrect a chat by reusing
    an id it has used.
  - `409 idempotency_conflict` when the same `id` arrives with a different source, or names any
    other chat of the caller's, a deleted one or one in another workspace included. It is checked
    before the summary is written. If a chat of the caller's takes the id while the summary is
    being written (the sync push and chat creation accept a client id), the summary is charged
    and the answer is the same 409; only an id held by another account, which the caller's reads
    cannot see, leaves it absorbed.
  - An insert that committed and then reported an error is found on the retry and charged as a
    created chat.
  - `400 continuation_unavailable` for a temporary source, for a source holding a Local or BYOK
    message, and for a chat with nothing to summarize.
  - `404` for a source the caller cannot read.
  - A Free usage-window refusal comes back unchanged (`free_trial_token_budget_reached`, which
    names the reset).
  - `503 continuation_summary_failed`: no conversation is created, and the lease settles at zero
    for the account. An empty summary is a failure, checked before anything is charged.
  - If the summary completes but the insert fails, the route retries the insert once. If that
    fails too, it answers 503 and the person is not charged for the summary. Both ledgers settle a
    lease as failed after the provider returned: the account pays nothing and the provider spend is
    recorded as absorbed cost (`absorbedMicrousd` on Free, `absorbedProviderCostMicrousd` paid).
    The summary is charged only after the new chat exists.
  - A repeated `id` on Free is answered as on the paid ledger (`continuation_in_progress`,
    `continuation_not_created`), never as a Free usage limit.
  - `503 continuation_unavailable` while migration 0464 is absent.
- **Wire and sync.** `ManagedCloudConversationWireSchema` gains:
  - `continued_from`: optional, `{ conversation_id: string | null, title: string | null } | null`;
  - `continuation_summary`: optional, `string | null`.

  `continued_from` is resolved live on every read and in the sync projection (`sync.ts`), never
  snapshotted. `conversation_id` and `title` are null when the original is deleted or the reader
  cannot see it. `continuation_summary` comes only on the single-conversation read, never in lists
  or sync pages. Sync push ignores both fields.

- **A database without 0464.** No existing statement changes its text to name a new column. Reads,
  sync, assembly and the export ask `conversationContinuationSchemaReady(db)` first (information
  schema, cached, as `chatFileSchemaReady` does for large uploads). When the answer is false,
  they behave exactly as today. Admission and the cap never read the new columns.

- **Registries.** In `concept-registry.json`, the continuation route joins the conversation
  concept's `mutators`. `shared-ownership.json` needs no new concept: the cap is part of
  "entitlements" (`billing-catalog.ts`).

### R5. Surfaces

The six apps share these semantics. Each renders the card natively.

| Surface | In this change                                                                                                                                                                                                                                             | Follow-up row                                                                                                                                                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web     | Card above the composer from the shared `unified-chat` component with its three choices and the almost-full stage, New chat with summary calls the continuation, header with link and Summary disclosure, composer model-switch check through the resolver | none                                                                                                                                                                                                                                   |
| Desktop | Same as web: the public Electron app shows the hosted web app (AGENTS.md section 5)                                                                                                                                                                        | Tauri build, not public                                                                                                                                                                                                                |
| Mobile  | Card, New chat with a summary and the "Continued from" divider in `apps/mobile`; Free hides the long-chat chip                                                                                                                                             | CONTEXT-FULL-MOBILE-01: the link through sync (`@agiworkforce/sync` record), localised strings, simulator check. MOBILE-CONTEXT-CARD-THREE-CHOICES-01 (`audit/registers/known-flaws.md`): the blank new chat and the almost-full stage |
| Chrome  | Statically read: an unknown code is not a quota block, so the side panel shows the failure text (`side_panel.ts`); not run                                                                                                                                 | CONTEXT-FULL-CHROME-01: card and continuation through `unified-chat`                                                                                                                                                                   |
| VS Code | Statically read: an unknown code becomes `AgiWorkforceApiError` with the server message (`utils/api.ts`); not run                                                                                                                                          | CONTEXT-FULL-VSCODE-01: card in the webview, Summarize command offers the continuation on Free                                                                                                                                         |
| CLI     | Free CLI turns that name no conversation are trimmed to the cap, never refused (R2 rule 5)                                                                                                                                                                 | CONTEXT-FULL-CLI-01: map `context_window_full` and `message_too_long` in `errors.rs`, print one line, `/new --continue` calls the endpoint                                                                                             |

Each follow-up is recorded as a difference in `audit/ledger/feature-surface-map.json` until it
closes (AGENTS.md section 3).

## Acceptance criteria

1. Every plan in `BILLING_PLAN_PRODUCT_LIMITS` has `chatContext`, and typecheck fails if one is
   missing.
2. Property test: for every plan and every model the plan can reach, the effective budget is no
   larger than the model budget, the plan cap, or, on a `stay-below` plan, the lowest threshold
   times the headroom minus the tool-schema tokens.
3. On a seeded Free account, a chat whose history passes its budget for the picked model (the
   price-step bound on a model that has one, held to Basic's cap; 32,000 on a model with none) gets
   `context_window_full` with HTTP 400. No provider call is made, and no usage, hold or
   provider-cost row is written. A chat past four fifths of that budget is answered and shows the
   card with New chat with summary, New chat and Upgrade; the provider's input count for that turn
   is under the model's price step.
4. On Free, a latest message alone over the budget still gets `message_too_long`.
5. On a seeded Premium account, the same chat is compacted with the visible marker and gets no
   card. On the model whose threshold is 100K, input stays under the threshold.
6. New chat creates exactly one conversation and one billed summary, even after two clicks or a
   retry with the same `id`. A different source with the same `id` gets a 409.
7. The new chat shows "Continued from <title>" linking to the original. After the original is
   deleted, a reload shows "Continued from an earlier chat" with no link.
8. The first turn of the new chat carries the summary inside the summarised-history fence, with
   the untrusted tag when the source span had untrusted tool output.
9. A temporary Free chat that fills offers New chat without a summary, and nothing derived from it
   is stored.
10. The data export includes `continuation_summary`. Deleting the new chat and erasing the account
    remove it.
11. The pricing page and the mobile plans page state the capped figure per plan as "up to", since
    the threshold clamp puts some models below the plan cap.
12. The card shows no count, percentage, meter or reset time, and reads as one line at phone
    width.
13. Desktop shows the same behaviour as web against the hosted web app.
14. On a seeded Free account, measured on localhost:
    - the first turn of a fresh chat uses at most 40% of the Free cap;
    - the first turn of a continuation (with its summary) also uses at most 40%;
    - a 10-turn chat of ordinary length fits under the cap.

    The 32,000 figure is provisional until this passes. If it fails, the cap is raised in the
    catalog.

15. A Free CLI request with no conversation is trimmed to the cap and never refused.
16. A web build against a database without 0464 serves reads, sync and turns exactly as before,
    and the continuation route answers 503.

## Non-goals

- A Free flat-priced backup model at the price threshold. The cap keeps Free far below every
  threshold, so a backup is unnecessary.
- A paid "New chat with summary" offer or a non-blocking long-chat hint (Perplexity's pattern).
  This is a later decision.
- Raising caps per organisation for Enterprise. `'custom'` is not in the type yet.
- Showing context meters on Free.

## Retirement

Checked 2026-12-12. The code shipped, but this spec is the only home of requirements R1 to R5
(caps by plan, the card copy, the continuation contract, surface table) and the acceptance list.
Only the decisions live in `docs/decisions/`. Before deleting this folder, move R1 to R5 and the
acceptance list into `docs/product/requirements.md` (behavior) and `docs/architecture/` (the
admission order and the continuation contract), and the open Chrome, VS Code, CLI and mobile follow-ups into
`audit/registers/known-flaws.md`.
