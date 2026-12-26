# Support ecosystem: messenger, assistant, resolution, human desk

Status: In development (branch `feat/support-ecosystem`)
Owner: Web support lead
Last updated: 2026-12-19

Decisions: `docs/decisions/2026-12-13-support-conversation-spine.md`. Schema:
`apps/web/db/neon/0477_support_conversation_spine.sql`. Task board:
`docs/specs/support-ecosystem/tasks.md`.

## Goal

A customer opens support anywhere on the web product, talks to the AGI Workforce support assistant,
gets real resolutions (account, subscription, billing, refunds, technical problems) with actions
that are executed and verified, and can always reach a person. A support specialist works the case
in an internal desk and replies; the reply appears in the customer's same conversation. One
conversation, one case, one audit trail.

## What already exists (reuse, do not replace)

| Piece                  | Where                                                                                                 | State on 2026-12-13                                                                                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Launcher and messenger | `apps/web/features/support/components/` (`SupportWidgetMount`, `SupportPanel`)                        | Only on `/help` and `/support`; assistant turns in React state only                                                                                                |
| Assistant              | `apps/web/lib/support/agent/`                                                                         | Grounded single-shot answer over a BM25 corpus built from `apps/web/content/support/*.md`; no tools; family slot `openai/gpt-fast`; abstention and injection tests |
| Confirmable actions    | `apps/web/lib/support/actions/`                                                                       | Proposal plus single-use token plus step-up; five actions; cancel and plan change excluded (`excluded.ts`)                                                         |
| Live handoff           | `apps/web/lib/support/handoff/`, `/operator/support`                                                  | Platform-admin only, wait deadline then email to the support inbox                                                                                                 |
| Tickets                | `apps/web/lib/support/tickets/`, `/api/support/tickets`, `/api/support/staff/tickets`                 | Separate thread; Support role answers in `SupportTicketQueuePanel`                                                                                                 |
| Refunds                | `apps/web/lib/services/billing-refund-service.ts`, `/admin/refunds`, `/refund-policy`                 | Assessment, automatic Stripe settlement, operator issue and decline, store detection; windows are constants                                                        |
| Staff console          | `apps/web/features/admin/lib/staff-capabilities.ts`, `settings-definitions.ts`, `/admin/staff/[role]` | Five roles, capability registry, step-up, audit, governed settings                                                                                                 |

## The spine

### Conversation

`support_handoff_sessions` row (one per conversation), owned by `owner_session_key` (the account id
when signed in, else the `__Host-anon-session-id` value, never client-supplied).

- `status`: `active` or `closed` for new conversations (legacy wait statuses stay for history).
- `handler`: `ai` | `human_requested` | `human`.
  - `ai -> human_requested`: the customer asks for a person, or accepts the assistant's
    recommendation, or a refund needs review, or the customer replies on the ticket itself
    (`PATCH /api/support/tickets/:id`), which starts no assistant turn, or the customer writes
    anywhere on a resolved or closed case. Opens or reopens the case.
  - `human_requested -> human`, `ai -> human`: a specialist takes the case (claim, assign to self,
    takeover from a live assistant conversation, or first public reply).
  - `human | human_requested -> ai`: staff only ("Return to assistant"), with a system event.
- The assistant writes only while `handler = 'ai'`, checked in the insert statement.
- `message_seq` allocates `support_handoff_messages.seq`; increment it in the same statement as
  the insert.

### Thread

`support_handoff_messages`, every row customer-visible:

| author                         | who                                                                                                            | rendered as                                                                       |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `user`                         | the customer                                                                                                   | right-aligned customer bubble                                                     |
| `ai`                           | the support assistant                                                                                          | "AGI Workforce Support assistant", with citations and action cards from `payload` |
| `agent`                        | a specialist (`author_user_id`, first name in `author_display_name`)                                           | "<First name>, Support team" with a person badge                                  |
| `system` with `kind = 'event'` | status events (`case_opened`, `case_status_changed`, `case_assigned`, `handler_changed`, `refund_update`, ...) | a centered status line                                                            |

`client_message_id` (8 to 64 url-safe characters) makes a retried send idempotent: same id, same
row. A send is shown as delivered only when the server returned its seq.

### Case

`support_tickets`, one per conversation (`handoff_session_id`, unique). Status and the customer
label derived from it:

| status              | assignee | customer sees                 |
| ------------------- | -------- | ----------------------------- |
| `open`              | none     | Submitted, awaiting review    |
| `open`              | set      | Assigned to a specialist      |
| `in_progress`       | any      | In progress                   |
| `awaiting_customer` | any      | Waiting for your reply        |
| `resolved`          | any      | Resolved (a reply reopens it) |
| `closed`            | any      | Closed (a reply reopens it)   |

`waiting_on` (`support` | `customer` | `none`) and `response_due_at` drive the inbox and overdue
detection; `first_response_due_at` and `first_response_at` measure first response. `version`
increments on every staff change and every customer message; a change names the version it read and
fails with 409 if stale. A reply names the last thread row the specialist had: over a newer customer
message, a resolving reply is refused and any other one leaves the case waiting on support.
`handover` is the staff-only structured summary written when the case opens.

### Staff-only tables

`support_ticket_notes` (internal notes), `support_ticket_events` (case history),
`support_tool_runs` (what the assistant or a specialist checked or did, with a verified finding),
`support_feedback` (answer helpful, resolution confirmed, CSAT), `support_notifications` (email
outbox with a dedupe key). No customer route reads any of them.

## Routes

Customer (owner predicate on every query; CSRF on writes; rate-limited):

| Route                                            | Purpose                                                                                       |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `GET /api/support/conversations`                 | the caller's conversations with case status, newest first                                     |
| `POST /api/support/conversations`                | start one (optional; the first message also starts one)                                       |
| `GET /api/support/conversations/:id?after=<seq>` | conversation, case view and messages after the cursor                                         |
| `POST /api/support/conversations/:id/messages`   | `{ clientMessageId, body }`; stores it, then runs the assistant when `handler = 'ai'`         |
| `POST /api/support/conversations/:id/escalate`   | `{ reason, contactEmail?, category? }`; opens or reopens the case, posts the commitment event |
| `POST /api/support/conversations/:id/feedback`   | answer, resolution or CSAT                                                                    |
| `POST /api/support/conversations/:id/close`      | the customer closes the conversation (or marks the case resolved)                             |
| `/api/support/actions/*`                         | existing propose and confirm, now bound to a conversation                                     |

Staff (capability from `staff-capabilities.ts`, server-filtered fields, step-up where consequential):

| Route                                                                     | Purpose                                                                                                                       |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/support/staff/tickets`                                          | inbox with views, filters, search, cursor                                                                                     |
| `GET /api/support/staff/tickets/:id`                                      | case, full thread, notes, events, tool runs, refund requests, customer context                                                |
| `POST /api/support/staff/tickets/:id/replies`                             | public reply into the conversation (`clientMessageId`)                                                                        |
| `POST /api/support/staff/tickets/:id/notes`                               | internal note                                                                                                                 |
| `PATCH /api/support/staff/tickets/:id`                                    | `{ expectedVersion, status?, priority?, category?, assignee?, tags? }`                                                        |
| `POST /api/support/staff/tickets/:id/takeover` and `/return-to-assistant` | handler changes                                                                                                               |
| `GET /api/support/staff/conversations`                                    | conversations by `state` (`active`, `finished`, `all`) and handler, with a cursor; the live list is `state=active&handler=ai` |
| `GET /api/support/staff/conversations/:id?after=<seq>`                    | one conversation read only, no takeover; each read is audited                                                                 |
| `GET /api/support/staff/metrics`                                          | operational metrics from the tables above, never constants                                                                    |

### A report and its case

A report or feedback item stays in `feedback`. Staff turn it into a case once
(`feedback.support_ticket_id`, `apps/web/features/admin/services/founder-feedback.ts`); the case
gets the report's text, app, diagnostics and the category `feedback`. The case reads the report's
screenshot and context through that link (`apps/web/lib/support/tickets/case-report.ts`), so
nothing is copied twice. A linked report has no status of its own: it reads as resolved while its
case is resolved or closed and as read otherwise, and a direct change is refused with 409.

`GET /api/operator?view=feedback` filters by list (reports or ratings), status, kind and source,
returns counts over every row and pages with a cursor. The founder console and the desk show the
same panel.

## Seams between owners

- **Conversation service** (`apps/web/lib/support/conversation/`, platform): store, cursor,
  idempotency, ownership, handler transitions, `appendConversationEvent`. Everyone else writes
  messages through it.
- **Assistant turn** (`apps/web/lib/support/agent/turn.ts`, assistant owner):
  `runSupportAssistantTurn(context)` returns `{ body, payload, toolRuns, recommendation }`; the
  conversation service persists the result only if `handler` is still `ai`.
- **Tools** (`apps/web/lib/support/tools/`, resolution owner): a registry of typed, server-validated
  read tools and action executors; every run is recorded in `support_tool_runs`. The model never
  queries the database or calls a provider directly.
- **Case service** (`apps/web/lib/support/tickets/`, desk owner): open or reopen a case, lifecycle,
  SLA (`apps/web/lib/support/sla/`), notifications (`apps/web/lib/support/notifications/`).
- **Refund engine** (`billing-refund-service.ts`, resolution owner): filing, assessment against the
  configured policy, settlement, verification by provider state, review decisions.

## Environment

- Worktree `.claude/worktrees/support-ecosystem`, branch `feat/support-ecosystem`.
- Database `agiworkforce_support` (a local clone; `apps/web/.env.local` in the worktree points at
  it). Apply migrations with
  `DATABASE_URL=<the clone URL from apps/web/.env.local> node scripts/neon-migrate.mjs apply --target local`.
- Dev server on port 3200, owned by the lead. Stripe test mode with `stripe listen` forwarding to
  port 3200. Clerk development instance; test accounts from `apps/web/scripts/dev-accounts`.
- Email: no provider key locally, so delivery is recorded as `blocked` in `support_notifications`
  and reported as not verified.
- Release order (founder action): migrations 0474 to 0484 must be applied in production before this
  code deploys: every support route reads columns they add. Until then each code reference to them
  is an entry in `scripts/config/migration-dependency-allowlist.json`.

## Journeys (acceptance)

The ten journeys and the edge cases in the founder's request of 2026-12-13, executed through the
real messenger and the real desk in two browser contexts (customer, specialist), with evidence in
`audit/ledger/verification-records.jsonl` and screenshots under the private evidence archive.

## Release actions (founder)

Nothing in this branch deploys or changes a production system. Before or at release:

- Apply migrations 0474 to 0484 to production before the code that reads them deploys: 0474 is
  the premium and ultra plan keys (pull request 695; follow `docs/runbooks/billing-catalog-migration.md`),
  0476 the Stripe event idempotency change (pull request 696) and 0477 to 0484 the support
  conversation. Production reported migration 473 as its latest on 2026-12-19. Each code reference
  to an unapplied migration is recorded in `scripts/config/migration-dependency-allowlist.json`;
  remove those entries once the migrations are applied.
- Add `refund.created`, `refund.updated`, `refund.failed` and `charge.refund.updated` to the
  production Stripe webhook endpoint's events, beside the events it already receives.
- Configure the email provider key on the deployment so support notifications send; without it
  they are recorded as `blocked` and the messenger tells customers to return to the conversation.
- Re-date the privacy, SLA and refund policy versions to the ship day if the release is later
  than 2026-12-13, and add the `publications` records the policy-version check asks for.
- Review the governed support settings (business calendar, response targets, refund policy,
  anonymous model share) in the settings registry; defaults keep today's behaviour and the
  founder's 24–48 business-hour target.
