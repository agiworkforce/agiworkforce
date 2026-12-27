# Billing support and refunds

Status: Current
Owner: Founder (billing operator), with the finance role
Last updated: 2026-12-26

What to do when a customer has a money problem: a refund, a double charge, a payment that did not give
the plan, a bank dispute, a cancellation, missing credits or a store purchase. Written for the person at
the support desk or in the refunds page, step by step.

It does not own the rules. Those are in:

- the published [refund policy](https://agiworkforce.com/refund-policy) (`apps/web/app/refund-policy/page.tsx`):
  who is owed what;
- [commercial.md](../product/commercial.md): why a refund or dispute changes plan and credits as it does;
- [billing-and-pricing.md](../architecture/billing-and-pricing.md), section 7: the states and events;
- [support-operations.md](support-operations.md): the desk itself, response times and escalation.

**State on 2026-12-26.** Paid checkout is closed and nothing is sold before 2027-01-01, so few customers can
have these problems yet. The refund and refund review paths have been run in Stripe's test mode on a
local server (2026-12-13 and 2026-12-19, in `audit/ledger/verification-records.jsonl`), as the platform
admin. The finance role, its limits, the dispute steps and the store steps have no recorded run.
Implemented on main and not deployed: the own plan beside a seat and the third mail in section 4; "Check again", the daily
recovery and its reports in section 5; in section 7 the stop for a suspended account and the refusal of an upgrade while a
change is scheduled; in section 8 the refusal of a new Team member.
Nothing here has been seen working in production.

## 1. Who may do what

| Action                                              | Support       | Finance                               | Founder (platform admin) | Where                                        |
| --------------------------------------------------- | ------------- | ------------------------------------- | ------------------------ | -------------------------------------------- |
| Look up an account's plan and use                   | Yes           | Yes                                   | Yes                      | The console, Accounts                        |
| Read payments, refund requests, disputes and holds  | No            | Yes                                   | Yes                      | `/admin/refunds`                             |
| Refund                                              | No            | Within a limit per refund and per day | Yes                      | `/admin/refunds` or `/admin/support/refunds` |
| Decline a request                                   | No            | Yes                                   | Yes                      | The same pages                               |
| Clear a hold on bought credits                      | No            | Yes                                   | Yes                      | `/admin/refunds`                             |
| Give credits as goodwill                            | Within limits | Within limits                         | Yes                      | The console, Accounts                        |
| Answer a dispute, resend an event, cancel in Stripe | No            | No                                    | Yes                      | Stripe Dashboard                             |
| Change a customer's plan                            | Nobody        | Nobody                                | Nobody                   | No control exists; the customer does it      |

The console is `/admin` for the founder, `/admin/staff/support` for support and `/admin/staff/finance` for
finance. The server enforces the table (`apps/web/features/admin/lib/staff-capabilities.ts`). The limits are
settings that the founder sees and changes on `/admin/staff`; they do not bind the founder, although one
credit grant has a ceiling for everyone. The starting values are in `docs/specs/ceo-dashboard/staff-roles.md`; only the
founder can see the current ones, so ask for yours on the first day. Support and
finance can never refund, or give credits to, their own account or a colleague's. A payment that
is not in US dollars, or that belongs to no account, always goes to the founder. Every action asks the
operator to prove who they are again.

Nobody is recorded in the Finance role. Until somebody is, "finance" means the founder. The console calls the founder the
CEO.

**One rule above all: a refund cannot be taken back.** Look twice at the payment and the amount.

## 2. Before any action

1. Work from a support case, so the conversation has a record. If the customer wrote by email, ask for
   the **User ID** from Settings, Account.
2. Find out who is asking. Someone signed in is the account. An email proves nothing
   ([support-operations.md](support-operations.md), section 5).
3. Ask for the date and amount of the charge. Never ask for a card number, a security code, a password or
   a photo of a card. If someone sends one, do not copy it anywhere.
4. In `/admin/refunds`, look the account up by email, account id, Stripe customer id, payment id or
   charge id. Read the plan and status, the payments, the disputes, the holds and the earlier requests.
   Support does not have that page: it reads the plan and use in its console, Accounts, and passes a
   question about a payment to finance or the founder in the case.
5. Pick the section:

| What the customer says                             | Go to                                          |
| -------------------------------------------------- | ---------------------------------------------- |
| "I want my money back"                             | 3                                              |
| "I was charged twice", "I do not know this charge" | 4                                              |
| "I paid and still have Free"                       | 5                                              |
| "My bank opened a dispute", or a dispute appears   | 6                                              |
| "Cancel my plan", "charged after I cancelled"      | 7                                              |
| "My credits are missing", or a hold                | 8                                              |
| "I bought it on my phone"                          | 9                                              |
| "Our company's invoice"                            | [enterprise-billing.md](enterprise-billing.md) |

## 3. Refund

**First let the customer ask themselves.** The form on `/refund-policy` and the support assistant use the
same engine (`apps/web/lib/services/billing-refund-service.ts`). It refunds at once when our records can settle the
amount alone: a 14-day withdrawal (cancelling within 14 days of paying, without a reason, where the refund policy's
"Statutory withdrawal rights" section grants it), or an unused payment inside the policy's window. Everything else waits
for a person: a claimed duplicate or unknown charge, a Team plan whose other members have a seat, an
amount above the automatic ceiling, or any case the policy could not be read for.

**To decide a waiting request:**

1. A request that came with a support case is on the page "Refund review" (`/admin/support/refunds`). Decide
   it there: the decision then also reaches the customer's conversation. Every other request is at the top
   of `/admin/refunds`. The two forms differ, see step 4.
2. Read the reason, the assessment and, if shown, the line "14-day withdrawal: owed ... , refund by ...".
   That amount is the floor and that date is a deadline. Paying less, or declining, needs a written reason,
   and for some of these requests the server refuses a smaller amount whatever the reason.
   Do not write that reason yourself: take the request to the founder first.
3. Check how much of the plan or the credits was used, and whether the policy covers the case. When you are
   unsure, ask the founder. Never promise an outcome before the decision.
4. In `/admin/refunds`, choose **Refund** and set:
   - **Amount.** It starts at what is owed, or at the whole payment.
   - **Reason Stripe records**: requested by the customer, duplicate, or fraudulent.
   - **Reason, recorded on the audit entry**: what you checked. It also stays on the
     customer's request, so write nothing there that they should not read.
   - **Cancel the subscription now.** It is ticked for a plan payment. **Untick it when the customer keeps the
     plan**, for example for a duplicate or for an earlier period's payment.

   On "Refund review" the amount is empty and means the assessed amount shown beside it, the note is
   **read by the customer**, there is no Stripe reason to choose, and the box "Also end the plan this payment
   covers" starts **unticked**. **Tick it when the plan must end**, as in a withdrawal.

5. Confirm, and prove it is you. The page shows the refund's id and its state.
6. To say no, choose **Decline** and write the reason in plain words. The customer reads it.

**To refund without a request**, look up the account in `/admin/refunds` and press Refund beside the payment.
No request means no automatic notice: tell the customer yourself, in the case.

**What happens next.** Stripe returns the money to the card that paid. Then it depends on what was
refunded:

- **A credit purchase:** the `charge.refunded` event takes back the refunded share of its credits.
- **A plan, box ticked:** the subscription ends at once, also for a part refund, and the event takes back the
  refunded share of the plan's allowance. Bought credits stay.
- **A plan, box unticked:** the plan and its allowance stay, also after a full refund.
- **A plan refunded in the Stripe Dashboard:** a full refund of the current period ends the plan by itself.

Banks usually show the money in 5 to 10 business days. We do not get Stripe's processing fee back.

**Check afterwards:**

- The payment shows the refunded amount in `/admin/refunds`.
- The plan is what you intended. If you ended it and the row still says active after a few minutes, look
  at the subscription in Stripe: the refund can succeed while the cancellation fails, and then it needs a person.
- After a decline or a recorded store refund, `/admin/refunds` says whether the customer was told. If not, write
  to them. After a refund it says nothing about the notice.

**When it fails:**

| What you see                       | What to do                                                                                                                                                     |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "This payment is disputed"         | Go to section 6. Stripe allows no refund while it is open                                                                                                      |
| "This payment is already refunded" | Look for the earlier refund and tell the customer its date                                                                                                     |
| "This refund needs the CEO"        | Over your limit, another currency, or no owner. Hand it to the founder                                                                                         |
| "Stripe refused the refund"        | The founder opens the payment in Stripe to see why                                                                                                             |
| The page loses the answer          | Look the account up again before pressing anything. The same form cannot refund twice, a new one can                                                           |
| The refund later shows as failed   | The bank gave it back, for example because the card is closed. If there was a request, it opens again. The founder agrees another way to pay with the customer |

## 4. Charged twice, or a charge nobody recognises

1. Compare the charges with the ones that only look double. The help article names them: an upgrade, added
   Team seats, a store purchase beside a web purchase
   (`apps/web/content/support/billing-and-plans.md`, "Charged twice, or a charge you do not recognise").
   Somebody with a Team or Enterprise seat may still pay for a plan of their own. On the web, Settings, Billing shows it as
   "Your own ... plan". They can cancel a web plan there; a store plan links to the store. The phone app does not show it
   (MOBILE-OWN-PLAN-BESIDE-SEAT-01).
2. Look at both payments in `/admin/refunds`. A second subscription for one account is normally cancelled and
   refunded by the system itself, and the customer gets the notice "We canceled a duplicate subscription". If the
   refund is there, tell them and stop.
3. If two payments bought the same thing, refund **one**: the later one, from `/admin/refunds`, with reason
   "Duplicate charge". Ask the founder to check in Stripe which subscription it paid for. Leave the cancel box
   **unticked** when both payments belong to the plan the customer keeps. **Tick it** when the later one belongs
   to a second subscription, or that subscription is charged again: the box ends only the subscription the payment paid
   for. Then check that the plan is still active.
4. Two accounts of the same person are not a duplicate in our records. Ask which one they use, and take
   the refund of the other to the founder.
5. A charge the customer does not recognise and that is on no account of theirs: do not say whose it is. Tell
   them to ask their bank, and escalate it as possible card misuse.

Three mails to the billing mailbox name a charge that only a person can settle. Two are a payment for a plan that no
longer exists, and credits paid for after the account was erased. The founder cancels and refunds both in the
Stripe Dashboard (`audit/decisions/founder-actions.md`, the two Billing entries of 2026-12-24). The third says that a
subscription is active in Stripe without its payment: the payment was refunded in full or disputed before we handled the purchase,
so no plan was started. The founder cancels that subscription in Stripe, or it bills the customer again
(`apps/web/app/api/stripe-webhook/lib/payment-standing.ts`).

## 5. Paid, but the account still shows Free

**Tell the customer first not to pay again.**

1. Check that they are signed in to the account that paid. This is the most common cause.
2. Look the account up. Read the plan and status:

| What you see                                 | Meaning                                | Do                                                                       |
| -------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------ |
| The plan, `active`                           | It works; their page is old            | Ask them to reload Settings, Billing                                     |
| The plan, `past_due` or `unpaid`, no dispute | The renewal was refused                | They pay the open invoice in Settings, Billing. There is no grace period |
| An open dispute                              | The plan is on hold                    | Section 6                                                                |
| Free, and a completed payment is listed      | The event did not reach us             | Step 3                                                                   |
| Free, and no payment                         | The payment is waiting or was declined | The assistant tells which. A bank payment can take days                  |
| Free, and they say a colleague pays          | A Team or Enterprise seat              | Their workspace admin checks the seat                                    |

3. Ask the customer to press "Check again" on the page they came to after paying, or to tell the support assistant,
   signed in, that they paid and still have Free. Both read Stripe, apply a paid subscription and say what they did
   (`apps/web/lib/support/actions/resync-subscription.ts`). They never lower a plan, charge or refund. The desk has no control
   that does the same (BILLING-DESK-APPLY-PLAN-01).
4. If that does not settle it, or the payment was for credits, the daily recovery can. `replay-stripe-events` applies the events
   Stripe could not deliver, credits included. `reconcile-credits` looks for paid plans that no account holds. Do not promise
   the customer a time.
5. What could not be applied reaches us as a report. The replay lists the events by id. The nightly check and "Check again" name
   the subscription and a reason. The founder opens it in Stripe and settles it:

| Reason in the report                     | Meaning                                                       | Do                                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `payment_refunded`                       | The payment went back, in full or in part                     | In full: cancel the subscription in Stripe, or it bills again. In part: settle it with the customer |
| `payment_on_hold`                        | A dispute, or Stripe does not collect on it                   | Section 6                                                                                           |
| `duplicate_subscription`                 | The account already has another paid subscription             | Section 4, step 3                                                                                   |
| `would_lower_access`                     | The account has a higher plan than the one paid for           | Find out which is right before anything is changed                                                  |
| `billed_by_store`                        | The App Store or Google Play already bills the account        | Agree which one stays. The founder cancels the web one, or the customer cancels the store one       |
| `customer_mismatch`, `account_not_found` | Stripe's customer is not the account's, or no account is left | Compare the customer in Stripe with the account. Do not guess an owner                              |
| `payment_processing`                     | The bank has not finished                                     | Wait. The plan starts by itself                                                                     |
| `payment_incomplete`                     | The current period is not paid                                | Read the invoice in Stripe                                                                          |
| `apply_failed`                           | Applying it failed, or its price names no plan of ours        | Escalate it with the subscription id. The nightly run tries again                                   |

6. In production until the daily recovery is deployed, and whenever it did not help, the founder finds the event in Stripe and
   resends it. Resending is safe: an event handled before changes nothing. Steps, time limits and what is still missing are in
   [billing-and-pricing.md](../architecture/billing-and-pricing.md), section 7.6.
7. If the event was handled and the plan is still wrong, stop and escalate as a defect with the payment id
   and the event id. Do not give credits in place of a plan.
8. If several customers report this on one day, it is an outage: follow [incident-response.md](incident-response.md).

## 6. A bank dispute

A dispute is the customer's bank taking the payment back. The system reacts alone: the plan goes on hold, its
allowance is taken, bought credits are held and Stripe stops collecting. The customer sees this in Settings,
Billing.

1. The founder opens the dispute in Stripe the same day and reads the reason and the **deadline**. Stripe says a
   business usually has 7 to 21 days; without an answer the dispute is lost.
2. Look the account up and collect what is true and relevant: the payment and its receipt, the account's creation, the
   sign-in and use after the payment, the text the buyer accepted, earlier refunds and the conversation. Send
   nothing about other people and no chat text.
3. The founder decides: accept it, when the customer is right, or answer it. An answer can be sent once, so read it
   again before sending.
4. Do not refund while it is open; Stripe refuses it. Do not ask the customer to withdraw a dispute in return
   for a refund. Tell them that the plan returns if the dispute closes in our favour, and that support
   cannot end the hold.
5. When it closes, check the account:
   - **Won:** plan and credits return and the customer gets a notice. Check that it happened.
   - **Lost:** the subscription ends, and what is left of the disputed credit pack is taken. The hold on
     other bought credits stays until someone clears it: section 8.

An **early fraud warning** comes before a dispute. It holds the bought credits of a credit purchase and leaves a
plan alone. The founder looks at the payment. If it was not the cardholder, refund it as fraudulent.

Holding bought credits needs migration 0488. Until production has it, an opened dispute takes the whole
balance and a win gives it back.

## 7. Cancellation

- **The customer does it.** Settings, Billing, "Cancel plan" opens Stripe's page; or they ask the support
  assistant. The plan stays until the paid period ends, and "Resume" undoes it. No operator control cancels a
  plan without a refund.
- **They cannot sign in.** Use access recovery ([support-operations.md](support-operations.md), section 5). If a
  renewal is near and you are sure who it is, the founder can set the subscription to end at the period end in
  Stripe.
- **Charged after cancelling.** Compare the dates of the cancellation and the charge. Usual causes are in the help
  article ("Charged after cancelling"). If the cancellation came first and Stripe still charged, refund it and
  report it as a defect.
- **Deleting the account** stops the renewal by itself. It does not refund.
- **We suspended or banned the account.** That stops the renewal of a web plan too, and the plan ends with its current
  period. Nothing is refunded. The console says what happened to the plan: if it could not be stopped, submit again or have
  the founder cancel it in Stripe. A store plan goes on until the customer cancels it. Restoring the account turns the
  renewal on again, unless a scheduled change had to be removed.
- **An upgrade is refused** because the plan is set to end or a smaller plan is scheduled. Nothing was charged. The
  customer keeps the current plan in Settings, Billing and then upgrades.
- **Bought in a store:** only the store can cancel it.

## 8. Credits: missing, held or as goodwill

**Bought credits are missing.** Read the credit history in the account. If the payment is complete and no
purchase is listed, it is a missed event: section 5, steps 4 and 6. Do not give the same amount as goodwill, because the
event may still arrive or be replayed and the person would have both. A purchase for which Stripe has no event is found by
nothing (BILLING-CREDIT-PURCHASE-NO-EVENT-01): take it to the founder.

**A new Team member is refused, and Settings still shows usage left.** Everyone the Team plan paid for in this period, people
who left included, has together used twice what its seats include ([credits.md](../architecture/credits.md), "Plan
allowances"; BILLING-SEAT-ALLOWANCE-METER-01). The new member waits for the next period or uses credits of their own, or an owner adds
a seat. It is not a fault of the account.

**Credits are on hold.** `/admin/refunds` lists the payment under "Credits on hold". It holds after a fraud
warning, a dispute, or a purchase above a new buyer's limit (that one clears by itself after a week). Clear it only
when you are sure the buyer is the cardholder and no dispute is open. Write how you checked: the reason goes to the
audit record, and no control puts a hold back.

**Goodwill.** In the console, Accounts, "Give credits" with a reason.

- For support and finance it counts against the limit for one grant and for the day. The limits are in dollars
  and the field asks for credits: 200 credits are $1 ([credits.md](../architecture/credits.md)), so a limit of
  $50 is 10,000 credits. The starting limits are in `docs/specs/ceo-dashboard/staff-roles.md`.
- It cannot be taken back.
- The credits last 90 days (`BONUS_CREDIT_EXPIRY_DAYS`), although the question on the screen speaks of the end of the credit period.
- An account with no open credit period gets nothing and the screen says so.
- **If the answer is lost, look at the account before you try again.** A repeated grant is given twice
  (STAFF-CONSOLE-GRANT-RETRY-01).
- Goodwill is not a refund. When money is owed, refund it.

**A usage reset as goodwill.** Support and the founder can also give a banked reset, which the customer uses
later. Each one takes one of Support's usage resets for the day. One grant holds at most
`MAX_OPERATOR_RESETS_PER_GRANT` (`apps/web/features/admin/services/founder-accounts.ts`). The control appears
in Accounts only while a reset promotion is enabled; the founder creates one.

## 9. App Store and Google Play

The store took the money, so the store refunds it. We cannot.

1. The product sells nothing in the phone apps today, so ask what was bought and when.
2. **Apple:** send the customer to reportaproblem.apple.com. **Google:** the founder refunds the order in Play Console, or the
   customer asks Google.
3. When the store shows the refund, use **Record App Store refund** or **Record Google Play refund** on the
   request. That moves no money, closes the request for good and tells the customer.

What each store event does, and purchases that no account can be found for, are in
[mobile-store-products.md](mobile-store-products.md), section 5.

## 10. What to write down

In the case, as an internal note: the User ID, the Stripe payment, refund, dispute or event id, what you checked,
what you did, when, and who approved it. Finance cannot open cases: it writes this in the reason field and sends
it to support or the founder for the case. Do this even though the console writes its own audit rows: those are
deleted after 90 days (`SECURITY_AUDIT_LOG_RETENTION_DAYS`). Refund requests and disputes keep their own
rows for longer.

Never write card data, a customer's details or an amount of ours in a GitHub issue, a commit or this repository.

## 11. What to tell the customer

Use the published words and link to them; do not write a new promise.

| Question                           | Text to use                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| May I have a refund, and how much  | The refund policy page. It fills its numbers from the settings the engine uses |
| Charged twice, or after cancelling | `apps/web/content/support/billing-and-plans.md`, the section of that name      |
| Paid and still Free                | The same article, "A payment went through but the plan still shows Free"       |
| Payment failed                     | The same article, and the terms of service, "If a payment fails"               |
| Credits                            | `apps/web/content/support/usage-and-credits.md`                                |
| When will I hear from you          | `/sla`. The desk shows the exact commitment                                    |

Say what you did, the amount, the date and when they can expect it. Do not guess at causes. Do not give legal
advice or say what the law owes someone: name the refund policy and escalate the question.

## 12. Escalate

| Case                                                                                                        | To                                                                                |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Any dispute, fraud warning, or suspicion that a card was misused                                            | Founder, the same day                                                             |
| A 14-day withdrawal you would pay less for or decline, or whose date is near                                | Founder, before you act                                                           |
| Above your limit, another currency, no account, your own or a colleague's account                           | Founder                                                                           |
| A legal threat, a regulator, a question about tax or an invoice's legal content                             | Founder. Do not answer it yourself                                                |
| Plan, credits or charge wrong although Stripe and the events look right; a missing event for several people | Engineering, with ids ([support-operations.md](support-operations.md), section 4) |
| Stripe or checkout down                                                                                     | [incident-response.md](incident-response.md)                                      |

## 13. Practice and tests

Practise in Stripe's test mode on a local server, never on a real customer:
`docs/qa/billing/cancel-refunds-and-disputes.md`, `docs/qa/admin/console-people-and-money.md`
(ADMIN-PEOPLE-03) and `docs/qa/support/desk.md`. Automated: `apps/web/e2e/support-desk-refund-review.spec.ts`,
`apps/web/lib/support/actions/__tests__/resync-subscription.test.ts`, `apps/web/app/api/billing/resync/route.test.ts`,
`apps/web/lib/services/__tests__/billing-refund-staff.test.ts` and `billing-refund-service.settlement.test.ts`
beside it.

Stripe's documents, read 2026-12-26: [refunds](https://docs.stripe.com/refunds),
[disputes](https://docs.stripe.com/disputes), [answering a dispute](https://docs.stripe.com/disputes/responding).
