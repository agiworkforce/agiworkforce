# Settings: Security, password, second factor and passkeys

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The "Security" part under "Account" in the settings window: sign-in methods, password, signing out, the authenticator app, passkeys, Advanced Account Security, and the question "Confirm it is you".

## Covers

- `web:/settings/security`
- `settings:web/security`
- `panel:web/security-section`
- `panel:web/two-factor`
- `panel:web/two-factor-enrollment`
- `dialog:web/step-up`
- `panel:web/passkeys-panel`
- `panel:web/advanced-account-security-panel`
- `panel:web/sign-in-methods-panel`
- `sheet:web/recovery-keys`
- `panel:web/account-security-undo`
- `panel:web/account-security-handoff`
- `panel:web/account-security-verify`
- `panel:web/workspace-mfa-notice`
- `panel:web/open-takeover-notice`

## Flow SET-SEC-01: Password, idle sign-out and signing out everywhere

Covers: `web:/settings/security`, `settings:web/security`, `panel:web/security-section`, `panel:web/two-factor`, `panel:web/sign-in-methods-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/security`, signed in as a `new` account made for this flow, window 1280 by 800, gate on Normal.
- State: the account has no password and no second factor. A second browser is signed in to the same account.
- Anchors: the heading "Security" inside "Account", with "Sign-in methods, two-factor, passkeys, password and sessions." and "How account security works".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at "Sign-in methods" | "Every way you can sign in to this account. Keep at least one you can still reach.", rows "Email address" with the address, "Password" with "Not set" and "Add", and "Passkeys" | 20 s |
| 2 | Look for a company row | For each company you can sign in with, a row with "Not connected" and "Connect", or none. Do not press "Connect": it leaves for another company | 5 s |
| 3 | Click the "Password" row (read aloud as "Add password") | The cursor moves to the password form further down | 5 s |
| 4 | Look at the card "Security settings" | "Manage your account security and authentication", "Sign out after inactivity" with "Never", "Signs you out of this browser after this long without use. Never keeps you signed in until you sign out." and a greyed out "Save security settings" | 10 s |
| 5 | Click the list "Sign out after inactivity" | "Never", "15 minutes", "30 minutes", "1 hour", "2 hours", "4 hours", "8 hours" and "24 hours" | 3 s |
| 6 | Choose `1 hour` | "Save security settings" can be pressed | 3 s |
| 7 | Click "Save security settings" | A ring in the button, a toast "Settings updated successfully", and the button is greyed out again with "1 hour" shown | 10 s |
| 8 | Choose `Never` in "Sign out after inactivity" | "Save security settings" can be pressed | 3 s |
| 9 | Click "Save security settings" | It is greyed out again with "Never" | 10 s |
| 10 | Look under "Set a password" | "Your account signs in without a password. You confirm it is you before one is set.", "New Password", "Confirm Password", the rule "Use at least 8 characters. Passwords that are easy to guess or found in a data breach are not accepted.", a greyed out "Set password" and "Clear password form" | 5 s |
| 11 | Type `Qa!Vela-74-test` in "New Password" | Dots in the field | 3 s |
| 12 | Click the eye in "New Password" ("Show new password") | The words are readable | 2 s |
| 13 | Click the eye ("Hide new password") | Dots again | 2 s |
| 14 | Type `Qa!Vela-74-test` in "Confirm Password" | "Set password" can be pressed | 3 s |
| 15 | Click the eye in "Confirm Password" ("Show confirmed password") | The words are readable, and the eye is now "Hide confirmed password" | 2 s |
| 16 | Click "Set password" | A dialog "Confirm it is you" with what will happen, "We will email a one-time code to" your address, "Send code" and "Cancel" | 20 s |
| 17 | Click "Send code" | A field "Code sent to" your address, "Send a new code" and "Confirm" | 15 s |
| 18 | Type `424242` | "Confirm" can be pressed | 2 s |
| 19 | Click "Confirm" | A toast "Password changed. Your other devices were signed out." | 30 s |
| 20 | Look at "Sign-in methods" | "Password" says "Set" and "Change" | 15 s |
| 21 | Switch to the second browser | The page is in front | 2 s |
| 22 | Wait 70 seconds | The second browser goes by itself to the sign-in page, with "Your session ended. Sign in again to continue." | 75 s |
| 23 | Reload | The second browser shows the Sign-in page | 20 s |
| 24 | Switch to the first browser | "Security" | 3 s |
| 25 | Look at "Sessions" | "Active sessions" with "Review every signed-in device in Account and revoke any you do not recognize.", and "Log out of all devices" with "Ends every active session, including this one." | 5 s |
| 26 | Click "Active sessions" | The window scrolls to "Active sessions" under "Account" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Refresh | Reload | "Never" in the list, "Password" says "Set", the password fields empty | 30 s |
| 28 | Input limits | Type `abc` in "New Password" | The button is greyed out. "Password must be at least 8 characters" shows in red once the cursor leaves the field | 3 s |
| 29 | Input limits | Clear the field "New Password" | The field is empty | 2 s |
| 30 | Input limits | Type `Qa!Vela-74-test` in "New Password" | Dots in the field | 3 s |
| 31 | Input limits | Type `Different-1!` in "Confirm Password" | The button is greyed out. "Passwords do not match" shows in red once the cursor leaves the field | 3 s |
| 32 | Input limits | Click "Clear password form" | All password fields are empty | 3 s |
| 33 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 34 | Loading | Reload | Turning rings and "Loading security settings..." until each card arrives; no card shows a wrong value first | 40 s |
| 35 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 36 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 37 | Error | Reload | "Your saved session timeout could not be loaded, so the value below is the default." and other parts say what could not load | 40 s |
| 38 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 39 | Offline | Choose `2 hours` in "Sign out after inactivity" | "Save security settings" can be pressed | 3 s |
| 40 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 41 | Offline | Click "Save security settings" | A toast "Failed to save settings"; "2 hours" stays chosen and the button can be pressed again | 20 s |
| 42 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 43 | Session ends while idle | Set up SESSION-REVOKED | The first browser goes by itself to the sign-in page | 75 s |
| 44 | Session ends mid-action | Click "Save security settings" | BLOCKED: the page had moved | 2 s |
| 45 | Session ends mid-action | Set up SIGN-IN with this account | A signed-in page | 30 s |
| 46 | Session ends while idle | Open `http://localhost:3000/settings/security` | "Sign out after inactivity" says "Never" | 20 s |
| 47 | Empty | Scroll to "Security activity" | "Recent sign-ins and security-sensitive changes for your account.", a list "Filter security activity" set to "All activity", and lines or "No security activity recorded yet." | 15 s |
| 48 | Repeated press | Click "Log out" beside "Log out of all devices" | A question "Log out of all devices?" with "Every signed-in session on every device ends immediately, including this one. You will need to sign in again.", "Cancel" and "Log out everywhere" | 3 s |
| 49 | Repeated press | Rapid-click "Log out everywhere" | The question's button says "Working…" and the one under it "Signing out..."; a dialog "Confirm it is you" if asked, then the sign-in page once | 30 s |

### Pass

A password was set only after confirming it is you, other browsers were signed out, the idle limit was saved only by its button and "Log out everywhere" ended every session.

### Fail

Take a screenshot of the whole window with passwords hidden, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE and close the second browser.
2. Leave this account: it was made for this flow only.

## Flow SET-SEC-02: Turn on the authenticator app and turn it off

Covers: `panel:web/two-factor-enrollment`, `dialog:web/step-up`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/security`, signed in as a `new` account made for this flow, window 1280 by 800, gate on Normal. Terminal is open.
- State: no second factor. Never do this flow on a seeded account: it would lock the next tester out.
- Anchors: the card "Authenticator app" with a shield, "Add codes from an authenticator app. Every sign-in then asks for one." and "Set up authenticator app". If it says "Authenticator apps are temporarily unavailable. Password, passkeys and email codes still protect you." and "Temporarily unavailable", mark the whole flow BLOCKED.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Set up authenticator app" | A dialog "Confirm it is you", or at once "Scan this in your authenticator app" | 20 s |
| 2 | Click "Send code", if the dialog shows it | A field "Code sent to" your address and "Send a new code", or the code step was there already | 15 s |
| 3 | Type `424242` in the dialog's code field | "Confirm" can be pressed | 5 s |
| 4 | Click "Confirm" | "Scan this in your authenticator app" with a square code, "Or enter this setup key manually (type: time-based, 6 digits, 30 seconds):", the key, "Copy key", a field "Enter the 6-digit code from the app" (grey "123456"), "Two-factor is not switched on until this code is accepted by the server.", "Verify and enable" and "Cancel" | 20 s |
| 5 | Click "Copy key" | A tick in the button | 3 s |
| 6 | Type `12` in "Enter the 6-digit code from the app" | "Verify and enable" can be pressed | 3 s |
| 7 | Click "Verify and enable" | A red message "Enter the current 6-digit code from your authenticator app." and no question | 5 s |
| 8 | Clear the field "Enter the 6-digit code from the app" | The field is empty | 2 s |
| 9 | Type `000000` in "Enter the 6-digit code from the app" | The digits stand in the field | 3 s |
| 10 | Click "Verify and enable" | A question "Enable two-factor authentication?" | 3 s |
| 11 | Click "Enable two-factor" | A red message "That code was not accepted." The square code and the setup key are still there; two-factor is not on | 20 s |
| 12 | Clear the field "Enter the 6-digit code from the app" | The field is empty | 2 s |
| 13 | Run `pbpaste > ~/agi-qa-files/totp.txt` | Terminal is ready for the next command. The key is kept for the later codes | 5 s |
| 14 | Run `python3 -c "import hmac,base64,struct,time,sys;s=sys.argv[1];k=base64.b32decode(s+'='*(-len(s)%8));h=hmac.new(k,struct.pack('>Q',int(time.time())//30),'sha1').digest();o=h[-1]&15;print('%06d'%((struct.unpack('>I',h[o:o+4])[0]&0x7fffffff)%1000000))" "$(cat ~/agi-qa-files/totp.txt)"` | Six digits | 5 s |
| 15 | Type those six digits in "Enter the 6-digit code from the app" | "Verify and enable" can be pressed | 5 s |
| 16 | Click "Verify and enable" | A question "Enable two-factor authentication?" with "Sign-in will require your authenticator or a backup code. Save the backup codes shown next; they cannot be recovered if lost. This security change may also sign out sessions and revoke linked-device credentials." and "Enable two-factor" | 3 s |
| 17 | Click "Enable two-factor" | "Two-factor authentication is now enabled on your account.", "Save your backup codes", a list of codes, "Copy codes", "Download codes", "Print codes", a box "I have saved these backup codes somewhere safe" and a greyed out "Done" | 20 s |
| 18 | Click "Copy codes" | A tick in the button | 3 s |
| 19 | Click "Download codes" | A file of codes arrives in Downloads | 10 s |
| 20 | Click "Print codes" | The browser's print window titled "AGI backup codes" | 10 s |
| 21 | Press Escape | The print window closes, the codes stay | 5 s |
| 22 | Click the box "I have saved these backup codes somewhere safe" | "Done" can be pressed | 3 s |
| 23 | Click "Done" | "On. Sign-in, turning it off and new backup codes need an authenticator code.", "Backup codes are set. Each one works once, at sign-in or when you confirm it is you.", "Generate new backup codes" and "Turn off two-factor" | 15 s |
| 24 | Click "Generate new backup codes" | A question "Replace your backup codes?" saying every previous code stops working, with "Replace backup codes" | 5 s |
| 25 | Click "Replace backup codes" | A dialog "Confirm it is you" with a field "Code from your authenticator app", "Use a backup code instead", "Cancel" and "Confirm" | 20 s |
| 26 | Click "Use a backup code instead" | A field "Backup code" and "Use your authenticator app instead" | 3 s |
| 27 | Click "Cancel" | No new codes; the card as before | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Refresh | Reload | The card says "On." and shows no codes | 30 s |
| 29 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 30 | Loading | Reload | "Your current authenticator status has not been confirmed." and "Checking two-factor status..." until the status arrives | 40 s |
| 31 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 32 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 33 | Error | Reload | "Could not read your current two-factor status: Your two-factor status could not be loaded." | 40 s |
| 34 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Offline | Reload | The card says "On." | 30 s |
| 36 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 37 | Offline | Click "Turn off two-factor" | A question "Turn off two-factor authentication?" with "Turn off two-factor" | 5 s |
| 38 | Offline | Click "Turn off two-factor" in the question | "The request could not be completed.", or "We could not confirm the complete two-factor change outcome. Your authenticator or backup codes may have changed. Check your sign-in settings before another change. Missing new backup codes cannot be recovered." with "I understand; allow another action". Write which | 30 s |
| 39 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 40 | Offline | Reload | The card says "On.": nothing was turned off | 30 s |
| 41 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the card | 5 s |
| 42 | Session ends mid-action | Click "Generate new backup codes" | The question | 3 s |
| 43 | Session ends mid-action | Click "Replace backup codes" | Never new codes: the long warning that the outcome could not be confirmed with "I understand; allow another action", or "The request could not be completed." Write which | 30 s |
| 44 | Session ends while idle | Set up SIGN-IN with this account | A step that asks for the authenticator code | 30 s |
| 45 | Input limits | Run the command of step 14 again | Six new digits | 5 s |
| 46 | Input limits | Type the digits | You are signed in | 20 s |
| 47 | Repeated press | Open `http://localhost:3000/settings/security` | The card "On." | 20 s |
| 48 | Repeated press | Rapid-click "Turn off two-factor" | One question | 3 s |
| 49 | Repeated press | Click "Turn off two-factor" in the question | A dialog "Confirm it is you" | 20 s |
| 50 | Input limits | Click "Cancel" | The card still says "On." | 5 s |
| 51 | Empty | Click "Turn off two-factor" | The question | 3 s |
| 52 | Empty | Click "Turn off two-factor" in the question | The dialog "Confirm it is you" | 20 s |
| 53 | Empty | Run the command of step 14 again | Six new digits | 5 s |
| 54 | Empty | Type those digits in "Code from your authenticator app" | "Confirm" can be pressed | 10 s |
| 55 | Empty | Click "Confirm" | The card says "Add codes from an authenticator app. Every sign-in then asks for one." with "Set up authenticator app" | 20 s |

### Pass

Two-factor was on only after the server accepted a code, the backup codes showed once, every change asked first and could be left with "Cancel".

### Fail

Take a screenshot with the setup key and the codes covered, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Turn two-factor off if it is on, and delete the downloaded codes and `~/agi-qa-files/totp.txt`.

## Flow SET-SEC-03: Passkeys, Advanced Account Security and the fixed notes

Covers: `panel:web/passkeys-panel`, `panel:web/advanced-account-security-panel`, `panel:web/account-security-undo`, `panel:web/security-section`, `sheet:web/recovery-keys`, `panel:web/account-security-handoff`, `panel:web/account-security-verify`, `panel:web/workspace-mfa-notice`, `panel:web/open-takeover-notice`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/settings/security`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: the account has no passkey.
- Anchors: the cards "Passkeys" and "Advanced Account Security", and at the bottom "Current account boundary" and "Trusted contact not configured".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at "Passkeys" | "Sign in with your fingerprint, face or device PIN instead of a password." and "Add a passkey" | 20 s |
| 2 | Click "Add a passkey" | The Mac or Chrome asks how to save a passkey | 15 s |
| 3 | Press Escape | The question closes and the card says "No passkey was added."; "Add a passkey" can be pressed again. In a browser that cannot make one, step 2 says "This device cannot create a passkey. No passkey was added." | 10 s |
| 4 | Look at "Advanced Account Security" | "For accounts that others may try to break into. Sign-in needs a passkey or security key; recovery is stricter.", a list of what changes, a warning that you can lose the account for good, and "Set up". The card may be missing when the server has it off: then mark steps 5 to 8 BLOCKED | 15 s |
| 5 | Click "Set up" | "Step 1 of 3: Add your sign-in methods", a field "Name for the new passkey or security key" (grey words "Name, for example YubiKey or iPhone"), "Add passkey or security key", "Needed: at least 2 passkeys or security keys", "Needed: one that works across devices", a greyed out "Continue" and "Not now" | 5 s |
| 6 | Type `QA key` in "Name for the new passkey or security key" | The words stand in the field | 3 s |
| 7 | Click "Not now" | The first view with "Set up" | 3 s |
| 8 | Look for "Confirm with passkey or security key" | Not shown; it shows only when this device must confirm an account that has it on | 2 s |
| 9 | Scroll to "Current account boundary" | A paragraph starting "SMS MFA is not available, and no device skips the sign-in checks." and ending "To review or revoke a single session, use Account settings." | 5 s |
| 10 | Scroll to "Trusted contact not configured" | "AGI does not monitor conversations to notify another person. No contact receives conversation content or automatic safety alerts." | 3 s |
| 11 | Open `http://localhost:3000/login/not-me` | "This link is incomplete. Open it again from the email." | 10 s |
| 12 | Open `http://localhost:3000/login/verify` | The new chat page: an account without Advanced Account Security has nothing to verify and is sent on | 15 s |
| 13 | Look | BLOCKED: the recovery keys list ("Copy keys", "Download keys") and the page's "Continue with passkey or security key" and "Open the AGI app" need two passkeys and an account that has Advanced Account Security on | 2 s |
| 14 | Look | BLOCKED: "Your workspace requires two-factor authentication." with "Turn on two-factor" needs a workspace whose policy requires it. BLOCKED too: "We signed out your devices to protect your account" with "This is me" ("Confirming..." while it works) and "Contact support" needs an account with an open security alert | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Refresh | Open `http://localhost:3000/settings/security` | "Passkeys" with no passkey in it | 20 s |
| 16 | Repeated press | Rapid-click "Add a passkey" | One question of the Mac or Chrome at most | 10 s |
| 17 | Repeated press | Press Escape | "No passkey was added." | 10 s |
| 18 | Input limits | Click "Set up" | Step 1 of 3 | 5 s |
| 19 | Input limits | Type `QA <b>😀 سلام` in "Name for the new passkey or security key" | The characters stand as typed | 3 s |
| 20 | Input limits | Click "Continue" | Nothing happens: it is greyed out | 2 s |
| 21 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 22 | Loading | Reload | Turning rings in the cards until they load | 40 s |
| 23 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 25 | Error | Reload | The card "Advanced Account Security" shows its usual words; the sign-in methods, two-factor and the inactivity limit each say that they could not load, and "Security activity could not load." with "Try again" | 40 s |
| 26 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 27 | Error | Click "Try again" | The security activity loads | 15 s |
| 28 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 29 | Offline | Click "Add a passkey" | A red message in the card, or the question of the Mac that you close with Escape. Write which | 15 s |
| 30 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 31 | Session ends while idle | Set up SESSION-REVOKED | The first browser goes by itself to the sign-in page | 75 s |
| 32 | Session ends mid-action | Click "Set up" | BLOCKED: the page had moved | 2 s |
| 33 | Session ends mid-action | Set up SIGN-IN free | A signed-in page | 30 s |
| 34 | Empty | Open `http://localhost:3000/settings/security` | No passkey rows and "Set up" again | 20 s |

### Pass

Nothing was added by leaving a passkey question, the setup could not go on without two keys, and the fixed notes and the incomplete email link said what they should.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.

## Needs more than this Mac

| What | Why it cannot run here |
| --- | --- |
| Passkey rows: "Rename", "New name for", "Save", "Saving…", "Cancel", "Remove", "Removing…", "Remove passkey", "I have reviewed my passkeys", "Added", "Last used", "Not used yet" | A passkey needs a person's fingerprint or a security key. A person can add one by hand and then remove it |
| "Change" password with "Current Password" (grey "Enter current password"), "Change password", "I checked my sign-in and sessions", "Cancel waiting" | The first is the form after a password exists (run it by hand on the account of SET-SEC-01); the other two need a lost or slow answer |
| Company rows: "Connect", "Disconnect", "Remove", "Removing…", "Refresh sign-in methods", "I have reviewed my sign-in methods" | Needs a sign-in at another company |
| In "Confirm it is you": "Password", "Email me a code instead", "Use passkey", "Use a passkey instead", "Sign in again", "Try again" | Each shows for an account with that way of signing in only |
| Advanced Account Security after step 1: "Continue", "Back", "Copy keys", "Download keys", "I saved my recovery keys somewhere safe", "Code from the email", "Turn on Advanced Account Security", "Send a new code", "Generate new recovery keys", "Save new recovery keys", "Keep current keys", "Replace recovery keys", "Cancel recovery", "Turn off Advanced Account Security" | Needs two passkeys or security keys and an email |
| On `/login/verify`: "Continue with passkey or security key", "Continue in your browser", "Open the browser again", "Open the AGI app", "Lost your passkeys and security keys? Use a recovery key", "Recovery key" (grey "XXXXX-XXXXX-XXXXX-XXXXX"), "Start recovery", "Finish recovery", "Sign out"; on `/login/not-me` with its link: "Turn off Advanced Account Security", "Sign in" | Needs an account that has Advanced Account Security on |
| "Your workspace requires two-factor authentication." with "Turn on two-factor" | Needs a workspace whose policy requires it; see the workspace files |
