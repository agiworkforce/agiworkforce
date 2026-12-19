# Support: one conversation, the ticket as its case, and what the assistant may do

Status: Current
Owner: Web support (lead), with security review
Last updated: 2026-12-13

The founder asked (2026-12-13) for an AI-first support operation in which customers resolve most
account, subscription, billing and technical problems without a person, can always reach a person,
and see a specialist's reply inside the same support conversation they started. The design is
`docs/specs/support-ecosystem/README.md`; the schema is migration
`apps/web/db/neon/0476_support_conversation_spine.sql`.

## What existed (read 2026-12-13)

- The messenger kept the assistant's turns in React state only (`useSupportSession`), so closing
  it or navigating away lost the conversation.
- A live handoff (`support_handoff_sessions`, `support_handoff_messages`, migration 0089) held a
  redacted transcript snapshot and a live thread behind a wait deadline, answerable only by a
  platform admin at `/operator/support`.
- Tickets (`support_tickets`, `support_ticket_replies`, 0024 and 0222) held a third thread, read by
  the settings Help page and answered by the Support staff role. A staff ticket reply never reached
  the messenger.
- Refunds (`billing_refund_requests`, 0299) had automatic assessment and Stripe settlement, with
  the windows as code constants.

## Decisions

- **D-2026-12-13-01 One conversation spine.** `support_handoff_sessions` is the support
  conversation and `support_handoff_messages` its only thread (customer, assistant, specialist and
  status events in one seq order). A conversation is created when a customer first writes. The
  tables keep their names; renaming would touch erasure, export, retention and every reader for no
  behavioural gain. `support_ticket_replies` is copied into conversations by 0476 and no longer
  written; a later migration drops it.
- **D-2026-12-13-02 The ticket is the case, one per conversation.** `support_tickets` carries
  status, assignee, category, priority, response deadlines and an optimistic version; its messages
  are its conversation's. Reopening reuses the ticket. Internal notes, case history, the assistant's
  tool runs, feedback and outbound notifications are separate staff-only tables, so a customer
  query of the thread cannot return a note by construction.
- **D-2026-12-13-03 `handler` decides who answers, on the server.** `ai`, `human_requested` or
  `human`. The assistant writes only while `ai`, checked in the statement that inserts its message,
  so a reply generated while a specialist took over is discarded, not shown. Only staff return a
  conversation to the assistant.
- **D-2026-12-13-04 Asynchronous cases replace the live wait.** Escalation opens (or reopens) the
  case and tells the customer the configured response commitment, computed from a business
  calendar and the priority; it never says "connecting". A specialist who is online sees the case
  at once and can answer live in the same thread. The wait-deadline statuses stay storable for
  history; new conversations use `active` and `closed`. This retires the timeout email path
  (`WEB-SUPPORT-TIMEOUT-EMAIL-SKIPPED-01`).
- **D-2026-12-13-05 Response commitments and refund policy are governed settings.** Business days,
  hours, time zone, holidays, response targets per priority and the discretionary refund rules are
  definitions in the settings registry (D-2026-12-08-11), changed by the CEO with step-up and audit.
  Defaults keep today's behaviour and the founder's stated 24–48 business hours; nothing else is
  invented. The 14-day EU, EEA and UK withdrawal right is law, not a setting.
- **D-2026-12-13-06 The assistant may cancel at period end, resume, and file refunds, after the
  customer confirms a card that shows the consequence.** This narrows the exclusion in
  `lib/support/actions/excluded.ts`, whose reason was that the customer must see the effective
  date, price and terms first: the confirmation card shows exactly those, server-computed, and the
  action executes only with a single-use token bound to that proposal. Plan upgrades still go
  through checkout (the assistant prepares the link and the preview). Account deletion, member
  removal and ownership transfer stay excluded. A store-billed purchase (App Store, Google Play) is
  never refunded through Stripe; the assistant explains the store's own refund route.
- **D-2026-12-13-07 Staff roles are the five that exist.** Support answers, assigns, notes,
  changes status and takes over (`tickets.manage`); refunds are approved and executed by Finance
  within its limit and by the CEO (D-2026-12-08-04); policy and settings are the CEO's. No new role
  is created. Every consequential staff change needs step-up, a confirmation that names the
  consequence and an audit record (D-2026-12-08-05).
- **D-2026-12-13-08 Support conversations are support content, readable by the Support role.**
  D-2026-12-08-08 keeps product chat content away from staff; support conversations are the
  "tickets" it already allows the answering role to read. The messenger tells customers that
  support conversations are read by the support team.
- **D-2026-12-13-09 Polling is the update mechanism.** Vercel serverless holds no socket, so the
  messenger and the desk read new messages after a seq cursor; a sent message shows as delivered
  only after the server stored it.
- **D-2026-12-13-11 Retention follows ownership.** A signed-in customer's conversations are kept
  while the account exists, exported with it and deleted by account erasure. A signed-out
  conversation with no case is purged `AGI_SUPPORT_HANDOFF_RETENTION_DAYS` (default 90) after its
  last activity. A case is never removed by that sweep; a closed case whose conversation has no
  owner account is purged a governed number of days after it closed (default 365, CEO-changeable),
  with its conversation. Erasure on request for a person without an account goes through the
  privacy-request process.
- **D-2026-12-13-12 Refund decisions are financial records.** Account erasure detaches a refund
  request from the account and clears its free text (the customer's details and the reviewer's
  note) but keeps the charge, amounts, assessment, decision and provider refund id for the window
  `credit_transactions` already uses (2922 days), under the legal obligation the privacy page
  names for tax and accounting records. A refund request still pending at erasure is closed as
  declined ("account deleted") and its case closed; the account-deletion confirmation says so
  while a request is pending, and Finance can still decide during the deletion grace period.
- **D-2026-12-13-13 Support sees what the customer sees, Finance sees the money.** The Support
  role reads the support conversation and its case, including refund amounts the customer's own
  thread shows; it cannot decide a refund. Finance reads refund requests, transactions and the
  refund history, but no conversation text: its views carry the refund reason, category and the
  details the customer wrote on the refund request itself (written for that decision), never the
  case title, the handover or the conversation's messages.
- **D-2026-12-13-10 Inbound email does not reach a conversation.** The email provider here sends
  only; a notification says to reply in the messenger and links to it. Nothing pretends an email
  reply was received.
