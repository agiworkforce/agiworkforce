# Support operations

Status: Current
Owner: Platform lead (the support desk sections: web support)
Last updated: 2026-12-19

How a support request reaches a person, how it is prioritised, escalated and
answered, and what support may say. Written for whoever answers support, and
for the reviewer who asks how support works. Every row names the code that
makes it true; where a process exists only as a human one, the row says so.

**The authority rule.** A prepared answer in section 7 is a convenience, never
a specification. Each one names the help article or public page it repeats.
When the two disagree, the article or page is right, the answer is rewritten,
and if the article is wrong too, the code decides and the article is fixed
first. A support answer never states a price, a limit, a date or a plan
entitlement from memory: it links the page that carries it.

## 1. Channels, and whether a person reads them

| Channel                                   | Who can use it                      | Who reads it                                                                                                                                                        | State today                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Help centre and its search                | Anyone                              | Nobody; it answers from the published articles                                                                                                                      | Always on; keyword retrieval with no model call                                                                                                                                                                                                                                                                                                                                                         |
| Email, `contact@agiworkforce.com`         | Anyone                              | An owner-designated person, once monitoring is confirmed                                                                                                            | The Web v1 published channel; monitoring is an external launch gate                                                                                                                                                                                                                                                                                                                                     |
| Support assistant                         | Anyone, signed in or not            | Nobody; it answers from the help corpus with citations                                                                                                              | On by default; its launcher shows on the help centre and the support page only. It answers questions about the product and refuses anything else, and it stops for the day at the per-visitor, per-account and whole-service ceilings (`support-agent-*` in `apps/web/lib/rate-limit.ts`). `NEXT_PUBLIC_SUPPORT_WIDGET_ENABLED=0` hides it and `SUPPORT_AGENT_ENABLED=0` stops automated answers        |
| Ask for a person (a support case)         | Anyone the assistant serves         | The Support role and the CEO, in the support desk (/admin/support)                                                                                                  | Always available from the messenger: the conversation gets its case, the customer sees the computed response commitment, and a specialist replies in the same conversation (sections 11 to 19)                                                                                                                                                                                                          |
| Ticket form (AGI Mobile; web form routes) | Signed-in accounts                  | The Support role and the CEO, in the support desk                                                                                                                   | A form opens a conversation and its case on the same spine; the specialist's reply shows in the app's ticket view and the web messenger, and the customer is emailed that there is a reply (no message text)                                                                                                                                                                                            |
| In-product feedback and bug reports       | Anyone; signed-out reports are kept | The Support role and the CEO, in the support desk's **Reports and feedback** (/admin/support?pane=feedback); the founder console's Feedback tab shows the same list | Stored with a triage status (new, read, resolved), reports apart from answer ratings. A signed-in bug report from the web app, AGI Desktop or AGI Mobile also emails the support inbox, with diagnostics when they were attached; **Reply with a ticket** turns a signed-in report into one case that keeps its screenshot, diagnostics and app, and from then on the report has the status of its case |

Sources: `apps/web/app/support/page.tsx`,
`apps/web/features/support/components/SupportWidgetMount.tsx`,
`apps/web/features/support/lib/route-visibility.ts`,
`apps/web/lib/support/agent/policy/out-of-scope.ts`,
`apps/web/lib/support/handoff/config.ts`,
`apps/web/features/settings/sections/HelpSection.tsx`,
`apps/web/app/api/feedback/route.ts`, `apps/web/app/api/mobile/feedback/route.ts`,
`apps/web/features/admin/components/FeedbackInboxPanel.tsx`.

**Automated support boundary.** The assistant retrieves relevant help articles
and maintained support answers before it can call a model. The support model is
resolved from the `openai/gpt-fast` family slot rather than
the general Chat Auto route. It returns JSON with reasoning disabled and offers
no model tools. If the selected model is unavailable or a route resolves to a
different model, support abstains instead of substituting a general assistant.
The company pays for support inference; it does not consume the asker's plan
credits. The existing daily ceilings and account privacy admission still apply.

Unrelated coding, writing and casual chat are rejected before model admission,
including requests wrapped in product or error terminology. Answers must have
real retrieved citations and pass the existing grounding checks. Program source
is refused even when an answer names a real citation. Missing documentation,
malformed answers and provider failures keep the existing help or human-handoff
path. Actions remain proposals behind the existing confirmation flow, and a
cancellation card is prepared only when the customer asks to cancel or says yes
to our offer of it. What a reply says was done, is fixed, is released or will
happen needs a stored event or a check about the very payment, problem or case it
names (`apps/web/lib/support/agent/turn/claim-evidence.ts`); without one it is
written once more and then withheld.

The published support prompt remains at its existing stable version; version 2
is still internal in the release ledger and requires its separate evaluation
before promotion. The server boundary does not rely on that unreleased prompt.
Sources: `apps/web/lib/support/agent/answer/model-route.ts`,
`apps/web/lib/support/agent/turn.ts`, `apps/web/lib/support/agent/turn/guard.ts`,
`apps/web/lib/support/agent/policy/out-of-scope.ts`,
`packages/ai/model-registry/catalog/model-families.json`, and
[OpenAI's model reference](https://developers.openai.com/api/docs/models).

For local development, `next.config.ts` projects the resolved bot-protection mode
into the browser so a local server does not initialize an unavailable platform
challenge. Production keeps its existing public-mode default. The endpoint's
CSRF, rate-limit and authorization controls are unchanged.

**How a case reaches a person.** Every case, from the messenger or a form, is a
row in the support desk's New and Unassigned views the moment it is stored, and
the support inbox is emailed an alert with only the case reference, category,
priority and a desk link (`apps/web/lib/support/tickets/case-service.ts`,
`apps/web/lib/support/notifications/`). A specialist answers in the desk; the
reply is stored in the case's conversation, where the customer reads it, and the
customer is emailed that there is a reply, with a link and no message text. When
email cannot be sent, the outbox row says `blocked` and the case is still in the
desk; nobody is told an email went out that did not.

**The alert mailbox is not the published one.** Staff alerts (a new case, a
missed deadline) go to `AGI_SUPPORT_FALLBACK_EMAIL`, which defaults to
`support@agiworkforce.com`, while every public page publishes
`contact@agiworkforce.com`. Either set the variable to the published address or
make sure the default mailbox is read. Without `RESEND_API_KEY` nothing is sent
and the outbox row says `blocked`.

**The live wait is retired** (D-2026-12-13-04): nobody waits on a timer for an
operator. The old live-wait routes under `/api/support/handoff/` are removed and
`/operator/support` opens the desk. A specialist who is online sees a new case at once and can answer it in
the same conversation while the customer is there.

## 2. What each plan is promised

The published commitments are on `/support` and `/sla`. When a customer asks for
a person in the messenger, the commitment they see is computed from the support
hours settings and the case priority (section 14), which default to these
targets:

| Plan                                   | Channel and commitment                                                                                                                          |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Local, BYOK, Free, Premium, Max, Ultra | Help centre, the support assistant, and a person on request. Target first response within 24–48 business hours (Monday to Friday, Central Time) |
| Team                                   | Email. First response within 1 business day, Central Time                                                                                       |
| Enterprise                             | A named contact. First response within 4 business hours for a service-down report, 1 business day otherwise                                     |
| Premium support                        | Only as a negotiated line on an Enterprise order form                                                                                           |

There is no 24/7 coverage and no page may imply it. A Team or Enterprise plan
is never queued below high priority, so it is never promised more than one
business day (section 3).

## 3. Priority and severity

A request's priority is read from the support tier on the customer's signed
agreement, not from anything the customer types
(`priorityForSupportTier` in `apps/web/lib/support/handoff/priority.ts`):

| Contracted tier                              | Priority | Severity when escalated | What escalation does                          |
| -------------------------------------------- | -------- | ----------------------- | --------------------------------------------- |
| `platinum`, `premier`                        | urgent   | `p0`                    | Pages on-call at critical                     |
| `enterprise`, `gold`, `priority`, `business` | high     | `p1`                    | Pages on-call at warning                      |
| `standard`, `silver`, none, or unrecognised  | normal   | `p2`                    | Filed to support engineering, nobody is woken |
| `basic`                                      | low      | `p3`                    | Filed to support engineering, nobody is woken |

On top of the contracted tier, a Team or Enterprise plan (read from the
entitlement owner, so a Team seat in someone else's workspace counts) raises the
priority to at least high. A case in the Accessibility barrier category is never
queued below urgent, whoever reports it and however the case gets the category (at open, on
reopen, or when staff change the category), because the published accessibility statement
(`/accessibility`) promises a reported barrier is treated as a top priority; staff cannot lower
it below urgent while the category stands. An unrecognised tier resolves to normal rather than to the top, and a failed
lookup resolves to normal rather than blocking the request. The severity comes
from the ticket's priority (`severityForPriority` in
`apps/web/lib/support/tickets/types.ts`), so it cannot be raised by retyping it
in the escalation form. This scale is about one customer's request. The
platform's own health has a separate severity ladder in
`docs/runbooks/incident-response.md`, and the two meet only where a `p0` or
`p1` escalation pages through the same dispatcher an incident uses.

## 4. Escalation tree

1. **Customer to support.** Email, a form, or a person asked for in the
   messenger (section 1); each is a case in the desk.
2. **Support to engineering.** The CEO escalates the case from the desk's
   Actions with a summary a responder can act on:
   `POST /api/support/tickets/{id}/escalate`, CEO only, CSRF-checked. A closed ticket or an empty summary is refused.
   The escalation gets its own reference id, and an open ticket moves to in
   progress so it leaves the unattended queue.
3. **Engineering to on-call.** A `p0` or `p1` escalation pages through
   `notifyIncident`. The rotation is `AGI_ONCALL_ROTATION`; a page climbs from
   `primary` to `secondary` to `everyone` after the escalation interval, 15
   minutes unless configured (`apps/web/lib/server/incident/on-call.ts`). With
   the rotation unset there is no responder. The escalation records whether the
   page was delivered, unconfigured or failed, and never claims a page the
   dispatcher could not deliver.
4. **On-call to incident.** When the cause is the platform rather than the
   customer's account, `docs/runbooks/incident-response.md` takes over, including
   the customer notice and its template.
5. **Anything touching personal data.** `docs/runbooks/personal-data-breach.md`
   owns the clock and the notices. Support does not improvise a parallel one.

For an Enterprise customer the people on the customer side are the billing and
procurement contacts on the signed agreement; there is no account-manager model
in the product.

## 5. Knowing who is asking

- **Signed in.** A conversation and its case take the account from the
  session, never from the request body (`apps/web/lib/support/conversation/`).
- **Signed out.** Asking for a person needs a contact address; the visitor
  reads replies in the same browser or through the emailed link to that one
  conversation.
- **Emailed links.** A link reaches one conversation, reads it and sends a
  message, nothing else; it stops working when the case is resolved or closed.
  A message sent through a link is marked "Sent from an email link" in the desk:
  on an access recovery or an appeal, its sender has not been shown to be the
  account holder.
- **Email.** Nothing in the product verifies who sent an email. Ask for the
  **User ID**, and the **Organization ID** for a workspace question, from
  Settings, Account; they locate the account and grant nothing.
- **Changing an account.** There is no screen from which support changes an
  account on someone's behalf. The support assistant's actions run only for the
  signed-in holder after they confirm, with a single-use token
  (`apps/web/lib/support/actions/`). So the answer to "change my email, plan,
  owner or password" is the signed-in path, not a favour.
- **Reading an account.** An operator reads customer content only under a
  break-glass grant: requested with a reason, approved by a second operator,
  expiring, and written to a hash-chained trail
  (`docs/runbooks/break-glass-production-access.md`).
- **Lost every sign-in factor.** A person who has lost the authenticator and
  every backup code files an access recovery request without signing in
  (`POST /api/support/recovery`, `apps/web/app/api/support/recovery/route.ts`;
  `lost` is `password`, `email` or `factor`). It is CSRF-checked, rate limited
  and bot-challenged, and always answers 202 so it does not reveal which
  addresses have accounts. For an account that exists and does not have
  Advanced Account Security on, it opens a case about the account, with the
  requester's contact address; nothing is mailed to that address. The case belongs
  to the requester: whoever is signed in to the account, who may have taken it over,
  cannot list, read, answer, close or export it (`ownedBy` in
  `apps/web/lib/support/tickets/store.ts`), and the requester follows it through the
  emailed link. Only the CEO can remove a second factor or replace the sign-in
  email, from the desk's Actions on that case
  (`apps/web/app/api/support/staff/tickets/[ticketId]/recovery/route.ts`); each
  ends every signed-in session and is audited, and the case never goes back to
  the assistant. An account with Advanced Account Security on gets no case and
  cannot be restored by support; the owner recovers with a recovery key. What evidence
  proves the requester is the account holder has not been decided (an owner
  decision); until it is, do not use those controls, and never take a new
  sign-in address from the thread alone.

## 6. Diagnostics

Every surface can produce the same support diagnostics bundle: web, desktop,
mobile, the CLI, and both extensions
(`apps/web/lib/support/diagnostics/__tests__/surface-contract.test.ts`).
`POST /api/support/diagnostics` is signed-in only, redacts secrets a surface
left in a recent event, overwrites the build facts a client cannot know, strips
query strings, and refuses a bundle that does not validate. A ticket that
carries one has it validated rather than passed through. Besides device and
build facts, a bundle carries the open conversation's id and a short list of
recent events whose messages are redacted and cut to a fixed length
(`apps/web/lib/support/diagnostics/schema.ts`).

The web feedback form (account menu, **Get help**, **Send feedback**; AGI
Desktop's Help menu opens the same form) attaches the bundle to a **Something
is broken** report behind an **Attach diagnostics** switch that is on by
default and shows what it holds. `/api/feedback` and `/api/mobile/feedback`
validate and re-redact it with the same `normalizeDiagnostics` the ticket route
uses; the report shows it under **Diagnostics**, and the case opened from the
report shows it with the picture under **Report**. What each app sends is in
section 10. A report that waited in an app before it was sent also shows when it
was **Written**.

## 7. Prepared answers

Each answer names its authority. Change the authority first, then the answer.

**Billing: "I can't upgrade."** Authority: `apps/web/content/support/billing-and-plans.md`.

> Paid upgrades are opening in stages. On the Free plan, choosing a plan opens
> the upgrade waitlist: you can join it, or continue to checkout with an access
> code if you have one. Nothing is wrong with your account.

**Billing: "Cancel my subscription."** Authority: the same article.

> If you pay on the web, Settings, Billing, **Cancel plan** opens the billing
> portal at cancellation, and access continues to the end of the period you
> paid for. If you subscribed through Apple or Google, cancel with them; we
> cannot change a store subscription.

**Billing: "Where is my invoice?"** Authority: the same article.

> Invoices are in Settings, Billing once you have been billed on a paid plan. If
> your workspace pays for your plan, your organization provides the invoices
> and they are not shown in your own settings.

**Security: a vulnerability report.** Authority: `apps/web/app/security/page.tsx`, "Reporting a vulnerability".

> Thank you for the report. We review reports on a best-effort basis during
> working hours and do not publish a fixed acknowledgement or remediation time.
> We do not run a paid bounty programme; if you would like credit, we will name
> you in the changelog. Good-faith research within the published scope is
> covered by the safe-harbour statement on our security page.

**Security: "Do you have SOC 2, ISO 27001 or a penetration test?"** Authority:
`/security` and `/trust`.

> No. We hold no SOC 2 report, no ISO 27001 certificate and no third-party
> penetration test report, and no audit is underway. Our security and trust
> pages list what we do and what we have not done, with dates.

**Security: "I think someone is in my account."** Authority:
`apps/web/content/support/account-security.md`.

> In Settings, Account, review the session list and revoke any you do not
> recognise, or use **Log out of all devices**. Change your password from
> Settings, Account, Security, and regenerate any API key you use. If two-factor
> authentication is off, turn it on there.

**Privacy: "Delete or export my data."** Authority:
`apps/web/content/support/delete-your-account.md`,
`apps/web/content/support/export-your-data.md` and `/privacy`.

> Export is in Settings, Account. Deleting your account is also in Settings,
> Account and runs 24 hours after you confirm, with a cancellation window until
> then. For anything given without an account, or a request the settings do not
> cover, use the form at `/privacy/requests`.

## 8. What support does not have

Stated so nobody promises it:

- Content in email. Support emails a customer only to say there is a reply, a
  request for information, a resolution or a refund update, with the reference
  and a link (section 15); no receipt on opening a case, no feedback receipt, and
  never the message text. The privacy request form and a bug report mail the
  support mailbox, not the requester.
- Inbound email. A reply to a support email is not read (D-2026-12-13-10); the
  email says to answer in the conversation.
- A per-customer status feed or incident subscription. `/status` is the same
  page for everyone.
- A published list of known issues. Current defects are tracked for engineers in
  `audit/registers/known-flaws.md`, which is not written for customers and is
  not to be quoted to them.
- A written evidence standard for completing a recovery request for an account
  that has lost every sign-in factor (section 5). The filing route and the
  staff completion route exist; the standard does not.

## 9. Triaging feedback and bug reports

Written for one person. The targets below are internal working targets for
the founder, not a promise to customers: `/support` publishes no response
commitment for Free or the individual paid plans (section 2), and nothing here
may be quoted to a customer as one.

**Intake, once each working day.** Open the support desk: its case views, then
**Reports and feedback** (`/admin/support?pane=feedback`), which lists every
report, 50 at a time, with counts over all of them. Ratings of answers are a
separate list, so they never push a report out of sight. Bug reports from
signed-in accounts also arrive in the support inbox by mail when this
deployment can send it. A bug-report mail goes out after the reporter's reply, within two hourly limits
that both fail closed (`apps/web/lib/rate-limit.ts`): one per account
(`bug-report-email`) and one every reporter shares (`bug-report-email-global`),
so many accounts together cannot flood the inbox. A report over either limit, or
made while the rate limiter cannot be reached, is stored and not mailed, so
**Reports and feedback** is the complete list. Check `/status` and the alerts in
`docs/runbooks/incident-response.md` before treating a burst of similar
reports as separate bugs.

**Severity.** A report takes the severity of the defect it reveals, on the
ladder the known-flaws register already uses. A customer's contracted priority
(section 3) decides who answers first; it does not change the defect's
severity.

| Severity | The report shows                                                                              | Working target                                                                                    |
| -------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Critical | The service down for many people, data loss or exposure, a security hole, money taken wrongly | Same working day. Move to `incident-response.md`; personal data goes to `personal-data-breach.md` |
| High     | A main journey (sign-in, chat, files, upgrade) broken for a group of users with no workaround | Triaged within one working day; fixed or a register row with a plan within two                    |
| Medium   | Broken with a workaround, or for one account or one browser                                   | Triaged within three working days                                                                 |
| Low      | Cosmetic, wording, or a feature request                                                       | The weekly review                                                                                 |

**Reproduce before recording.** Read the message, the screenshot and the
diagnostics: the server release says which deploy the reporter was on, the
recent events show what failed just before. Search
`audit/registers/known-flaws.md` by path or symptom; when a row exists, add
nothing new and mark the report read. Otherwise reproduce on a local build with
a seeded account of the same plan (`pnpm dev:accounts seed`), never in the
reporter's account; reading their content needs a break-glass grant
(section 5).

**Record.** A reproduced defect becomes one row in
`audit/registers/known-flaws.md` (id, severity, symptom, evidence, date,
surface). The repository is public: the row names the symptom, the code path
and the date, never the reporter's email, account id, message text or
screenshot. A report that does not reproduce is marked read with nothing
recorded, and is reopened if a second report matches it.

**Close the loop.** Mark a report resolved when its fix ships or its question
is answered. When the reporter needs an answer, **Reply with a ticket** opens a
case in their name, once however often it is pressed; answer it in the desk, and
the reporter reads the reply in their support conversation and is emailed that
there is one when email is configured. A report with a case has no status of its
own: resolving the case resolves it, and a reopened case makes it read again. A
signed-out report has nobody to answer, so it can only be marked. A fix a user can see
gets its `CHANGELOG.md` entry, which is what the release notes show.

## 10. Feedback loops for the beta and the public release

**Free launch and staged beta.** Once a week, read every report of the week in
the Feedback tab, including resolved ones, and write down the counts by kind
(bug, feature request, general) and by source, and the three most repeated
themes. Repeated themes become product work in `audit/` per
`audit/README.md`; a theme that matches a leader's behaviour follows
`docs/product/competitive-guidance.md`. Response ratings (thumbs up and down)
appear in the same tab under the subject "Response rated up" or "down" and are
counted the same way.

**Public release.** The daily intake and the weekly review continue. A
release's blockers are checked against the week's High and Critical reports
before it ships (`audit/blockers/`). Incidents are announced on `/status` and
handled by `incident-response.md`, not answered report by report.

**A report is stored once.** A client that gives a report an id keeps it until
the server has answered, so a repeat after a lost answer finds the first row and
makes no second row, picture or email (`feedback.client_report_id`, migration
0489). A client that sends no id is stored each time. `written_at` holds when
the person wrote the report, up to 14 days before `created_at` for one that
waited in a browser or an app. A picture that private storage does not take is
lost and the report is kept; the sender is told. A report written under one
account is refused for another (`written_by` in `POST /api/feedback`: 401 when
nobody is signed in, 409 for somebody else), so it waits for its author.

**What each surface sends today.** A change a surface still needs is in the
right-hand column.

| Surface     | In-product report                                                                                                                  | Diagnostics attached to it                                                           | Missing |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------- |
| Web         | Account menu, Get help, Send feedback; Settings, Help, Report a bug; waits when offline                                            | Bundle behind a switch, screenshot, the build's commit as `web-<commit>`, page       | Nothing |
| AGI Desktop | Help menu, Send Feedback opens the web form, sent as `source: desktop`                                                             | As web, with the app's version, OS, OS version and architecture in `metadata.client` | Nothing |
| AGI Mobile  | Settings, Report App Issue (Cloud: `/api/feedback`; older builds: `/api/mobile/feedback`; Local: the mail app); waits when offline | Build, OS, device model; bundle behind a switch; picture                             | Nothing |
| CLI         | `/bug`, `/feedback` and `/feedback feature`; waits when offline                                                                    | Version, OS and architecture; `/bug` adds the bundle unless `--no-diagnostics`       | Nothing |
| VS Code     | Code: Help, Send feedback; waits when offline                                                                                      | Version, editor, OS and architecture; bundle with a bug report                       | Nothing |
| Chrome      | Options, Report a problem; waits when offline                                                                                      | Version, OS and architecture; bundle behind a switch                                 | Nothing |

## 11. The support desk: the model in one paragraph

A customer talks to the support assistant in the messenger. That conversation is the only thread:
customer, assistant, specialist and status lines in one order. When the customer asks for a person
(or the assistant recommends one, or a refund needs review), the conversation gets its case
(`support_tickets`, one per conversation) and the customer sees the response commitment. A
specialist answers in the desk; the reply is stored in the same conversation and appears in the
customer's messenger. Internal notes, case history, the assistant's investigation and the email
outbox are separate staff-only tables, so nothing staff-only can reach the customer's thread.

## 12. Who does what

| Role    | Where                                 | May                                                                                      |
| ------- | ------------------------------------- | ---------------------------------------------------------------------------------------- |
| Support | `/admin/support` (`tickets.manage`)   | read cases, reply, add notes, assign, change status, priority, category, tags, take over |
| Finance | refund review (`billing.refund_read`) | read refund-review cases; decide refunds within its limit (`billing.refund`)             |
| CEO     | everything above                      | also escalate to engineering, restore account access, change support hours and targets   |

Every route checks the capability on the server; what the desk hides is never the enforcement. A
staff role reaches the desk from its role page (`/admin/staff/support`), whose Support desk panel
shows the live counts. `/operator/support` (the retired live-wait queue) redirects to the desk.

## 13. The desk

- **Views** (left rail, each with a count from the same query as its list): All open, Assigned to
  me, Unassigned, New (open, never answered, unassigned), Overdue (support owes a reply and the
  deadline passed), Waiting for support, Waiting for customer, Refund review (opened for a refund
  review or holding a pending refund request), Escalated to engineering (an unresolved
  engineering escalation), Resolved, Closed. "With the assistant now" lists open conversations the
  assistant is answering, with Take over.
- **Search and filters**: reference, account id, contact email or subject (never message text);
  status, priority, category, assignee (me or nobody), refund.
- **A case**: the conversation as the customer sees it; a Reply composer (public, the specialist's
  first name is shown) and a separate Internal note composer (tinted, never shown or emailed);
  status, priority, category and assignee in the header; customer context, the assistant's
  investigation (handover and the checks it ran), refunds, notes, tags, actions and history in the
  side panel.
- **Unsent text** is kept per case and per composer in the browser tab's session storage, so a
  refresh, a poll or switching cases does not lose it. A failed send keeps the text; sending again
  reuses the same message id, so the customer never sees it twice.
- **Two people at once**: every change names the case version it read. If someone changed the case
  first, the desk shows "Someone else changed this case…", reloads it and asks you to check. Two
  replies from two specialists both land, in order.
- **Live updates**: the open case polls every 5 seconds for new messages after the last one it
  holds and re-reads the whole case only when its version or last change moved; the inbox and the
  live list poll every 15 seconds. Polling stops while the tab is in the background. Desk routes
  share the `support-desk` rate bucket (120 a minute per person, fail closed).
- **Audit**: every full read of a case is recorded; a poll is recorded when it returns messages. A
  polled list is recorded the first time each page, filter or search is read and then at most once
  every 5 minutes; every page read under All or Finished conversations is recorded.

### Taking over and handing back

- Your first public reply on a case takes the conversation from the assistant and, if nobody is
  assigned, assigns it to you. Take over does the same without a reply.
- Return to assistant gives the conversation back: the assistant answers at once what the customer
  asked and nobody has answered, a question its own answer was cut off from when you took over
  included, and then their next messages. The case stays open with no response deadline until it is resolved or the customer
  asks for a person again. It asks for confirmation first. Taking the case back gives it a new
  deadline. A reply the customer writes on the ticket itself (the phone's ticket screen) asks for a
  person: the assistant does not answer there, so the case waits on support again, with a new
  deadline. A resolved or closed case reopens for a person wherever the customer writes, the
  messenger included, and the support inbox is told each time.
- A change is refused when the customer wrote after what you have on screen: the case reloads, your
  text is kept, and nothing was sent or resolved. "Send, waiting for customer" over a newer message
  sends the reply and keeps the case with support.
- Access recovery and account appeals never go back to the assistant: the requester may not be the
  account holder, and the assistant acts with the account's tools.
- Status and assignee changes ask for confirmation, because each posts a line in the customer's
  conversation and some send an email.

## 14. What the customer is promised

The commitment is computed, never typed. Settings (CEO, step-up, audited; area Support in the
settings registry): time zone (default America/Chicago, the published "Central Time"), business
days (default Monday to Friday), the working window (default the whole day, minutes 0 to 1440),
holidays (local dates), and per priority the promised range and the deadline in business hours.

Defaults: urgent 4 business hours; high 1 business day; normal and low 24–48 business hours. With
the whole-day window, business hours are elapsed hours on business days, so "24–48 business hours"
means one to two business days, as `/sla` states it. Narrow the window and the same numbers mean
working hours. An accessibility barrier takes the urgent target (4 business hours), because
`/accessibility` promises a top priority; no separate target exists for it. A Team or Enterprise plan is never queued below high; a contracted support tier can
raise it further (`lib/support/handoff/priority.ts`, which reads the plan from the entitlement
owner, so a Team seat in someone else's workspace counts).

When email can reach the customer, the text is the founder's: "Your request has been submitted
successfully. A human support specialist will review your case and get back to you within 24–48
business hours. You can close this chat, and we will notify you by email when there is an update.
You can also return here to continue the same conversation." When it cannot (no email provider on
this deployment, or no address for a signed-out visitor), it says replies appear in the
conversation instead of promising an email.

The deadline (`response_due_at`) runs only while support owes a reply. A reply that waits on the
customer stops it; the customer's next message starts a new one. The daily support sweep records
each missed deadline once (`sla_breached`) for the metrics and queues one overdue alert.

## 15. Emails

Outbox: `support_notifications`, one row per event and dedupe key, written in the transaction of
the change it reports, sent after the response and retried by the background job drain (five
attempts).

| Event                    | To            | Says                                                                                                                                                                            |
| ------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `staff_reply`            | customer      | you have a new reply, the reference, a link to the conversation                                                                                                                 |
| `information_requested`  | customer      | support needs more information, reference, link                                                                                                                                 |
| `case_resolved`          | customer      | marked resolved; replying reopens it; reference, link                                                                                                                           |
| `refund_update`          | customer      | there is an update on your refund; reference, link                                                                                                                              |
| `staff_case_opened`      | support inbox | a case opened, or a finished one the customer asked a person about again: reference, category, priority, link                                                                   |
| `staff_customer_waiting` | support inbox | the customer wrote after support last acted, reopened a case, or asked for a person again after the assistant had it; one for each silence: reference, category, priority, link |
| `staff_case_overdue`     | support inbox | reference, category, priority, desk link                                                                                                                                        |

No email carries message text, a transcript, a note or an amount. Replies to the email are not
read (inbound email does not reach a conversation, D-2026-12-13-10); the email says so. A signed-in
customer's link opens the conversation after sign-in; a signed-out visitor, a locked-out account
(access recovery) or a suspended one (appeal) gets a 30-day link to that one conversation.

Support update emails are transactional replies to the customer's own request, so they are not
governed by the marketing preferences; the preference state found at send time is recorded on the
row (`recipient_preference`) for audit.

Row status: `sent`; `blocked` when this deployment cannot send email (no provider key, or a
preview deployment without the opt-in), never reported as delivered; `suppressed` when there is
nobody to send to; `failed` after a provider refusal.

## 16. Where cases come from

- The messenger: the customer asks for a person, the assistant recommends one, or a refund needs
  review (`openOrReopenCase`).
- Forms, on the same spine (`lib/support/tickets/intake.ts`): the mobile app's ticket screen and
  the web's `/api/support/tickets` (`openTicket`), usage discrepancy reports, feedback a specialist
  turns into a case, account appeals, and access recovery. A form's text is the conversation's
  first customer message; the mobile app reads the specialist's replies from the same thread.
- A specialist taking over a conversation the assistant is answering (staff-initiated; the
  customer sees that a specialist joined, not a commitment).

**Reading a conversation without a case.** **All conversations** in the desk lists every support
conversation, open or finished, whoever answered it, 25 at a time. Opening one shows the whole
thread read only: nothing is taken over, and the customer sees no change. Each read writes a
`data_accessed` row with the staff member, the conversation and its owner; each page of
the list is recorded too. Read one to answer a question about it or to check the
assistant, not to browse.

## 17. Retention

The daily sweep applies `purgeExpiredConversations`: signed-out conversations with no case after
the handoff retention window, and finished signed-out cases after
`support_signed_out_case_retention_days`. Signed-in conversations and open cases are never purged
by it. An unreadable setting deletes nothing.

## 18. Checks when something looks wrong

- **A reply did not reach the customer**: open the case; the reply is in the thread with a seq if it
  was stored. The customer's messenger polls after its last seq; reopening the messenger loads the
  whole conversation.
- **An email did not arrive**: read the outbox row for the case (`status`, `error`, `attempts`).
  `blocked` means this deployment cannot send email.
- **A case is missing from a view**: check its status and `waiting_on`; returned-to-assistant cases
  have no deadline and are only in All open.
- **A staff alert was not sent**: `suppressed` with `not_waiting_for_support` or `case_finished`
  means support had answered, handed back or finished the case before the alert could go out. If
  the customer waits again, the alert is queued again.
- **"Someone else changed this case"** is expected when two people edit at once; check and repeat.

## 19. Known limits (2026-12-26)

- Bounces and complaints: nothing in the repository records provider bounces or complaints, so a
  bounced address is skipped only if the provider's own suppression refuses the send (recorded as
  a final `failed`). Not verified.
- Overdue alerts and repeats of a failed send go out with the background job drain, every five
  minutes, so an overdue alert can lag by that much; the desk's Overdue view is live. New-case,
  customer-waiting and refund alerts and reply emails are sent right after the request that queued
  them. A failed send is tried again after 1, 4, 16 and 64 minutes. One that was blocked because
  email was not configured is sent once it is, for up to 7 days.
- The inbox shows the plan from the customer's own subscription; the case panel's plan and usage
  come from the entitlement owner, so a Team seat member shows their seat's plan only there.
- A service-down report is not detected automatically; a specialist sets the priority to urgent.
