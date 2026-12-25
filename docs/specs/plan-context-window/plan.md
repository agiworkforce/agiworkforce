# Context window by plan: plan

Status: Shipped on web, desktop and mobile; pending move of lasting content
Owner: Platform lead
Last updated: 2026-12-04

## Placement

| Concept                           | Owner (registry or file)                                                                                                   | Change                                                                      |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| What a plan buys                  | "entitlements" → `packages/contracts/types/src/billing-catalog.ts` (`shared-ownership.json`)                               | `chatContext` in `BillingPlanProductLimits`                                 |
| Model window and price thresholds | "model capabilities" → `packages/contracts/types/src/model-catalog.ts`                                                     | read only                                                                   |
| Effective budget                  | new `packages/contracts/types/src/chat-context-budget.ts`                                                                  | resolver plus the moved `contextBudgetTokens`                               |
| Error envelope                    | "error envelope" → `packages/contracts/types/src/error-taxonomy.ts` and its JSON                                           | `context_window_full` in `entitlement`                                      |
| Conversation wire and sync        | "conversation" → `packages/contracts/cloud-contracts/src/conversations.ts`, projection `sync.ts` (`concept-registry.json`) | `continued_from`, `continuation_summary`, the continuation request and path |
| Summary writer                    | `apps/web/app/api/llm/v1/chat/completions/lib/context-compaction.ts`                                                       | continuation entry point                                                    |
| Card                              | `packages/ui/unified-chat`                                                                                                 | surface-neutral card with `onNewChat`, `onUpgrade` and `showUpgrade` props  |

Rejected placements:

- **The cap as a `ContextSizing` override.** It replaces the model budget instead of bounding it,
  and only promotion turns pass it.
- **Lineage as a `conversation_branches` row.** A branch names a branch point and is copied whole
  by `forkConversation`, which counts against Free's daily caps.
- **The summary as the new chat's first message.** Clients that predate it would render a system
  bubble, and fencing would depend on each client.

## Migration 0464 (database-engineer)

`apps/web/db/neon/0464_conversation_continuation.sql`, additive, no backfill:

```sql
begin;
alter table public.web_conversations
  add column if not exists continued_from_conversation_id uuid
    references public.web_conversations(id) on delete set null,
  add column if not exists continuation_summary text,
  add column if not exists continuation_summary_untrusted boolean not null default false;
alter table public.web_conversations
  add constraint web_conversations_continuation_summary_length
    check (continuation_summary is null or char_length(continuation_summary) <= 4000),
  add constraint web_conversations_continuation_not_self
    check (continued_from_conversation_id is distinct from id);
create index if not exists web_conversations_continued_from_idx
  on public.web_conversations (continued_from_conversation_id)
  where continued_from_conversation_id is not null;
commit;
```

- The length check leaves room above the 2,000-character summary cap.
- The index keeps the `set null` at a hard purge from scanning the table.
- The existing row-level security policies cover the new columns. `check:rls-boundary` confirms
  this.

`down/0464_conversation_continuation.down.sql` drops the index, the two constraints and the three
columns. Its header states the cost: continuations lose their link and their summary, and the
release code that reads the columns must roll back first.

Neither file is applied in production without the founder's instruction and
`--confirm-production`. There are no backup branches.

## Request path (server)

1. Routing picks the concrete model, as today.
2. `resolveChatContextBudget({ planTier, modelId, maxOutputTokens, toolSchemaTokens })` sets the
   budget.
3. `compactContextWindow` takes the budget and `whenFull`:
   - `message_too_long` first;
   - then a fit;
   - then compaction on `compact`;
   - then `{ contextFull: true }` on `new-chat` when the request names a conversation, with no
     trim;
   - otherwise the mechanical trim to the budget.
4. On `contextFull`, `request-processor.ts` releases any paid reservation at zero
   (`errorClass: 'context_window_full'`) and returns the 400 described in spec R4. This happens
   before the Free hold, the compaction call and the provider.
5. The tool loop uses the same budget per step.
6. When `conversationContinuationSchemaReady(db)` is true, prompt assembly prepends the
   conversation's `continuation_summary` as a fenced summarised-history block when one is present.

The continuation route (`apps/web/app/api/chat/conversations/[id]/continuations/route.ts`):

1. Authenticate.
2. Load the source under the owner and tenant scope. Refuse a temporary or deleted source.
3. Claim the usage-ledger key `conversation_continuation.<digest of source id and new id>`, with a
   request hash over the source id and its active-path digest.
4. Summarise.
5. Insert the conversation with `id`, the inherited fields, the summary, the untrusted flag and
   the draft.
6. Return 201.

On `idempotency_replay`, the route reads the conversation by `id` and returns 200.

## Observability

- Counters by plan: `chat.context_full`, `chat.continuation.created`, `chat.continuation.failed`.
- A warning when the provider-reported input of a turn on a `stay-below` plan passes a price
  threshold. This catches estimator drift against the headroom ratio.
- Product events, only after analytics consent (E36): `context_full_shown`,
  `continuation_started`. They carry no content.

## Rollout

The work ships in one release:

1. contracts;
2. the migration, in development;
3. the server;
4. web.

On a database without 0464, every path that would name a new column first asks
`conversationContinuationSchemaReady(db)` and behaves as today when it answers false (spec R4).
The continuation route answers 503 until the schema is present. Admission and the cap never read
the new columns. Free gets the card
the moment the server ships. Paid behaviour changes only in where compaction starts. Revert by
reverting the release; the down file is needed only to remove the columns.

## Risks

- **Free's fixed overhead is unmeasured.** If the system prompt, memory and reference blocks fill
  much of 32,000 tokens, Free chats fill quickly. The gate is the measurement in `tasks.md` W4. The
  fix is raising the cap in the catalog: every Free threshold is at least 100,000.
- **The headroom ratio rests on the estimator.** A dense script or a tool-heavy turn may
  under-count. The drift warning detects this.
- **Paid agent turns change.** Paid turns that used to run past a threshold mid-turn now trim per
  step on `stay-below` plans. This is covered by the tool-loop tests in W3.
- **Free attachments shrink.** The attachment turn budget becomes a share of the effective budget,
  so a Free turn admits less attached text than today. The policy ceiling and the cents cap are
  unchanged.
- **Plan limits.** D-2026-12-02-05 keeps Free at least as generous as Premium in usage until 2027-01-01.
  The cap is a feature limit, which E38 records; if the founder reads it as usage, raise Free's cap
  in configuration.

## Not verified

- Whether the Free summary reservation succeeds in practice. The code path exists
  (`background-usage-lease.ts`), but it has never been run.
- ChatGPT's card wording and its "Continued from" link come from the founder's screenshot only.
  ChatGPT paid and Claude Free behaviour is unknown.
- Which surfaces render the chat through `unified-chat` was not traced; only its imports were
  counted.
- The catalog's threshold for one premium developer model may be stale (research note, section
  on catalog drift). That is for the model-registry owner.
