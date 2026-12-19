# acct-billing log (VS Code readiness)

Status: In progress (temporary operational work; only `acct-billing` edits this file)
Owner: acct-billing
Started: 2026-12-13

Area: install, first run, onboarding, sign-in and sign-out, session restore and expiry, account
switching, account display, plans, usage limits, entitlements, Stripe test checkout. Evidence
(screenshots, run logs) is outside the repository under the team's evidence folder,
`vscode-team/<profile>/`, and run logs under `vscode-team/logs/acct-billing-*.log`; paths below are
relative to the QA home.

Harness deviations that apply to every run: `shell.openExternal` is captured and the URL is opened
in an isolated headless Chromium; seeded accounts sign in to the web with the repo's ticket helper;
input reaches VS Code through Playwright DOM events. Local stack: `next dev` on localhost:3000,
Clerk test instance, Stripe test mode.

## A1: first run from a clean profile

Each run: a new isolated profile with only `agiWorkforce.apiEndpoint` seeded, VS Code 1.150, the
dev bundle, the `shopcart` fixture, trust through the Workspace Trust editor, then
**AGI Code: Open Chat**.

| Run (profile)        | CLI                                                                                                                                  | Account                         | Result                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| acct-billing-fresh-1 | none (cliPath set to a bare name found nowhere, PATH without any `agi`; the same `not-found` branch a new user without the CLI hits) | `free` (still Free at the time) | Intro "Connect the developer runtime" with **Install AGI CLI**; composer disabled, placeholder "Set up the developer runtime to start chatting". Sign-in took the editor-only device flow and ended with the warning "Signed in to AGI Cloud, but the AGI CLI could not be reached, so the agent cannot run yet." The CLI is not installed, not unreachable, and the notice offers no install action (finding VSCODE-SIGNIN-NO-CLI-WORDING-01). |
| acct-billing-fresh-2 | published 0.0.1 from PATH (`~/.agi/bin/agi`, isolated `AGIWORKFORCE_HOME`)                                                           | `stripe-premium`                | Sign-in through the CLI, "Signed in.". First prompt on the default **Auto** answered correctly in 38 s (routed to a non-Claude model). The journey works on the published CLI.                                                                                                                                                                                                                                                                  |
| acct-billing-fresh-3 | tree 0.0.11                                                                                                                          | signed out                      | First send on Auto: chip "Your key · Anthropic" with no key, then "Sign in to AGI to run this model on your plan." Ran before the 56e853ee14 port. Re-run on the current bundle (acct-billing-reg-1, 11:43, sign-in pending, no local runtime): "Sign in to AGI to run this model on your plan. Sign in to AGI ▸ Details". Auto needs an account by design; with no Ollama or LM Studio running, no on-device model is offered.                 |
| acct-billing-fresh-4 | tree 0.0.11                                                                                                                          | `free`                          | Auto answered on Cloud. Not a defect: between the account listing and the run another session upgraded `free` to Premium through Stripe test mode (`/api/me` reported tier `pro`, source `stripe`). Free policy checks move to a fresh registration.                                                                                                                                                                                            |

### Which CLI each step depends on (VSIX b1, lead's request)

| Step                    | VSIX b1 + published CLI 0.0.1 (acct-billing-vsix-pub, 12:12)                              | VSIX b1 + tree CLI 0.0.11 (acct-billing-vsix-tree, 12:20)                                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install from VSIX       | Works (extension 0.0.2 installed by `code --install-extension`).                          | Works.                                                                                                                                                     |
| Intro and trust         | Works; the E43 three-way panel ("Sign in to AGI · Use your own key · Use a local model"). | Works.                                                                                                                                                     |
| Sign-in through the CLI | Works: "Device connected", then "Signed in." within 8 s.                                  | "Device connected", but the progress was still pending 8 s later; "Signed in." was not observed in the run's window. Needs a rerun with a longer wait.     |
| First managed prompt    | The smallest Claude model answered correctly in 87 s.                                     | Ran on Auto (routed to a non-Claude model) because the model picker opened while the sign-in was pending; correct answer. Needs a rerun on a Claude model. |
| Issuer binding          | Not present in 0.0.1: grants carry no issuer.                                             | Grant stamped `http://localhost:3000`.                                                                                                                     |

Conclusion: the core journey works on the published CLI 0.0.1. Today's CLI fixes are not needed for
the first run, but the issuer binding, the wording fixes and the legacy rule ship only with a new CLI
release.

The 2026-12-11 Auto dead-end ("Auto routing cannot choose among installed local models yet") was not
reproduced: no run had a local runtime serving. The text has two sources in
`apps/cli/src/app_server/developer_host.rs` (around 2179, a CLI whose configured default provider is
local; around 6627, a thread start naming a local provider with Auto).

**Install AGI CLI**: clicked once, against the local stack only, after checking that the local
release feed `/api/releases/cli/latest` answers 404. In that case the installer stops at "No signed
AGI CLI release is published yet, so there is nothing to install." and downloads nothing. Not
driven: the real install. Against production it would fetch the version from the configured
service's release feed, then run `curl -fsSL https://agiworkforce.com/install.sh | bash -s --
--version <v>` in a terminal, writing `~/.agi/bin`. The installer host is fixed to production
(row INSTALLER-IGNORES-SERVICE-ORIGIN, integrations-sec). Needs the owner's OK because it downloads
and runs an executable into the real home. A VSIX install pass waits for the lead's VSIX.

## b4 closing replay: editor A (stripe-premium), agent B (basic), VSIX b4 plus tree CLI 09:52:39 (17:07-17:17 UTC)

Each run used a fresh profile. The editor-only sign-in as A ran with no CLI; then B's stamped grant
was placed in the CLI home.

| Run                           | Result                                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mismatch (all three runs)     | One notice, shown once even after more account reads: "The editor is signed in as A, but chats run as B." with **Use B everywhere** and **Sign chats in as A**. The header shows B's initial and "Basic". Account & Usage: "AGI Cloud connected · B · Basic · Signed in through the AGI CLI on this machine". Nothing of A is shown. |
| Unlink A's devices on the web | Account & Usage offers "Sign in to AGI Cloud". Session Status reads "Account: Not signed in". Header: "Sign in again · Cloud session expired". No editor surface shows B without the notice, and none runs as B silently; the sign-in prompt is shown (VSCODE-CLI-TOKEN-REPLACES-SESSION-01 holds after the mismatch change).        |
| **Use B everywhere**          | "The editor and chats now use B." Header "TB Basic". Account & Usage shows B as the editor account ("Basic plan").                                                                                                                                                                                                                   |
| **Sign chats in as A**        | CLI device login approved as A, then "Signed in.". Header "TS Premium". Account & Usage shows A ("Premium plan · Web billing"). The notice is gone.                                                                                                                                                                                  |

Evidence: `vscode-team/acct-billing-b4-{unlink,useB,signA}/b4-*.png`;
logs `vscode-team/logs/acct-billing-b4-{unlink,useB,signA}.log`. Afterwards `pnpm dev:accounts reset`
was run for stripe-premium and basic. Not run: inline completion (not cheap; Basic refuses Cloud
completions anyway).

## b3 packaged pass (VSIX b3, tree CLI built 09:52:39 local, fresh profile, 15:56-16:06 UTC)

- Install, intro and sign-in: "Device connected", "Signed in.", CLI grant stamped
  `http://localhost:3000`. Sign Out removes the grant; Sign In stamps it again.
- Account & Usage: "Personal account · <plan> plan · Web billing". "Organization-managed" appears
  nowhere. stripe-premium is a personal plan on web billing; the manual-grant case is covered by the
  unit test.
- Unlocked model: Select Model listed the Max-only Claude model as usable ("Frontier Coding ·
  Slower"); the turn answered on it; `managed_usage_requests.model` is its id (16:02:18).
- The account was already on Max when this phase started: Stripe test mode shows an upgrade at
  15:56:53 UTC that none of my runs made (my run was queued for the GUI lock until 15:58). So the
  two-tab upgrade step found no order panel and stopped. Someone else may be touching stripe-premium;
  raised with the lead.
- `pnpm dev:accounts reset stripe-premium` at 16:06: Stripe and the database are both back on
  Premium.

## b2 acceptance pass (VSIX b2, tree CLI built 09:16 local = 15:16 UTC, stripe-premium)

| Step (UTC)                                   | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install VSIX b2 into a fresh profile (15:20) | Installed. Intro with the three-way panel.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Sign-in (15:21:28)                           | "Device connected", toast "Signed in.", CLI grant stamped `http://localhost:3000`. Header "TS Premium".                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Sign Out of AGI Cloud** (15:21:31)         | "Signed out of AGI Cloud."; the CLI grant is removed; the header shows "Sign in".                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Sign In** again (15:21:45)                 | "Device connected", a new grant stamped `http://localhost:3000`. The screenshot taken in the same second still showed the signed-out sidebar with the toast "Signed in."; the next launch ran managed turns. Not confirmed as a defect, because the header refresh was probably still running; needs one sample a few seconds later.                                                                                                                                                                                                         |
| Select Model on Premium (15:22)              | "the Max-only Claude model · Upgrade your plan" (correct: Max-only). The turn ran on the routed default (`managed_usage_requests.model` = the routed model).                                                                                                                                                                                                                                                                                                                                                                                 |
| Two-tab duplicate checkout (15:23)           | Both tabs said "You're on Max". Stripe test mode: one subscription (Max), but **two** `subscription_update` invoices, of 0.08 and 0.00 in the account currency. No double charge of the plan price, but the second request was not deduplicated: it produced a zero-amount invoice. A web billing finding (`apps/web/app/api/upgrade`), not fixed here.                                                                                                                                                                                      |
| Focus sample (15:23:40)                      | The header already read "TS Max" just before the emitted focus event, about 31 s after the upgrade, so another trigger redrew it first. The focus path stays unproven; the header did follow within 31 s with no reload and no Account & Usage.                                                                                                                                                                                                                                                                                              |
| Select Model on Max (15:23:55)               | Still "the Max-only Claude model · Upgrade your plan". The turn went to the routed default. **Defect (VSCODE-UNLOCKED-MODEL-STALE-01, Medium):** Select Model reads the CLI's model listing, and the CLI keeps the plan's model list and tier for up to 5 minutes (`tier_cache.rs`). Fix: `refreshAgentPlan(adapter)` in `accountAccess.ts` (`account/status` with `refresh: true`, which expires the CLI's tier cache and drops the plan-model list). Tested; the call from the tier-change handler was sent to agent-exec. Replay pending. |
| Cleanup (15:2x)                              | `pnpm dev:accounts reset stripe-premium`: back to Premium.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Replays after b2 (dev bundle 09:33 local, tree CLI built 15:16 UTC)

- Header after Sign Out then Sign In (15:31-15:32): samples at 0 s, 3 s, 6 s and 10 s after "Signed
  in." read "Sign in", then "TS Premium" three times. The header follows within 3 s; the b2
  screenshot was simply too early. Not a defect. The CLI grant was stamped `http://localhost:3000`
  after each sign-in, and removed by Sign Out.
- VSCODE-UNLOCKED-MODEL-STALE-01 after `refreshAgentPlan` (15:33-15:34):
  - The CLI's disk caches followed the upgrade at 15:33:46: `tier.toml` has `tier = "max"`, and
    `plan-models.toml` lists the Max-only Claude model.
  - **AGI Code: Select Model** at 15:34:23 still showed it as "Upgrade your plan"
    (`plan_excludes_model` from the running app-server), and the turn went to the routed default.
  - Remaining cause: in-memory plan or route state in the long-running app-server (`AccountRoute` /
    `models/provider_dispatch.rs`, integrations-sec's area), not reached by the cache refresh.
    Handed to integrations-sec with the evidence.
  - integrations-sec found it: `DeveloperHost.host_models` in `app_server/developer_host.rs` is a
    per-connection listing cache, cleared only by login and logout. agent-exec now clears it on
    `account/status` with `refresh: true` (CLI rebuilt 09:46 local = 15:46 UTC).
  - **Replay, seen working (15:47-15:49, dev bundle and CLI 15:46 UTC, stripe-premium):**
    - On Premium, Select Model shows the Max-only Claude model as "Upgrade your plan".
    - Upgrade to Max in the browser.
    - Within the focus window, Select Model shows it usable ("Frontier Coding · Slower"). Picking it
      gives "this chat now uses <model>. New chats still start with Auto."
    - One short turn answered on it, and `managed_usage_requests.model` is that model's id (row at
      15:49:38).
    - stripe-premium reset to Premium afterwards.
- Two-tab duplicate again: one subscription, two `subscription_update` invoices (tiny and zero), the
  same as WEB-UPGRADE-DUPLICATE-INVOICE-01.
- stripe-premium reset to Premium afterwards.

## A2: VSCODE-CLI-TOKEN-REPLACES-SESSION-01 (High), seen working at runtime

Setup (dev bundle and tree CLI, 14:39):

- The editor holds its own session as account A (`stripe-premium`, editor-only sign-in while the CLI
  was missing, profile acct-billing-a2).
- The CLI home holds a fresh grant for account B (`basic`, stamped `http://localhost:3000`, signed in
  through VS Code in a scratch profile and copied in).

| Step                                                                                                                                               | Session Status                                                  | Account & Usage                         | Sidebar                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------- |
| Before                                                                                                                                             | "Account agi-dev-stripe-premium…" (A), "AGI CLI Version 0.0.11" | A's identity, "Premium plan", A's usage | "TS Premium" (A)                                                                   |
| A's devices unlinked on the web as A (Settings → Account → Linked devices, 25 device sessions: every VS Code and CLI session of A on this machine) | "Account: Not signed in"                                        | Signed-out rows; no identity, no usage  | Still "TS Premium" 2 s later (not re-read yet)                                     |
| Developer: Reload Window                                                                                                                           | "Account: Not signed in"                                        | Signed-out rows                         | "Sign in again · Cloud session expired · Local and provider BYOK remain available" |

At no point does any surface show B. The editor does not adopt the CLI's account when its own
session is revoked, which is the row's failure. The editor's own session is never released by the
borrowed-session path either.

Not covered: a renewal that fails without a revoke (a server outage during refresh). That is tested
in `api.test.ts`, not driven.

VSCODE-EDITOR-CLI-ACCOUNT-MISMATCH-01 (Medium). The lead decided: the panel shows the account that
runs and bills the turn (the CLI's), with one notice and two actions, and turns are not blocked.

- Implemented in `accountAccess.ts`: `resolveAccountPresence` returns `source: 'cli'` and
  `mismatch: { editor, cli }` when the editor's own session and the CLI's differ by email.
- It shows once per window: "The editor is signed in as A, but chats run as B." with **Use B
  everywhere** and **Sign chats in as A**.
  - **Use B everywhere** (`useCliAccountEverywhere`) revokes the editor session on the server, drops
    it with no sign-out marker, and adopts the CLI's.
  - **Sign chats in as A** (`signChatsInAsEditorAccount`) runs the CLI login while the editor keeps
    its session.
  - `onDidSettleAccountChoice` fires after either.
- Tests (`accountSignIn.test.ts`): a mismatch is shown once and returns the CLI account; the same
  account (case-insensitive) gives no mismatch; one test per action.
- Header and Account & Usage wiring: agent-exec (sent).
- Level: tested. GUI replay planned on b2.

The original observation, before the decision: before
the revoke, the editor shows A while the agent's CLI holds B, so turns run, and are billed, as B
(Basic, which refuses Cloud in the editor) under an A header. Nothing tells the person. Proposal:
when both are signed in and their account ids differ (`/api/me` id for the editor token vs the CLI's
account), show "The editor is signed in as A, but the agent runs as B" with actions to sign the agent
in as A or use B in the editor. That needs a product decision on which one wins.

## A3: new registration from the VS Code sign-in (blocked locally: CAPTCHA and the user cap)

- What works (acct-billing-reg-1, 12:05-12:06, dev bundle):
  - **AGI Code: Sign In to AGI Cloud** opens the device page with the code pre-filled.
  - Signed out, the page says "Sign in before approving this device request. Sign in · Create
    account", with the button "Sign in required".
  - **Create account** leads to `/signup?redirectTo=/auth/device?user_code=…`, so the device request
    survives the sign-up and returns to the device page. The first click on "Create account" landed
    back on the device page; the second reached `/signup`. Possibly a hydration race, not confirmed.
  - The sidebar shows "Waiting for approval · code … · Copy code · Open sign-in page · Cancel" all
    along.
- Blocked:
  - `/signup` shows a Cloudflare Turnstile "Verify you are human" check after the email. Automation
    does not pass it, by rule (evidence `vscode-team/acct-billing-reg-1/a3-web-05-email.png`).
  - Creating the account through the repo's Clerk test tooling, the way the e2e suite does, fails
    with "HTTP 403 user_quota_exceeded: You have reached your limit of 100 users". **No new user can
    register on the local Clerk development instance, by hand either.** Owner action, raised by the
    lead.
- Not verified: onboarding after sign-up, the new account in the extension and on the web, and Free
  to paid. Recorded gap until a Free account exists.

## A4: upgrade from VS Code through Stripe test mode (lane-credits, Premium on a Stripe test subscription)

Free to paid is a recorded gap: no Free account is available locally (A3 blockers; `free` belongs to
another session's checkout spec).

| Step                                       | Result                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AGI Code: Upgrade Your Plan**            | Opens `/pricing` (captured, opened in the isolated browser).                                                                                                                                                                                                                                                                                                                                        |
| Get Max, then the order panel              | `/upgrade/max`: prorated credit for unused Premium time, the total due, and the saved test card 4242 (amounts in the private evidence file `vscode-team/acct-billing-private/stripe-test-details.md`). **Subscribe to Max** stays disabled until the unlabelled consent checkbox is ticked (WEB-UPGRADE-CONSENT-CHECKBOX-UNLABELLED-01). On the busy dev server the panel took about 60 s to price. |
| Subscribe (13:28)                          | "You're on Max. Your new capacity is active." `/api/me` read max/active 7 s later; the webhook was fast.                                                                                                                                                                                                                                                                                            |
| Extension before the fix                   | The sidebar header stayed "TL Premium" for 3+ minutes, and still after **Account & Usage**, which itself read "Max plan". Never ahead of the backend, but it never followed until a reload (VSCODE-PLAN-CHANGE-NOT-FOLLOWED-01).                                                                                                                                                                    |
| Upgrade Max to Ultra after the fix (13:42) | Backend max_15x 6 s after Subscribe. Emitting `focus` on the BrowserWindow did not reach VS Code (VS Code listens to Electron `app` `browser-window-focus`), so the focus path was not exercised in this run. After **Account & Usage** the header switched to "TL Ultra" at once, through `onDidChangeAccountTier`.                                                                                |
| Fresh launch after the upgrade             | Header "TL Max", then "TL Ultra": correct from the start.                                                                                                                                                                                                                                                                                                                                           |

## A5: failed, abandoned, duplicate checkout; cancel and resume (stripe-premium, Stripe test mode)

Each phase starts in VS Code (**Upgrade Your Plan**, or Account & Usage → **Manage billing &
subscription**). The person leaves for the browser and comes back: the harness emits Electron's
`browser-window-blur` and `browser-window-focus` on the `app` object (OS focus untouched). After the
30 s focus throttle it reads the backend `/api/me`, the sidebar header, Account & Usage and Stripe
test-mode events.

| Phase (UTC)     | Browser                                                                                                                  | Backend               | Extension                                                      | Stripe test events                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Decline (14:00) | Order panel → **Change** → test portal → Wallet → Add payment method with 4000 0000 0000 0002: "Your card was declined." | pro/active, unchanged | Header "TS Premium", Account & Usage "Premium plan", unchanged | 14:00:14 `billing_portal.session.created`, 14:00:20 `setup_intent.setup_failed` (ids in the private evidence file); no invoice; one subscription |
| Abandon (14:06) | Order panel opened (prorated total shown), page closed without paying                                                    | pro/active, unchanged | Unchanged; no pending state in the header                      | none; no invoice                                                                                                                                 |

| Server down (14:18) | The local `next dev` server stopped at about 14:16 (connection refused, no process). The lead restarted it later. | - | While the server was down the extension showed "· Signed in · Cloud usage unavailable" and Account & Usage "Plan owner unavailable", not a false BYOK line (the `usageMeter` change seen working). | - |
| Duplicate (14:35) | Order panel, consent, **Subscribe to Max** clicked twice at once (the second click waited on the disabled button). "You're on Max. Your new capacity is active." | Stayed pro/active. The only Stripe listener now forwards to another session's server on :3200, so this database never received the webhook (`last_stripe_event_at` stayed 08:57 UTC). | Header and Account & Usage stayed Premium, consistent with the backend. Never ahead of it. | One subscription (Max), one paid `subscription_update` invoice: no double charge. Events 14:35:32-14:35:34: payment_intent.created, charge.succeeded, payment_intent.succeeded, invoiceitem.created, invoice.created, invoice.finalized, invoice.paid, invoice.payment_succeeded, customer.subscription.updated (ids in the private file). |
| Cancel, resume (first attempt) | Blocked by webhook routing (lead's rule: stop when a portal change does not reach this database). | - | - | - |
| Duplicate, second run (14:43, after the lead routed a test-mode listener to :3000) | Same double click; "You're on Max". | `subscriptions` row max/active, `last_stripe_event_at` 14:43:02, about 1 s after the charge. | Not observable: my A2 unlink had revoked this profile's sessions too, so the editor showed "Sign in again · Cloud session expired". Harness ordering, not a product defect. | One subscription (Max), one paid `subscription_update` invoice: no double charge. |

| Duplicate, third run (14:47, signed in again, Premium again after a reset) | Double click; "You're on Max". | max/active (webhook within seconds). | **Header "TS Max" at the first read after returning, without opening Account & Usage.** No sample was taken just before the focus event (the run waited 31 s first), so a redraw from another trigger in that window is not excluded: the focus path is likely, not proven. Account & Usage then read "Max plan". | One subscription, one paid `subscription_update` invoice (events 14:47:13 onward; ids private). |
| Cancel (14:50) | Account & Usage → **Manage billing & subscription** → `/settings/billing` → **Cancel plan** → test portal → confirm: "Plan canceled · Max · Access ends on January 13, 2027". | max/active, `cancel_at_period_end=true` | Account & Usage: "Max plan · ends Jan 13, 2027 · Access remains active through Jan 13, 2027, then the plan ends". Header "TS Max" (correct: access continues). | 14:50:07 `billing_portal.session.created`, 14:50:16 `customer.subscription.updated` |

| Resume (14:58) | Account & Usage → **Manage billing & subscription** → `/settings/billing` → **Resume Max** (resumed in the app, no portal step). | max/active, `cancel_at_period_end=false` | Account & Usage back to "Max plan · Web billing" with no end date. Header "TS Max". | 14:58:46 `customer.subscription.updated` |

Cleanup: `pnpm dev:accounts reset stripe-premium` (15:0x) put the account back on its seeded Premium
plan in Stripe test mode and in the database.

Not covered: the "newly unlocked model" turn. The script's picker probe found no row matching
"Opus" (the catalog's Max-only Claude model sits under a section the probe did not open), so the
test turn ran on Auto. `managed_usage_requests` shows the served model as the routed default, not a
Max-only model.

After the first duplicate phase stripe-premium was Max in Stripe but Premium in the database.
`pnpm dev:accounts reset stripe-premium` (14:4x) put both back on Premium.

The focus path is still not proven at runtime. The duplicate phase was the one immediate tier change
left, and the backend never changed. The model-unlock check also did not run: the picker had no
"Opus" row to compare, and the turn went to Auto.

Not covered by the decline phase: a charge that fails at upgrade time. The saved card is used, and
0002 never attaches. That needs card 4000 0000 0000 0341, which attaches and then fails to charge;
proposed follow-up.

## Findings

### VSCODE-SIGNIN-CODE-TOAST-STALE-01 (A7), Low: fixed, seen working

- Steps: **AGI Code: Sign In to AGI Cloud**, approve on the device page, return to VS Code.
- Expected: once sign-in ends, nothing about the code is left on screen.
- Actual (seen by the lead, and in profile acct-billing-a7 at 09:53): a separate notification "Your
  sign-in code is NZEG-MMBC" with **Copy code** and **Open browser** stays in the notification
  center. Its toast also stays on screen while the window is unfocused, which is the real user's
  state while the browser is in front. VS Code purges a toast only while its window has focus
  (workbench `purgeNotification`).
- Root cause: `deviceCodeActions.ts` raised the code with `showInformationMessage`, which an
  extension cannot dismiss. Both sign-in paths (`accountAccess.ts` through the CLI and
  `deviceAuth.ts` editor-only) called it next to their progress notification.
- Fix: `presentDeviceCode` (`src/features/account-auth/deviceCodeActions.ts`) puts the code, a
  "Copy code" command link (internal command `agi-workforce.copySignInCode`, not contributed) and an
  "Open the sign-in page" link into the "Signing in…" progress message, the one notification that
  closes when sign-in ends. A settled sign-in turns the copy link into "That sign-in has ended".
  When the page did not open, the same progress names the link, offers **Copy link** and keeps
  waiting. The separate warnings with "Copy sign-in link" are gone.
- Replay (acct-billing-a7b, 10:16, dev bundle, CLI path, `stripe-premium`):
  - While pending, one toast: "Signing in…: Approve code MS88-TJMD in your browser. Copy code · Open
    the sign-in page". Both links render as links on VS Code 1.150.
  - Clicking "Open the sign-in page" reached the opener (captured by the harness).
  - After approval, toasts show only "Signed in."; 15 s later none. The notification center holds
    only "Signed in.", with no code anywhere.
  - Editor-only path (acct-billing-nocli-b, 10:20): progress "Approve code 4R4N-6DR5 in your
    browser. The approval page opens in the browser on this computer. Copy code · Open the sign-in
    page".
  - "Copy code" was not clicked while a sign-in was pending, because that would write the owner's
    clipboard; the copy path is unit-tested.
- Tests: `src/__tests__/deviceCodeActions.test.ts` (rewritten, 7 cases);
  `src/__tests__/accountSignIn.test.ts` (new). Against the old code the new cases fail.
- Evidence: `vscode-team/acct-billing-a7b/a7b-01-pending.png`, `a7b-02-signed-in.png`,
  `a7b-03-notification-center.png`; log `vscode-team/logs/acct-billing-a7-after.log`.
- Level: seen working (dev bundle).

### VSCODE-SIGNIN-NO-CLI-WORDING-01 (A1), Low: fixed, seen working

- Steps: no AGI CLI installed, **AGI Code: Sign In to AGI Cloud**, approve.
- Expected: says the CLI is not installed and offers the install.
- Actual (acct-billing-fresh-1, 09:43): "Signed in to AGI Cloud, but the AGI CLI could not be
  reached, so the agent cannot run yet." with no action.
- Root cause: `signInEditorOnly` in `src/features/surfaces/accountAccess.ts` treated every non-ok
  CLI status as unreachable.
- Fix: a CLI whose status carries `AGI_CLI_NOT_FOUND`, or whose configured path resolves nowhere
  (`resolveConfiguredCli`), gets "Signed in to AGI Cloud. Install the AGI CLI so the agent can read
  files and run commands in this workspace." with **Install AGI CLI** (`agi-workforce.installCli`).
  An installed CLI that did not answer keeps the unreachable text.
- Replay (acct-billing-nocli-b, 10:20): the new notice with **Install AGI CLI**. Clicking it gave
  the installer's local "No signed AGI CLI release is published yet…" (local feed 404).
- Tests: `accountSignIn.test.ts`, three editor-only cases.
- Evidence: `vscode-team/acct-billing-nocli-b/b-02-signed-in-no-cli.png`,
  `b-03-install-clicked.png`; log `vscode-team/logs/acct-billing-nocli-replay.log`.
- Level: seen working (dev bundle).

### VSCODE-FALLBACK-LOGIN-LINK-DESTINATION-01 (A8), Medium: fixed, tested

- Root cause: `signInToAgiCloud` (`src/features/account-auth/deviceAuth.ts`) returned false after
  telling the user to open the link when `openExternal` refused, so the code could never complete.
- Fix: a refused or unconfirmed open keeps polling. The progress names the link (open or copy) and
  the code.
- Tests: `deviceAuth.test.ts` "keeps polling when the browser did not open…";
  `accountSignIn.test.ts` covers the same for the CLI path.
- Level: tested. Not driven, because the harness cannot make `openExternal` refuse without a driver
  change.

### VSCODE-DEVICE-LOGIN-POLL-ERROR-01 (A8), Low: fixed, tested

- Root cause: one HTTP 5xx during polling became `rejected` and ended the sign-in. An unreadable
  approval body threw `AGI Cloud returned an invalid device credential.` out of the progress
  (`packages/client/client-runtime/src/deviceAuthorization.ts` around 139 and 153).
- Fix (extension wrapper only, the shared package is unchanged): `pollDeviceAuthorization` in
  `deviceAuth.ts` reports a 5xx as `service-fault`. The loop waits through up to
  `MAX_CONSECUTIVE_POLL_FAULTS - 1` (2) in a row and ends on the 3rd with the service-fault message.
  A thrown parse failure becomes a rejection with "AGI Cloud sent a sign-in answer the editor could
  not read. Start the sign-in again."
- Tests: `deviceAuth.test.ts`, three cases.
- Level: tested. Not driven: needs a failing device endpoint, and the shared server is not ours to
  break.

### VSCODE-CLI-SIGNIN-503-MESSAGE-01 (A8), Low: fixed, tested

- Root cause: after the CLI's sign-in completed, a failed adoption (any reason, including `/api/me`
  unreachable or 5xx) offered "Sign in to the editor", which meets the same outage.
- Fix: `api.ts` records whether the last refused adoption was a service fault
  (`sharedAdoptionFailedOnServiceFault`). `confirmAdoptedSession` in `accountAccess.ts` then says
  "The CLI signed in, but AGI Cloud did not answer when the editor checked the account. Try again in
  a moment." with **Try again**. Other refusals keep the editor sign-in offer.
- Tests: `accountSignIn.test.ts`, "confirming the CLI session after its sign-in" (503 then 200 →
  Try again → "Signed in."; a 200 without an id → the editor sign-in offer).
- Level: tested.

### VSCODE-STATUS-CLI-UNREACHABLE-01 (A8), Low: reproduced, fix requested from agent-exec

- Seen (acct-billing-nocli-b, 10:20): the editor was signed in on its own session as Premium with
  the CLI missing. **AGI Code: Session Status** listed "Account: Not signed in".
- Root cause: `src/features/sidebar-webview/ChatStateManager.ts` around 4412 reads only the CLI's
  account status. That file is agent-exec's; the exact change was sent (use `resolveAccountPresence`
  from `accountAccess.ts`).
- Fixed by agent-exec (about 04:28): Session Status uses `resolveAccountPresence` and shows the editor
  identity's email.
- Replay (acct-billing-nocli-b, 11:43, CLI missing, editor session as `stripe-premium`): "Account
  agi-dev-stripe-premium+clerk_test@example.com" with "AGI CLI: Not reachable from this window".
- Level: seen working (dev bundle).

### VSCODE-SIGNIN-SIDEBAR-NO-PROGRESS-01, Low: fixed with ui-shell and agent-exec, seen working (pending state)

- Before (ui-shell's replay and acct-billing-a7b): during sign-in, the sidebar still offered "Sign in
  to AGI" next to the progress notification.
- Fix, three owners:
  - acct-billing: `deviceCodeActions.ts` exports `onDidChangePendingSignIn`, `currentPendingSignIn`
    and `cancelPendingSignIn`; both sign-in loops honour a surface cancel.
  - agent-exec: ChatStateManager posts `signInPending` and handles `cancelSignIn`.
  - ui-shell: the panel shows "Waiting for approval · code … · Copy code · Open sign-in page ·
    Cancel".
- Replay (acct-billing-reg-1, 11:38): sidebar "Waiting for approval · code SP6U-E4NH Copy code Open
  sign-in page Cancel" while the progress showed the same code. Cancel from the sidebar is not driven
  yet.
- Tests: `deviceCodeActions.test.ts` (pending events, cancel once); `accountSignIn.test.ts` (a
  surface cancel ends the CLI login); agent-exec's `chatStateManager.test.ts`.
- Level: seen working (pending state); Cancel tested only.

### CLI-GRANT-NOT-BOUND-TO-ISSUER-01 (assigned by the lead), High (security): fixed, tested

- Reproduction (integrations-sec, 11:37:54): the profile's CLI wrapper ran `agi --plain` without
  `AGIWORKFORCE_API_BASE`, so the REPL sent the localhost-issued grant to the production base. It got
  401, `recover_rejected_session` returned `Unavailable` because the deployment had changed, and the
  person was told "your AGI session expired, sign in again with `agi login`". Two defects: the tokens
  travel to another origin, and the advice is wrong.
- Fix (`apps/cli/src/auth.rs`, `tier_cache.rs`, `app_server/account.rs`, `cloud/client.rs`; with
  integrations-sec's OK, `issuer: None` in three literals in `oauth.rs` and a `models/streaming.rs`
  test):
  - `AuthEntry::OAuth` records `issuer` (serialized only when set, so older CLIs ignore it).
  - `save_device_grant` stamps the deployment of the sign-in. Every renewal stamps the deployment it
    renewed against, which closes the legacy window and means a renewed grant never comes out without
    an issuer.
  - `jwt_from_auth_store_for(store, base)` is the single gate behind `ManagedRequestContext` and
    `load_jwt`. A grant whose issuer origin differs from the request base is never returned, so
    nothing is attached, decided before any request is built.
  - `managed_credential()` (the extension's `account/token` borrow), the renewal and recovery paths,
    and sign-out revocation apply the same check. A foreign grant is forgotten locally and never
    sent, not even to revoke it.
  - `CloudError::OtherDeployment` and `RejectedSessionRecovery::OtherDeployment` say "Signed in to
    {X}; this run uses {Y}. Sign in here with `agi login`, or set AGIWORKFORCE_API_BASE to {X}."
  - A grant with no recorded issuer still attaches until its next renewal stamps it.
- Tests (cargo, 17 targeted; 498 across auth, tier_cache, account, cloud, oauth, usage_summary,
  schedules and streaming): same origin attaches (trailing slash too); another origin, another port
  and 127.0.0.1-for-localhost are refused; a loopback base gets no production token (preview hosts
  neither); a legacy grant attaches; issuer round-trip and an old file parses; a renewal stamps a
  legacy grant; a renewal never drops the issuer; a sign-in stamps the deployment; the mismatch
  message text and `is_boundary`.
- Build: `cargo build -p agiworkforce-cli --bin agi` passes.
- `agi usage` named "no AGI credential" in this case; `usage_summary.rs` now gives the same mismatch
  sentence. `UsageMode::LocalOnly` holds a `Cow<'static, str>`.
- Runtime replay (12:28, tree CLI built 12:27):
  - Profile acct-billing-vsix-tree signed in through VS Code with the new CLI. Its `auth.json` grant
    now carries `"issuer": "http://localhost:3000"`.
  - The profile wrapper without `AGIWORKFORCE_API_BASE`: `agi usage` printed "Unavailable: Signed in
    to http://localhost:3000; this run uses https://agiworkforce.com. Sign in here with `agi login`,
    or set AGIWORKFORCE_API_BASE to http://localhost:3000." and `agi history` printed "Account history
    unavailable: Signed in to http://localhost:3000; this run uses https://agiworkforce.com. …". No
    token was attached, because the gate runs before the request.
  - With the local base, `agi usage` shows the Premium plan as before.
- Clippy (`cargo clippy -p agiworkforce-cli --lib -- -D warnings -D unsafe-code`) reported nothing.
- Security read by integrations-sec (12:4x): pass. The gate is consistent across every `load_jwt`
  caller, origin normalization is correct, and renewal keeps the stamp. integrations-sec also made
  `models/streaming.rs` take its default base from `tier_cache::default_api_base()`.
- Legacy grants (issuer not recorded), at the lead's direction: `issued_elsewhere` classifies them by
  the access token's own `iss` claim (decoded, never trusted). `*.accounts.dev` means development,
  so loopback only; `*.agiworkforce.com` means production only. When the claim says nothing, the
  grant goes to production only and is refused against loopback, with "This sign-in was made before
  AGI recorded which server issued it, so it is not sent to {base}. Sign in again with `agi login`."
  - The gateway's device tokens carry the constant `iss` "agiworkforce-api-gateway", so in practice
    every pre-change local grant needs one fresh sign-in.
  - Tests: a legacy production-iss grant is refused against loopback, by the token gate and before
    any renewal request; a legacy dev-iss grant works against loopback and is stamped on renewal; a
    legacy grant with an absent, gateway or unparsable `iss` works against production and is refused
    against loopback.
  - Full CLI lib suite: 5048 passed, 0 failed.
- Stamp source corrected (15:1x): a grant is stamped with the origin of the device-auth base it came
  from (`issuing_deployment(device_auth_base())`; renewals use the auth base they ran against), not
  the API base. With only `AGIWORKFORCE_API_BASE=http://localhost:3000` set and `AGI_AUTH_BASE` left
  on production, the earlier code would have stamped a production grant "localhost" and sent
  production tokens to the loopback server. Test:
  `a_grant_is_stamped_with_the_server_that_issued_it_not_the_api_base`. Full lib suite 5057 passed.
- Managed `ApiKey` entries (a legacy token adopted by `adopt_legacy_credential`), found by
  integrations-sec's re-review: judged like an issuer-None grant, so production only and withheld
  from loopback. Tests: `an_adopted_legacy_managed_key_is_withheld_from_a_loopback_server`,
  `provider_api_keys_are_untouched_by_the_issuer_gate`. integrations-sec's second read passed the
  OAuth path (issuing deployment, renewal, gate).
- Proposed follow-up row: the server puts its own origin (or a deployment id) in the device token
  claims, so legacy grants become classifiable without the conservative default.
- Level: seen working (tree CLI) for stamped grants; the legacy rule is tested.

### VSCODE-BORROWED-SESSION-OUTLIVES-CLI-01, Medium: fixed on my side, agent-exec's host change pending

- Seen (acct-billing-a7b, 13:01, dev bundle, CLI rebuilt with the issuer binding): the CLI refuses
  its pre-binding grant for localhost, so the agent is signed out. The editor still holds the session
  it borrowed from the CLI hours earlier. The header shows "TS Premium", Session Status shows the
  email, Account & Usage shows Premium, and a turn on the smallest Claude model fails with "Sign in to AGI to run this model
  on your plan. Sign in to AGI". The editor says signed in while the agent cannot run. The same
  happens whenever the CLI signs out on its own (`agi logout` in a terminal).
- Root cause: a borrowed session (`agiWorkforce.sharedAccountSession`) was trusted until its own
  expiry, independent of the CLI (`src/utils/api.ts`, `getAccountToken` / `getAccountAuthState`).
- Fix (mine): `holdsBorrowedSessionOnly` and `releaseBorrowedSession` in `api.ts`.
  `resolveAccountPresence` in `accountAccess.ts` checks the CLI when the editor's only session is
  borrowed. If the CLI reports signed out, it drops the borrowed session (no sign-out marker, so the
  next CLI sign-in is adopted) and shows once: "The agent's sign-in on this computer is no longer
  valid for this server, so chats cannot run on your plan. Sign in again to continue." with **Sign
  in**. The editor's own session and an unanswering CLI are left alone.
- agent-exec (about 07:12 local): `pushAccountStatus` calls `resolveAccountPresence` first and never
  fetches the identity for a dropped session. Tested in `chatStateManager.test.ts`.
- Second symptom (workspace-context, 13:02): **Sign In** with a stale borrowed session took the
  editor-only path. `canBeginExplicitCliSignIn` refuses while a borrowed session exists, so the editor
  got its own session and the CLI kept its refused grant; managed turns stayed refused. Fix:
  `signIn` drops a borrowed session the CLI no longer holds, then signs in through the CLI. Tested
  ("signs in through the CLI when the borrowed session is one the CLI no longer holds"). Recovery for
  a profile whose editor already has its own session: **Sign Out**, then **Sign In** (goes through
  the CLI).
- Tests: `accountSignIn.test.ts`, five cases.
- Replay (acct-billing-a7b, 13:17, dev bundle with both changes, CLI holding the refused legacy
  grant):
  - On opening, the sidebar shows "Sign in to AGI · Use your own key · Use a local model" instead of
    "TS Premium", and the warning "The agent's sign-in on this computer is no longer valid for this
    server, so chats cannot run on your plan. Sign in again to continue." appears.
  - Session Status reads "Account: Not signed in". Account & Usage offers sign-in instead of the
    Premium rows.
  - The rest of that script (picking a model while signed out) hung until the driver's watchdog
    closed VS Code. That's a harness step, not part of this finding.
- Level: seen working (dev bundle).

### VSCODE-PLAN-CHANGE-NOT-FOLLOWED-01 (A4), Medium: fixed with agent-exec; Account & Usage path seen working, focus path tested only

- Steps: signed in on Premium with the sidebar open; **Upgrade Your Plan**; buy Max in the browser;
  return to VS Code.
- Expected: the header and the model picker follow the new plan within seconds, with no reload.
- Actual (13:28-13:32): the header kept "Premium" for 3+ minutes, even after **Account & Usage**
  showed "Max plan".
- Root cause: the header is drawn by `pushAccountStatus` (an identity fetch), which runs only on
  sign-in or out, webview ready and runtime ready. The tier cache in
  `src/integrations/tierResolver.ts` (300 s TTL) was refreshed by Account & Usage, but nothing told
  the sidebar, and nothing re-read the plan when the person came back from the browser.
- Fix:
  - mine (`tierResolver.ts`): `onDidChangeAccountTier` fires only when the cached tier really
    changes (or is cleared). `watchAccountTierInvalidation` also re-reads the plan on window focus
    when the last read is more than 30 s old (`FOCUS_REVALIDATION_AFTER_MS`, no polling).
  - agent-exec: each `ChatStateManager` subscribes and calls `refreshAccountPresentation()`.
  - lead: the vscode mock gained `window.onDidChangeWindowState`.
- Tests: `tierRevalidation.test.ts` (focus re-read past the throttle; no re-read within it or on
  blur; change events only on a real change and on clear); agent-exec's `chatStateManager.test.ts`.
- Replay (13:42-13:43, Max to Ultra): the header followed at once after Account & Usage. The focus
  path is replayed separately by changing the plan while away and emitting the `app`-level focus
  event.
- Level: seen working for the Account & Usage path (13:43). The focus path is likely but not proven
  (14:48: header "TS Max" on return without Account & Usage, but no sample just before the emitted
  focus event).

### WEB-UPGRADE-CONSENT-CHECKBOX-UNLABELLED-01 (web, for the lead's register), Medium (accessibility): not fixed, another session owns the file

- Seen (browser probe, 12:4x, `lane-credits`, `/upgrade/max`): the order panel's charge-consent
  checkbox ("You agree that AGI Workforce will charge your payment method…") is an `input
type=checkbox` with no accessible name. **Subscribe to Max** stays disabled until it is ticked.
  A screen reader announces only "checkbox", and nothing tells a keyboard or screen-reader user why
  Subscribe is disabled.
- File: `apps/web/features/billing/components/UpgradeOrderPanel.tsx`. Uncommitted edits by the
  web-billing session, so not edited here.
- Fix: label the checkbox with the agreement sentence (`<label htmlFor>` or `aria-labelledby`) and tie
  the disabled Subscribe to it with `aria-describedby`.
- Level: seen (DOM probe of the running page). Evidence:
  `vscode-team/acct-billing-probe-upgrade/order-panel.png`.

### Seen once, not reproduced: a CLI grant emptied after `agi exec` against another base (workspace-context, 14:00:44)

- Report: a stamped grant (issuer localhost) in workspace-context's profile was `{}` right after
  `<profile>/agi exec -m <Claude id> "…"` ran without `AGIWORKFORCE_API_BASE` (production base). The
  output was "No AGI session, and no provider key …". No VS Code window or sign-out ran then.
- My reproduction (scratch copy of a stamped grant, current debug CLI): fresh grant, explicit model,
  and a stored grant marked expired, which forces the startup renewal. All three kept the grant. The
  renewal is refused before any request ("info: Signed in to http://localhost:3000; this run uses
  https://agiworkforce.com. …").
- Writers of an empty store: `agi logout` (`sign_out_of_account`), a server-confirmed revoke
  (`forget_expected_grant`), a renewed-then-refused token (`forget_refused_session`), and the
  editor's Sign Out. None runs on an issuer mismatch.
- Status: unexplained. workspace-context will keep the CLI home if it happens again.

### CLI wording: "No AGI session" for a grant held for another server, Low: fixed, seen working (errors.rs, assigned by the lead)

- Before: `agi exec -m <managed model>` against another base printed "No AGI session, and no provider
  key for '<id>'." (`CliError::AccountSignedOut`, `apps/cli/src/errors.rs`).
- Fix: `account_signed_out_text` uses `tier_cache::grant_deployment_mismatch()`. A sign-in held for
  another server now reads "Signed in to http://localhost:3000; this run uses
  https://agiworkforce.com. Sign in here with `agi login`, or set AGIWORKFORCE_API_BASE to
  http://localhost:3000. No provider key for '<id>' is set either."
- Test: `errors::tests::a_sign_in_held_for_another_server_is_named_instead_of_no_session`. The
  existing exact-text test still passes.
- Replay: `vscode-team/logs/acct-billing-issuer-replay.log` (14:3x). The grant stayed on disk.

### VSCODE-DEVICE-LOGIN-BROWSER-TIMEOUT-01 (A8), Low: fixed, tested

- Root cause: `signInThroughCli` (`accountAccess.ts`) opened the CLI's page with the local 2.5 s
  confirm window, and never said where the page opens.
- Fix: it uses `deviceAuthorizationOpenTimeoutMs(vscode.env.remoteName)` (8 s in a remote window).
  In a remote window the progress adds "VS Code is connected to …, so the approval page opens in the
  browser on your own computer…".
- Test: `accountSignIn.test.ts` "says the approval page opens on your own computer in a remote
  window".
- Level: tested (no remote window in the harness).

### WEB-UPGRADE-DUPLICATE-INVOICE-01 (web, for the lead's register), Low: not fixed, another session's area

- Seen (b2 pass, 15:23 UTC, stripe-premium Premium to Max): two browser tabs on `/upgrade/max`, both
  showing "Subscribe to Max", clicked at the same moment. Both tabs said "You're on Max". Stripe test
  mode shows one subscription (Max), but two `subscription_update` invoices: one tiny, one zero
  (amounts in the private evidence file). The plan price was not charged twice, but the second
  request was not deduplicated and created its own zero-amount invoice.
- File: `apps/web/app/api/upgrade` (the web billing session's area). Fix: an idempotency key per
  (user, target plan, current subscription item), or a no-op when the subscription already carries
  the target price.

### VSCODE-ORG-MANAGED-ON-PERSONAL-PLAN-01 (ui-shell's F45), Low: fixed, tested

- Seen (lead's acceptance stage A on b2, `ultra`, a personal Ultra plan): Account & Usage listed
  "Personal account · Ultra plan · Organization-managed".
- Root cause: `billingOwnerLabel` in `src/features/account-auth/accountPresentation.ts` mapped
  subscription source `manual` (a plan granted by hand) to "Organization-managed".
- Fix: `AccountIdentity.billingOwner` is read from `/api/me` `plan.billing_owner` (`api.ts`).
  "Organization-managed" appears only when it is `organization` (a Team or Enterprise seat, the owner
  included). A personal `manual` plan names no billing surface; personal web billing still reads
  "Web billing".
- Test: `accountPresentation.test.ts` "names an organization only for a plan an organization owns"
  (personal Ultra granted by hand, Team member, Team owner paying by card, personal Premium on web
  billing).
- Level: tested; GUI recheck on b3.

### Server observation: device tokens carry a constant `iss`

- A device access token from the local server has the claims `userId, sub, email, surface, sid, iat,
exp, aud, iss, jti`, with `iss` "agiworkforce-api-gateway" and `aud` "agiworkforce". Those values
  are the same on every deployment, so a token cannot tell which server issued it. This is why
  legacy CLI grants fall back to "production only".

### VSCODE-USAGE-HISTORY-TOTAL-NULL-01, Medium: reproduced, fix requested from agent-exec

- Seen (acct-billing-nocli-b, 10:20, Premium): Account & Usage shows "Total: null · 2 requests",
  "Chat null · 2 requests" and "<routed model> null · 2 requests".
- Root cause: `summarizeUsageHistory` (`src/data/usagePresentation.ts`) returns null credit fields
  when nothing was billed in credits. The Settings panel handles null; `src/core/commandSetup.ts`
  2429-2441 interpolates it. That consumer is agent-exec's; the exact change was sent.
- Level: fails in real use, until agent-exec's change.

### VSCODE-SIGNOUT-CLI-FAILURE-FEEDBACK-01 (A8), Low: confirmed in code, fix requested from agent-exec

- `agi-workforce.signOut` (`src/core/commandSetup.ts` around 1279) warns only when the CLI sign-out
  `failed`. An unreachable CLI (`unavailable`) leaves "Signed out of AGI Cloud." alone while the CLI
  keeps its session. Change sent to agent-exec. Not driven.

## A6 (partial): where the secrets live

- Editor-only session (acct-billing-nocli-b): the profile's `state.vscdb` holds
  `secret://…agiWorkforce.accountToken`, `…accountTokenExpiresAt` and `…accountRefreshToken` as
  Electron safeStorage ciphertext (a `v10` prefix, encrypted with the OS keychain). The extension's
  `globalState` holds only `agi.lastSeenExtensionVersion` and the `tierStatus.*` cache.
- CLI path (acct-billing-a7b): the CLI's access and refresh tokens appear nowhere in the VS Code
  user data or logs in plain text. They live in the CLI home's `auth.json`, because the harness sets
  `AGIWORKFORCE_NO_KEYRING=1`; a real install uses the keychain.
- Level: seen (file inspection of the running profiles).

## A8 rows not covered above

| Row                                       | Status           | Evidence or reason                                                                                                                                                                                                                                                                         |
| ----------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| VSCODE-LOGIN-CANCELLATION-PENDING-01      | Fixed and tested | The CLI path cancels `account/login` (existing). The editor-only loop stops on cancel. The code no longer sits in an undismissable notification (A7). A surface Cancel (sidebar) ends the CLI login (`accountSignIn.test.ts`). Cancel was not clicked in the GUI.                          |
| VSCODE-FALLBACK-AUTH-REFRESH-RACE-01      | Not driven       | Needs two windows renewing one editor session at the same moment. The team runs one window at a time under the GUI lock. The lease in `api.ts` is unit-tested; the full fix remains a server replay-grace window.                                                                          |
| VSCODE-FREE-ACCOUNT-STATUS-CREDITS-01     | Partly verified  | Premium (12:12, 14:48): after Cloud turns the status bar carries no token or credit estimate, and `tokenCounter` shows "Billed:" only when bought credits were billed. Free could not be driven: no Free account locally (A3).                                                             |
| VSCODE-CLI-ONLY-ACCOUNT-USAGE-01          | Partly verified  | With the session borrowed from the CLI (A4 lane-credits, A5 stripe-premium), Account & Usage shows the plan, "% used" windows and history. In code, `freePlan` uses `getAccountToken`, which returns the borrowed token, so the Free check applies to a CLI-only account. Free not driven. |
| VSCODE-PLAN-USAGE-NOT-PERCENT-ONLY-01     | Partly verified  | Account & Usage reads "Current session: N% used · Resets in …" (all runs). No "Tokens" status item on paid plans. The sidebar header reads "Usage: Current session - 84%" (lane-credits), which does not say used or left; the wording is ui-shell's.                                      |
| VSCODE-WEBVIEW-SIGNED-OUT-AFTER-RELOAD-01 | Not reproduced   | Reloads in A2 (14:41) and in the borrowed-session replay (13:17) showed the right state (keychain-backed SecretStorage). The one stale case found, a borrowed session outliving the CLI, is fixed (VSCODE-BORROWED-SESSION-OUTLIVES-CLI-01).                                               |

## A6 coverage

- Seen: reload keeps the right state (A2, 14:41). A revoked session leads to "Sign in again · Cloud
  session expired". A CLI signed out under the editor is followed (13:17). Secrets live only in
  SecretStorage (ciphertext in `state.vscdb`). Restart: every rerun relaunches VS Code on the same
  profile and keeps the account (A4/A5 profiles across six launches).
- Not driven: **Sign Out** then **Sign In** with a check of the CLI grant's issuer (the recovery given
  to teammates; unit-tested in `sidebarSurfaces.test.ts`, "signs in through the CLI again after an
  explicit sign-out"). Also not driven: account switch with the workspace open, and expiry mid-turn
  or mid-tool. Device access tokens live 7 days, so mid-turn expiry needs a server-side revoke during
  a running turn, which was not scheduled.

## Evidence lines

Arguments for `pnpm evidence:record` (the lead records them). Paths are under the QA home
(`vscode-team/...`). `--by acct-billing`.

- `--id test:apps/extension-vscode/src/__tests__/deviceCodeActions.test.ts --surface vscode --method runtime --outcome pass --evidence vscode-team/acct-billing-a7b/a7b-03-notification-center.png`
  (VSCODE-SIGNIN-CODE-TOAST-STALE-01: the code lives in the progress; nothing is left after sign-in.)
- `--id test:apps/extension-vscode/src/__tests__/accountSignIn.test.ts --surface vscode --method runtime --outcome pass --evidence vscode-team/acct-billing-nocli-b/b-02-signed-in-no-cli.png`
  (VSCODE-SIGNIN-NO-CLI-WORDING-01, plus the Install AGI CLI action against a local feed that
  answers 404.)
- `--id test:apps/extension-vscode/src/__tests__/deviceAuth.test.ts --surface vscode --method automated --outcome pass --evidence vscode-team/logs/acct-billing-nocli-replay.log`
  (VSCODE-FALLBACK-LOGIN-LINK-DESTINATION-01 and VSCODE-DEVICE-LOGIN-POLL-ERROR-01: tested, not
  driven.)
- `--id test:apps/extension-vscode/src/__tests__/accountSignIn.test.ts --surface vscode --method automated --outcome pass --evidence apps/extension-vscode/src/__tests__/accountSignIn.test.ts`
  (VSCODE-CLI-SIGNIN-503-MESSAGE-01: tested only.)
- `--id test:apps/extension-vscode/src/__tests__/chatStateManager.test.ts --surface vscode --method runtime --outcome pass --evidence vscode-team/logs/acct-billing-agentexec-replay.log`
  (VSCODE-STATUS-CLI-UNREACHABLE-01, agent-exec's fix, replayed 11:43.)
- `--id test:apps/extension-vscode/src/__tests__/accountUsageCommands.test.ts --surface vscode --method runtime --outcome pass --evidence vscode-team/logs/acct-billing-a2-p2c.log`
  (VSCODE-USAGE-HISTORY-TOTAL-NULL-01, agent-exec's fix, replayed 11:55.)
- `--id test:apps/extension-vscode/src/__tests__/deviceCodeActions.test.ts --surface vscode --method runtime --outcome partial --evidence vscode-team/acct-billing-reg-1/a3-00-pending-sidebar.png --limitations "Cancel from the sidebar not driven"`
  (VSCODE-SIGNIN-SIDEBAR-NO-PROGRESS-01.)
- `--id test:apps/cli/src/tier_cache.rs --surface cli --method runtime --outcome pass --evidence vscode-team/logs/acct-billing-issuer-replay.log --limitations "replay is agi usage, agi history and agi exec on a scratch copy of a stamped home; the REPL was not started"`
  (CLI-GRANT-NOT-BOUND-TO-ISSUER-01 plus the errors.rs wording. 14:3x: 5054 of 5055 lib tests pass; the one failure is an MCP test in surfaces.rs after integrations-sec's 14:31 edit. Clippy is blocked by a lint in crates/agiworkforce-worktree/checkpoint.rs, agent-exec's G2 change. An earlier clean clippy run predates the legacy rule.)
- `--id test:apps/extension-vscode/src/__tests__/accountSignIn.test.ts --surface vscode --method runtime --outcome pass --evidence vscode-team/acct-billing-a7b/legacy-01-open.png`
  (VSCODE-BORROWED-SESSION-OUTLIVES-CLI-01, replayed 13:17.)
- `--id test:apps/extension-vscode/src/__tests__/tierRevalidation.test.ts --surface vscode --method runtime --outcome partial --evidence vscode-team/logs/acct-billing-a5c-duplicate.log --limitations "Account & Usage path seen 13:43; focus path: header Max at the first sample after return (14:48), but no sample taken just before the focus event; harness emits the app-level focus event"`
  (VSCODE-PLAN-CHANGE-NOT-FOLLOWED-01.)
- `--id vscode/stripe-test-plan-changes --surface vscode --method runtime --outcome partial --evidence vscode-team/logs/acct-billing-a5c-cancel.log --limitations "duplicate = two clicks in one tab (second click waited on the disabled button), not two tabs; unlocked-model turn not done; retried webhook not done"`
  (A5: decline 14:00, abandon 14:06, duplicate 14:47, cancel 14:50, resume 14:58 on stripe-premium; Stripe event ids in the private evidence file.)
- `--id test:apps/extension-vscode/src/__tests__/api.test.ts --surface vscode --method runtime --outcome pass --evidence vscode-team/logs/acct-billing-a2-p2d.log --limitations "revoke path driven; renewal outage tested only"`
  (VSCODE-CLI-TOKEN-REPLACES-SESSION-01, 14:39-14:41.)
- `--id vscode/first-run --surface vscode --method runtime --outcome pass --evidence vscode-team/logs/acct-billing-vsix-pub.log --limitations "VSIX b1 with the published CLI 0.0.1; Stripe/Clerk test instances"`
  (A1 on an installed VSIX: sign-in "Signed in.", then the smallest Claude model answered correctly in 87 s.)
- `--id vscode/new-registration --surface vscode --method runtime --outcome blocked --evidence vscode-team/acct-billing-reg-1/a3-web-05-email.png --limitations "Turnstile on /signup; Clerk dev instance at 100/100 users"`
  (A3.)
