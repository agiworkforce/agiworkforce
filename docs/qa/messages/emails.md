# Emails a person or the operator receives

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

Every email the web product sends, what makes it go out, its subject and what it must say. The local stack sends no email unless a test mail key is set, so reading the mail is BLOCKED there; the action on screen and the absence of a send are still tested. Never point a test at a real person's address.

## Covers

- `email:web/notification-email-schedule-completion-email`
- `email:web/notification-email-security-alert-email`
- `email:web/notification-email-workspace-deletion-email`
- `email:web/notification-email-account-security-code-email`
- `email:web/notification-email-account-security-enabled-email`
- `email:web/notification-email-data-export-ready-email`
- `email:web/resend-client-post-transactional-email`
- `email:web/auto-reload-email-reload-consent`
- `email:web/auto-reload-email-reload-failure`
- `email:web/billing-notice-email-billing-notice`
- `email:web/notification-email-spend-alert-email`
- `email:web/content-customer-email`
- `email:web/content-staff-alert-email`
- `email:web/escalation-email-bug-report-email`
- `email:web/escalation-email-notify-team-of-bug-report`
- `email:web/escalation-email-customer-ticket-email`
- `email:web/service-escalate-ticket`
- `email:web/resend-client-bulk-transactional-email`
- `email:web/free-usage-program-page-free-usage-stop`
- `email:web/job-drain-job-health-page`
- `email:web/job-drain-report-job-health`
- `email:web/free-quota-renewal-describe-free-quota-renewal`
- `email:web/free-quota-renewal-deliver`
- `email:web/dispatch-notify-incident`
- `email:web/out-of-band-out-of-band-alert`
- `email:web/pager-page-on-call`
- `email:web/pager-post-to-incident-channel`
- `email:web/billing-fault-alert-raise-billing-fault`
- `email:web/role-grant-escalation-alert-alert-on-self-escalation`
- `email:web/video-incident-alert-deliver-pending-video-incident-alert`
- `email:web/video-incident-alert-deliver-claimed-video-settlement-incident`
- `email:web/api-copyright-notice-alert-operators`
- `email:web/content-report-alerts-email-reviewers`
- `email:web/cron-enforce-billing-collection-owner-notice-content`
- `email:web/cron-enforce-billing-collection-internal-notice-content`
- `email:web/cron-evaluate-model-rollout`
- `email:web/cron-evaluate-slo-burn-page`
- `email:web/cron-evaluate-slo-burn-anomaly-page`
- `email:web/cron-evaluate-slo-burn-report-anomalies`
- `email:web/cron-evaluate-slo-burn-report-unread`
- `email:web/cron-evaluate-slo-burn`
- `email:web/cron-health-probe-alert`
- `email:web/cron-health-probe-dispatch-alert`
- `email:web/cron-page-security-anomalies-page`
- `email:web/cron-page-security-anomalies`
- `email:web/cron-reconcile-billed-plans-report`
- `email:web/cron-reconcile-billed-plans`
- `email:web/cron-reconcile-credits-drift-alert`
- `email:web/cron-reconcile-credits-stripe-divergence-alert`
- `email:web/cron-reconcile-credits`
- `email:web/cron-reconcile-credits-unapplied-subscriptions-alert`
- `email:web/cron-replay-stripe-events-report`
- `email:web/cron-replay-stripe-events`
- `email:web/provider-account-tell-a-person`
- `email:web/partners-apply-handle-apply`
- `email:web/privacy-requests-alert-operators`
- `email:web/invitation-email-invitation-email`
- `email:web/analyze-report-job-raise-alert`

## Flow MSG-EMAIL-01: Scheduled tasks, data export and security mail to a person

Covers: `email:web/notification-email-schedule-completion-email`, `email:web/notification-email-security-alert-email`, `email:web/notification-email-account-security-code-email`, `email:web/notification-email-account-security-enabled-email`, `email:web/notification-email-data-export-ready-email`, `email:web/resend-client-post-transactional-email`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: the test accounts have addresses at example.com, which receive nothing, so every step that reads a mailbox is BLOCKED ("no test mail") unless the account under test has a mailbox you own. Set "Scheduled task finished" to "Email" in Settings, Notifications.
- Anchors: Settings, Notifications; Settings, Privacy; Schedules.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open Settings, "Notifications" | Choice lists "Scheduled task finished" (Off, Email) and "Security alerts" (Off, Email) | 20 s |
| 2 | Open `http://localhost:3000/chat/schedules` and create a task "QA mail" with `QA short` | The card "QA mail" is listed | 60 s |
| 3 | Run it with "Run now" in "Actions for QA mail" | The card "QA mail" is listed and the run starts | 60 s |
| 4 | Wait 90 seconds | The run is finished and your notices (your name at the foot of the sidebar, then "Notifications") show "Scheduled task finished" | 95 s |
| 5 | Look in the test mailbox | A mail "Scheduled task completed: QA mail" that names "Your scheduled task “QA mail”", links the run and says "You are receiving this because you enabled schedule notifications in Settings.". BLOCKED without test mail | 120 s |
| 6 | Look at the subjects of other outcomes | "Scheduled task needs your approval: QA mail", "Scheduled task paused: QA mail", "Scheduled task skipped: QA mail", "Scheduled task timed out: QA mail" or "Scheduled task failed: QA mail", each for its own outcome. A task refused again and again for the same reason sends one "skipped" mail a day, not one for each run. Make a failure with a task that says `QA error` | 200 s |
| 7 | Open Settings, "Privacy" | "Export data" is on screen | 30 s |
| 8 | Click "Export data" | The button reads "Preparing…" with a ring, and "We're preparing your export." with words that say a link will appear here or be emailed | 30 s |
| 9 | Look in the mailbox | "Your data export is ready" with "Download your export" (or "Download part 1 of 2"), the date the link expires, and "You are receiving this because you requested a data export." BLOCKED without test mail | 600 s |
| 10 | Open Settings, "Account" | "Set up" is on screen | 30 s |
| 11 | Click "Set up" under Advanced Account Security | "Step 1 of 3: Add your sign-in methods", with "Continue" greyed out until two passkeys or security keys are added | 30 s |
| 12 | Look | The code mail "Your code to turn on Advanced Account Security" ("It works once and expires in" a number of minutes, "If you did not ask for this code, someone may know your password. Change your password now.") goes out only at step 4 of 3. It needs passkeys: BLOCKED | 3 s |
| 13 | Look | After turning it on: "Was this you? Advanced Account Security was turned on" with a link to turn it off and the time the link ends. Needs a passkey: BLOCKED | 3 s |
| 14 | Look | A security alert mail has the alert's own title as subject, a "Review your account:" link, and says security alerts are sent even during quiet hours. Approving a device sign-in code sends one ("A new device signed in to your account"), signing in AGI Desktop from the browser sends one ("A new sign-in to your account", naming AGI Desktop) and its first use sends the ordinary one under the same title, and so do a new and a deleted API key ("An API key was created", "An API key was revoked"). BLOCKED without test mail | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 40 s |
| 16 | Loading | Click "Export data" on a page where it is not greyed out | The button reads "Preparing…" | 40 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 18 | Repeated press | Rapid-click "Export data" | The button is greyed out after the first press; the gate counts one export request | 60 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows its page | 30 s |
| 20 | Session ends while idle | Click "Export data" | The sign-in page, or "We couldn't confirm whether your export was started." with the link "Check again"; no mail | 30 s |
| 21 | Session ends mid-action | Set up SIGN-IN premium | The chat page | 60 s |
| 22 | Session ends mid-action | Click "Set up" under Advanced Account Security | "Step 1 of 3: Add your sign-in methods" | 60 s |
| 23 | Session ends mid-action | Set up SESSION-END | The first tab cannot turn anything on; it shows the sign-in page or a red line. Write which | 60 s |
| 24 | Input limits | Click "Run now" on a task named `QA <b>سلام😀`, made as in step 2 | The bell notice shows the characters as typed. The mail subject and body do too; reading them is BLOCKED without test mail | 200 s |
| 25 | Empty | Choose "Off" in "Scheduled task finished" | "Off" is shown and "Saved" at the top | 10 s |
| 26 | Empty | Run a task | No mail for it; the run still shows in the app | 200 s |
| 27 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 30 s |
| 28 | Error | Reload Privacy | "Export data" is on screen | 30 s |
| 29 | Error | Click "Export data" | A red line "Something went wrong on our side. Try again shortly." No mail | 30 s |
| 30 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 600 s |
| 31 | Error | Click "Export data" | "Preparing…"; one export mail, which cannot be read without test mail | 600 s |
| 32 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 20 s |
| 33 | Offline | Click "Export data" | A red line "You appear to be offline. Check your connection.", or "We couldn't confirm whether your export was started." with the link "Check again". Write which | 20 s |
| 34 | Offline | Set up BROWSER-ONLINE | Nothing is sent by itself | 10 s |
| 35 | Refresh | Reload Settings | The choice lists and the export state are as before | 30 s |

### Pass

Each mail went only to the account's own address, once, with the subject for what happened, and switched-off mail was not sent.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the subject received, or that none came, and Terminal 2's lines that mention email.

### Reset

1. Delete the "QA mail" tasks, turn the switches back, delete the mails in the test mailbox, set up GATE-NORMAL and BROWSER-ONLINE.

## Flow MSG-EMAIL-02: Money mail: auto-reload, billing notices and spend alerts

Covers: `email:web/auto-reload-email-reload-consent`, `email:web/auto-reload-email-reload-failure`, `email:web/billing-notice-email-billing-notice`, `email:web/notification-email-spend-alert-email`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings`, signed in as `lane-credits`, window 1280 by 800, gate on Normal.
- State: Stripe in test mode; the test cards of the README only. Account `team` for the workspace spend alert.
- Anchors: Settings, Billing.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open Settings, "Billing" | "Auto-reload" is on screen | 30 s |
| 2 | Click the switch "Auto-reload" | The fields "When my balance falls below" and "Reload with" and a line that starts "Each reload:" | 30 s |
| 3 | Click "Save auto-reload" | A dialog "Turn on auto-reload?" with the terms and "Agree and turn on" | 10 s |
| 4 | Click "Agree and turn on" | "Working…", then the dialog closes and "You agreed to the auto-reload terms on" today. If the account has no card, "Add a payment method" shows instead; add `4242 4242 4242 4242` first | 60 s |
| 5 | Look in the mailbox | "Auto-reload is on": "Auto-reload is now on for your AGI account. These are the terms you agreed to:", how to turn it off in "Settings > Billing", and "You are receiving this because you turned on auto-reload." BLOCKED without test mail | 120 s |
| 6 | Wait for a reload to fail with card `4000 0000 0000 0002` | The bell shows "Auto-reload is off: a payment did not go through" and the switch is off. Needs the balance to fall below the line: BLOCKED otherwise | 120 s |
| 7 | Look in the mailbox | "Auto-reload is off: a payment did not go through", "We tried to add" the credits "to your AGI balance, and the payment did not go through." with a reason, and "turn auto-reload back on in Settings > Billing". BLOCKED without test mail | 120 s |
| 8 | Look | A billing notice (plan change, payment failed, trial ending) appears in the app's notifications with the same title as its mail; a promotional one ends "To get no more emails like this, reply with the word unsubscribe". With no mail sender Terminal 2 says "Billing notice recorded in the app only; no email address or sender is configured" | 10 s |
| 9 | Type `1` as the workspace spend limit with notify, signed in as `team`, and use it up | The console shows the limit reached and a notice names the workspace | 300 s |
| 10 | Look in the owner's mailbox | A spend alert with "Review or change the limit in the workspace console under Spend limit.", and either that members are now refused or that "Members can keep working.", and "You are receiving this because you are an owner or admin of this workspace.". BLOCKED without test mail | 120 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW and save auto-reload with a changed line | After "Agree and save" the button reads "Working…" | 40 s |
| 12 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 13 | Repeated press | Rapid-click "Agree and turn on" | The button reads "Working…" and takes no second press; one consent | 60 s |
| 14 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows its page | 30 s |
| 15 | Session ends while idle | Click "Save auto-reload", then the agree button | The sign-in page or a red line in the Auto-reload panel; nothing saved | 30 s |
| 16 | Session ends mid-action | Set up SESSION-END with the dialog open | The second tab is signed out | 30 s |
| 17 | Session ends mid-action | Click the agree button | The sign-in page or a red line; nothing saved | 30 s |
| 18 | Input limits | Choose "Other amount" in "Reload with" and leave the amount empty | "Choose a pack or enter a whole-dollar amount." and "Save auto-reload" greyed out | 10 s |
| 19 | Empty | Look in an account that never turned it on | No auto-reload mail | 3 s |
| 20 | Error | Set up GATE-FAILING and agree to auto-reload | A red line in the Auto-reload panel; no mail. Write the words | 30 s |
| 21 | Error | Set up GATE-NORMAL and agree again | It is saved; one mail, which cannot be read without test mail | 120 s |
| 22 | Offline | Set up BROWSER-OFFLINE and agree to a change | A red line "You appear to be offline. Check your connection."; nothing saved | 20 s |
| 23 | Offline | Set up BROWSER-ONLINE | Nothing is sent by itself | 10 s |
| 24 | Refresh | Reload Billing | The saved state; no second mail | 30 s |

### Pass

A money mail went out once for one event, named the amount truthfully and said how to stop it.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the amount shown and the amount in the Stripe test dashboard.

### Reset

1. Turn auto-reload off, remove the spend limit, run `pnpm dev:accounts reset lane-credits`, delete test mails.

## Flow MSG-EMAIL-03: Support mail to the customer, the team and engineering

Covers: `email:web/content-customer-email`, `email:web/content-staff-alert-email`, `email:web/escalation-email-bug-report-email`, `email:web/escalation-email-notify-team-of-bug-report`, `email:web/escalation-email-customer-ticket-email`, `email:web/service-escalate-ticket`, `email:web/resend-client-bulk-transactional-email`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/support`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: flows SUPPORT-CHAT-02 and SUPPORT-DESK-01 make the events. Never give the test server a mail key unless both support addresses in its settings are test mailboxes: the defaults are real ones.
- Anchors: the "Support" headset button; the desk at `/admin/support`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the headset button, then "Talk to a person" | "Request a person" is on screen | 2 s |
| 2 | Click "Request a person" | The banner "Waiting for a person from the support team." | 60 s |
| 3 | Look in the team mailbox | "[AGI Workforce Support] New case", the case reference, the priority and the topic; the body has "Reference:", "Category:", "Priority:" and "Open it in the support desk:". BLOCKED without test mail. For example "[AGI Workforce Support] New case SUP-1 · normal · Billing" | 120 s |
| 4 | Type a reply to the customer in the desk | The words stand in the field | 2 s |
| 5 | Click the send button it | The customer sees the reply | 60 s |
| 6 | Look in the customer's mailbox | "[AGI Workforce Support] New reply on your support request" with the reference in round brackets, "Open the conversation:" with a link, and "Replies to this email are not read. To answer, open the conversation with the link above." BLOCKED without test mail. For example "[AGI Workforce Support] New reply on your support request (SUP-1)" | 120 s |
| 7 | Click "Resolved" on the case, and on others ask for information or decide a refund | "Your support request is resolved", "We need more information on your support request" or "Update on your refund request" | 120 s |
| 8 | Open `http://localhost:3000/chat` | The chat page | 20 s |
| 9 | Click your account button at the bottom of the sidebar | The account menu | 5 s |
| 10 | Choose "Get help" | A list with "Send feedback" | 3 s |
| 11 | Click "Send feedback" | The dialog "Share feedback" | 5 s |
| 12 | Choose "Something is broken" | It is selected | 3 s |
| 13 | Type `QA bug` in "Details" | The words stand in the field | 3 s |
| 14 | Click "Send feedback" | "Thanks, your feedback was sent." | 60 s |
| 15 | Look in the team mailbox | "[AGI Support] Bug report · web · QA bug" (the middle part names the surface), with "App version:", "Server release:", "Page:", "Conversation:", "Screenshot:", "Account:", "Triage it:" | 120 s |
| 16 | Type `QA escalate` in "Summary for engineering" on a test case in the desk | "Escalate to engineering" is active; the box shows only to a platform admin | 5 s |
| 17 | Click "Escalate to engineering" | A question with "Escalate" | 5 s |
| 18 | Click "Escalate" | "Escalated as" a reference | 60 s |
| 19 | Look in the engineering mailbox | "[AGI Support] HIGH" or another severity and the reference, with "Priority:" and "Raised:" | 120 s |
| 20 | Look in the customer's mailbox for a case opened from a form | "[AGI Support]" and the subject, with "Reference:" and "Read and answer it at" | 120 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 40 s |
| 22 | Loading | Click "Send feedback" on a filled report | The button shows work until the answer | 40 s |
| 23 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 24 | Repeated press | Rapid-click "Send feedback" on a report | One report; the gate counts one | 60 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows its page | 30 s |
| 26 | Session ends while idle | Click "Send feedback" on a filled report | A red line in the dialog; no report. Write the words | 30 s |
| 27 | Session ends mid-action | Type a report | The words stand in the field | 2 s |
| 28 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 30 s |
| 29 | Session ends mid-action | Click "Send feedback" | A red line, or "Thanks, your feedback was sent." without an account. Write which | 30 s |
| 30 | Input limits | Type a report `<b>سلام😀` with a fake key `sk-test-0000000000000000` | The words stand in the field | 2 s |
| 31 | Input limits | Click "Send feedback" | "Thanks, your feedback was sent."; the mail shows the characters as typed with the key hidden, readable only with test mail | 120 s |
| 32 | Empty | Look before any event | No support mail | 3 s |
| 33 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 30 s |
| 34 | Error | Click "Send feedback" on a filled report | A red line in the dialog; your words stay | 30 s |
| 35 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 120 s |
| 36 | Error | Click "Send feedback" | "Thanks, your feedback was sent." | 120 s |
| 37 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 20 s |
| 38 | Offline | Click "Send feedback" on a filled report | A red line "You appear to be offline. Check your connection."; the words stay | 20 s |
| 39 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 120 s |
| 40 | Offline | Click "Send feedback" | "Thanks, your feedback was sent." | 120 s |
| 41 | Refresh | Reload the desk | No second mail | 60 s |

### Pass

Each support event mailed the right side once, with the reference, and no secret was in any mail.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the case reference and the subject.

### Reset

1. Close the test cases, delete test mails, set up GATE-NORMAL and BROWSER-ONLINE.

## Flow MSG-EMAIL-04: Alerts to the operator

Covers: `email:web/free-usage-program-page-free-usage-stop`, `email:web/job-drain-job-health-page`, `email:web/job-drain-report-job-health`, `email:web/free-quota-renewal-describe-free-quota-renewal`, `email:web/free-quota-renewal-deliver`, `email:web/dispatch-notify-incident`, `email:web/out-of-band-out-of-band-alert`, `email:web/pager-page-on-call`, `email:web/pager-post-to-incident-channel`, `email:web/billing-fault-alert-raise-billing-fault`, `email:web/role-grant-escalation-alert-alert-on-self-escalation`, `email:web/video-incident-alert-deliver-pending-video-incident-alert`, `email:web/video-incident-alert-deliver-claimed-video-settlement-incident`

First run: to confirm

### Preconditions and visual anchors

- Start: Terminal 2 of the stack, window 1280 by 800, gate on Normal.
- State: these go to the operator when the server finds a fault. None can be made from a screen, except the role-grant attempt. A person checks them when they happen; an agent marks them BLOCKED. No pager or chat channel may be set to a real one.
- Anchors: the test team mailbox; Terminal 2.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "[AGI WARNING]" with a name and "Free budget stop": the free usage program reached its budget. BLOCKED | 3 s |
| 2 | Look | "[AGI" severity "] background queue" name "is not draining": queued jobs are stuck. BLOCKED | 3 s |
| 3 | Look | A free quota renewal mail names the "Environment:", the "Operator console:" address and the "Runbook:", and says in words when free models stop. BLOCKED | 3 s |
| 4 | Look | An incident goes to the on-call pager, the incident channel and, when those fail, a second way; each says what failed. BLOCKED | 3 s |
| 5 | Look | "[AGI WARNING]" with a name and the billing fault a person must settle, such as "a removed plan is still being charged". BLOCKED | 3 s |
| 6 | Look | "[AGI WARNING]" with a name and "video billing settlement requires review" or "video reservation settlement requires review". BLOCKED | 3 s |
| 7 | Look | The mail "Security alert: privilege escalation attempt refused" follows a refused try to raise your own role. The console offers a member no control for that: BLOCKED | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Look | Nothing loads: these are sent by the server | 3 s |
| 9 | Repeated press | Look | One fault sends one mail, not one for each check that follows | 3 s |
| 10 | Session ends while idle | Set up SESSION-END | No alert is sent for a session ending | 20 s |
| 11 | Session ends mid-action | Set up SIGN-IN team-member | The chat page | 30 s |
| 12 | Session ends mid-action | Set up SESSION-END while on the member page | No alert | 30 s |
| 13 | Input limits | Look at any alert received | No key, password or chat text is in it | 3 s |
| 14 | Empty | Look in the mailbox after a quiet run | No alert mail | 3 s |
| 15 | Error | Set up GATE-FAILING, use the app | The gate's page says "Network gate: Server errors" | 60 s |
| 16 | Error | Set up GATE-NORMAL | The gate's refusals send no alert; the gate stands in front of the server, not inside it | 60 s |
| 17 | Offline | Set up BROWSER-OFFLINE, then BROWSER-ONLINE | No alert: the server never stopped | 20 s |
| 18 | Refresh | Reload the workspace page | No second alert | 20 s |

### Pass

No alert came from ordinary use, and any that did come named its fault once without private data.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the whole subject and the time.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, delete test mails.

## Flow MSG-EMAIL-05: Operator alerts, form notices, billing notices and invitations that need more than this Mac

Covers: `email:web/api-copyright-notice-alert-operators`, `email:web/content-report-alerts-email-reviewers`, `email:web/notification-email-workspace-deletion-email`, `email:web/cron-enforce-billing-collection-owner-notice-content`, `email:web/cron-enforce-billing-collection-internal-notice-content`, `email:web/cron-evaluate-model-rollout`, `email:web/cron-evaluate-slo-burn-page`, `email:web/cron-evaluate-slo-burn-anomaly-page`, `email:web/cron-evaluate-slo-burn-report-anomalies`, `email:web/cron-evaluate-slo-burn-report-unread`, `email:web/cron-evaluate-slo-burn`, `email:web/cron-health-probe-alert`, `email:web/cron-health-probe-dispatch-alert`, `email:web/cron-page-security-anomalies-page`, `email:web/cron-page-security-anomalies`, `email:web/cron-reconcile-billed-plans-report`, `email:web/cron-reconcile-billed-plans`, `email:web/cron-reconcile-credits-drift-alert`, `email:web/cron-reconcile-credits-stripe-divergence-alert`, `email:web/cron-reconcile-credits`, `email:web/cron-reconcile-credits-unapplied-subscriptions-alert`, `email:web/cron-replay-stripe-events-report`, `email:web/cron-replay-stripe-events`, `email:web/provider-account-tell-a-person`, `email:web/partners-apply-handle-apply`, `email:web/privacy-requests-alert-operators`, `email:web/invitation-email-invitation-email`, `email:web/analyze-report-job-raise-alert`

First run: to confirm

### Preconditions and visual anchors

- Start: BLOCKED on the local stack. It needs a real mail service, a test mailbox and the scheduled jobs.
- State: Never point any of this at a real person's mailbox.
- Anchors: A test mailbox that receives what the product sends.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | BLOCKED. A workspace invitation has the subject "You have been invited to " and the workspace's name. When an owner schedules a workspace for deletion, every other member gets "is scheduled for deletion" after its name, with the date and an "Export your data" link; everyone gets "will be deleted on" and the date three days before; a cancelled deletion sends "will not be deleted" | 60 s |
| 2 | Look | BLOCKED. A billing notice to an owner: "Billing action needed: workspace is " and a state | 60 s |
| 3 | Look | BLOCKED. The internal copy: "[billing] organization " a name " is " a state | 60 s |
| 4 | Look | BLOCKED. Operator alerts: "[AGI WARNING] (place) model rollout regression", "[AGI WARNING] (place) billed plan divergence · (count) / (total)", "[AGI WARNING] (place) credit settlement drift · (count) terminal", "[AGI WARNING] (place) Stripe subscription divergence · (count) / (total)", "[AGI WARNING] (place) paid plans not applied · (count) · (latest)", "[AGI CRITICAL] (place) Stripe events not applied · (count)", "[AGI CRITICAL] (place) undelivered Stripe events could not be read" | 60 s |
| 5 | Look | BLOCKED. Service alerts: "[AGI (level)] (place) error budget burning · (name)", "[AGI (level)] (place) cost or latency left its baseline · (name)", "[AGI (level)] (place) health (state) · (name)", "[AGI (level)] (place) security anomaly · (name)", "[AGI WARNING] (place) service levels could not be read · (names)", "[AGI WARNING] (place) Our (provider) account " and what is wrong with it | 60 s |
| 6 | Look | BLOCKED. Form alerts: "[AGI IP] " notice words, "[AGI partners] " an application, "[AGI Safety] " a category " content report" (never the reported words), a count " content reports in one hour" once the hour's own emails run out, or a count " content reports overdue", "[AGI DPDP] " a level " data-rights request " and a number | 60 s |
| 7 | Look | BLOCKED. A report sorted as a security problem alerts the operator: "[AGI CRITICAL] " or "[AGI WARNING] ", the problem's number and " was reported as a security problem", with "Problem:" and the number, "A report was sorted as a security problem. Its description is only in the console, under Product improvement." and "Follow docs/runbooks/incident-response.md.". Nothing the person wrote is in it | 60 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Look | BLOCKED. A message arrives within a few minutes of its job | 300 s |
| 9 | Repeated press | Look | BLOCKED. Each event sends one message, not one for each run of the job | 300 s |
| 10 | Session ends while idle | Look | Sending needs no one signed in; the jobs run on the server | 2 s |
| 11 | Session ends mid-action | Look | An invitation already sent stays sent if the sender's session ends | 2 s |
| 12 | Input limits | Look | BLOCKED. A workspace name with emoji and `<b>` shows as text in the subject and body | 60 s |
| 13 | Empty | Look | BLOCKED. A quiet day sends no alert at all | 60 s |
| 14 | Error | Look | BLOCKED. A mail service that refuses is logged by the server and does not break the page that caused it | 60 s |
| 15 | Offline | Look | Offline testing does not apply to the server's mail; a browser that is offline cannot send an invitation | 2 s |
| 16 | Refresh | Look | A reload of any page sends no mail again | 2 s |

### Pass

Only a test mailbox receives these, each once, with the subject words above.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Empty the test mailbox.
