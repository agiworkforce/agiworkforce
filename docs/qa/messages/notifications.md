# Notifications of the account, browser notifications and pushes

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The notices of the account and their list, the browser's permission, and every notice the product raises with its title. Mail is in `messages/emails.md`. Notices that need money, a device or a fault are marked BLOCKED where the local stack cannot make them.

## Covers

- `menu:web/notification-bell`
- `panel:web/browser-notification-status`
- `panel:web/web-push-toggle`
- `panel:web/web-push-opt-in`
- `notification:web/agent-notification-notify-agent-run-event`
- `push:web/agent-notification-notify-agent-run-event`
- `notification:web/agent-notification-notify-research-report-settled`
- `push:web/agent-notification-notify-research-report-settled`
- `notification:web/agent-notification-notify-cloud-code-turn-event`
- `push:web/agent-notification-notify-cloud-code-turn-event`
- `notification:web/agent-notification-notify-local-code-session-event`
- `push:web/agent-notification-notify-local-code-session-event`
- `notification:web/schedule-notification-notify-schedule-completed`
- `push:web/schedule-notification-notify-schedule-completed`
- `notification:web/video-completion-notice-deliver-video-completion-notice`
- `push:web/video-completion-notice-deliver-video-completion-notice`
- `push:web/chat-reply-notification-notify-chat-reply-ready`
- `push:web/product-update-notification-push-announcement`
- `push:web/notify-reporter-job-push`
- `push:web/push-notification-fan-out-push`
- `push:web/send-usage-reset-reminder-usage-reset-reminder-step`
- `notification:web/slack-assistant-publish-outcome`
- `notification:web/trigger-ingest-announce-event-run-cap`
- `notification:web/oauth-access-notify-reconnect-required`
- `notification:web/plugin-submissions-id-handle-post`
- `notification:web/account-activity-notifications-notify-identity-security-event`
- `notification:web/account-activity-notifications-notify-account-compromise-contained`
- `notification:web/account-activity-notifications-notify-account-compromise-closed`
- `notification:web/account-activity-notifications-notify-device-sign-in-approved`
- `notification:web/account-activity-notifications-notify-new-device-registered`
- `notification:web/account-activity-notifications-notify-device-credential-compromised`
- `notification:web/account-activity-notifications-notify-device-disconnected`
- `notification:web/workspace-deletion-notice-deliver-workspace-deletion-notice`
- `notification:web/auto-reload-fail-reload`
- `notification:web/billing-notice-billing-notice`
- `notification:web/referral-settle-due-referral`
- `notification:web/spend-alert-deliver-spend-alert`
- `notification:web/spend-alert-announce-spend-ceiling-crossings`
- `notification:web/cron-enforce-billing-collection-deliver-owner-notice`
- `notification:web/db-settle-duplicate-stripe-subscription`
- `notification:web/dispute-events-restore-won-dispute`
- `notification:web/handlers-notify-invoice-payment-failed`
- `notification:web/referral-events-handle-referral-invoice-paid`

## Flow MSG-NOTIFY-01: The notices of the account

Covers: `menu:web/notification-bell`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: the steps use "Run now" in Scheduled. Run `pnpm dev:accounts reset premium` first. Do Not Disturb is off for the notification flows.
- Anchors: your name at the foot of the sidebar, with a small dot on its circle when something is unread. The notices open from there: click your name, then "Notifications". The steps below call that "open the notices".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click your name at the foot of the sidebar, then "Notifications" (with a number when something is unread, read aloud as "Notifications, 2 new") | A small panel "Notifications" with a turning ring, then a list or "When a run finishes, a report is ready or something needs you, it shows up here." | 10 s |
| 2 | Press Escape | The panel closes | 3 s |
| 3 | Open `http://localhost:3000/chat/schedules` | "New task" | 20 s |
| 4 | Click "New task" | A dialog "New task" with "Task name" and "Task instructions" | 5 s |
| 5 | Type `QA bell` in "Task name" | The words stand in the field | 3 s |
| 6 | Type `QA short` in "Task instructions" | The words stand in the field | 3 s |
| 7 | Click "Create task" | "Saving…", then the card "QA bell" is listed. If a red line asks for another field, fill it and write which | 30 s |
| 8 | Click "Actions for QA bell" | "Run now" is on screen | 2 s |
| 9 | Click "Run now" | The run starts | 10 s |
| 10 | Wait 60 seconds | A small dot stands on your circle, and "Notifications" in your menu has a number (more than 99 reads "99+") | 90 s |
| 11 | Open the notices | "Scheduled task finished" with "“QA bell” completed." and how long ago, with a dot at its left | 10 s |
| 12 | Click that notice | The panel closes, the chat of the run or the schedule opens, and the number beside "Notifications" drops by one | 20 s |
| 13 | Open `http://localhost:3000/chat/schedules` | The card "QA bell" | 20 s |
| 14 | Click "Actions for QA bell" | "Run now" is on screen | 2 s |
| 15 | Click "Run now" | The run starts; within 90 seconds a dot stands on your circle | 90 s |
| 16 | Open the notices | "Mark all as read" at the top right of the panel | 10 s |
| 17 | Click "Mark all as read" | No notice has a dot, the dot on your circle is gone and so is "Mark all as read" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 40 s |
| 19 | Loading | Reload | The page loads | 40 s |
| 20 | Loading | Open the notices at once | A turning ring in the panel, never the empty words first | 40 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 22 | Repeated press | Rapid-click "Mark all as read" with unread notices | All read at the first press, then the button is gone; the gate counts one request | 20 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the page and your name | 30 s |
| 24 | Session ends while idle | Open the notices | The list it had before with no error, or the sign-in page; never notices of another account. Write which | 30 s |
| 25 | Session ends mid-action | Set up SIGN-IN premium | The chat page | 30 s |
| 26 | Session ends mid-action | Open the notices | The panel "Notifications" is open | 30 s |
| 27 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 30 s |
| 28 | Session ends mid-action | Click "Mark all as read" in the first tab | The sign-in page, no "Notifications" in the menu, or "Those notifications could not be marked as read. Try again." Write which | 30 s |
| 29 | Input limits | Type `QA <b>سلام😀 ` followed by 100 letters in "Task name" of a new task | The words stand in the field | 10 s |
| 30 | Input limits | Type `QA short` in "Task instructions" | The words stand in the field | 3 s |
| 31 | Input limits | Click "Create task" | The card with the long name is listed | 30 s |
| 32 | Input limits | Click "Run now" in that card's "Actions for" menu | The notice says the name as typed, cut after 57 characters with "…", then "completed."; the panel does not widen | 220 s |
| 33 | Empty | Open the notices on a freshly reset account | The empty words | 10 s |
| 34 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 30 s |
| 35 | Error | Reload | The page loads | 30 s |
| 36 | Error | Open the notices | "Notifications could not be loaded." with "Try again" | 30 s |
| 37 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 20 s |
| 38 | Error | Click "Try again" | The list | 20 s |
| 39 | Error | Set up GATE-FAIL-ONCE with unread notices | The gate's page says "Network gate: One server error" | 3 s |
| 40 | Error | Click "Mark all as read" | "Those notifications could not be marked as read. Try again." The unread dots come back | 30 s |
| 41 | Error | Click "Mark all as read" | All notices are read | 30 s |
| 42 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 20 s |
| 43 | Offline | Open the notices | The list it had before, or "Notifications could not be loaded." if it had never loaded; no blank panel | 20 s |
| 44 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 20 s |
| 45 | Offline | Open it again | The list | 20 s |
| 46 | Refresh | Reload | Read notices stay read | 30 s |

### Pass

Each finished task made one notice, the dot and the number showed unread truthfully, and reading it stayed read.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the notice title and how long you waited.

### Reset

1. Delete the "QA bell" tasks, set up GATE-NORMAL and BROWSER-ONLINE, `pnpm dev:accounts reset premium`.

## Flow MSG-NOTIFY-02: Allow browser notifications

Covers: `panel:web/browser-notification-status`, `panel:web/web-push-toggle`, `panel:web/web-push-opt-in`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "Notifications", signed in as `premium`, in a Chrome profile made for testing, window 1280 by 800, gate on Normal.
- State: the site's notification permission is at its default. Changing it is a browser setting for this test profile only; a person confirms it.
- Anchors: the heading "Notifications", a line about browser notifications, and at the bottom the row "Agent run updates" with a switch.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open Settings, "Notifications" | The page "Notifications": "Checking browser notifications." then "Browser notifications are not allowed yet." | 20 s |
| 2 | Look | Rows "Reply ready", "Scheduled task finished", "Security alerts" and "Usage", each with a choice list, and "Agent run updates" with "Completions, failures and approval requests. This browser only." and a switch that is off | 5 s |
| 3 | Click the switch of "Agent run updates" | The browser asks to allow notifications. Without push keys in the server's settings the switch stays off after "Allow" and the row says "Not turned on: browser notifications are not set up on this server."; mark steps 4, 5 and the push steps BLOCKED | 10 s |
| 4 | Click "Allow" in the browser's question | The switch is on and the line at the top reads "Browser notifications are allowed." | 30 s |
| 5 | Click the switch of "Agent run updates" | The switch is off | 20 s |
| 6 | Choose Block for the permission in Chrome's site settings | Chrome shows the permission as "Block" | 2 s |
| 7 | Switch to back | "Browser notifications are blocked." with "How to allow"; under "Agent run updates" "Notifications are blocked for this site in your browser settings." and the switch greyed out | 20 s |
| 8 | Click "How to allow" | A help article opens in a new tab at "Allow blocked notifications" | 20 s |
| 9 | Look | A browser that cannot: "This browser can’t show notifications." and "Browser push is unavailable here.". AGI Desktop: "Notifications follow your system settings." and "The desktop app uses system notifications. Manage Agent notifications in General desktop settings." | 3 s |
| 10 | Choose the default for notifications in Chrome's site settings | The permission reads "Ask" | 20 s |
| 11 | Open `http://localhost:3000/chat` | At the bottom right a card "Know when a run finishes" with "Turn on" ("Turning on…" while it works), "Not now" and a cross ("Dismiss"). Without push keys it never shows: BLOCKED | 30 s |
| 12 | Reload `http://localhost:3000/chat` | At the bottom right a card "Know when a run finishes" with "Turn on", "Not now" and a cross ("Dismiss"). Without push keys it never shows: BLOCKED | 30 s |
| 13 | Click "Not now" | The card is gone and does not come back after a reload | 5 s |
| 14 | Type `QA long` in a new chat | The words are in the box | 2 s |
| 15 | Press Return | While the answer runs a line "Get notified when the response is ready." may show above it with "Enable" and a cross. It is offered once per browser; write whether it showed | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up GATE-SLOW and turn the switch on | The switch is greyed out until the server answers | 40 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 18 | Repeated press | Rapid-click the switch | One question from the browser; the switch is greyed out while it works and ends in one state | 30 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED and turn the switch | The sign-in page, or the switch stays as it was and the row says why, such as "Not turned on: our server could not save this browser. Check your connection and retry." | 30 s |
| 20 | Session ends mid-action | Set up SIGN-IN premium, turn the switch on | The browser asks, or the switch turns on | 40 s |
| 21 | Session ends mid-action | Set up SESSION-END before answering the browser | Nothing is registered for the signed-out person | 40 s |
| 22 | Input limits | Look | There is no field to type in: rows with choice lists and one switch | 3 s |
| 23 | Empty | Look before allowing | The switch is off and no notification arrives | 3 s |
| 24 | Error | Set up GATE-FAILING and turn the switch on | The switch goes back to off and the row says "Not turned on: our server could not save this browser. Check your connection and retry." | 30 s |
| 25 | Error | Set up GATE-NORMAL and turn it on | The switch is on | 30 s |
| 26 | Offline | Set up BROWSER-OFFLINE and turn it off | The switch goes off: this browser drops its registration even when the server cannot be told | 20 s |
| 27 | Offline | Set up BROWSER-ONLINE | The panel says "No throttling" | 5 s |
| 28 | Refresh | Reload | The same state | 20 s |

### Pass

The page said the truth about the permission, and registered this browser only when allowed and switched on.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the Chrome permission and the words shown.

### Reset

1. Turn the switch off, reset the site's notification permission, set up GATE-NORMAL and BROWSER-ONLINE.

## Flow MSG-NOTIFY-03: Notices and pushes about work

Covers: `notification:web/agent-notification-notify-agent-run-event`, `push:web/agent-notification-notify-agent-run-event`, `notification:web/agent-notification-notify-research-report-settled`, `push:web/agent-notification-notify-research-report-settled`, `notification:web/agent-notification-notify-cloud-code-turn-event`, `push:web/agent-notification-notify-cloud-code-turn-event`, `notification:web/agent-notification-notify-local-code-session-event`, `push:web/agent-notification-notify-local-code-session-event`, `notification:web/schedule-notification-notify-schedule-completed`, `push:web/schedule-notification-notify-schedule-completed`, `notification:web/video-completion-notice-deliver-video-completion-notice`, `push:web/video-completion-notice-deliver-video-completion-notice`, `push:web/chat-reply-notification-notify-chat-reply-ready`, `push:web/product-update-notification-push-announcement`, `push:web/notify-reporter-job-push`, `push:web/push-notification-fan-out-push`, `push:web/send-usage-reset-reminder-usage-reset-reminder-step`, `notification:web/slack-assistant-publish-outcome`, `notification:web/trigger-ingest-announce-event-run-cap`, `notification:web/oauth-access-notify-reconnect-required`, `notification:web/plugin-submissions-id-handle-post`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: browser notifications allowed as in flow 2; the web browser gets "Reply ready" popups and pushes about agent runs, research and Code; the other pushes go to phones only and are BLOCKED here. Video, research on the web, connected services and Slack do not go through the test model: those steps are BLOCKED.
- Anchors: the notices; the computer's notification area.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open Settings, "Notifications" | "Browser" is on screen | 20 s |
| 2 | Choose "Browser" in "Reply ready" | "Browser" is shown and "Saved" at the top | 20 s |
| 3 | Open `http://localhost:3000/chat` | A new chat with the message box | 10 s |
| 4 | Type `QA wait` | The words are in the box | 10 s |
| 5 | Press Return | Your message shows | 5 s |
| 6 | Switch to another tab at once | Within 15 seconds a popup "Reply ready" with "Short answer from the test model." It goes away after 5 seconds | 20 s |
| 7 | Click the popup | The browser window comes to the front on the same chat | 10 s |
| 8 | Run scheduled tasks that finish, need approval and fail | In the notices: "Scheduled task finished", "Scheduled task needs your approval", "Scheduled task failed"; also "Scheduled task paused" and "Scheduled task skipped" when they happen. Their pushes go to phones only | 300 s |
| 9 | Run an agent task that finishes, one that asks, one that needs approval | "Agent run finished", "Your agent has a question", "Approval needed", with the task's own name where it has one | 300 s |
| 10 | Wait for an agent task to fail | "Agent run failed", "Task failed" or "Research failed" with "Your research stopped before it finished." or "Your agent stopped before it finished." | 300 s |
| 11 | Look | A Code session in the cloud or on your computer notifies when a turn ends or needs you. BLOCKED without a sandbox or AGI Desktop | 3 s |
| 12 | Look | A video ends with "Your video is ready" ("Open the chat to watch it."), "Your video did not finish" or "Your video could not be confirmed". BLOCKED | 3 s |
| 13 | Look | "Your AGI usage limit has reset" when a window you asked to be told about reopens. Use `window-nearly-full` and wait, or BLOCKED | 3 s |
| 14 | Look | "Reconnect" and a connector's name; "A Slack message is waiting for your approval" (or another kind of item); "Event-triggered tasks reached the hourly limit" or "Event-triggered tasks reached the daily limit"; a plugin review result; a product announcement push. BLOCKED without those services | 3 s |
| 15 | Look | When a problem you reported is fixed and released in your app, a notice says "A fix for a problem you reported is out" with its subject, "is in" the app, and "If it still happens, say so in Settings, Help."; a request reads "Something you asked for is here". A click opens Settings, "Help". A phone that takes product updates also gets the push. BLOCKED: needs a released fix | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up GATE-SLOW and repeat steps 4 to 6 | The popup comes after the answer, not before | 120 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 18 | Repeated press | Open the notices after step 8 | One notice per run, never two | 10 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED while a task is due | No push shows the task's content to a signed-out browser. Write what arrived | 200 s |
| 20 | Session ends mid-action | Set up SIGN-IN premium, start `QA long` | The chat page | 90 s |
| 21 | Session ends mid-action | Set up SESSION-END | No push opens another account's chat | 90 s |
| 22 | Input limits | Type a task name `QA <b>سلام😀` and let it run | The push shows it as typed | 200 s |
| 23 | Empty | Type `QA short` | The words stand in the field | 2 s |
| 24 | Empty | Press Return and stay on the chat page | No popup for a reply you are watching | 30 s |
| 25 | Error | Type `QA error` | The words stand in the field | 2 s |
| 26 | Error | Press Return | Your message shows | 5 s |
| 27 | Error | Switch to another tab | No "Reply ready" popup; back on the chat there is an error row | 90 s |
| 28 | Error | Set up GATE-FAILING, then GATE-NORMAL | No flood of notices afterwards | 60 s |
| 29 | Offline | Set up BROWSER-OFFLINE while a task runs | Nothing arrives | 200 s |
| 30 | Offline | Set up BROWSER-ONLINE | The notices list the finished run once | 30 s |
| 31 | Refresh | Reload | The same notices | 20 s |

### Pass

Each event gave one notice with the right title, and a press opened the thing it was about.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the title and body word for word.

### Reset

1. Delete test tasks and chats, turn browser notifications off, set up GATE-NORMAL and BROWSER-ONLINE.

## Flow MSG-NOTIFY-04: Notices about the account and money

Covers: `notification:web/account-activity-notifications-notify-identity-security-event`, `notification:web/account-activity-notifications-notify-account-compromise-contained`, `notification:web/account-activity-notifications-notify-account-compromise-closed`, `notification:web/account-activity-notifications-notify-device-sign-in-approved`, `notification:web/account-activity-notifications-notify-new-device-registered`, `notification:web/account-activity-notifications-notify-device-credential-compromised`, `notification:web/account-activity-notifications-notify-device-disconnected`, `notification:web/workspace-deletion-notice-deliver-workspace-deletion-notice`, `notification:web/auto-reload-fail-reload`, `notification:web/billing-notice-billing-notice`, `notification:web/referral-settle-due-referral`, `notification:web/spend-alert-deliver-spend-alert`, `notification:web/spend-alert-announce-spend-ceiling-crossings`, `notification:web/cron-enforce-billing-collection-deliver-owner-notice`, `notification:web/db-settle-duplicate-stripe-subscription`, `notification:web/dispute-events-restore-won-dispute`, `notification:web/handlers-notify-invoice-payment-failed`, `notification:web/referral-events-handle-referral-invoice-paid`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `lane-credits`, window 1280 by 800, gate on Normal.
- State: Stripe test mode. Device notices need AGI CLI (flow ACCOUNT-DEVICE-01). Events from Stripe need the Stripe test webhook forwarder.
- Anchors: the notices, opened from your name at the foot of the sidebar.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Approve device" for a new code (flow ACCOUNT-DEVICE-01) | "Device connected." | 2 s |
| 2 | Open the notices | "A new device signed in to your account", and "AGI CLI started using your account" or the device's name | 60 s |
| 3 | Click to remove that device in Settings, Account | The name followed by "was disconnected" | 30 s |
| 4 | Look | The name followed by "was signed out to protect your account", "Account security response" or "Account security response needs attention", "Account security alert closed" after the alert was closed in Settings, Security, security events from sign-in (password or second factor changed), "An API key was created" with the key's name after making one, and, for a member of a workspace its owner scheduled for deletion, the workspace's name with "is scheduled for deletion". BLOCKED unless one happens | 3 s |
| 5 | Wait for an auto-reload or invoice to fail with card `4000 0000 0000 0002` | A notice that the payment did not go through ("Your payment did not go through" for an invoice) | 120 s |
| 6 | Look | "We canceled a duplicate subscription", "Your plan and credits are back" (a dispute won), and a notice to the owner when an unpaid bill restricts a plan. BLOCKED without those events | 3 s |
| 7 | Type a small workspace spend limit as `team` and use it up | a title with your workspace's name: "Acme reached its monthly spend limit" or "Acme passed" 80 "% of its monthly spend limit"; a ceiling reads "Acme reached its spending limit for the month" or "Acme used" 80 "% of its spending limit for the month" | 300 s |
| 8 | Look | After a referral pays: "You earned" or "You received" followed by the credits. BLOCKED without a referred test account | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 40 s |
| 10 | Loading | Open the notices | A loading state | 40 s |
| 11 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 12 | Repeated press | Look after step 2 | One notice for one approval | 10 s |
| 13 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows its page | 30 s |
| 14 | Session ends while idle | Open the notices | The list it had before, or the sign-in page; never notices of another account. Write which | 30 s |
| 15 | Session ends mid-action | Set up SIGN-IN lane-credits | The chat page | 60 s |
| 16 | Session ends mid-action | Open the notices | The panel "Notifications" opens | 60 s |
| 17 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 60 s |
| 18 | Session ends mid-action | Click a notice | The sign-in page, or no notices after the sign-out; after signing in the notice opens the right page | 60 s |
| 19 | Input limits | Type a test folder or device name with `<b>` if the app allows | The name shows as typed | 30 s |
| 20 | Empty | Look on a freshly reset account | No money notices | 10 s |
| 21 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 30 s |
| 22 | Error | Open the notices | "Notifications could not be loaded." | 30 s |
| 23 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 20 s |
| 24 | Error | Click "Try again" | The list | 20 s |
| 25 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 20 s |
| 26 | Offline | Click a notice | The panel closes and the notice loses its dot; the browser's "No internet" page or no change. Write which | 20 s |
| 27 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 20 s |
| 28 | Offline | Click it | The page opens | 20 s |
| 29 | Refresh | Reload | The same notices, not doubled | 20 s |

### Pass

Every account or money event that happened had one notice with a truthful title and amount.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the title and the Stripe event shown.

### Reset

1. `agi logout` in the test folder, remove the device and spend limit, `pnpm dev:accounts reset lane-credits`, set up GATE-NORMAL and BROWSER-ONLINE.
