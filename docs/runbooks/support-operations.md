# Support operations

Status: Current
Owner: Platform lead
Last updated: 2026-12-12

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

| Channel                             | Who can use it                      | Who reads it                                                                      | State today                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Help centre and its search          | Anyone                              | Nobody; it answers from the published articles                                    | Always on; keyword retrieval with no model call                                                                                                                                                                                                                                                                                                                                                  |
| Email, `contact@agiworkforce.com`   | Anyone                              | An owner-designated person, once monitoring is confirmed                          | The Web v1 published channel; monitoring is an external launch gate                                                                                                                                                                                                                                                                                                                              |
| Support assistant                   | Anyone, signed in or not            | Nobody; it answers from the help corpus with citations                            | On by default; its launcher shows on the help centre and the support page only. It answers questions about the product and refuses anything else, and it stops for the day at the per-visitor, per-account and whole-service ceilings (`support-agent-*` in `apps/web/lib/rate-limit.ts`). `NEXT_PUBLIC_SUPPORT_WIDGET_ENABLED=0` hides it and `SUPPORT_AGENT_ENABLED=0` stops automated answers |
| Live handoff to a person            | Anyone the assistant serves         | A platform operator who is online                                                 | Off unless `AGI_SUPPORT_LIVE_HANDOFF_ENABLED` is truthy; otherwise an email fallback                                                                                                                                                                                                                                                                                                             |
| Ticket, in Settings, Help           | Signed-in accounts                  | A platform operator, in /operator#support                                         | Stored; the support inbox is emailed when one is raised; replies show in Settings, Help and are emailed to the customer                                                                                                                                                                                                                                                                          |
| In-product feedback and bug reports | Anyone; signed-out reports are kept | A platform administrator, in the founder console's Feedback tab (/admin#feedback) | Stored with a triage status (new, read, resolved). A signed-in bug report from the web app, AGI Desktop or AGI Mobile also emails the support inbox, with diagnostics when they were attached; **Reply with a ticket** turns a report into a ticket the reporter reads in Settings, Help                                                                                                         |

Sources: `apps/web/app/support/page.tsx`,
`apps/web/features/support/components/SupportWidgetMount.tsx`,
`apps/web/features/support/lib/route-visibility.ts`,
`apps/web/lib/support/agent/policy/out-of-scope.ts`,
`apps/web/lib/support/handoff/config.ts`,
`apps/web/lib/support/handoff/presence-service.ts`,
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
path. Actions remain proposals behind the existing confirmation flow.

The published support prompt remains at its existing stable version; version 2
is still internal in the release ledger and requires its separate evaluation
before promotion. The server boundary does not rely on that unreleased prompt.
Sources: `apps/web/lib/support/agent/answer/model-route.ts`,
`apps/web/lib/support/agent/answer/synthesize.ts`,
`apps/web/lib/support/agent/policy/out-of-scope.ts`,
`packages/ai/model-registry/catalog/model-families.json`, and
[OpenAI's model reference](https://developers.openai.com/api/docs/models).

For local development, `next.config.ts` projects the resolved bot-protection mode
into the browser so a local server does not initialize an unavailable platform
challenge. Production keeps its existing public-mode default. The endpoint's
CSRF, rate-limit and authorization controls are unchanged.

**How a ticket reaches a person.** Raising a ticket stores it and emails the
support inbox with the ticket id, subject, priority, severity, the account id,
the message with secrets redacted, and a link to /operator#support
(`apps/web/lib/support/tickets/service.ts`). A platform operator lists open
tickets there and replies; the reply is stored against the ticket, the
customer reads it in Settings, Help, and it is emailed to the customer with a
link back to the ticket (`emailStaffReply`). If the
notification email fails, the ticket is still stored and the customer is told
the team was not emailed and given the contact address, so no one is told a
ticket is waiting when nobody knows about it.

**The fallback mailbox is not the published one.** When live handoff is on and
no operator is available, the escalation is mailed to
`AGI_SUPPORT_FALLBACK_EMAIL`, which defaults to `support@agiworkforce.com`, while
every public page publishes `contact@agiworkforce.com`. Either set the variable
to the published address or make sure the default mailbox is read. Without
`RESEND_API_KEY` the fallback reports itself unconfigured to the visitor rather
than claiming a mail was sent.

**Live handoff needs four things at once:** the switch on, a roster, an operator
whose heartbeat is fresh, and one with capacity. Missing any one of them, the
visitor is told nobody is available and is offered the email fallback with a
reference id; the product never says a person is connecting when one is not
(`presence-service.test.ts`).

## 2. What each plan is promised

The only response commitments are the ones `/support` publishes, from
`apps/web/features/marketing/components/pages/company/support-content.ts`:

| Plan                                          | Channel and commitment                                                                                      |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Local, BYOK, Free, Basic, Premium, Max, Ultra | Help centre and email. No response-time commitment                                                          |
| Team                                          | Email. First response within 1 business day, Central Time                                                   |
| Enterprise                                    | A named contact. First response within 4 business hours for a service-down report, 1 business day otherwise |
| Premium support                               | Only as a negotiated line on an Enterprise order form                                                       |

There is no 24/7 coverage and no page may imply it. The live handoff's own
reply promise is `AGI_SUPPORT_EXPECTED_REPLY_COPY`, "within one business day"
unless a deployment sets it.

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

An unrecognised tier resolves to normal rather than to the top, and a failed
lookup resolves to normal rather than blocking the request. The severity comes
from the ticket's priority (`severityForPriority` in
`apps/web/lib/support/tickets/types.ts`), so it cannot be raised by retyping it
in the escalation form. This scale is about one customer's request. The
platform's own health has a separate severity ladder in
`docs/runbooks/incident-response.md`, and the two meet only where a `p0` or
`p1` escalation pages through the same dispatcher an incident uses.

## 4. Escalation tree

1. **Customer to support.** Email, a ticket, or a handoff (section 1).
2. **Support to engineering.** A platform operator escalates the ticket with a
   summary a responder can act on: `POST /api/support/tickets/{ticketId}/escalate`,
   operator only, CSRF-checked. A closed ticket or an empty summary is refused.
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

- **Signed in.** A ticket or handoff takes the account from the session, never
  from the request body, and ignores a contact address a signed-in caller
  supplies (`apps/web/app/api/support/handoff/__tests__/create-route.test.ts`).
- **Signed out.** A handoff needs a contact address and passes a challenge
  before anything is stored or mailed.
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
  every backup code files a recovery request without signing in
  (`POST /api/support/recovery`, `apps/web/app/api/support/recovery/route.ts`;
  `lost` is `password`, `email` or `factor`). It is CSRF-checked, rate limited
  and bot-challenged, and always answers 202 so it does not reveal which
  addresses have accounts. When the named account exists and does not have
  Advanced Account Security on, `submitAccountRecoveryRequest` opens a support
  ticket with the recovery subject, and nothing is mailed to the contact
  address; staff reply by hand (`apps/web/lib/support/tickets/recovery.ts`).
  A staff member can then complete it from the staff ticket route
  (`apps/web/app/api/support/staff/tickets/[ticketId]/recovery/route.ts`) with
  `remove_second_factor` or an email change; completion signs out every other
  session and writes a critical audit event. An account with Advanced Account
  Security on gets no ticket and support cannot restore it; the owner recovers
  with a recovery key. What is still not decided is the evidence standard: what
  proves the requester is the account holder (an owner decision).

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
uses, and the Feedback tab shows it under **Diagnostics**. AGI Mobile, the CLI
and the VS Code and Chrome extensions do not yet attach a bundle to an
in-product report; their gaps are listed in section 10.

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

- An automated email from support to the customer: no ticket receipt, no
  handoff confirmation, no feedback receipt, no follow-up. The handoff fallback,
  the privacy request form and a bug report mail the support mailbox, not the
  requester; the only mail a customer receives from support is a staff reply
  to a ticket, forwarded as the operator wrote it.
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

**Intake, once each working day.** Open the founder console's Feedback tab
(`/admin#feedback`) and its Support tab, and read the support inbox. Bug
reports from signed-in accounts and new tickets arrive in the inbox by mail;
signed-out reports and all other feedback arrive only in the Feedback tab. A
bug-report mail goes out after the reporter's reply, within two hourly limits
that both fail closed (`apps/web/lib/rate-limit.ts`): one per account
(`bug-report-email`) and one every reporter shares (`bug-report-email-global`),
so many accounts together cannot flood the inbox. A report over either limit, or
made while the rate limiter cannot be reached, is stored and not mailed, so the
tab is the complete list. Check `/status` and the alerts in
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
ticket in their name; your reply on it shows in their Settings, Help and is
emailed to them. A fix a user can see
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

**What each surface sends today.** Engineering owners for the gaps are the
surface engineers; the change each needs is in the right-hand column.

| Surface     | In-product report                                                               | Diagnostics attached to it                                    | Missing                                                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web         | Account menu, Get help, Send feedback; Settings, Help ticket                    | Bundle behind a switch, screenshot, version, page             | Nothing for the Free launch                                                                                                                                                          |
| AGI Desktop | Help menu, Send Feedback opens the web form                                     | As web                                                        | Bundle surface reads `web`, not `desktop`                                                                                                                                            |
| AGI Mobile  | Settings, Report App Issue (Cloud: `/api/mobile/feedback`; Local: the mail app) | Build, OS, device class, app mode                             | Send `diagnostics` from `apps/mobile/src/features/settings/diagnostics/diagnosticsBundle.ts` behind a switch                                                                         |
| CLI         | `/bug` and `/feedback` post to `/api/feedback`                                  | Version and platform only                                     | Send `metadata.type` (`bug`, `feature`, `general`) and the `agi doctor` bundle from `apps/cli/src/diagnostics_bundle.rs` after asking; without `type` a CLI bug report is not mailed |
| VS Code     | Code: Help, Send feedback                                                       | Version, editor and OS; Export diagnostics is a separate file | Send `metadata.type` and the exported bundle with the report in `apps/extension-vscode/src/features/feedback/submitFeedback.ts`                                                      |
| Chrome      | Options, Contact support opens `/support`; Export diagnostics saves a file      | None in a report                                              | An in-extension report posting to `/api/feedback` with `source: 'chrome'`, `type` and the bundle from `apps/extension/src/features/diagnostics/index.ts`                             |
