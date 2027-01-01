# Account pages: settings, plans and payment

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page describes the Settings window with every section in it, and the screens a person sees when choosing,
buying, changing or ending a plan. It says how they look, what each control does, what a person without the right plan
or role sees, and what asks before it acts.

It does not own which entries exist and how an address reaches one ([information-architecture.md](information-architecture.md#settings)),
what a plan contains or costs ([billing-and-pricing.md](../billing-and-pricing.md)), how credits are counted
([credits.md](../credits.md)), or the test steps ([docs/qa/settings](../../qa/settings/settings-window-and-search.md),
[docs/qa/billing](../../qa/billing/plans-and-upgrade.md)). How each statement is known, and what the example account
could not show, is explained in [pages-account.md](pages-account.md#how-to-read-it).

## The window

Settings is a window over the page that is open. It is one component, `SettingsModal` in `packages/ui/ui`, that the
website fills through `WebSettingsModal` (`apps/web/features/settings`). `openSettings(section)` from
`useSettingsModal` opens it from anywhere in the app.

| Window width                  | Shape                                                                                                                                                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1067 px and more              | A box of 1024 by at most 800 px. At the left a list of 220 px with a search field; at the right the section, at most 736 px wide, that scrolls by itself                                                                              |
| 768 to 1066 px                | The same box, 96% of the window wide                                                                                                                                                                                                  |
| Below 768 px, or a low window | The whole screen. The title and the cross stand in the first row, the search field under them, then the entries as one line that scrolls sideways, with Help on a second line. The open section starts at 193 px of 844 (Seen at 390) |

The switch between the shapes is the `roomy` and `cramped` variants in `packages/ui/design-tokens/src/tailwind.css`.

- **It closes** with the cross, Escape or the browser's own close of a dialog. A press outside does nothing, so a
  half-filled form is not lost by a slip. Unsaved changes ask first, both on closing and on moving to another entry
  (`UnsavedChanges`, `confirmNavigation`).
- **Search** looks through the names of the entries, their keywords and the name of every single setting. The names stand once, in `SETTINGS_ROWS`
  (`apps/web/features/settings/lib/settings-rows.ts`): the pages draw their rows with them and the search is built from them, so what stands on a page
  is found, in the chosen language and in English. `settings-rows-are-searchable.test.ts` fails for a row that is not in the list. Seen for every name in English and for many in Spanish. A result that names a
  setting opens its section and scrolls to it. The focus moves onto it only when the setting is one control, such as a switch; for a row of buttons, such as
  the theme, it stays on the result. Seen.
- **Several sections share an entry.** Account holds Security, General holds Appearance and Keyboard, Billing holds
  Referrals, and so on (`StackedSettingsPane`). Each keeps its own heading, and an address that names one scrolls there
  and keeps it in place while the sections above it load (Seen for Security and Keyboard). Memory is the exception: `/settings/memory` opens Personalization at its top. Referrals and Reflect do something when they open, so they wait
  behind a button.
- **While its code loads** nothing shows for a moment (`LOADING_WINDOW_DELAY_MS`), then an empty window with a ring takes its place.
- On a phone the keyboard does not open by itself. Under a finger every button, switch, list and field of the window answers in an area at least 44 px high
  ([Touch](responsive-and-accessibility.md#touch), Read).

An account whose age is not confirmed, or was refused, has no product but keeps its data: Account, Security, Privacy and
Billing open as plain pages with tabs in place of the window (`openAccountPages`, `EmbeddedAccountPage`,
`ACCOUNT_DATA_SECTIONS`). The phone app opens the first two the same way. Read.

### How a change is saved

Three patterns, and the row tells which one it is:

| Pattern             | Where                                                                                                | Feedback                                                                                                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saves on change     | Switches, lists and segmented buttons in General, Appearance, Personalization, Capabilities, Privacy | One status line at the top of the section: "Saving...", "Saved" or the reason it failed, with "Try saving again" (`SaveStatusLine`). A section never says "Synced" when its values could not be read |
| Saves with a button | Profile, security settings, password, time and focus, workspace details                              | The button is off until something changed, and reads "Saving..." while it works                                                                                                                      |
| Asks, then acts     | Everything that ends access, deletes or costs money                                                  | A dialog that names the consequence (table below). Changes to sign-in also ask to confirm the identity (`StepUpDialog`)                                                                              |

When an answer is lost on the way, the section does not guess. It says that the outcome could not be confirmed, reads
the state again, and offers a deliberate way on, such as "I checked my account email" (`EmailAddressChange`). Read.

## Account and Security

Seen, except where noted. Files: `AccountSection`, `SecuritySection` and the panels in `components/Settings`.

**Account**, from top to bottom:

- **Email** with "Change": new address, code, then the question "Use this email address?". The old address may be
  removed.
- **API keys** opens a page inside the section with a way back. Without a plan that includes the public API it shows
  what the plan needs and "Upgrade" in place of "New Key" (`managed_api`). A new key asks for a name, scopes,
  project and end date, and is shown once.
- **User ID**, and Organization ID in a workspace, to copy for support.
- **Linked devices**: every app that signed in with a code. Rename, unlink one, or unlink all others.
- **Active sessions**: a table with device, place, first and last use. On a narrow window the columns fold under the
  device. Each row ends a session; the current one is marked.
- **Recent activity**.
- **Delete account**, last on the page, after **Security** (its own part below).

**Security**, below it:

- **Sign-in methods**: address, password, passkeys, and each provider with "Connect" or "Disconnect".
- **Passkeys**: add, rename, remove.
- **Advanced Account Security**: a warning first, then a set-up of three steps (keys, recovery keys, a code).
  Afterwards the section shows the keys, the recovery keys that are left and how to turn it off.
- **Authenticator app**: a picture to scan, the key as text, a six-digit check, then backup codes shown once with
  copy, download and print. In the example the section says that authenticator apps are temporarily unavailable; the
  set-up is Read.
- **Sign out after inactivity**, "Never" at the start.
- **Change password**: current, new, again. Without a password it reads "Set a password" and asks for the identity
  first. The rule is the one of sign-up, at least `AUTH_PASSWORD_MIN_LENGTH` characters and none that is easy to guess or leaked, and the form says it in
  the same words (`AUTH_PASSWORD_RULE_COPY`, Read). Changing it signs out the other devices.
- **Sign out of all devices**, **Security activity** with a filter and pages, and the switch **Approve sign-in from a device
  code**, which stops new apps and keeps the ones that are signed in.

### Deleting the account

The most careful form in the product. Read; the row is Seen.

1. The row explains what happens to the plan: a web plan stops renewing, a plan from an app store keeps charging until it
   is cancelled there and links to that store, and a payment still being collected blocks the deletion.
2. The dialog says what is deleted, what the law may keep, how long the person can cancel, and that the only owner of a
   workspace must hand it over first. "Schedule deletion" needs the typed word DELETE and a confirmed identity.
3. After it, only "Continue" is left, which signs out. Signing in again shows the deadline and "Cancel
   deletion". If the state could not be read, the actions wait behind "Check current status".

## General

Three sections in one entry. Seen.

- **Profile**: photo (types and size are named under the button), full name, "Save profile". A sentence leads to
  Personalization for everything about the answers.
- **Preferences**: which entries the list at the left shows, one small button for each; display language; default model for
  text, images and video; whether the model stands under an answer; reasoning effort; follow-up suggestions; the read-aloud
  voice and speed; the pace of a voice conversation; a link to the shortcuts; and "Open source licenses", which opens the notices in a new tab. If the browser has no voices, the row says so.
  In AGI Desktop a row for messages written while a coding agent works joins (Read).
- **Composer**: send with Enter, and whether a message written during an answer waits or steers.
- **Custom commands**: a person's own slash commands, in a list with "New command".
- **Appearance**: theme as three pictures; one of four accent colours; contrast; motion; font and size of the chat; line
  wrapping and colours of code. A choice applies at once.
- **Keyboard**: every shortcut in four groups, App, Composer, Code and Everywhere. The ones under App have a switch. Keys drawn as a button can be changed: press it, then the new keys. Keys the
  browser or the page needs are only shown. "Restore defaults" is on once something changed.

"Display language" translates menus, prices and the names of the settings, and says that explanations stay in English and that chats are not
touched (Read).

## Personalization and memory

Seen. Style (response style, length, technical level, formatting, language), four characteristics on top of
it, instructions for AGI with a counter, and "About you" with name, work and background.

**Memory** follows in the same entry. The first switch, "Persistent memory", governs the rest: while it is off, every
switch that saves something is off too and says "Turn on persistent memory to change this". Searching past chats is a choice
of its own. Below stand the import from another
assistant (a prompt to copy, a field for the reply, a list to tick, then the result), where a memory applies, a summary,
words that are never remembered, sources that are kept out of answers, the list of facts with a field to add one, and the
memories that replaced others. A workspace that forbids memory says who can allow it. Read.

## Capabilities and voice

Seen. Code execution in the cloud; how tools are loaded (Auto, On demand, Always available); the default for tool approvals
as three choices with what each one lets through; the approval history; and **Lockdown mode**, which refuses connector and
web tools at once. Where the account offers them, "Artifacts and visualizations" holds two more switches (Read). In AGI Desktop two more rows join: Remote Control and Chrome (Read). Voice holds the voice, the spoken
language, dictation, the microphone and its language.

The three approval choices are the same that the message box shows, and one choice is valid for the whole account.

## Notifications

Seen. One row for each kind of event (`Reply ready`, `Scheduled task finished`, `Security alerts`, `Usage`, `Agent run
updates`) with a list of channels, not a grid. Security alerts are always shown in the app. If the browser refuses
notifications, the section says so at its top and links to the help page; the switch for this browser is off.

## Privacy and safety

Seen. Three explanations unfold in place (how data is protected, where it is processed, how it is used). Then switches:
error reports, only models that do not train on chats, two separate ones for improving our models with chats and with
voice, product analytics, product mail, and only providers based in the US, which needs a higher plan and says which.

Below are the ways to a person's own data: shared links, archived chats, recently deleted, archive all, delete all, new
chats as temporary, privacy requests, uploaded files, and **Export data**. An export is prepared on the server: the page
says it can be left, shows the link when it is ready, and its end time.

Three entries open a page inside the window with "Privacy" as the way back:

| Page             | Holds                                                                   | Actions                                                                   |
| ---------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Shared links     | Links to chats, and below them published artifacts with their versions  | Open, copy, revoke; open, copy, unpublish, put an older version live      |
| Archived chats   | Chats out of the list                                                   | Restore, delete, delete all archived. Deleting waits while an answer runs |
| Recently deleted | Chats that can still be put back, for the number of days the page names | Restore                                                                   |

An empty list and a list that could not be read never look alike: the second says so and offers "Retry". Read; the
empty states are Seen.

**Safety** is one switch, "Reduce sensitive content", with a sentence on what it does not do.

## Wellbeing

Seen. **Time and focus**: a reminder after a chosen time, and quiet hours with days, start and end, saved with a button.
**Reflect** builds a summary of the person's own use only when it is opened. It needs memory; without it, it says so and leads
to Personalization (Seen).

## Workspace

The entry for a person in a team, or one who wants a team. The address is `team`. In the example its data could
not be read, which showed the error state with "Try again"; the rest is Read (`TeamSection`).

| Who                            | Sees                                                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| No workspace, plan without one | "Workspace administration requires a Team or Enterprise plan" and "Choose Team seats", which leads to the team plans |
| No workspace, plan with one    | A form: name and slug                                                                                                |
| A member                       | The workspace, its members, and "Leave workspace"                                                                    |
| An owner or admin              | Also details, seats, invitations, roles, and a link to the [workspace console](pages-account-consoles.md)            |
| The owner                      | Also hand over ownership, and delete the workspace, which leads to a page of its own                                 |

Changing the workspace reloads the app. If something would be lost, the question lists it.

An invitation needs a free seat. It is sent by email if that works, and the private link is shown once in any case. Members show as
rows: name, seat type, role and a remove button. An admin can give a premium seat; only the owner can take one back or
buy more, and the row says why.

## Plugins, Slack app, Help

- **Plugins** is one list of connectors, skills and plugins. It is described with the other work pages in
  [pages-account-work.md](pages-account-work.md#plugins-connectors-and-skills).
- **Slack app**: answers that wait for approval, the person's linked Slack accounts, and the Slack workspaces they added. Not set
  up: "AGI in Slack is not set up on this service yet." (Seen). A plan without it names the plans that have it.
- **Help**: conversations with support, "Report an accessibility barrier", "Report a bug", and links to documentation, the help center, contact, release notes, status and policies. Seen.

## Billing

The section for the plan a person pays for. The example account's plan was given to it, not bought, so it shows only: "This plan
was set up for your account by AGI Workforce. Contact support to change it.", status, who bills it, price, "Invoices for this
plan are not available here", the history of credits (empty) and Referrals (Seen). The rest is Read (`BillingSection`, `BillingPlanNotices`).

What the section offers depends on who takes the money:

| The plan is paid through | Buttons                                                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Nothing (Free)           | "Upgrade plan", "Compare plans", credits if they are sold on Free                                                            |
| Our website (Stripe)     | "Adjust plan", "Manage billing", "Switch to a smaller plan", "Cancel plan", cards, invoices, credits, auto-reload            |
| An app store             | "Manage in the App Store" or "Manage on Google Play". No card, no invoice, and a sentence that the store issues the receipts |
| An organization          | "This plan is managed by your organization." If the person also pays for a plan of their own, a second panel shows that one  |
| A gift from us           | "Contact support"                                                                                                            |

"Manage billing", "Cancel plan" and "Manage cards" open the payment provider's own pages and come back here. The website
never shows a field for a card number.

Notices stand under the plan when something needs attention: a disputed payment (the account is on Free limits and credits
are held; this notice takes the place of all others), a failed renewal (pay the open invoice, or change the card), a trial
and its first charge, a plan that will end, or a scheduled change. Each says what stays: chats, projects and files.

**A smaller plan** starts at the end of the paid period. The dialog compares price, usage and limits, lists what the smaller
plan does not include, and charges nothing today (`DowngradeReviewDialog`).

**Credits.** Packs with their price, or any whole amount between the limits; the page shows what it gives. Buying continues on the
payment page. **Auto-reload** buys a pack when the balance falls below a number: it needs a saved card and an explicit "Agree and
turn on" that repeats the terms, and it turns itself off after a failure. A switch decides whether credits are spent after a
usage limit.

**Referrals** holds the invite link, progress, friends and the terms. Opening it creates the link (Seen).

**`/billing/invoices`** is a page of its own for invoices and credit purchases, with "Back to billing". Seen with no invoice.

## Usage

Seen. Bars for each limit of the plan: the current session, the week, proprietary models, the billing period; with what is left and when it
resets. A sentence above them says how the person stands (`On track`, `Getting close`, `Limit reached`). Then the balances of
bonus and bought credits with their end dates, resets given by us, a monthly limit for credits, the usage of the last weeks by
day, week or month with a CSV, and "Report a billing problem", which attaches the record of the period.

A plan from an organization shows no bars and leads to the workspace. A period that ended without a renewal says so in place of
the bars. Free shows its own limit and "Upgrade" (Read).

## Choosing and buying a plan

```mermaid
flowchart LR
  P["/pricing"] -->|"Get a plan"| O
  U["/upgrade: your plan and the next one"] --> O["/upgrade/plan: the order"]
  X["Upgrade inside the app"] --> D["A window with the plans"]
  D -->|"already on a paid plan"| C
  D -->|"no paid plan yet"| S
  O -->|"no paid plan yet"| S["Payment page of the provider"]
  O -->|"already on a paid plan"| C["Charged to the saved card"]
  O -->|"upgrades not open to this account"| W["Waitlist, or an access code"]
  S --> B["/billing: welcome"]
  C --> E["You're on the new plan"]
```

**`/upgrade`** shows "Your plan" with its price, usage and next date, then the next plan up with only what it adds, and the higher
ones as links. A person on the highest plan, on an unpaid plan or on a plan somebody else pays for sees one sentence and the
right door. Seen for the last case.

**`/upgrade/[plan]`** is the order, one column of at most 32rem.

- Max and Ultra stand side by side as two buttons, so capacity can be changed without going back. Seen.
- **Order details** come from the server: each line, credit for unused time, tax, what is due today and the renewal.
  While it is calculated the box says so; a price that cannot be verified is not shown and cannot be bought.
- **Payment method** with "Change", and a promotion code.
- **The agreement** is a box that names the amount and that it repeats. It is empty at the start, belongs to exactly the terms on
  the screen, and empties itself when any of them changes (`shownTermsOf`). The button is off without it.
- A price that changed in between charges nothing, says so and shows the new one.
- A plan the account already has, an account that could not be read, and an expired session each have their own sentence; the
  last two say that nothing was charged. The first was Seen.
- **A plan that an organization, an app store or we look after** cannot be ordered here: in place of the order the page says which plan the person has, who
  manages it and where to change it (`PlanOwnerNotice`, the same as on `/upgrade`), also while a payment is late or the plan is paused (`billedTierOf`). No capacity, usage or price shows before the account is known. Seen with made-up account answers.
- An address with an old plan name leads to its new one, a plan that is no longer sold leads to `/upgrade`, and a team plan
  leads to the team part of `/pricing`. All three Seen.

Inside the chat, "Upgrade" opens a window with the plans (`UpgradePlanDialog`) and, for a person who already pays, a second
one with the exact charge (`UpgradeConfirmDialog`), which also handles a change of seats. For a plan that somebody else looks after it opens
Billing, which names who does (`useUpgradePlanFlow`). A place that has no such window
leads to `/pricing` (`openUpgrade` in `apps/web/shared/lib/app-commands.ts`). Read.

**Not open yet.** While paid upgrades are opened in stages, a person without access joins the waitlist or enters a code
(`UpgradeWaitlistDialog`). `/pricing` says it above the plans. Read.

### After a purchase

`/billing?success=true&session_id=...` checks the purchase on the server and shows a welcome; any other visit goes to Settings,
Billing. The page waits for the plan to become active behind a ring, for a limited time (`POLL_TIMEOUT_MS`), then plays once: the mark, the words
"Welcome to" and the plan, tiles with what is new, and the receipt with price, card and date. A reload shows only the end of
it, and so does reduced motion. If the plan does not become active in time, the page says "Payment received", warns to check
before buying again, and offers to check with the payment provider (`UpgradeWelcome`). Read; a real purchase would settle it.

The other ends of a payment, `/payment-failure` and `/trial/cancel`, are in
[pages-account.md](pages-account.md#pages-that-stop-or-send-back).

## What asks before it acts

All use the same dialog (`useConfirmAction` or `ConfirmDialog`), whose text names what is lost. The words are in the files named.

| Action                                                  | What the question says                                                                          | File                                              |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Sign out of all devices                                 | Every session ends, this one too, and unsaved artifact work is lost                             | `SecuritySection`                                 |
| End a session, unlink a device                          | That device is signed out and has to sign in or be linked again                                 | `AccountSection`, `LinkedDevicesPanel`            |
| Remove a passkey or a sign-in method                    | It no longer opens the account; it can be added again                                           | `PasskeysPanel`, `SignInMethodsPanel`             |
| Turn two-factor on or off, new backup codes             | What sign-in will need, that codes are shown once, that sessions may end                        | `TwoFactorEnrollment`                             |
| Turn off Advanced Account Security                      | Which weaker ways work again; recovery keys are removed                                         | `AdvancedAccountSecurityPanel`                    |
| Delete an API key                                       | Applications that use it stop; it cannot be restored                                            | `ApiKeys`                                         |
| Delete the account                                      | See above; a typed word and a confirmed identity                                                | `AccountSection`                                  |
| Forget everything                                       | Every fact would have to be added again; chats stay                                             | `MemorySection`                                   |
| Archive all, delete all chats                           | How many, and how long they can be restored; pages published from them are gone for good        | `BulkConversationControls`                        |
| Revoke a shared link, unpublish                         | Everybody with the link loses access at once; a site's stored data is deleted. Cannot be undone | `SharedLinksSection`, `PublishedArtifactsSection` |
| Remove the monthly limit, use a reset                   | What no longer stops, or that one reset is spent                                                | `UsageSection`                                    |
| Turn on auto-reload                                     | The full terms, as an agreement                                                                 | `AutoReloadPanel`                                 |
| Disconnect or remove Slack                              | Who stops getting answers and which records go                                                  | `SlackSection`                                    |
| Leave, hand over, remove a person, revoke an invitation | Who loses what, and that billing does not move with ownership                                   | `TeamSection`                                     |

## Ads controls

`/settings/ads` is the only settings page that is not in the window. It opens from the menu of a sponsored card and answers "not
found" to a person who has neither ads nor old ads data (Seen: not found). It holds history, hidden ads and topics, and a deletion
that asks first (`AdsControls`). Read.

## Known limits

- **The same fact is named twice in Account.** "Change password" is a row of Sign-in methods and a form further down; "Active
  sessions" is a table and, under Security, a link back to it. Seen.
- **Title case remains** in the API key dialog ("Generate New API Key", "Key Name"), against
  [product-copy.md](../../standards/product-copy.md). Seen and Read.
- **Sentences, buttons and choices inside Settings are English** whatever the display language. The names of the entries and of the settings are
  translated, and the row for the language says that explanations stay in English. General, Usage, Memory, Workspace and more do not mark their English for a
  screen reader (`WEB-SETTINGS-ENGLISH-TEXT-LANG-01`). Read.
- **The search can name a setting that this account does not have**, such as "Organization ID" without an organization, "Auto-reload" without credits or "Invite teammate" for a member who may not
  invite. The page opens at its top and the setting is not there (`WEB-SETTINGS-SEARCH-CONDITIONAL-ROWS-01`). A switch that the server offers nobody is not found at all (`capability-switches.ts`). Seen.
- **`/settings/connections` has words for a visitor that no visitor can reach.** The page draws a signed-out explanation, but the
  proxy and the layout of `/settings` send a person without a session away before it. Read, and Seen as a redirect without a cookie.

## Related documents

- [billing-and-pricing.md](../billing-and-pricing.md) and [commercial.md](../../product/commercial.md): plans, prices, payment.
- [memory-and-context.md](../memory-and-context.md): what memory stores and who reads it.
- [docs/qa/settings](../../qa/settings/account-and-deletion.md), [docs/qa/billing](../../qa/billing/billing-invoices-and-top-ups.md): each control, step by step.
- [ui-colour-and-interaction.md](../../standards/ui-colour-and-interaction.md): the rules the rows and buttons follow.
