---
id: "DOC-70-qa-fable-r3-review"
type: "qa"
title: "Revision 3 review of the 25 November architecture assessment"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Revision 3 review of the 25 November architecture assessment

Model: Fable 5.2 (`(model name)-2`), 26 November 2026. No code read or changed: this rests on the 25 November report ("the report", with its abbreviations CR, RP, RUN, EXE, STORE, DOCK, AUTO, PRICING, CAT) and the plan. Anything about the code that the report does not cite is marked unverified.

**Overall:** Revision 3 confirms the core design (report 2.1, 2.2, 2.4) and settles owner decisions 2 and 7. It changes five things: the update path, the event contract, permission scopes, the resolver's middle steps, and the fate of Automatic.

## (a) "Send update"

One endpoint, with the server deciding the disposition and returning it. The client never guesses.

| Run state when the update arrives | Disposition |
|---|---|
| Executor-held, with a tool loop | `steered`: appended to the same run through the existing steer (RUN:2806) and read at the next step. No new run or reservation. |
| Single-turn stream (no step boundary; no run row today, CR:1238) | `next_turn`: held and admitted when the stream ends. This is the shipped Queue behaviour, so the status must say "sends after this reply". |
| Waiting for input | `answered_input`: it answers the checkpoint (report 2.1). |
| Waiting for approval | `held`: stored on the run; the approval stays pending. |
| Already terminal | `next_turn`: admitted as a new turn under the conversation lock (ADM:35-58). |

- **Idempotency:** each update carries a client-generated update id, separate from the turn's `Idempotency-Key` (RP:3411-3418). A retry returns the recorded disposition. If the update becomes a new turn, its update id is that turn's request id, so the `(user_id, request_id)` rule (RUN:764-800) still gives one run and one reservation.
- **Race:** take the conversation lock, read the run state, then steer or admit. A steer the run never consumed before finishing is converted to `next_turn` in the same transaction.
- **Admission:** the active-run query must first be extended to human-held states (RUN:802-824, report 1.1 problem 6). Otherwise an update during an approval is admitted as a second run.
- **Owner decision 3 is narrowed, not closed.** "Typing never cancels the run" and "a decision resumes the same run" rule out supersede (RUN:3128) as the default. I recommend `held`: on Allow the action runs and the update is read at the next step; on Deny the model gets the denial and the update together.
- **Unverified:** whether the steer at RUN:2806 accepts human-held states, and whether today's queue is held on the client or the server.

## (b) Event contract

All events are per run, carry a monotonic sequence number and the turn's user message id (RP:814-823, which anchors the inline line), and are replayed from the journal on reconnect.

- `run.state`: the states at RUN:74-85, plus a terminal reason.
- `operation.started | completed | failed | outcome_unknown`: carries `operation_key` (EXE:206-350), a kind (file, code, search, browser, computer, connector, skill) and a structured subject such as a file name. The client renders "Creating fruit-prices.csv" from kind and subject, never from model prose.
- `approval.requested | resolved`, `input.requested`, `output.created` (artifact id and version), `update.received | applied`, and the `skill.*` events from report 2.3.

**Which state wins the inline line:**
1. Waiting on the person (approval, input, device).
2. `outcome_unknown` or a failure needing attention.
3. The most recently started operation still in flight, with a real count of the others.
4. Nothing. An `answer`-lane turn emits no operation events, so it has no activity line and no history.

**End states:**
- **Stopped:** cancelled by the user; outputs so far are kept and labelled.
- **Failed:** the error plus the last operation.
- **Waiting:** the checkpoint type.
- **Partial:** only when the run declared a deliverable and `output.created` is missing for it. Otherwise say "stopped" or "failed", not "partial".

**Changes to the report:**
- `start_task` (report 2.1) drops its displayed `steps`. A plan must not render as "2 of 5".
- Timestamps stay for audit and are not shown as elapsed time. D-14's "Progress (steps and time)", "Result", "Needs you" and "Context" sections are superseded.
- The panel shows each of the five sections only when that run's journal has matching events, replacing the report's "appears for `task`" rule. "Used in this session" comes from the journal and ledger (report 2.2), never the snapshot.

## (c) Permission scopes

The report saw approvals as run checkpoints (plan, tool, input, device; RUN:1424-3089, CR:1059-1069) and authorization per action class (read, write, send). It did not see any store for lasting grants; D-12 implies one, which is unverified.

| Action type | Once | This chat |
|---|---|---|
| Read, search, sandbox code, sandbox file writes | Yes | Yes, once a conversation-scoped grant exists, keyed by conversation, action class and resource |
| External send, publish, destructive, spend over estimate | Yes | No by default. D-12 allows it only with the account written out |
| Device and computer-use steps | Yes (device checkpoint) | Unverified; offer once only until the device runtime is read |
| An `outcome_unknown` operation | Always asks | Never covered by a grant |

- `approval.requested` lists the scopes offered, taken from the capability snapshot. The UI renders only those buttons.
- **Resume without duplicate:** the decision binds to the approval id, `operation_key` and input hash. A second delivery (double click, second surface) returns the recorded decision. The run resumes and the operation executes once through the ledger. Changed inputs need a new approval. A dead holder gives `outcome_unknown`, not a replay (EXE:315-332).
- "Ask / Auto" must be read only by the permission gate, never by routing.

## (d) Selection resolver

Report 2.4's order becomes:

1. `conversation_explicit`.
2. `remembered`: per-company model, then per-model provider. Written only on an explicit pick.
3. `configured_default`: user, then workspace (order is still owner decision 5).
4. `economical_default`: known-priced eligible routes only.

- Per-company memory does not say which company a new chat starts on. A "last explicit company" pointer is needed, or new chats skip to step 3 (new decision).
- **Automatic:** D-8.4 and D-9 are superseded. A stored "Auto" or Automatic becomes "no explicit choice" and falls through steps 2 to 4. The ranker (AUTO:981-1000, AUTO:1144-1157) survives only as step 4 and as provider choice when no preference exists. S3 has not shipped, so no D-8 data needs converting; today's Auto users do.
- **Shortfall:** the substitution at RP:6053-6111 is removed for `conversation_explicit`. I recommend the same for `remembered`. Decision 7 is resolved as "refuse with an offer".
- **Unknown price:** both `?? 0` defaults (PRICING:62-63, AUTO:988-989) must go before step 4 ships.
- **Attribution (decision 7 of the brief):** store model, creator, provider and route ids, their display names and the catalog version on the message, denormalized. History never resolves through the cross-creator remap (CAT/models.curation.json:598-603).

## (e) Migration and rollback deltas

| Stage | Delta | Rollback |
|---|---|---|
| 0 | Add message attribution fields, the update-id record and the new `selection_source` values | Columns unused |
| 1 | Snapshot gains surface, subscription, context and offered permission scopes, plus the three buckets: available now; needs connection or permission; unavailable | Flag off |
| 2 | Unchanged. Run-per-turn is still gated on latency, because `next_turn` covers run-less turns | Re-pin the prompt; flag off |
| 3 | Adds the event contract, the update endpoint and the admission fix | Flag off; composer returns to Queue |
| 4 | Now mandated. Must follow 3 on each surface, or nothing can reach `task` | Per-surface flag |
| 5 | Unchanged | Not reversible; last |

- **S1b (footer row):** keep. Remove the Chat/Work control from it at stage 4 and put Ask/Auto there.
- **S1a (Queue beside Stop):** behind a flag, relabel to "Send update", move Stop beside the inline status while a draft exists, and drop the chevron, long-press and shortcut steer path. Keep the queued list for `next_turn` items. Flag off restores S1a.
- **S3, S5, S6:** build straight to Revision 3: no Automatic row, inline permission cards, the five panel sections.
- **Old conversations:** as report section 4. Runs keep `work_mode`; `lane` is backfilled; the attribution is historical (DOCK:360); a pending plan keeps the old path. A continued old Work chat starts each new turn in `answer` and escalates on evidence. The stored mode (STORE:777) must not force tools.

## (f) Risks and owner decisions

**Changed**
- Decision 1 (what Pro buys) now blocks stage 4, since free accounts are refused Work by label (RP:4405-4420).
- Decisions 2 and 7 are resolved; decision 3 is narrowed.
- Decision 9 becomes "may the economical default use Sarvam-hosted models". Rupee prices cannot be ranked against dollar prices without the exchange-rate source (decision 10).

**New decisions**
1. Does Enter trigger "Send update"?
2. Remove Automatic entirely, or keep it as a non-default row? What are today's Auto users told?
3. Which company does a new chat start on?
4. What may "Auto" approve? I recommend never consequential actions. The label also conflicts with the D-9 rule against a bare "Auto".
5. Should `remembered` get the same no-substitution rule as an explicit choice?
6. Where does a "this chat" grant live, and where is it revoked?

**New risks**
- An update that looks delivered but waits for the reply to end. Mitigation: show the disposition.
- A chat grant reused for different inputs. Mitigation: key it by resource.
- No manual route to a task, so `start_task` reliability needs an evaluation set.
- Sarvam streaming, tool calls, usage fields and regions remain unverified (report 2.5).
