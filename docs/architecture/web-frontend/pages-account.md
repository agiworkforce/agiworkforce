# Account pages: the way in and the way out

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page describes the screens a person meets before they are in the product, and the ones that stop them
or send them back: sign-in, sign-up, recovery, the age and terms gates, the first-run steps, device
approval, pairing, invitations, linked services, and the short end pages. It is also the index of the four
other account files, listed below.

It does not own who may do what and how a session is checked
([auth-and-authorization.md](../auth-and-authorization.md)), the steps to test a screen
([docs/qa/account](../../qa/account/sign-in.md)), or the navigation between areas
([information-architecture.md](information-architecture.md)).

## The account files

| File                                                   | Holds                                                                                     |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| This file                                              | Everything before and around a session                                                    |
| [pages-account-settings.md](pages-account-settings.md) | The Settings window with every section, plans, checkout, credits, invoices, end states    |
| [pages-account-work.md](pages-account-work.md)         | Projects, scheduled tasks, agents, tasks, plugins, models, the developer console          |
| [pages-account-code.md](pages-account-code.md)         | Code in the cloud: start page, list, session, changes, files, sharing; developer previews |
| [pages-account-consoles.md](pages-account-consoles.md) | The workspace console, the staff console, the support desk                                |

## How to read it

Each part says how it is known: **Seen** in the running app, **Read** in the code, or **Unverified** with
what would settle it. "Seen" means the example build of 2026-12-27 at 1440, 1024, 768 and 390 pixels wide, with one
example account: plan Premium, platform administrator, no workspace. Three things limit what that account can
show:

- **It is always signed in.** The example replaces the identity provider with a stand-in, so `/login` and
  `/signup` send the visitor straight to the chat. The steps of sign-in are therefore Read. The card they stand
  in is Seen on `/recover`, `/login/not-me` and `/auth/desktop`, which use the same parts.
- **Requests that need the provider's token are refused** ("Your session has expired"). Lists that depend on
  one stay in their error state, which was a way to see those.
- **Payments and models do not answer.**

## Two families of page

Nearly every page in this file is built from one of two frames. A new page belongs to one of them.

| Frame                                        | Used by                                                                                                       | What it draws                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AuthLayout` (`apps/web/features/auth`)      | Sign-in, sign-up, their completion pages, recovery, appeal, passkey checks, the hand-over to the desktop app  | The site's squared paper, the floating bar with only the mark and the light or dark button (`EntryBar`), and one card in the middle, at most 27rem (432 px) wide. No footer: the links Help, Privacy, Terms and Contact stand at the foot of the card (`AuthLegalFooter`)                                          |
| `EntryPage` (`apps/web/features/site/entry`) | Device approval, pairing, invitations, GitHub and Slack links, session expired, access denied, payment failed | The same paper and bar, and the site's short legal line at the foot. Inside it stands an `EntryCard` (27rem) or a `LinkedCard` (30rem), whose top edge holds two marks and the line between them: dashed while a decision is open, whole when joined, broken when it was refused or expired (`Ends`, `data-state`) |

Colours come from the site's tokens (`apps/web/features/site/styles/tokens.css`). The auth card points the
app's colour names at them inside `[data-auth-column]` (`auth.css`), so the same form parts look right in both
themes. Seen: card 432 px wide with 36 px of padding from 480 px of window width, 20 px below that; heading
28 px, weight 600; buttons and fields 48 px high; a step moves up 8 px and fades in over 420 ms. An entry card is
drawn with the site's own sizes: heading 33.6 px at 600, buttons 44 px high, and on `/auth/device` a code field of 65 px. Seen.

Two kinds of page use neither. `/welcome` is made of the app's own parts, and an unknown or unavailable
`/open/...` link stands in the frame of the app.

## Sign in and sign up

Routes `/login` and `/signup`, one screen (`AuthEntryScreen`). The two addresses differ only in their tab
title. A person who is already signed in is sent on to `/login/complete`. Read.

The flow is one client component, `AuthFlow`, that shows one step at a time. Every step has the same frame,
`AuthStepFrame`: a heading that is the page's `h1`, one line of explanation, the form, and the legal links.

| Step                                         | What it shows                                                                                                                                                                   | Checks and messages                                                                                                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Log in or sign up"                          | One button for each provider the deployment configured, a passkey button when both the deployment and the browser allow it, a divider, then "Log In" and "Sign Up" side by side | The last way used in this browser carries a small "Last used" badge (`lastUsedMethod.ts`). While one way is starting, all buttons are off                                                                 |
| Email address                                | One field and "Continue", "Back" below                                                                                                                                          | The browser checks the shape. "Checking your account and running a security check" stands below. After `AUTH_ACCOUNT_CHECK_TIMEOUT_MS` without an answer: "The security check did not finish. Try again." |
| "Enter your password"                        | The address with "Edit", the password with show and hide, "Forgot password?", "Can't reach this email?" (to `/recover`), and other ways to sign in                              | A wrong password stands under the field                                                                                                                                                                   |
| "Check your inbox"                           | A six-digit code that sends itself when it is complete, "Resend code" with a countdown (`AUTH_RESEND_COOLDOWN_SECONDS`), other ways                                             | Letters are dropped, and digits of other scripts are turned into 0 to 9. A code that could not be sent does not start the countdown                                                                       |
| "Verify this device"                         | The same code step with another sentence, on a device the provider does not know                                                                                                | As above                                                                                                                                                                                                  |
| "Confirm it is you"                          | The second factor: authenticator, text message, email or backup code, with a link for each other factor and "Lost the device with your codes?"                                  | Email is offered as a second factor beside a stronger one only when the deployment allows it (`AGI_AUTH_MFA_EMAIL_FALLBACK`)                                                                              |
| "Create a password" and "Set a new password" | One field with show and hide                                                                                                                                                    | At least `AUTH_PASSWORD_MIN_LENGTH` characters; easy and leaked passwords are refused by the provider                                                                                                     |
| A notice                                     | A title, a reason and one button; for a suspended account also "Appeal this suspension", for a locked one "Contact support"                                                     | Which errors get a whole screen instead of a line is `AUTH_NOTICE_KINDS` in `@agiworkforce/client-runtime`. A rate limit counts down in the button                                                        |

What decides the next step is the account, not the button that was pressed. An address without an account
starts a sign-up by itself, and an address that belongs to an organization goes to that organization's sign-in.
So a person who chose "Log In" by mistake is never stopped (`startWithEmail` in `IdentityAuthAdapter.tsx`).
"By continuing, you agree to our Terms and Privacy Policy" stands under the first two steps.

Words are translated (`useAuthCopy`), errors come from one table (`error-taxonomy.copy.ts`), and the state line
is always in the page so that a screen reader reads each change (`AuthPhaseStatus`).

Inside AGI Desktop the same screen has no bar and no links to public pages, and offers "Continue in your
browser" first (`DesktopBrowserSignIn`). Read; a provider sign-in and a real code are **Unverified** here. They need
the test identity of [docs/qa/account/sign-in.md](../../qa/account/sign-in.md).

### After the credentials

`/login/complete` and `/signup/complete` decide what still stands between the person and the product. The order is
fixed, and only one screen shows at a time.

```mermaid
flowchart TD
  A["Credentials accepted"] --> B{"Session known to the server?"}
  B -->|"no"| B1["Clears the stale session once, then says so"]
  B -->|"yes"| C{"Account may be used?"}
  C -->|"no"| C1["Reason, appeal or support, sign out"]
  C -->|"yes"| D{"Email address confirmed?"}
  D -->|"no"| D1["Code by email. Confirming ends every other session"]
  D -->|"yes"| E{"Age confirmed?"}
  E -->|"refused"| E1["This account can't be used: export, delete, support"]
  E -->|"not asked"| E2["Confirm your age"]
  E -->|"yes"| F{"Terms accepted?"}
  F -->|"no"| F1["Finish signing in: one box, then Continue"]
  F -->|"yes"| G["Where the person wanted to go"]
  F1 --> H["A new account with no other goal: /welcome"]
```

- **Age.** The field takes up to three digits and has no name, so no form can send it by accident. The server
  keeps the decision and not the number (`AgeConfirmationStep`). A refusal has no second try on the screen.
- **Terms.** The box is empty at the start, and "Continue" is off until it is ticked. A person who never answered
  about product mail gets a second, optional box; a browser that sends Global Privacy Control finds it held off.
- **A failure is never silent.** If the agreement cannot be stored, the page says so and offers "Try again"; if
  the policies changed since the page loaded, it asks to reload.
- "Sign out" stands under each of these questions and asks first (`TermsReviewSignOut`).

The gates are repeated by the product: the layouts of `/chat`, `/quick-ask`, `/code`, `/workspace` and `/admin` and the page of
`/welcome` call `requireCurrentTermsAcceptance` and `requireAdultEligibility` (`/tasks` only the second), and send the person back here with the way they
came. An account that is refused while a page is open is replaced at once by the notice, whichever page it was
(`AccountStandingGate`). Read.

### Passkey checks

| Route           | When                                                                         | What a person can do                                                                                                                                                                                                                                                                               | Known                                                                                             |
| --------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `/login/verify` | The account has Advanced Account Security and this session was not confirmed | Continue with a passkey or security key. "Use a recovery key" opens a field; a key starts a waiting period (`ACCOUNT_SECURITY_POLICY`), and only this session can finish the recovery, so signing out asks first. With `handoff` in the address it confirms a sign-in that the desktop app started | Read. A session that passes is sent on, which is what the example did (Seen)                      |
| `/login/not-me` | From the email that says Advanced Account Security was turned on             | Turn it off without a passkey. The question names what is lost: recovery keys and the passkeys saved then                                                                                                                                                                                          | Seen without a token: "This link is incomplete. Open it again from the email." The action is Read |

## Recovery and appeal

**`/recover`** ("Recover your account", Seen at 1440). Three choices in one box: password, email address, or
two-factor device with backup codes; the chosen row has a pale blue ground. Then the address of the account, a
reply address and a free text with examples as placeholder. The label of the second field changes from "Reply
to (optional)" to "An email address we can reach you at" when the address itself was lost. The button is
always active and answers with the first problem: an empty field, a malformed address, too many requests, or
"not sent". The answer after sending never says whether the account exists. `?lost=email` and `?lost=factor`
choose the row (`AccountRecoveryForm`).

**`/appeal`** ("Appeal a suspension"). The form for a person who cannot sign in: address and reason. Someone
who can still sign in gets the same form inside the suspension notice, there with the answers of the
support team as a thread (`SuspensionAppeal`). The page Seen, sending and the notice Read.

## First steps

**`/welcome`** (Seen, step 1). One card of the app, 448 px wide, "Step 1 of 2".

1. "What should we call you?": a name and, if wanted, the kind of work. "Continue" needs a name.
2. "What do you want to do first?": a list of uses, each with ready prompts. A prompt finishes the steps and
   opens the chat with it in the box. The choice is not saved, and the page says so. Read.

"Skip for now" stands on both steps, "Back" on the second. A failed save keeps the answers and shows the reason
in red above the form. A finished account that opens the address goes to the chat. Below, "How this works"
unfolds three sentences. The example account had never finished these steps, so opening the page did not
change it.

The first-run card of Code is described in [pages-account-code.md](pages-account-code.md#first-run).

## Approving another app

**`/auth/device`** ("Connect a device", Seen without a code). The page an app opens when a person signs in to
the CLI, VS Code or the desktop app.

- It names the signed-in account and has "Use a different account".
- The code is one wide field; letters are made capital and the dash is added. With a complete code the page asks the
  server at once and shows the name of the app and what it may do. "Approve device" and "Decline" stay off until that
  answer is there, so nobody approves an app the page has not named.
- Signed out, a panel offers "Sign in" and "Create account" and keeps the code.
- Outcomes: approved (with "Manage", to the account settings), declined, or an error. A person who has to accept
  new terms first gets the link.
- With `surface=desktop` it fills an app window without bar and footer.

`/device-auth` is an old address and redirects here. `/connect/[deviceType]` explains the same step for one app
and leads here; for a type it does not know it says "Unrecognised device." and leads home (both Seen).

**AGI Desktop** signs in through two pages: `/auth/desktop` in the browser (asks the server for a grant and opens the
app; without a challenge it says "Start from the desktop app", Seen), and `/auth/desktop/complete` inside the
app, which refuses to finish anywhere else. Read.

**`/auth/chrome-extension`** says whether the browser is signed in and sends the person back to the side panel. Seen,
signed in.

**`/pair` and `/pair/[code]`** show the same card. Remote control is not released, so both say "Pairing is coming soon."
and link to the downloads (Seen). The released text explains where the code is shown and that the phone finishes
it; it is switched by `remoteControlReleased()`. Read.

## Joining and linking

| Route               | What it is for                                                           | States                                                                                                                                                                                                                                                                                                  | Known                                           |
| ------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `/invite`           | Accept or decline an invitation to a workspace                           | The token arrives after `#`, is kept in this tab and taken out of the address. Missing token: "missing or incomplete". Signed out: sign in "with the exact email address that received this invitation". Signed in: "Accept invitation" and "Decline", which asks first. Accepted: "Open team settings" | Seen without a token; the rest Read             |
| `/slack/link`       | Let AGI answer a Slack account                                           | Names the Slack person and workspace, lets a member of several workspaces choose one, and says when the plan does not include it. "Continue with Slack" opens Slack's own sign-in, so only the account that asked can connect. Nine outcomes, each with its own sentence (`RESULT_MESSAGE`)             | Seen without a token; the rest Read             |
| `/github/connect`   | A check before GitHub's install page, for a connection started in an app | Names the AGI account and warns: continue only if you started this yourself. A used or old link says it has expired                                                                                                                                                                                     | Seen expired; the rest Read                     |
| `/github/installed` | Where GitHub returns when the connection was started on a phone          | Tells the person to finish on the phone and removes the code from the address                                                                                                                                                                                                                           | Seen                                            |
| `/r/welcome`        | Where an invite link of the referral program (`/r/[code]`) lands         | A ticket with the length of the trial and the bonus credits, and a list of the terms. Without the referral cookie it says that the invite did not reach this browser. Every number comes from `REFERRAL_PROGRAM`                                                                                        | Seen without a cookie; the invited view is Read |

## Pages that stop or send back

| Route                 | Says                                                                                                                                                                                       | Way on                                               | Known                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- | ----------------------------------------------------------- |
| `/session-expired`    | "Your session expired." With a return address it first tries to renew the session by itself, at most `SESSION_RECOVERY_BUDGET` times, behind a ring. If unsent words were kept, it says so | "Sign in again", then back to where the person was   | Seen without a return address; the renewal is Read          |
| `/403`                | "You don't have access to this.", in the frame of a small browser window, with three possible reasons                                                                                      | "Back to your workspace", or "Sign in" for a visitor | Seen                                                        |
| `/auth/error`         | "Sign-in didn't complete." with a code. The page explains only codes it knows (`AUTH_ERROR_COPY`), never text from the address                                                             | "Try sign-in again", an email address                | Seen                                                        |
| `/auth/sso-callback`  | A ring while a provider sign-in finishes; "Sign-in was cancelled" when the person closed the provider's window                                                                             | "Try again"                                          | The cancelled state Seen                                    |
| `/open/[target]/[id]` | A link from a notification. It opens the thing itself; if it was deleted, has ended or belongs to someone else, it says which of these it is, inside the app's frame                       | The list the thing belongs to                        | Read. An unknown target is the site's not-found page (Seen) |
| `/payment-failure`    | Two cases side by side: a failed renewal and a failed new plan, each with what it means for the account                                                                                    | Billing, or the plans                                | Seen                                                        |
| `/trial/cancel`       | From the reminder email. Names the plan and the last day and cancels with one button. An old link says why it no longer works                                                              | Billing                                              | Seen without a token; cancelling is Read                    |

`/auth/reset-password`, `/auth/update-password` and `/device-auth` exist only for old links and redirect.

## Narrow windows

The card takes the width of the window less 16 px on each side, and its padding shrinks. "Log In" and "Sign Up"
stand side by side while each has 8.5rem, then under each other. Two-column statements (`/403`,
`/payment-failure`, `/r/welcome`) become one column. The consent notice lies over the foot of the page, and the page ends
above it (`--agi-consent-inset`).

## Keyboard and screen readers

- Every step moves the focus: to its field, or to its heading when it has none (`focusHeading`).
- Fields keep a visible label. In the auth card it floats up out of the way of the text (`auth-field-label`).
- Errors are `role="alert"`, progress is `role="status"`. A field that was refused is marked `aria-invalid`.
- The pictures in a `LinkedCard` are hidden from screen readers; the heading says what they show.

## Known limits

- **Six tab titles name the site and not the page.** `/auth/desktop`, `/auth/desktop/complete`, `/auth/device`,
  `/auth/chrome-extension`, `/auth/error` and `/auth/sso-callback` have no title of their own and show the title of the landing page. Seen.
- **Two sentences on `/github/installed` lost their article**: "Finish in Mobile" and "with the Mobile installed". Seen.
- **`/open/<unknown target>/<id>` logs React error 419 in the browser** while it shows the not-found page. Seen in the production build. Like every not-found page behind
  sign-in it answers with status 200, because the page has started before the answer is known.
- **"Open team settings" and "Go to Team settings"** name an entry that Settings calls Workspace. Seen.
- **The refusal in the desktop hand-over cannot be seen in a browser** with the example build: the stand-in
  identity lacks the ticket sign-in, so `/auth/desktop/complete` shows the error page. Unverified; a run in AGI
  Desktop would settle it.

## Related documents

- [auth-and-authorization.md](../auth-and-authorization.md): the checks behind these screens.
- [docs/qa/account](../../qa/account/sign-up-and-first-run.md): each screen and control, step by step.
- [public-site-design.md](../../standards/public-site-design.md): the paper, the bar and the card.
- [remote-control.md](../remote-control.md): what pairing will do.
