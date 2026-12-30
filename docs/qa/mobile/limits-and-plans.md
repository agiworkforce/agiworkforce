# Phone: limits, paywall, plans and billing

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What AGI Mobile shows near and at a usage limit, how it offers a plan, and the usage and billing screens. This build of the phone app sells nothing: it has no purchase, upgrade, top-up or restore control, and the steps check that none shows.

## Covers

- `panel:mobile/usage-limit-banner`
- `panel:mobile/work-usage-card`
- `panel:mobile/context-warning-chip`
- `panel:mobile/context-window-full-card`
- `sheet:mobile/paywall-bottom`
- `panel:mobile/model-tier-warning-banner`
- `mobile:/settings/cloud-usage`
- `dialog:mobile/cloud-usage-index`
- `mobile:/settings/plans`
- `mobile:/settings/cloud-billing`
- `panel:mobile/cloud-billing-index`

## Set up for this file

These add to the shared steps of the README. Every flow starts with the app already on the simulator or emulator.

- **PHONE-STACK.** Run "Start the stack" from the README, then start AGI Mobile as the README's table says. On the Android emulator also Run `adb reverse tcp:3000 tcp:3000`, so that the phone reaches the network gate.
- **PHONE-SIGN-IN name.** Log out if another account is signed in (Settings, "Log out"). Tap the menu button at the top left, "Settings", "Cloud". On "Log in or sign up", type the account's address and tap "Continue"; if "Enter your password" shows, tap "Use an email code instead". Type `424242`. Agree to the Terms if asked. Close "Start a task, then step away" with its x and App Lock with "Skip for now". Tap "Allow" on "Share with AI providers?".
- **PHONE-USAGE.** Tap the menu button, "Settings", "Account", "Usage".
- **PHONE-PLAN.** Tap the menu button, "Settings", "Account", "Plan".
- **PHONE-SEND words.** Type the words in the message box, then tap the arrow ("Send message").
- **PHONE-KILL.** iPhone: swipe up from the bottom edge and pause, then swipe the AGI card up off the screen. Android: tap the square overview button, then swipe the AGI card away.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.

## Flow MOBILE-LIMITS-01: Meet the warning before a limit, and the limit

Covers: `panel:mobile/usage-limit-banner`, `panel:mobile/work-usage-card`, `panel:mobile/context-warning-chip`, `panel:mobile/context-window-full-card`, `sheet:mobile/paywall-bottom`, `panel:mobile/model-tier-warning-banner`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat signed in as `window-nearly-full` (Set up PHONE-SIGN-IN window-nearly-full).
- State: Run `pnpm dev:accounts reset window-nearly-full` first. Gate on Normal.
- Anchors: a one-line bar above the message box that ends in an x ("Dismiss usage warning").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | A bar "95% used this session. Resets in" and the time left. It has no "Upgrade" and no "Notify me": nothing is used up yet | 15 s |
| 2 | Tap the x ("Dismiss usage warning") | The bar is gone | 3 s |
| 3 | Tap the menu button | The side menu opens | 3 s |
| 4 | Tap "New chat" | An empty chat with no bar: the dismissal is remembered | 5 s |
| 5 | Set up PHONE-SEND `QA long` until a reply is refused, at most five times | A refusal: a bar "Session limit reached. Resets in" and a time, and the reply does not start. BLOCKED if five long replies all go through | 300 s |
| 6 | Look at what opened over the chat | A sheet "Not included in your plan" with "You’ve used what your plan includes for now.", an x ("Dismiss") and "Close"; there is no price and no purchase button. If no sheet opens, write what shows instead | 10 s |
| 7 | Tap "Close" | The sheet closes and your message is still in the chat | 3 s |
| 8 | Tap "Notify me" on the bar ("Notify me when it resets") | "We’ll notify you" in place of the button. If the phone first asks about notifications, allow them | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 10 | Loading | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 11 | Loading | Tap the AGI icon | The chat first; the bar arrives some seconds later and the box does not jump out of view | 30 s |
| 12 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 13 | Repeated press | Rapid-tap "Notify me" on a limit bar not yet tapped (reset the account and repeat step 4 to get one) | The button fades at the first tap, then "We’ll notify you" once | 15 s |
| 14 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 15 | Session ends while idle | Wait 90 seconds | "Log in or sign up" with "Your session ended. Sign in again to continue." replaces the chat and its bar | 100 s |
| 16 | Session ends mid-action | Set up PHONE-SIGN-IN window-nearly-full | The chat; the bar returns | 90 s |
| 17 | Session ends mid-action | Set up PHONE-SEND `QA long` | The reply starts or the limit sheet opens | 10 s |
| 18 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 19 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" replaces the chat and any sheet | 100 s |
| 20 | Input limits | Set up PHONE-SIGN-IN window-nearly-full | The chat with its bar | 90 s |
| 21 | Input limits | Paste 100001 characters into the message box | A card "Pasted text" above the box; the bar stays one line | 10 s |
| 22 | Input limits | Tap the x on the card | The card is gone | 3 s |
| 23 | Empty | Set up PHONE-SIGN-IN lane-mobile | A new chat with no bar and no sheet | 90 s |
| 24 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 25 | Error | Set up PHONE-SEND `QA short` | No limit sheet: the reply fails with "The network gate answered instead of the server." and no bar claims a limit | 40 s |
| 26 | Error | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 27 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 28 | Offline | Set up PHONE-SEND `QA short` | "Something went wrong. Please try again." with "Try again"; no sheet about your plan | 40 s |
| 29 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 30 | Refresh | Set up PHONE-SIGN-IN window-nearly-full | The chat with its bar | 90 s |
| 31 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 32 | Refresh | Tap the AGI icon | The bar is read again from the server and shows the same share; a dismissed bar stays dismissed | 20 s |

### Pass

The warning and limit say the truth about the plan, and no screen offers to sell anything.

A Free account that has started its 100 chats of the day reads "Free accounts can start 100 conversations a day, and today’s are used up. Start more after midnight UTC." with "Resets in " a time, on the start page, for a voice chat, a photo, a scan and a task. An answer asked for again when the 1,000 messages of the day are used up says so above the message box and stays on the screen. A recording handed over with "Transcribe with AGI" says so under its words, and "Continue in a new chat" on a chat shared with you says so with "No new conversation was kept." or "The partial copy is still in your chats". "You are going a little fast" or the word "upgrade" there is FAIL.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the bar's words and the reset time.

### Reset

1. Run `pnpm dev:accounts reset window-nearly-full`. Set up GATE-NORMAL.

## Flow MOBILE-LIMITS-02: Read usage, resets and credits

Covers: `mobile:/settings/cloud-usage`, `dialog:mobile/cloud-usage-index`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "Account", "Usage", signed in as `premium`; later `free` and `extra-usage`.
- State: Run `pnpm dev:accounts reset premium` first.
- Anchors: the title "Usage"; "Plan usage" with "How much of your plan you’ve used this period."; meter bars with an info button ("About usage limits").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-USAGE | "Usage" with "Plan usage" (no "How usage and credits work" link in this build), "Current session", "Weekly limits" with "This week", a card with the plan name, "Updated" and "This billing period" with "Resets" and a date, and "Refresh" ("Refresh usage") | 15 s |
| 2 | Tap an info button ("About usage limits") | A sheet "How usage limits work" with each meter's name and one sentence, "Meters refill when they reset. Larger models and tools use more. At a limit, Cloud replies pause until reset. Local mode keeps working." and "Done" | 3 s |
| 3 | Tap "Done" | The sheet closes | 3 s |
| 4 | Tap "Refresh" ("Refresh usage") | The button fades while it reads and "Updated" shows a new time | 10 s |
| 5 | Scroll to "This month" | "Images" and "Responses running now" with a number "of" a number "at a time" | 5 s |
| 6 | Scroll to "File storage" | "Used" an amount with "Uploaded and generated files and project sources count toward this." | 5 s |
| 7 | Scroll to "Where your usage went" | "Days", "Weeks" and "Months" ("Group usage by days", "Group usage by weeks", "Group usage by months") | 5 s |
| 8 | Tap "Weeks" | "Weeks" is marked and the note says "Settled usage by UTC week, Monday to Sunday. Pending requests aren’t counted yet." | 10 s |
| 9 | Tap "Months" | "Months" is marked and the note says "UTC calendar month" | 10 s |
| 10 | Scroll to "How limits work" | The same two sentences about meters and limits | 5 s |
| 11 | Look for "Resets"; absent when the account has no reset program | "A reset brings your 5-hour and weekly limits back to full." with "Use reset" when one is held, else "When you get one, it shows here with its expiry date." | 8 s |
| 12 | Tap "Use reset"; BLOCKED with no reset held | "Use your reset?" with "Your 5-hour and weekly limits go back to full now. This uses one reset and cannot be undone.", "Cancel" and "Use reset"; after agreeing it reads "Using reset…" | 5 s |
| 13 | Tap "Cancel" | Nothing is used | 3 s |
| 14 | Look for "Credit balances", "Bonus credits", "Purchased credits" and "Buy credits" | None of them show in this build | 5 s |
| 15 | Set up PHONE-SIGN-IN extra-usage | The chat screen | 90 s |
| 16 | Set up PHONE-USAGE | A card "Usage credits" with "Keep going past your plan limits by spending credits you already hold.", a switch "Usage credits" and "Current balance" | 15 s |
| 17 | Tap the "Usage credits" switch | The switch moves at once and stays | 10 s |
| 18 | Tap the "Usage credits" switch | It moves back and stays | 10 s |
| 19 | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 20 | Set up PHONE-USAGE | Only "Free plan" with "Usage resets every 24 hours, week and month, and varies by model and task." and "How limits work" with "At a limit, Cloud replies pause until reset. Local mode keeps working." No meters and no "Upgrade" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up PHONE-SIGN-IN premium | The chat screen | 90 s |
| 22 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 23 | Loading | Set up PHONE-USAGE | A ring before the meters, then "Loading usage history" for the history part | 30 s |
| 24 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 25 | Repeated press | Rapid-tap "Refresh" ("Refresh usage") | One read: the button is off while it works | 10 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 27 | Session ends while idle | Wait 90 seconds | "Log in or sign up" with "Your session ended. Sign in again to continue." replaces Usage; no old numbers stay | 100 s |
| 28 | Session ends mid-action | Set up PHONE-SIGN-IN extra-usage | The chat screen | 90 s |
| 29 | Session ends mid-action | Set up PHONE-USAGE | The switch "Usage credits" | 15 s |
| 30 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 31 | Session ends mid-action | Tap the "Usage credits" switch | It goes back with "Could not update usage credits", or the app is already on "Log in or sign up"; write which | 30 s |
| 32 | Input limits | Set up PHONE-SIGN-IN extra-usage | The chat screen | 90 s |
| 33 | Input limits | Set up PHONE-USAGE | The switch | 15 s |
| 34 | Input limits | Double-tap the "Usage credits" switch | One change only: the switch is off while it saves | 10 s |
| 35 | Empty | Set up PHONE-USAGE on a paid account that has never sent a message | "No settled usage in this period." under "Where your usage went" | 90 s |
| 36 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 37 | Error | Tap "Refresh" ("Refresh usage") | A red sentence with "Retry" ("Retry loading usage"), and "Could not load this month’s usage.", "Could not load your usage history." or "Could not load the usage credits setting." on the parts that failed | 20 s |
| 38 | Error | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 39 | Error | Tap "Retry" ("Retry loading usage") | "Retrying…", then the numbers | 15 s |
| 40 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 41 | Offline | Tap the "Usage credits" switch | "Could not update usage credits" and the switch goes back | 20 s |
| 42 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 43 | Offline | Tap the "Usage credits" switch | It stays; the Reset puts it back | 10 s |
| 44 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 45 | Refresh | Tap the AGI icon | The chat screen | 10 s |
| 46 | Refresh | Set up PHONE-USAGE | The switch and the meters read as the web's Settings, Usage shows them | 20 s |

### Pass

The meters match the web's Settings, a reset needs a confirmation, and a failed change does not move the switch.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write each meter and the reset date.

### Reset

1. Set "Usage credits" as it was. Set up GATE-NORMAL. Run `pnpm dev:accounts reset premium` and `pnpm dev:accounts reset extra-usage`.

## Flow MOBILE-LIMITS-03: See your plan

Covers: `mobile:/settings/plans`, `mobile:/settings/cloud-billing`, `panel:mobile/cloud-billing-index`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "Account", "Plan", signed in as `free`, then `stripe-premium`, then `team`.
- State: Stripe in test mode. Gate on Normal.
- Anchors: the title "Plan"; the row "Current plan".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 2 | Set up PHONE-PLAN | "Plan" with "Current plan" "Free", "What your plan includes", "Usage" and "Help with your plan". No price, "Upgrade plan", "Restore purchases" or "Manage billing" | 15 s |
| 3 | Tap "What your plan includes" | "Your plan" with "What your plan includes", the reset sentence, and one card "Free" with "A usage allowance on everyday models" and "Includes". Only your own plan is listed, never "Basic" | 8 s |
| 4 | Go back | The "Plan" page | 3 s |
| 5 | Tap "Usage" | The Usage page | 8 s |
| 6 | Go back | The "Plan" page | 3 s |
| 7 | Tap "Help with your plan" | The app's support page | 8 s |
| 8 | Go back | The "Plan" page | 3 s |
| 9 | Set up PHONE-SIGN-IN stripe-premium | The chat screen | 90 s |
| 10 | Set up PHONE-PLAN | "Current plan" "Premium", "Renews" and a date, and "Billing" "Managed on the web" | 20 s |
| 11 | Set up PHONE-SIGN-IN team | The chat screen | 90 s |
| 12 | Set up PHONE-PLAN | "Current plan" "Team" and a "Billing" row; write its words ("By your organization", "Included with your account" or "Managed on the web") | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 14 | Loading | Set up PHONE-SIGN-IN premium | The chat screen | 90 s |
| 15 | Loading | Set up PHONE-PLAN | "Checking your plan…" or "Checking…" can show before the plan | 30 s |
| 16 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 17 | Repeated press | Rapid-tap "What your plan includes" | One "Your plan" page; one Go back returns to "Plan" | 8 s |
| 18 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 19 | Session ends while idle | Wait 90 seconds | "Log in or sign up" with "Your session ended. Sign in again to continue." replaces the page | 100 s |
| 20 | Session ends mid-action | Set up PHONE-SIGN-IN premium | The chat screen | 90 s |
| 21 | Session ends mid-action | Set up PHONE-PLAN | "Current plan" "Premium" | 15 s |
| 22 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 23 | Session ends mid-action | Tap "Usage" | The Usage page or "Log in or sign up", never another account's numbers | 30 s |
| 24 | Input limits | Set up PHONE-SIGN-IN premium | The chat screen | 90 s |
| 25 | Input limits | Set up PHONE-PLAN | Rows only, nothing to type into, so there is no input limit | 10 s |
| 26 | Empty | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 27 | Empty | Set up PHONE-PLAN | No "Renews" and no "Billing" row | 15 s |
| 28 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 29 | Error | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 30 | Error | Tap the AGI icon | The chat screen | 15 s |
| 31 | Error | Set up PHONE-PLAN | The plan read before, with no error: the phone keeps it | 20 s |
| 32 | Error | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 33 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 34 | Offline | Tap "What your plan includes" | "Your plan" opens from what the phone holds | 8 s |
| 35 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 36 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 37 | Refresh | Tap the AGI icon | The chat screen | 10 s |
| 38 | Refresh | Set up PHONE-PLAN | The same plan as the web shows | 20 s |

### Pass

The plan and dates match the web account and nothing on these pages sells or changes a plan.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the plan line.

### Reset

1. Set up GATE-NORMAL.

## Flow MOBILE-LIMITS-04: Needs more than this Mac

Covers: `panel:mobile/usage-limit-banner`, `panel:mobile/work-usage-card`, `panel:mobile/context-warning-chip`, `panel:mobile/context-window-full-card`, `sheet:mobile/paywall-bottom`, `panel:mobile/model-tier-warning-banner`, `mobile:/settings/plans`, `mobile:/settings/cloud-billing`, `panel:mobile/cloud-billing-index`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile, on the screen each step names.
- State: Each step needs a very long chat, an agent run, a changed account or a store build that sells in the app. Without it write BLOCKED with what is missing.
- Anchors: the words each step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at a chat close to the model's memory limit | A chip "Chat is getting long. Start a fresh chat for faster responses." (read "Chat is getting long. View what is in context") with "New chat" ("Start fresh chat") | 10 s |
| 2 | Tap the chip | "What is in context" | 5 s |
| 3 | Look at a chat past the limit | "This chat is full." with "New chat", or "Full. This chat can't be summarized." with no button | 10 s |
| 4 | Look at a failed agent run that used up the usage | "You’re out of usage for now" with "Wait for your usage to reset." and no button | 10 s |
| 5 | Open a paid model's chat on an account that lost the plan | A bar with "Choose model" ("Choose a model"); tapping it opens the model picker | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 6 | Loading | Tap "New chat" on "This chat is full." | The button is off while the new chat is made | 30 s |
| 7 | Repeated press | Look for "Choose an open model" on the limit sheet | It shows only when a free model can do the job, in a selling build beside the other link ("Choose an open model Compare plans"); tapping it opens the models | 8 s |
| 8 | Session ends while idle | Look in a build that sells in the app at the limit sheet | "Upgrade to" a plan, "Choose a plan" or "Update billing", with "View upgrade options", "View plans", "Manage billing", "Contact Sales" ("Contact Sales for" a plan), "Compare plans" and "Try later" | 10 s |
| 9 | Session ends mid-action | Look in such a build at a sheet for a feature | It names "Deep research", "Video generation", "Computer use", "More image generation", "AI image generation", "Web search", "MCP server support", "More models and features", "This model" or "This feature" | 10 s |
| 10 | Input limits | Look in such a build at "Plan" | "Your plan, usage, and payment details", "Upgrade plan", "Adjust plan" or "Choose plan", "Compare plans", "Restore purchases" ("Restoring purchases…", "No purchases to restore", "Purchases already restored", "Restore purchases needs the store") | 15 s |
| 11 | Empty | Look in such a build when the store offers nothing | "In-app purchases are not available yet", "Plan changes are not available right now" or "Purchases are not available right now" | 15 s |
| 12 | Error | Tap "Manage billing" in such a build with the server failing | "Billing portal unavailable", "Billing managed elsewhere" or "Upgrade access needed"; "Opening portal…" while it works | 30 s |
| 13 | Error | Tap a plan in such a build with a store test account; stop and ask a person first | The store's own sheet; "Waiting for the store", and on a second tap "This purchase is already waiting" with "Keep waiting" and "Ask again" | 120 s |
| 14 | Offline | Look in such a build at a plan bought in a store | "Subscription managed elsewhere", "Deleting this app does not cancel your plan", "This plan is billed outside the app", "Access ends", "Trial ends" or "Changing to" a plan "at renewal", with "Terms of Use", "Privacy Policy", "View invoices" ("Invoices"), "Help with a purchase" and "Workspace administration" | 15 s |
| 15 | Refresh | Open "Plan" on a fresh install while the plan cannot be read | "Plan not confirmed" or "We couldn’t read your plan just now. Your subscription has not changed." with "Try again" | 30 s |

### Pass

Every step that could be run shows what it says; a step that could not be run is written BLOCKED with what was missing, never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which build, service or account was used.

### Reset

1. Delete any chat these steps made. Never leave a test subscription running.
