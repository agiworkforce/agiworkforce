# Usage limits, credits, upgrade offers and ads in a chat

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

What a chat says when a limit is near or reached, how extra usage is shown, the ways to upgrade or buy credits, and the ad card on the Free plan. The pricing page and billing settings have their own files. Credits on the Free plan are built and switched off: flow CHAT-LIMITS-03 says what they look like once they are on.

## Covers

- `panel:web/usage-warning-banner`
- `dialog:web/upgrade-plan`
- `panel:web/inline-paywall-card`
- `dialog:web/work-usage-card`
- `panel:web/notice-card`
- `panel:web/message-limit-card`
- `menu:web/sponsored-card`
- `panel:web/ads-controls`

## Flow CHAT-LIMITS-01: A limit that is near, and one covered by extra usage

Covers: `panel:web/usage-warning-banner`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `window-nearly-full`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset window-nearly-full` first, so the five-hour window is 95 percent used.
- Anchors: the message box; a card of the same width above it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look above the message box | A card "95% used this session", under it when it resets, "Not now" at its left and "See plans" at its right. A card with nothing to choose has an x instead ("Dismiss usage warning", for other cards "Close this notice") | 10 s |
| 2 | Click "See plans" | A dialog "Upgrade your plan" with the cards "Max" ("Recommended") and "Ultra", and "See all plans" | 10 s |
| 3 | Press Escape | The chat again | 3 s |
| 4 | Click "Not now" | The line is gone | 3 s |
| 5 | Reload | The line stays gone | 15 s |
| 6 | Set up SIGN-IN window-full-extra-usage | The account button shows your name | 15 s |
| 7 | Look above the message box | "You've reached your limit for now", "Now using extra usage, " a number " credits left" and "Resets " a day and hour (the hour alone within half a day) | 10 s |
| 8 | Type `QA short` | The words are in the box | 2 s |
| 9 | Press Return | The answer, and once a toast "Now using your credits." with "View usage" | 30 s |
| 10 | Click "View usage" | The Usage settings | 10 s |

The card shows from 75 percent used. One card shows at a time: one that stops Send comes first, and the next shows when it is gone. A weekly window reads "… used this week" or "Weekly limit reached".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 12 | Loading | Open `http://localhost:3000/chat` | The message box first; the line arrives above it without moving the box or your typing | 30 s |
| 13 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 14 | Repeated press | Run `pnpm dev:accounts reset window-nearly-full` | Terminal says the account was reset | 30 s |
| 15 | Repeated press | Set up SESSION-END | The second tab is signed out | 30 s |
| 16 | Repeated press | Set up SIGN-IN window-nearly-full | The line is back: signing out forgets that it was dismissed | 30 s |
| 17 | Repeated press | Triple-click "Not now" | The line is gone and nothing else was pressed | 3 s |
| 18 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 19 | Session ends while idle | Look | No usage line, name or chat of the account | 3 s |
| 20 | Session ends mid-action | Reload | The sign-in page | 15 s |
| 21 | Session ends mid-action | Set up SIGN-IN window-nearly-full | The chat page | 15 s |
| 22 | Input limits | Resize the window to 390 by 844 | The line fits, the long words wrap with no sideways scroll | 3 s |
| 23 | Empty | Set up SIGN-IN premium | The account button shows your name | 15 s |
| 24 | Empty | Look above the message box | No usage line | 5 s |
| 25 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 26 | Error | Reload | No usage line: nothing was read, so no figure is made up | 20 s |
| 27 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 2 s |
| 28 | Offline | Click the message box | The page stays with the line it had | 3 s |
| 29 | Refresh | Set up BROWSER-ONLINE | The list in Chrome's Network tab says "No throttling" | 2 s |
| 30 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Refresh | Reload | The line matches the account's usage | 15 s |

### Pass

The line told the share used and when it resets, dismissing held until things got worse, and extra usage was named before credits were spent.

### Fail

Take a screenshot with the line, and write the step number, the account, the words and the percent shown.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Run `pnpm dev:accounts reset window-nearly-full` and `pnpm dev:accounts reset window-full-extra-usage`, and delete the chats.

## Flow CHAT-LIMITS-02: Open the upgrade offer as a Free account

Covers: `dialog:web/upgrade-plan`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset free`. Paid plans are open and Stripe uses test keys (STRIPE-STACK in billing/plans-and-upgrade). Never type a card here.
- Anchors: the word "Upgrade" at the right end of the lowest row of the list.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Upgrade" at the foot of the list | A dialog "Upgrade your plan" with two cards, "Premium" ("Recommended") with "Get Premium" and "Max" with "Get Max", the link "See all plans", and at the foot "Refund policy" and "Compare plans" | 10 s |
| 2 | Click "See all plans" | A switch "Individual" and "Team & Enterprise", cards "Free" ("Your current plan"), "Premium", "Max", "Ultra"; the link now reads "Show fewer plans" | 3 s |
| 3 | Click "Team & Enterprise" | A "Team" card with "Get Team" and an "Enterprise" card with "Contact sales" | 3 s |
| 4 | Click "Individual" | The four personal cards again | 3 s |
| 5 | Click "Show fewer plans" | "Premium" and "Max" only, and "See all plans" | 3 s |
| 6 | Look under the cards | A sentence about usage windows and one about US dollars and tax | 3 s |
| 7 | Click "Get Premium" | The dialog closes, a toast "Redirecting to checkout..." and then Stripe's page in "Test mode" or "Sandbox". Type nothing there | 30 s |
| 8 | Go back | The chat | 10 s |
| 9 | Click "Upgrade" at the foot of the list | The dialog | 10 s |
| 10 | Press Escape | Closed; "Close upgrade plan dialog" is the name of its x | 3 s |

While paid plans are closed the dialog says "Paid upgrades are opening in stages. Join a waitlist or use an access code.", the buttons read "Join the Premium waitlist", a joined one "Enter access code" (read aloud "Enter access code for Premium"), and "Checking access" shows while this is read. "Compare plans", "Refund policy", "Get Team" and "Contact sales" open in a new tab. A Team owner's card reads "Update seats"; a plan below yours reads "Included".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 12 | Loading | Click "Upgrade" | The dialog; its plan buttons are greyed until prices are read, a price never shows as zero, and no waitlist is offered | 30 s |
| 13 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 14 | Repeated press | Rapid-click "Get Premium" | The dialog closes at the first press; one Stripe page, and one checkout request on the gate's page | 15 s |
| 15 | Session ends while idle | Reload | The chat | 15 s |
| 16 | Session ends while idle | Click "Upgrade" | The dialog | 10 s |
| 17 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself; the dialog is gone | 75 s |
| 18 | Session ends mid-action | Look | No dialog and no Stripe page | 15 s |
| 19 | Session ends mid-action | Set up SIGN-IN free | The chat page | 15 s |
| 20 | Input limits | Resize the window to 390 by 844 | The dialog fits and scrolls inside | 3 s |
| 21 | Empty | Set up SIGN-IN premium | The account button shows your name | 15 s |
| 22 | Empty | Look at the foot of the list | No "Upgrade" for a paid plan | 5 s |
| 23 | Error | Set up SIGN-IN free | The chat page | 15 s |
| 24 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 25 | Error | Click "Upgrade" | The dialog. The page was loaded before the gate failed (one loaded while it fails has no "Upgrade" button), so where prices were not read before: "Checkout availability could not be verified. Refresh this page to try again." with greyed plan buttons; a waitlist is FAIL | 20 s |
| 26 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 27 | Offline | Click "Get Premium" | A toast "Could not reach the server."; no Stripe page | 15 s |
| 28 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Refresh | Reload | The chat with no dialog | 15 s |

### Pass

The offer showed the right plan as current, took no money, and a failure said so.

### Fail

Take a screenshot of the dialog, and write the step number, the account, the plan and what you saw word for word.

### Reset

1. Set up GATE-NORMAL, close the dialog and resize to 1280 by 800. Run `pnpm dev:accounts reset free`.

## Flow CHAT-LIMITS-03: A reached limit, and the cards it shows

Covers: `panel:web/inline-paywall-card`, `dialog:web/work-usage-card`, `panel:web/message-limit-card`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `window-nearly-full`, gate on Normal.
- State: run `pnpm dev:accounts reset window-nearly-full`. No browser push keys are set. Each card needs its own state; write BLOCKED for the ones you cannot reach. Choose the newest model with "Sonnet" in its name in the model menu first: one `QA short` then uses about 0.26 percent of the window. A limit on the whole account shows as one notice above the message box, not as a card in the chat.
- Anchors: the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA short` | The words are in the box | 2 s |
| 2 | Press Return | The answer, or the refusal "5-hour limit reached. Upgrade to keep going." with "Resets " a day and hour (the hour alone within half a day). Repeat steps 1 and 2, about 20 times, until the refusal comes | 60 s |
| 3 | Look above the message box | A card with a red sign and the reason, "Resets " a day and hour (the hour alone within half a day), "Notify me when it resets" and a button "Upgrade to Max, $100/mo"; the message box and the send button are greyed out | 10 s |
| 4 | Click "Notify me when it resets" | One sentence replaces the button: "Browser notifications are not set up on this server." where the browser allows notifications for the site, "Notifications are blocked for this site in your browser settings." where it blocks them | 10 s |
| 5 | Click "Upgrade to Max, $100/mo" | A dialog "Upgrade to Max" with one plan and "Get Max". "Try later" belongs to cards under one message, which this account-wide limit does not show | 3 s |
| 6 | Press Escape | The notice again. A task kept in the box for another run shows "You’re out of usage for now" in its place, with "Your usage comes back when it resets." or "Add credits to keep going now, or wait for your usage to reset.": BLOCKED on this set-up | 5 s |
| 7 | Look for "Add credits" | BLOCKED here: an account billed through Stripe sees it; it opens a dialog "Add credits" with "Buy credits", packs, "Other amount" and "Buy " the credits chosen | 3 s |
| 8 | Look at a chat whose Free model allowance is used up | "Free limit reached for " the model, "The free offer for … has ended" or "Today's free limit reached", with "Switch to " a model, "Upgrade to …", "Use your own key", "Not now" or "Try later" | 30 s |
| 9 | Look at a chat whose free pool is full | "No free capacity right now" with "Try again in " a time, then "Try again" | 60 s |
| 10 | Look for a card that reads "Clears at " | BLOCKED in the web app: only the Tauri desktop chat draws it, with "Upgrade to " a plan, "Retry" (read aloud "Retry this response") and "Switching to an open model clears this now." | 3 s |
| 11 | Look at a third message sent at once on credits without a plan | With the account of flow CREDITS-03 in billing/auto-reload-and-free-credits and two other chats still answering: "Two answers are already running on your credits. Wait until one is finished, then send this again."; the two answers go on and the third message is not charged. BLOCKED when the answers end before the third is sent | 10 s |
| 12 | Look at an answer that searches the web when little usage is left | A line "Fewer web searches this time" with "What is left of your usage covers 2 more web searches here, so this answer may rest on fewer sources." (the number is what is left), or "No web search this time" with "Your remaining usage doesn't cover a web search, so this answer has none.". BLOCKED with the test model: real web search does not go through it | 60 s |
| 13 | Look at the answer that uses up a plan's limit | It is finished although it passes the limit, and only the next message waits; deep research that has started on a plan is finished with its report | 60 s |

A Free account that has started its 100 chats of the day reads, over the message box of a new chat, "Free accounts can start 100 conversations a day, and today’s are used up. Start more after midnight UTC, or upgrade for a higher limit." with "Resets in " a time. "sending requests too quickly" there is FAIL.

What a refusal says when credits are what ran out, on a plan and on Free:

- before anything ran: "Your credits do not cover this message, so nothing was sent or charged. Buy more credits, or pick a model your plan includes.", with "Buy credits" and no reset time;
- between two steps of a task: "Your credits ran out, so this stopped here. What was finished is kept. Buy more credits to go on.", under the part that was finished.

Once credits are sold without a plan (switch "Credits without a plan" in the founder console), signed in as `free`:

- a plan refusal ends with "You can also stay on Free and buy credits in Settings > Billing.";
- Settings > Billing shows "Buy credits" with "You stay on Free and nothing renews.", and under it a switch "Use credits on Free" with the credits available. Buying turns the switch on;
- while a purchase is checked, the line under the switch says "Your credits are on hold while we check a purchase. Contact support if this looks wrong." and buying is refused with the same reason.

While that switch is off a Free account sees "Credit packs are available on paid plans." in place of the packs. One that bought credits before keeps its balance, the switch and its receipts there, with "Free cannot spend credits right now."

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 15 | Loading | Reload | No red notice and no blank card. The refused message is there and says at most that it was not answered, with "Retry"; "The model returned no response" is FAIL, because no model was asked | 30 s |
| 16 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 17 | Repeated press | Type `QA long` | The words are in the box | 2 s |
| 18 | Repeated press | Press Return | The refusal and its red notice again | 60 s |
| 19 | Repeated press | Rapid-click "Notify me when it resets" | One sentence replaces the button, once | 10 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 21 | Session ends while idle | Look | No red notice and no "Upgrade to Max, $100/mo" button | 15 s |
| 22 | Session ends mid-action | Reload | The sign-in page | 15 s |
| 23 | Session ends mid-action | Set up SIGN-IN window-nearly-full | The chat, the box usable and no notice until a message is refused | 20 s |
| 24 | Input limits | Type `QA long` | The words are in the box | 2 s |
| 25 | Input limits | Press Return | The refusal and its notice; the box is greyed out, so nothing more can be typed or sent | 60 s |
| 26 | Input limits | Resize the window to 390 by 844 | The reason, "Resets " a day and hour (the hour alone within half a day), "Notify me when it resets" and "Upgrade to Max, $100/mo" can all be read and pressed | 5 s |
| 27 | Input limits | Resize the window to 1280 by 800 | The notice as before | 3 s |
| 28 | Empty | Run `pnpm dev:accounts reset window-nearly-full` | Terminal says the account was reset | 30 s |
| 29 | Empty | Set up SIGN-IN premium | The account button shows your name | 15 s |
| 30 | Empty | Look at the chat | No limit notice and no limit card | 5 s |
| 31 | Error | Type `QA limit` | The words are in the box | 2 s |
| 32 | Error | Press Return | A row that says to wait or try again, not a plan sales card | 100 s |
| 33 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 2 s |
| 34 | Offline | Look at the chat | What was shown stays; no new limit notice | 3 s |
| 35 | Refresh | Set up BROWSER-ONLINE | The list in Chrome's Network tab says "No throttling" | 2 s |
| 36 | Refresh | Reload | The chat with no notice: the next message brings it back if the limit still holds | 15 s |

### Pass

Each card said what ran out, when it returns and a way on that works, and no refused message was lost or charged.

### Fail

Take a screenshot of the card, and write the step number, the account, the words and the reset time.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Run `pnpm dev:accounts reset window-nearly-full` and delete the chats.

## Flow CHAT-LIMITS-04: A full chat, a failed image save and ads

Covers: `panel:web/notice-card`, `menu:web/sponsored-card`, `panel:web/ads-controls`

First run: to confirm

### Preconditions and visual anchors

- Start: a chat signed in as `free`, gate on Normal.
- State: a full chat, a failed image save and ad serving cannot be made with the test stack alone: write BLOCKED for steps you cannot reach. With ads off and no ad history, `http://localhost:3000/settings/ads` answers that the page was not found: then steps 11 to 15 and the edge steps on that page are BLOCKED.
- Anchors: the area above the message box; the ad under an answer.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at a chat that is nearly full | "This chat is almost full." with "Not now" at its left and, at its right, "New chat" and "New chat with summary"; where a larger plan exists also "Upgrade to continue here" | 10 s |
| 2 | Look at a full chat | "This chat is full." with "New chat with summary", "New chat", "Upgrade to continue here" where a larger plan exists, and no x. A chat with Local or own-key answers reads "Full. This chat can't be summarized." with no summary button | 10 s |
| 3 | Click "New chat with summary" | A new chat that starts from a summary; a failure says "Couldn't summarize this chat." with "Try again" | 60 s |
| 4 | Look at a picture whose chat card did not save | "Image saved, chat card not saved" (or "Image request was not sent", "Image failure state not saved") with "Retry saving chat card" ("Retry save and create image", "Retry saving failure state", "Saving…") and "Not now" | 10 s |
| 5 | Look under an answer where ads are served | A card "Sponsored" with "Ad options" | 10 s |
| 6 | Click "Ad options" | "Hide ad", "Report ad", "Why this ad", "Ask about this ad", "Ads controls" | 3 s |
| 7 | Click "Why this ad" | "Matched topic: " a topic and "Ads never change your answers.", with "Close" | 3 s |
| 8 | Click "Hide ad" from "Ad options" | "Ad hidden." with "Undo" | 3 s |
| 9 | Click "Undo" | The ad is back | 3 s |
| 10 | Click "Report ad" from "Ad options" | "Why are you reporting this ad?" with "It's misleading", "It's offensive", "It's not relevant to me", "It's about a sensitive topic", "I see it too often", "Something else" and "Cancel"; a reason answers "Thanks, we'll review this ad.". Click nothing but Cancel next | 3 s |
| 11 | Open `http://localhost:3000/settings/ads` | "Ads controls": "Ads shown in the last 30 days" or "No ads shown in the last 30 days.", "Hidden ads" with "Unhide" ("Unhide " a title), "Topics" with "Hide" or "Show" (read aloud "Hide ads about " or "Show ads about " a topic), "Delete ads data" | 15 s |
| 12 | Click "Hide" beside a topic | The topic says "Hidden" and the button "Show" | 5 s |
| 13 | Click "Show" beside it | As before | 5 s |
| 14 | Click "Delete ads data" | A dialog "Delete your ads data?" with "Your ad history, hidden ads and hidden topics are deleted for good. This can't be undone.", "Delete ads data" and "Cancel" | 3 s |
| 15 | Click "Cancel" | Nothing was deleted | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 17 | Loading | Open `http://localhost:3000/settings/ads` | A wait, then the sections; no empty "Topics" first | 30 s |
| 18 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 19 | Repeated press | Rapid-click "Hide" beside a topic | The buttons grey while it saves; it ends hidden or shown, and a reload agrees | 10 s |
| 20 | Session ends while idle | Set up SESSION-REVOKED | The page has gone to a sign-in page by itself | 75 s |
| 21 | Session ends while idle | Look | No ads controls or topic of the account | 15 s |
| 22 | Session ends mid-action | Set up SIGN-IN free | The account button shows your name | 15 s |
| 23 | Session ends mid-action | Open `http://localhost:3000/settings/ads` | The controls as the server holds them | 15 s |
| 24 | Input limits | Resize the window to 390 by 844 | The sections stack with no sideways scroll | 3 s |
| 25 | Empty | Look at "Ads shown in the last 30 days" as a new account | "No ads shown in the last 30 days." | 5 s |
| 26 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 27 | Error | Click "Hide" beside a topic | "Couldn't save that change."; the topic is unchanged | 20 s |
| 28 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 29 | Offline | Click "Hide" beside a topic | "Couldn't save that change."; the topic is unchanged | 15 s |
| 30 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Refresh | Reload | Your topic choices as you left them | 15 s |

### Pass

Each notice offered a way on, a retry never charged twice, and every ad was marked "Sponsored" and could be hidden.

### Fail

Take a screenshot, and write the step number, the account and what you saw word for word.

### Reset

1. Set up GATE-NORMAL. Turn topics back to shown, delete the chats and run `pnpm dev:accounts reset free`.
