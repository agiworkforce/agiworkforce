# Support desk for staff

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-27

The inbox of support cases, a case with its conversation, replies and notes, every support conversation, reports and feedback, account actions, refund decisions, the review list and the metrics. The customer side is in `support/messenger.md`. Act only on cases the test accounts opened.

## Covers

- `web:/admin/support`
- `web:/operator/support`
- `panel:web/support-desk`
- `panel:web/desk-inbox`
- `panel:web/desk-view-nav`
- `panel:web/desk-case-row`
- `panel:web/desk-case-view`
- `panel:web/desk-composer`
- `panel:web/desk-case-panel`
- `panel:web/desk-live-conversations`
- `panel:web/desk-conversations`
- `panel:web/conversation-preview`
- `panel:web/feedback-inbox-panel`
- `panel:web/desk-case-actions`
- `panel:web/desk-review`
- `panel:web/desk-metrics`
- `panel:web/desk-load-error`
- `web:/admin/support/refunds`
- `panel:web/refund-review-desk`

## Flow SUPPORT-DESK-01: Find a case and answer it

Covers: `web:/admin/support`, `web:/operator/support`, `panel:web/support-desk`, `panel:web/desk-inbox`, `panel:web/desk-view-nav`, `panel:web/desk-case-row`, `panel:web/desk-case-view`, `panel:web/desk-composer`, `panel:web/desk-case-panel`, `panel:web/desk-live-conversations`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin/support`, signed in as `staff` (README), window 1280 by 800, gate on Normal.
- State: one case of `free` exists: run flow SUPPORT-CHAT-02 up to "Waiting for a person from the support team".
- Anchors: a column headed "Support desk" with the views; a list of cases with "Search cases"; "Choose a case from the list.".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/operator/support` | The address changes to `/admin/support` and the desk shows | 30 s |
| 2 | Look at the column of views | "All open", "Assigned to me", "Unassigned", "New", "Overdue", "Waiting for support", "Waiting for customer", "Refund review", "Escalated to engineering", "Resolved", "Closed", each with a number, then "With the assistant now", "All conversations", "Reports and feedback", "Review", "Metrics", "Refund decisions". Under 1024 pixels the list above "Search cases" has the same lines in the same order, and "Refund decisions" in it opens that page | 10 s |
| 3 | Look at the case row | The customer, the subject, a reference, status, priority, category, "Unassigned", "Customer wrote" or "Opened" with a time, "No support reply yet", and "Reply due in", "Overdue by" or "No deadline"; "Refund ... pending" and "With engineering" when so. A priority reads "Low", "Normal", "High" or "Urgent" here, in the case and in "Filters" | 5 s |
| 4 | Click "Filters" | "Status", "Priority", "Category", "Assignee", "Refund", each "Any" | 3 s |
| 5 | Choose "Refund pending" in "Refund" (the other lines are "Any refund request", "No pending refund") | "No case matches these filters." for a case without a refund | 10 s |
| 6 | Click "Clear filters" | The case is back | 10 s |
| 7 | Type the address of `free` in "Search cases" (by reference, email, account id or subject) | Only that account's cases | 10 s |
| 8 | Clear that box | All cases again | 10 s |
| 9 | Type `zzzz` in "Search cases" | "No case matches these filters." | 10 s |
| 10 | Clear the box again | The list is back | 10 s |
| 11 | Click the case row | "Waiting for a person" beside the reference, "Take over", and the lists "Status", "Priority", "Category", "Assignee". The details stand beside the conversation; under 1280 pixels the buttons "Conversation" and "Details" switch between them | 20 s |
| 12 | Click "Take over" | "Specialist answering", your name as assignee, and "Return to assistant" | 20 s |
| 13 | Click the tab "Internal note" | The box "Only the support team sees notes" | 3 s |
| 14 | Type `QA note` in that box | "Add note" is ready | 3 s |
| 15 | Click "Add note" | The box empties, the note shows under "Internal notes" and "Internal note added" in "History" | 20 s |
| 16 | Click the tab "Reply to customer" | The box "Write a reply the customer will see in their conversation" (read as "Reply to the customer") | 3 s |
| 17 | Type `QA reply` in it | "Send reply" is ready | 3 s |
| 18 | Look at the list "After sending" | "Send, waiting for customer", "Send, keep in progress", "Send and resolve" | 3 s |
| 19 | Click "Send reply" | The reply is in the conversation and the box is empty | 30 s |
| 20 | Look at the case row | "Support replied" with a time | 10 s |
| 21 | Type `qa-tag` in "Add a tag" | "Add" is ready | 3 s |
| 22 | Click "Add" | The tag "qa-tag" with an x | 10 s |
| 23 | Click the x (read as "Remove tag qa-tag") | The tag is gone | 10 s |
| 24 | Look at the right side | "Report" on a case opened from a report (flow 4), "Customer", "Actions", "Assistant investigation" ("No handover was written for this case." or the handover, with "What it is about" when it says more than the title), "Refunds", "Internal notes", "Tags", "History" | 5 s |
| 25 | Look for "Diagnostics the customer shared" | A line that opens when the customer shared them, else absent | 3 s |
| 26 | Click "Return to assistant" | "Give this conversation back to the assistant?" | 5 s |
| 27 | Click "Return to assistant" in the question | "Assistant answering" | 20 s |
| 28 | Look for the assistant's answer to the customer's last message | The answer appears without the customer doing anything. A message that already had an answer gets no second one | 60 s |
| 29 | Click "With the assistant now" | "The assistant is answering these now." with live conversations, each with "Take over", or "The assistant is not answering anyone right now." | 20 s |
| 30 | Click "Back to cases" if it shows | Shown only under 1024 pixels wide, so at this size there is none | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 32 | Loading | Reload | "Loading cases", never "Nothing in all open." first | 40 s |
| 33 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 34 | Repeated press | Click the case row | The case | 20 s |
| 35 | Repeated press | Type `QA once` in the reply box | "Send reply" is ready | 3 s |
| 36 | Repeated press | Rapid-click "Send reply" | One "QA once" in the conversation | 30 s |
| 37 | Session ends while idle | Set up SESSION-REVOKED | The page goes by itself to sign-in with "Your session ended. Sign in again to continue." | 90 s |
| 38 | Session ends while idle | Look at the page | The sign-in page, and no case | 30 s |
| 39 | Session ends mid-action | Set up SIGN-IN staff | Signed in, on the desk after opening its address | 60 s |
| 40 | Session ends mid-action | Click the case row | The case | 20 s |
| 41 | Session ends mid-action | Type `QA half` in the reply box | The words show | 3 s |
| 42 | Session ends mid-action | Set up SESSION-END | The first tab goes to sign-in at once | 60 s |
| 43 | Session ends mid-action | Look at the first tab | The sign-in page; there is no reply to send any more | 30 s |
| 44 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 45 | Session ends mid-action | Open the case again | The box is empty, because signing out clears unsent text, and "QA half" is not in the conversation. Only a reload keeps it | 30 s |
| 46 | Input limits | Clear the reply box | "Send reply" is greyed out | 3 s |
| 47 | Input limits | Type three spaces in it | "Send reply" stays greyed out | 3 s |
| 48 | Input limits | Type `<b>سلام😀` in it | The characters show as typed | 3 s |
| 49 | Input limits | Type 33 letters in "Add a tag" | The box stops at 32; with the most tags it reads "Tag limit reached" | 10 s |
| 50 | Input limits | Type `QA tag!` in "Add a tag" | "Lowercase letters, digits, hyphens and underscores, up to 32 characters." and "Add" greyed out | 5 s |
| 51 | Empty | Click the view "Closed" when none is closed | "Nothing in closed." | 10 s |
| 52 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 53 | Error | Reload | A red line with "Try again" instead of the list | 40 s |
| 54 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 55 | Error | Click "Try again" | The list | 30 s |
| 56 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 3 s |
| 57 | Error | Click "Take over" on the case | A red line that the change was not saved | 30 s |
| 58 | Error | Click "Take over" again | "Specialist answering" | 30 s |
| 59 | Error | Open `http://localhost:3000/admin/support` as `free` in a private window | A not-found page | 30 s |
| 60 | Offline | Set up BROWSER-OFFLINE | The desk stays | 10 s |
| 61 | Offline | Type `QA offline` in the reply box | "Send reply" is ready | 3 s |
| 62 | Offline | Click "Send reply" | "You appear to be offline. Nothing was sent. Your text is kept; sending again will not post it twice.", and the draft stays | 20 s |
| 63 | Offline | Set up BROWSER-ONLINE | The draft is still there | 10 s |
| 64 | Offline | Click "Send reply" | One "QA offline" in the conversation | 30 s |
| 65 | Refresh | Reload | The same case and history, no doubled reply | 30 s |
| 66 | Refresh | Set up PHONE-WIDTH | The case alone, with "Back" at its top | 10 s |
| 67 | Refresh | Click "Back" (read as "Back to the list") | The list, with a list "View" in place of the column | 10 s |
| 68 | Refresh | Look at the end of a long list | "Show more cases" only when there is another page | 10 s |

### Pass

The case was found, answered once, noted privately, and the customer saw only the public reply.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the case reference.

### Reset

1. Return the case to the assistant and close it, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow SUPPORT-DESK-02: Status, account actions, review and metrics

Covers: `panel:web/desk-case-view`, `panel:web/desk-case-actions`, `panel:web/desk-review`, `panel:web/desk-metrics`, `panel:web/desk-view-nav`, `panel:web/desk-load-error`

First run: to confirm

### Preconditions and visual anchors

- Start: the case of flow 1, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: account actions ask you to sign in again with `424242`. Confirm them only on a test account.
- Anchors: the lists "Status", "Priority", "Category", "Assignee"; "Actions" on the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Choose "Resolved" in "Status" | "Mark this case resolved?" with "The customer sees it as resolved, and gets an email saying so when one can reach them. Their next message reopens it.". The list has "Open" only on a case that is open, resolved or closed; one in progress or awaiting the customer does not offer it | 10 s |
| 2 | Click "Mark resolved" | The list reads "Resolved" and "History" has a new line. Beside the reference and on the row nothing says who answers or that it waits, and there is no "Take over" and no "Return to assistant" while the case is resolved or closed; "All conversations" says "finished" for it | 20 s |
| 3 | Choose "Open" in "Status" | "Mark this case open?" | 5 s |
| 4 | Click "Mark open" | The status list reads "Open", and who answers, "Take over" or "Return to assistant" is back | 20 s |
| 5 | Choose yourself in "Assignee" | "Assign this case to" your name "?" with "The customer sees that a named specialist from the support team has their case."; on a case that is resolved or closed "They have the case if it opens again. The customer is not told." | 5 s |
| 6 | Click "Assign" | Your name shows. The customer's conversation says that you have their case; on a case that is resolved or closed it gets no new line | 20 s |
| 7 | Choose "Unassigned" in "Assignee" | "Unassign this case?" with "The customer sees that their case is waiting for a specialist again."; on a case the assistant answers it starts "The assistant stops answering", and on one that is resolved, closed or waiting for the customer it ends "The customer is not told." | 5 s |
| 8 | Click "Unassign" | "Unassigned", "Waiting for a person" beside the reference and a deadline; the customer's conversation says once that it waits for a specialist, and the assistant does not answer there. On a case that is resolved or closed nothing stands beside the reference. On one that is resolved or waiting for the customer their conversation gets no new line, and after their next message the line under the status there says "Waiting for a person from the support team.", never that a person is handling it; a person who left support reads with "(no longer on support)" | 20 s |
| 9 | Choose another line in "Priority" | It is saved with no question, and "History" has a new line | 20 s |
| 10 | Choose another line in "Category" | It is saved with no question | 20 s |
| 11 | Click "Open the account" | The Accounts tab of the console with that customer | 30 s |
| 12 | Go back | The case again | 20 s |
| 13 | Type `QA escalation` in "Summary for engineering" | "Escalate to engineering" is ready | 3 s |
| 14 | Click "Escalate to engineering" | "Escalate this case to engineering?" saying an urgent or high case pages whoever is on call | 5 s |
| 15 | Click "Cancel" | Nothing is escalated | 3 s |
| 16 | Look for "Restore access" | Only on an account recovery case, with "Each action signs out every browser, phone, app and command line. A new sign-in email must already be confirmed on the account.", "Remove two-factor" and "New sign-in email" with "Replace sign-in email" | 5 s |
| 17 | Click "Remove two-factor" on a test recovery case | "Remove two-factor authentication?" ending "Every signed-in session and device ends."; BLOCKED without such a case | 5 s |
| 18 | Click "Replace sign-in email" on a test recovery case | "Make" the address "the sign-in email?" with "Every other email address is removed from the account, and so is any Google, Apple, Microsoft or GitHub sign-in that uses a different address. A passkey or a company sign-in already on the account keeps working. Every signed-in session and device ends."; confirming an address that is not confirmed on the account shows it "has not been confirmed on this account, so it cannot become the sign-in email. Nothing was changed."; BLOCKED without such a case | 5 s |
| 19 | Click "Review" in the view column | "Open" and "Reviewed", "All kinds" with one button per kind, and items or "Nothing to review." | 30 s |
| 20 | Click "Read the conversation" on an item | "Conversation, read only"; BLOCKED with no item | 20 s |
| 21 | Click "Close" | The panel closes | 3 s |
| 22 | Click "Open the case" on an item with a case | The case; BLOCKED with no item | 20 s |
| 23 | Click "Review" again | The list | 20 s |
| 24 | Type `QA` in "Note (optional, staff only)" (hint "What was missing, or what changed") | The word shows | 3 s |
| 25 | Click "Mark reviewed" | "Mark this item reviewed?" with "It leaves the open list for everyone on the support team and cannot be put back. Your note stays with it." | 5 s |
| 26 | Click "Mark reviewed" in the question | The item leaves "Open" and shows under "Reviewed" | 30 s |
| 27 | Look for "Show more" | Only when there is another page | 5 s |
| 28 | Click "Metrics" | "Window" with "Last 7 days", "Right now", "In this window", "Top categories" and the unanswered questions | 30 s |
| 29 | Choose "Last 24 hours" in "Window" | The figures reload | 20 s |
| 30 | Choose "Last 30 days" in "Window" | The figures reload | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 32 | Loading | Click "Review" | "Loading the review list" | 40 s |
| 33 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 34 | Repeated press | Choose "Resolved" in the status of an open case | The question | 5 s |
| 35 | Repeated press | Rapid-click "Mark resolved" | One change, one history line | 30 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The page goes by itself to sign-in with "Your session ended. Sign in again to continue." | 90 s |
| 37 | Session ends while idle | Look at the page | The sign-in page, and no figures | 30 s |
| 38 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 39 | Session ends mid-action | Choose "In progress" in "Status" | The question | 5 s |
| 40 | Session ends mid-action | Set up SESSION-END | The tab moves to sign-in | 30 s |
| 41 | Session ends mid-action | Set up SIGN-IN staff | Signed in, and the case has the status it had | 30 s |
| 42 | Input limits | Type 2100 characters in the review note | It stops at 2000 | 30 s |
| 43 | Empty | Click "Reviewed" when nothing was reviewed | "No reviewed items yet." | 15 s |
| 44 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 45 | Error | Click "Review" | A red line that the review list could not be loaded, with "Try again" | 40 s |
| 46 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 47 | Error | Reload | The list | 30 s |
| 48 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 49 | Offline | Choose another line in "Priority" | A red line, and the old priority stays | 20 s |
| 50 | Offline | Set up BROWSER-ONLINE | The old priority | 10 s |
| 51 | Refresh | Reload | The saved status, assignee and priority | 30 s |

### Pass

Every change the customer sees asked first and was recorded once.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the case reference and the history line.

### Reset

1. Put priority and category back, close the case, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow SUPPORT-DESK-03: Decide a refund request

Covers: `web:/admin/support/refunds`, `panel:web/refund-review-desk`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin/support/refunds`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: a refund request from a test-card payment of `lane-credits` or `stripe-premium`, asked for in the messenger. Without one, steps that decide are BLOCKED. Stripe in test mode.
- Anchors: "Refund review" and its line "Refund requests support cases are waiting on."; per request "Refund" and "Decline".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/admin/support/refunds` | "Loading refund reviews", then requests or "No case is waiting on a refund decision." | 30 s |
| 2 | Look at a request | "Charge", "Reason", "Assessment", and "Withdrawal" with the least amount and the date for a 14-day one | 5 s |
| 3 | Look for a case with no request | "This case was opened for a refund review but has no refund request on it. Support asks the customer which payment they mean." | 5 s |
| 4 | Click "Decline" with no note | "Write the note the customer will read with the decision." | 5 s |
| 5 | Type `abc` in "Amount" | The words show | 3 s |
| 6 | Type `QA decision` in "Note to the customer" | The words show | 3 s |
| 7 | Click "Refund" | "Enter the amount as a number, or leave it empty." | 5 s |
| 8 | Clear "Amount" | The field is empty, and its label says what empty refunds | 3 s |
| 9 | Click "Refund" | "Refund" the amount "?" saying where the money goes and that the customer sees your note | 10 s |
| 10 | Click "Cancel" | Nothing was decided | 3 s |
| 11 | Click "Decline" | "Decline this refund?" with "The customer sees that the refund was declined, with your note, in their conversation. They can reply to ask again." | 5 s |
| 12 | Click "Cancel" | Nothing was decided | 3 s |
| 13 | Click "Refund" | The question again | 5 s |
| 14 | Click "Refund" in the question | A sign-in question, then "Refunded. The payment provider confirmed it." or "Refund sent. The payment provider has not confirmed it yet; the case shows when it does."; write which | 60 s |
| 15 | Look for "Also end the plan this payment covers, at once" | A tick box only on a plan payment made through Stripe | 5 s |
| 16 | Look for "Record store refund" | The button instead of "Refund" on an App Store or Google Play payment | 5 s |
| 17 | Look for "Reason for paying less than the statutory amount, or declining" | A field only on a 14-day withdrawal | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 19 | Loading | Reload | "Loading refund reviews", never "No case is waiting" first | 40 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 21 | Repeated press | Click "Refund" on a new request with a note | The question | 5 s |
| 22 | Repeated press | Rapid-click "Refund" in the question | One refund in the Stripe test dashboard | 60 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 24 | Session ends while idle | Click "Decline" on a request with a note | The question | 5 s |
| 25 | Session ends while idle | Click "Decline" in the question | Nothing is decided and a red line says so | 30 s |
| 26 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 27 | Session ends mid-action | Type `QA late` in "Note to the customer" | The words show | 3 s |
| 28 | Session ends mid-action | Click "Refund" | The question | 5 s |
| 29 | Session ends mid-action | Set up SESSION-END | The question is open or the tab moved to sign-in | 30 s |
| 30 | Session ends mid-action | Click "Refund" in the question | No refund in the Stripe test dashboard | 30 s |
| 31 | Input limits | Type `999999` in "Amount" | The field shows it | 3 s |
| 32 | Input limits | Click "Refund" | The question, and after confirming it a red line that refuses the amount, with no refund made | 40 s |
| 33 | Empty | Look at the page with no request | "No case is waiting on a refund decision." | 15 s |
| 34 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 35 | Error | Reload | A red line with "Try again" | 40 s |
| 36 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 37 | Error | Click "Try again" | The list | 30 s |
| 38 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 39 | Offline | Click "Decline" with a note | The question | 5 s |
| 40 | Offline | Click "Decline" in the question | "You appear to be offline. Check your connection." | 20 s |
| 41 | Offline | Set up BROWSER-ONLINE | The request is still there | 10 s |
| 42 | Refresh | Reload | Decided requests show their decision or are gone | 30 s |

### Pass

A decision needed a note and a question, and one confirmation made one test refund.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the case reference and amount.

### Reset

1. `pnpm dev:accounts reset lane-credits`, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow SUPPORT-DESK-04: Answer a report from the desk

Covers: `web:/admin/support`, `panel:web/support-desk`, `panel:web/feedback-inbox-panel`, `panel:web/desk-case-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin/support`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: as `free`, send "Something is broken" from "Get help", "Send feedback", with an image, the diagnostics box ticked and the text `QA report`; then rate one answer in a chat.
- Anchors: "Reports and feedback" in the view column.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Reports and feedback" | "Reports (" and "Ratings (" with numbers, "Reports" and "New" chosen, the lists "Kind" and "Source", and `QA report` at the top | 30 s |
| 2 | Look at `QA report` | The picture, "Kind" bug, "Source" web, the address of `free`, "Diagnostics" | 10 s |
| 3 | Click "Ratings" | The rating, and not `QA report` | 20 s |
| 4 | Click "Reports" | `QA report` again | 20 s |
| 5 | Choose "Desktop" in "Source" | Only reports sent from the Desktop window, or "Nothing here." | 20 s |
| 6 | Choose "All apps" in "Source" | `QA report` again | 20 s |
| 7 | Click "Reply with a ticket" on it | "Open a support ticket for" the address "?" saying this feedback then has the status of the ticket, with nothing about email | 5 s |
| 8 | Click "Open ticket" | "Ticket opened. Reply to it in its case." and, with "New" still chosen, "Open the case" in place of the other buttons | 30 s |
| 9 | Click "Open the case" | The case with `QA report` as its first message and "Feedback" in "Category" | 30 s |
| 10 | Look at the right side | "Report" with when it was sent, the page, the kind, the source and the picture; "Diagnostics the customer shared" | 10 s |
| 11 | Choose yourself in "Assignee" | "Assign this case to" your name "?" | 5 s |
| 12 | Click "Assign" | Your name shows | 20 s |
| 13 | Type `QA answer` in the reply box | "Send reply" is ready | 3 s |
| 14 | Click "Send reply" | The reply is in the conversation | 30 s |
| 15 | Choose "Resolved" in "Status" | "Mark this case resolved?" | 5 s |
| 16 | Click "Mark resolved" | The list reads "Resolved" | 20 s |
| 17 | Click "Open the report" | The report alone, "Resolved", with "Open the case" and no "Mark" button | 30 s |
| 18 | Click "Show all feedback" | The list with its filters | 20 s |
| 19 | Look at the end of a list of more than 50 | "Show more", which adds the next 50 | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 21 | Loading | Reload | "Loading…", never "Nothing here." first | 40 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 23 | Repeated press | Click "Reply with a ticket" on another report | The question | 5 s |
| 24 | Repeated press | Rapid-click "Open ticket" | One case for the report | 30 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 26 | Session ends while idle | Click "Resolved" | A red line or the sign-in page; write the words | 30 s |
| 27 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 28 | Session ends mid-action | Open `http://localhost:3000/admin/support?pane=feedback` | The list | 30 s |
| 29 | Session ends mid-action | Click "Reply with a ticket" on a report without a case | The question | 5 s |
| 30 | Session ends mid-action | Set up SESSION-END | The tab moves to sign-in | 30 s |
| 31 | Session ends mid-action | Set up SIGN-IN staff | Signed in, and the list shows no case for the report | 30 s |
| 32 | Input limits | Look for a field to type in | There is none in this list; "Kind" and "Source" are lists | 5 s |
| 33 | Empty | Choose a kind with no report | "Nothing here." | 10 s |
| 34 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 35 | Error | Reload | A red line with "Try again", the filters without numbers | 40 s |
| 36 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 37 | Error | Click "Try again" | The list | 30 s |
| 38 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 39 | Offline | Click "Mark read" on a report without a case | "You appear to be offline. Check your connection." and the old status | 20 s |
| 40 | Offline | Set up BROWSER-ONLINE | The old status still shows | 10 s |
| 41 | Refresh | Reload | The same pane with "New" chosen | 30 s |

### Pass

The report became one case with everything it was sent with, and it was resolved with its case.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the case reference.

### Reset

1. Choose "Closed" in the status of the case, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow SUPPORT-DESK-05: Read any support conversation

Covers: `web:/admin/support`, `panel:web/desk-conversations`, `panel:web/conversation-preview`, `panel:web/desk-load-error`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin/support`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: as `free`, ask the assistant a question in the messenger, wait for the answer and close the conversation.
- Anchors: "All conversations" in the view column.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "All conversations" | "All conversations" with "All", "Open" and "Finished", newest first, each with who has it or "Finished" | 30 s |
| 2 | Click "Finished" | The conversation of `free` | 20 s |
| 3 | Click "Read the conversation" on it | "Conversation, read only" with the question and the whole answer, no reply box and no "Take over" | 30 s |
| 4 | Click "Close" | The panel closes | 3 s |
| 5 | Look at the end of a list of more than 25 | "Show more", which adds the next ones | 20 s |
| 6 | Click "Open the case" on a conversation that has one | The case; BLOCKED with none | 20 s |
| 7 | Switch to the window of `free` | The same conversation with no line that a specialist joined | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 9 | Loading | Click "All conversations" | "Loading conversations", never "No conversations here." first | 40 s |
| 10 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 11 | Repeated press | Rapid-click "Read the conversation" on one line | One panel with that conversation | 30 s |
| 12 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 13 | Session ends while idle | Click "Open" | A red line that the conversations could not be loaded, or the expired session words; write which | 30 s |
| 14 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 15 | Session ends mid-action | Open `http://localhost:3000/admin/support?pane=conversations` | The list | 30 s |
| 16 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows sign-in | 60 s |
| 17 | Session ends mid-action | Click "Read the conversation" on one line | No message of a customer shows | 30 s |
| 18 | Input limits | Look for a field to type in | There is none in this list or beside it | 5 s |
| 19 | Empty | Click "Open" with none open | "No conversations here." | 10 s |
| 20 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 21 | Error | Click "Finished" | A red line that the conversations could not be loaded, with "Try again" | 40 s |
| 22 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 23 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 24 | Offline | Click "Read the conversation" on another line | A red line, and no message of it | 20 s |
| 25 | Offline | Set up BROWSER-ONLINE | The list still shows | 10 s |
| 26 | Refresh | Reload | The same pane with "All" chosen | 30 s |

### Pass

A finished conversation was read in full, and its customer saw nothing change.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the conversation reference.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
