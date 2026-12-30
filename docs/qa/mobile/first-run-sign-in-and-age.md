# Phone: first run, age, sign in, sign up, reset and app lock

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-29

The first launch of AGI Mobile, the age question, signing in and up to AGI Cloud, password recovery, App Lock, and the screens shown when the app cannot open. Adding a second account and account security settings are in the settings files.

## Covers

- `mobile:/age-gate`
- `mobile:/onboarding`
- `panel:mobile/first-run-disclosure`
- `panel:mobile/age-refused`
- `mobile:/index`
- `mobile:/`
- `mobile:/app/index`
- `panel:mobile/button`
- `mobile:/login`
- `panel:mobile/mobile-sign-up`
- `panel:mobile/sign-up-password-step`
- `panel:mobile/account-age-check`
- `panel:mobile/mobile-sign-in`
- `mobile:/reset-password`
- `dialog:mobile/step-up`
- `panel:mobile/app-lock-offer`
- `dialog:mobile/app-lock-overlay`
- `panel:mobile/continuity-intro`
- `panel:mobile/auth-provider-list`
- `panel:mobile/entry-agreement`
- `panel:mobile/entry-field`
- `dialog:mobile/account-access-notice`
- `panel:mobile/idle-account-cover`
- `panel:mobile/secure-storage-unavailable`
- `panel:mobile/frame-app-error`
- `panel:mobile/frame-auth-error`
- `panel:mobile/frame-public-error`
- `panel:mobile/frame-root-error`
- `panel:mobile/frame-root-not-found`

## Set up for this file

These add to the shared steps of the README. Every flow starts with the app already on the simulator or emulator.

- **PHONE-STACK.** Run "Start the stack" from the README, then start AGI Mobile as the README's table says. On the Android emulator also Run `adb reverse tcp:3000 tcp:3000`, so that the phone reaches the network gate.
- **PHONE-SIGN-IN name.** Open AGI Mobile. Tap the menu button at the top left ("Open navigation drawer"), tap "Settings", tap "Cloud" at the top. On "Log in or sign up", tap "Email address", type the account's address and tap "Continue". If "Enter your password" shows, tap "Use an email code instead". Type `424242`. If "Review the Terms for AGI Cloud" shows, tick the box and tap "Agree and continue". If "Start a task, then step away" shows, tap its x ("Close"). If "Protect AGI with App Lock" shows, tap "Skip for now" unless the flow says otherwise.
- **PHONE-KILL.** iPhone: swipe up from the bottom edge and pause, then swipe the AGI card up off the screen. Android: tap the square overview button, then swipe the AGI card away.
- **PHONE-BACKGROUND.** iPhone: swipe up from the bottom edge. Android: tap the home button. Tap the AGI icon to return.
- GATE steps cut only the traffic to the test server. The sign-in service (Clerk) is not behind the gate, so codes and passwords still work with the gate offline.
- Web pages inside the app (Terms, Privacy, recovery) open only for an https AGI address. Against `http://localhost:3000` a tap on them opens nothing.
- **PHONE-WELCOME.** Set up FRESH-APP, type `30` on "Your age", tap "Continue", tap "Continue with AGI Cloud".
- **PHONE-LOG-OUT.** Tap the menu button, "Settings", "Log out" at the bottom, then "Log out" in the question.
- **FRESH-APP.** iPhone: Run `xcrun simctl uninstall booted com.agiworkforce.app`, then Run `xcrun simctl keychain booted reset`, then install and start the app again. Android: Run `adb shell pm clear com.agiworkforce.app`, then tap the AGI icon. This removes only the test app's data.

## Flow MOBILE-FIRSTRUN-01: Open the app for the first time and get to a chat

Covers: `mobile:/age-gate`, `mobile:/onboarding`, `panel:mobile/first-run-disclosure`, `panel:mobile/age-refused`, `mobile:/index`, `mobile:/`, `mobile:/app/index`, `panel:mobile/button`

First run: to confirm

### Preconditions and visual anchors

- Start: A freshly installed app (Set up FRESH-APP), nobody signed in, phone upright.
- State: Gate on Normal. No local model is downloaded.
- Anchors: the AGI mark at the top left on paper with a faint grid; a white card with the heading "Welcome to AGI"; "This service is for adults. You must be at least 18 years old to use it."; the field "Your age"; a greyed out "Continue"; "AGI keeps only whether you meet the age, not your age."

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | The anchors above. If the phone itself already told the app your age, this screen is skipped; write that and go to step 5 | 10 s |
| 2 | Tap the field "Your age" ("Enter your age in years") | A number keypad comes up and the card stays above it. On an iPad the full keyboard opens on its digits, no bubble, and later one touch on "Continue" is enough | 2 s |
| 3 | Type `30` | "30" in the field and "Continue" is blue | 2 s |
| 4 | Tap "Continue" | The welcome page: "Stop switching AI apps", "Your models and chats in one place.", a blue button "Continue with AGI Cloud" with "On all your devices. Messages go to AGI Cloud and the AI provider that answers." | 5 s |
| 5 | Look at the rest of the page | A second button, "Chat on this device" with "No account needed. Chats stay here, encrypted.". On a phone where no local model runs it is "Continue without an account" with "You can look around, but no AI model runs on this device."; write which, it depends on the phone. Under the line "You are chatting with an AI, and it can make mistakes.", "By continuing, you agree to the Terms of Use and acknowledge the Privacy Policy." and "Your data and this notice" with an arrow | 5 s |
| 6 | Tap "Your data and this notice" | "On this device", "AGI Cloud", "No tracking" and "Why we show this" with a line each, a web address and "India DPDP notice" open under it; the arrow points up | 2 s |
| 7 | Tap "Terms of Use" ("Read the terms of use") | Nothing opens and the page stays (local address). On a build with an https address the page opens in a browser sheet | 5 s |
| 8 | Tap "Privacy Policy" ("Read the privacy policy") | Nothing opens and the page stays | 5 s |
| 9 | Tap "India DPDP notice" ("Read the India DPDP notice") | Nothing opens and the page stays | 5 s |
| 10 | Tap "Chat on this device" ("Continue without an account" when that is its name) | A model already on the phone, or none that runs here: a new chat with the message box at the bottom, no sign-in was asked; go to the edge cases. A model to download: "Download a model" with "Chats on this device need one model stored here. You download it once.", the model's name, its size with "Wi-Fi recommended", "Change", a switch "Download over cellular too", a blue button "Download" with the model's name, and "Skip for now" | 10 s |
| 11 | Tap "Change" ("Choose another model") | A sheet of local models slides up | 3 s |
| 12 | Swipe the sheet from its handle to the bottom edge | The sheet closes and the same card is shown. A model already on the phone changes the button to "Start chatting" | 2 s |
| 13 | Tap the arrow at the top left ("Back"); on Android the phone's back key does the same | The welcome page | 3 s |
| 14 | Tap "Chat on this device" | "Download a model" again | 5 s |
| 15 | Tap "Skip for now" | A new chat with the message box at the bottom; no sign-in was asked | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up FRESH-APP | The AGI mark while the app starts, then "Welcome to AGI" | 30 s |
| 17 | Loading | Type `30` | "30" is in the field | 2 s |
| 18 | Loading | Tap "Continue" | The welcome page | 5 s |
| 19 | Loading | Tap "Chat on this device" | A ring in the button while the phone is checked, then "Download a model"; the chat when no download is needed | 10 s |
| 20 | Loading | Tap the button that starts "Download"; BLOCKED when the model is built in | "Downloading" with the model's name, "It stays on this device. The download goes on if you leave this page.", a blue bar with a percentage, the size and the time left | 30 s |
| 21 | Loading | Tap "Continue to chat" | A new chat opens while the download goes on; when it is done the downloaded model is the one selected, unless another was chosen meanwhile | 5 s |
| 22 | Repeated press | Set up FRESH-APP | "Welcome to AGI" with an empty field | 30 s |
| 23 | Repeated press | Type `30` | "30" is in the field | 2 s |
| 24 | Repeated press | Rapid-tap "Continue" | One welcome page | 5 s |
| 25 | Repeated press | Triple-tap "Chat on this device" | One "Download a model" page or one chat, not stacked: a swipe from the left edge does not show a second copy | 5 s |
| 26 | Repeated press | Set up PHONE-WELCOME with a rapid tap on "Continue with AGI Cloud" | One "Log in or sign up" page | 10 s |
| 27 | Repeated press | Tap the x ("Close Cloud sign in") | A chat in Local mode, not a second sign-in page. On Android the phone's back key does the same. While adding an account the x is "Close add account" | 5 s |
| 28 | Session ends while idle | Look | No account name is shown anywhere: nobody is signed in, so no session can end here | 5 s |
| 29 | Session ends mid-action | Set up FRESH-APP | "Welcome to AGI", with no sign-in: nothing typed here is tied to an account that could end | 30 s |
| 30 | Input limits | Look | "Continue" is greyed out with the field empty | 2 s |
| 31 | Input limits | Type `0` | "0" is in the field | 2 s |
| 32 | Input limits | Tap "Continue" | Red words "Please enter a valid age." and the screen stays | 3 s |
| 33 | Input limits | Clear the field | The field is empty | 3 s |
| 34 | Input limits | Type `121` | The red words went away as you typed | 2 s |
| 35 | Input limits | Tap "Continue" | "Please enter a valid age." | 3 s |
| 36 | Input limits | Clear the field | The field is empty | 3 s |
| 37 | Input limits | Paste `12ab😀<b>5` | The field holds "12": it takes three characters and then drops what is not a digit | 2 s |
| 38 | Input limits | Clear the field | The field is empty | 3 s |
| 39 | Input limits | Type `1234` | The field holds "123" | 2 s |
| 40 | Input limits | Clear the field | The field is empty | 3 s |
| 41 | Input limits | Type `17` | "17" is in the field | 2 s |
| 42 | Input limits | Tap "Continue" | "Age requirement", "This service is for adults. You must be at least 18 years old to use it.", "This device recorded an age under 18. Only erasing AGI’s data on this device resets it.", "Export this device’s data" and "Erase this device’s data" | 5 s |
| 43 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 44 | Refresh | Tap the AGI icon | "Age requirement" again; the age question does not come back | 10 s |
| 45 | Error | Tap "Export this device’s data" | The label says "Preparing export…" and then the phone's share sheet opens | 15 s |
| 46 | Error | Swipe the share sheet down to close it | "Age requirement" is shown and nothing was erased | 3 s |
| 47 | Empty | Tap "Erase this device’s data" | "Delete all local data?" with "Cancel" and "Delete Everything" | 3 s |
| 48 | Empty | Tap "Delete Everything" | "Are you absolutely sure?" with "Cancel" and "Yes, delete everything" | 3 s |
| 49 | Empty | Tap "Yes, delete everything" | The label says "Erasing…" and then "Welcome to AGI" asks the age again with an empty field | 30 s |
| 50 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 51 | Offline | Type `30` | "30" is in the field | 2 s |
| 52 | Offline | Tap "Continue" | The welcome page: the age question needs no connection | 5 s |
| 53 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 54 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 55 | Refresh | Tap the AGI icon | The welcome page again, not the age question | 10 s |

### Pass

A new install reaches a chat without an account, a wrong age is refused and stays refused after a restart, and quick taps never open two screens.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write whether a local model was offered and its name.

### Reset

1. Set up FRESH-APP. If a model was downloading, this removes it.

## Flow MOBILE-FIRSTRUN-02: Create an account

Covers: `mobile:/login`, `panel:mobile/mobile-sign-up`, `panel:mobile/sign-up-password-step`, `panel:mobile/account-age-check`, `panel:mobile/auth-provider-list`, `panel:mobile/entry-agreement`, `panel:mobile/entry-field`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up PHONE-WELCOME.
- State: Two test addresses that have no account: `agi-dev-new+clerk_test@example.com` and `agi-dev-new2+clerk_test@example.com` (the `new` row of the README). Code `424242`. Gate on Normal.
- Anchors: the AGI mark at the top left; an x at the top right ("Close Cloud sign in"); a card "Log in or sign up"; "Email address" with "name@example.com"; a faded "Continue"; "By continuing, you agree to the Terms of Use and acknowledge the Privacy Policy."; "More sign-in options".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap "Email address" | The keyboard opens in the field | 3 s |
| 2 | Type `agi-dev-new+clerk_test@example.com` | The address is in the field and "Continue" is bright | 3 s |
| 3 | Tap "Continue" | A ring, then "Check your email" with "Enter the code sent to agi-dev-new+clerk_test@example.com." A new address goes straight here, with no "Create an account" page | 15 s |
| 4 | Look | "Verification code" with the grey words "6-digit code", a faded "Continue", "Send a new code" and "Use a different email" | 3 s |
| 5 | Tap "Use a different email" | "Log in or sign up" with an empty "Email address" | 10 s |
| 6 | Type `agi-dev-new+clerk_test@example.com` | The address is in the field | 3 s |
| 7 | Tap "Continue" | "Check your email" again | 15 s |
| 8 | Tap "Send a new code" | The screen stays on "Check your email" with no red line | 10 s |
| 9 | Type `424242` | It goes on by itself at the sixth digit to "Create a password" or to "Review the Terms for AGI Cloud". Write which, the sign-in service's setting decides it. If the Terms show, go to step 16. No "Your age" is asked: the phone's own answer is used | 20 s |
| 10 | Look | "Create a password", "You will use it with agi-dev-new+clerk_test@example.com to log in.", "Password" with "Show" ("Show password"), "Use at least 8 characters. Passwords that are easy to guess or found in a data breach are not accepted.", a faded "Continue" and "Use a different email" | 3 s |
| 11 | Type `Qa7!abc` | Seven dots and "Continue" stays faded | 3 s |
| 12 | Type `Qa-test-74!` | "Continue" is bright | 3 s |
| 13 | Tap "Show" ("Show password") | The password is readable and the word is now "Hide" ("Hide password") | 3 s |
| 14 | Tap "Hide" ("Hide password") | Dots again | 2 s |
| 15 | Tap "Continue" | A ring with "Checking your AGI Cloud access…", then "Review the Terms for AGI Cloud" | 20 s |
| 16 | Look | "Version dated" and a date, "Your agreement will be recorded with your account.", a checkbox "I agree to the Terms of Service, including the arbitration clause and class-action waiver, and acknowledge the Privacy Policy.", "Read Terms", "Read Privacy Policy", a faded "Agree and continue" and "Continue in Local Mode" | 5 s |
| 17 | Tap "Read Terms" | Nothing opens (local address); the Terms question stays | 5 s |
| 18 | Tap "Read Privacy Policy" | Nothing opens; the Terms question stays | 5 s |
| 19 | Tap the checkbox | It is ticked and "Agree and continue" is bright | 2 s |
| 20 | Tap "Agree and continue" | A ring, then the chat screen in AGI Cloud. If "Protect AGI with App Lock" shows, tap "Skip for now" before the next flow step | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up PHONE-LOG-OUT | Signed out | 30 s |
| 22 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 23 | Loading | Set up PHONE-SIGN-IN new | After the code, a ring with "Checking your AGI Cloud access…" and "Continue in Local Mode" stays for some seconds, then the chat | 120 s |
| 24 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 25 | Repeated press | Set up PHONE-WELCOME | "Log in or sign up" | 120 s |
| 26 | Repeated press | Type `agi-dev-new2+clerk_test@example.com` | The address is in the field | 3 s |
| 27 | Repeated press | Rapid-tap "Continue" | The button turns into a ring at the first tap and one "Check your email" follows | 15 s |
| 28 | Input limits | Type `000000` | At the sixth digit: "That code is incorrect. Check the latest email and try again." | 10 s |
| 29 | Input limits | Clear "Verification code" | The field is empty and "Continue" is faded | 3 s |
| 30 | Input limits | Paste `12 34ab` | The field holds "1234": spaces and letters are dropped | 3 s |
| 31 | Empty | Look | "Continue" is bright with four digits and faded when the field is empty | 3 s |
| 32 | Error | Clear "Verification code" | The field is empty | 3 s |
| 33 | Error | Type `424242` | "Create a password" or "Review the Terms for AGI Cloud"; if a password is asked, type `Qa-test-74!` and tap "Continue" to reach the Terms | 20 s |
| 34 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 35 | Error | Tap the checkbox | It is ticked | 2 s |
| 36 | Error | Tap "Agree and continue" | "AGI Cloud sign-in could not finish", "Could not record your agreement. Retry and review the current Terms.", "Try again", "Continue in Local Mode" and "Log out" | 20 s |
| 37 | Error | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 38 | Error | Tap "Try again" | "Review the Terms for AGI Cloud" with the box empty again | 15 s |
| 39 | Session ends while idle | Set up SESSION-REVOKED in a second browser signed in as the new2 address | The second browser has logged the account out everywhere | 60 s |
| 40 | Session ends while idle | Wait 90 seconds on the Terms question | "Log in or sign up" with "Your session ended. Sign in again to continue." and the new2 address already in "Email address" | 100 s |
| 41 | Session ends mid-action | Look | "Create an account", "This email already has an account." and "Log in instead" are not shown, and no code was sent | 5 s |
| 42 | Session ends mid-action | Set up PHONE-SIGN-IN new2 as far as the Terms question and tick the box | The box is ticked and "Agree and continue" is bright | 60 s |
| 43 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 44 | Session ends mid-action | Tap "Agree and continue" | The phone ends signed out: "Log in or sign up" with "Your session ended. Sign in again to continue.", or first "AGI Cloud sign-in could not finish". Write which | 90 s |
| 45 | Input limits | Tap the x ("Close Cloud sign in") | A chat in Local mode | 5 s |
| 46 | Input limits | Set up PHONE-WELCOME | "Log in or sign up" with a faded "Continue" | 120 s |
| 47 | Input limits | Type `qa` | "Continue" is bright | 3 s |
| 48 | Input limits | Tap "Continue" | Red words "Enter a valid email address." | 5 s |
| 49 | Input limits | Clear the field | The field is empty and "Continue" is faded | 3 s |
| 50 | Input limits | Type three spaces | "Continue" stays faded | 2 s |
| 51 | Input limits | Type `مرحبا😀<b>` after the spaces | The characters show as typed | 3 s |
| 52 | Input limits | Tap "Continue" | "Enter a valid email address." | 5 s |
| 53 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 54 | Offline | Set up PHONE-SIGN-IN new with the gate still offline | The code is accepted, then "AGI Cloud sign-in could not finish", "Could not confirm your age for AGI Cloud. Retry to continue.", "Try again", "Continue in Local Mode" and "Log out" | 90 s |
| 55 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 56 | Offline | Tap "Try again" | The chat screen, or the Terms question if this account never agreed | 20 s |
| 57 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 58 | Refresh | Tap the AGI icon | The app opens signed in on the chat screen, with no half-made account screen | 15 s |

### Pass

A new person goes from an address to a signed-in app once, the Terms question cannot be skipped, and every error screen has a way out.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which screen, and the Terminal lines of the web server at that time.

### Reset

1. Set up PHONE-LOG-OUT.
2. Delete the new test users in the sign-in service only if a person asks.

## Flow MOBILE-FIRSTRUN-03: Sign in again, with a password or a code, and recover

Covers: `mobile:/login`, `panel:mobile/mobile-sign-in`, `mobile:/reset-password`, `dialog:mobile/step-up`

First run: to confirm

### Preconditions and visual anchors

- Start: "Log in or sign up", signed out (Settings, "Cloud"). Onboarding was finished on this phone.
- State: `lane-mobile` exists. `agi-dev-new2+clerk_test@example.com` from flow 02 has a password; if the sign-in service asks for none, steps 15 to 21 are BLOCKED.
- Anchors ("More sign-in options" opens the sign-in service's own form in the same card, with a back arrow): "Log in or sign up"; "Continue with Google" and "Continue with GitHub" (other builds can offer more), on iPhone also Apple's "Continue with Apple"; "or"; "Email address"; "Continue"; "By continuing, you agree to the Terms of Use and acknowledge the Privacy Policy."; "More sign-in options".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | The anchors above; write the providers shown | 10 s |
| 2 | Tap "Continue with Google"; BLOCKED without internet | The button says "Opening…" and the phone's sign-in sheet opens | 10 s |
| 3 | Tap "Cancel" on the sheet | "Log in or sign up" again with no red line | 5 s |
| 4 | Tap "Email address" | The keyboard opens in the field | 3 s |
| 5 | Type `agi-dev-lane-mobile+clerk_test@example.com` | The address is in the field | 3 s |
| 6 | Tap "Continue" | "Check your email" with "Enter the code sent to" the address, or "Enter your password". Write which, the account decides it | 15 s |
| 7 | Tap "Use an email code instead" when "Enter your password" shows | "Check your email" | 10 s |
| 8 | Tap "Send a new code" | The screen stays with no red line | 10 s |
| 9 | Type `424242` | It goes on by itself and the chat opens signed in; close "Protect AGI with App Lock" with "Skip for now" and "Start a task, then step away" with its x | 20 s |
| 10 | Tap "Log out" at the bottom of Settings, reached with the menu button | A question "Log out" with "Log out of agi-dev-lane-mobile+clerk_test@example.com on this device?", "Cancel" and "Log out" | 10 s |
| 11 | Tap "Log out" in the question | Signed out; the account rows are gone | 15 s |
| 12 | Tap "Cloud" at the top of Settings | "Log in or sign up" with "Continue as agi-dev-lane-mobile+clerk_test@example.com" and "Not you?" under the providers | 10 s |
| 13 | Tap "Not you?" ("Not you? Forget the address on this device") | "Continue as" and "Not you?" are gone | 3 s |
| 14 | Type `agi-dev-new2+clerk_test@example.com` | The address is in the field | 3 s |
| 15 | Tap "Continue" | "Enter your password", the address, "Password" with the grey words "Your password" and "Show", a faded "Continue", "Use an email code instead", "Use a different email" and "Forgot password or try another way" | 15 s |
| 16 | Tap "Show" ("Show password") | The word becomes "Hide" | 3 s |
| 17 | Tap "Hide" ("Hide password") | The word is "Show" again | 2 s |
| 18 | Tap "Use a different email" | "Log in or sign up" with the address still in the field | 10 s |
| 19 | Tap "Continue" | "Enter your password" | 15 s |
| 20 | Tap "Forgot password or try another way" | The sign-in service's own form, and under it "New to AGI?" with "Create an account" | 10 s |
| 21 | Tap "Create an account" | The app's own "Create an account": providers, "OR", "Email address", a faded "Continue", "Already have an account?" with "Log in" ("Already have an account? Log in"), and "By signing up, you agree to the Terms of Use and acknowledge the Privacy Policy." | 5 s |
| 22 | Tap "Log in" | "Log in or sign up" | 5 s |
| 23 | Tap the x at the top right ("Close Cloud sign in") | A chat in Local mode | 5 s |
| 24 | Run `xcrun simctl openurl booted agiworkforce:///reset-password` (Android: `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///reset-password`) | "Recover your AGI account", "Password recovery opens in your AGI web account.", "Open Web Account", "Lost Your Email or Two-Factor Device?" and "Back to Sign In" | 10 s |
| 25 | Tap "Open Web Account" | A message "Could not open account recovery" with "Visit agiworkforce.com/login in your browser and choose Forgot password." (local address) | 5 s |
| 26 | Tap "OK" | The recovery screen | 3 s |
| 27 | Tap "Lost Your Email or Two-Factor Device?" | "Could not open account recovery" with "Visit agiworkforce.com/recover in your browser." | 5 s |
| 28 | Tap "OK" | The recovery screen | 3 s |
| 29 | Tap "Back to Sign In" | "Log in or sign up" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 31 | Loading | Set up PHONE-SIGN-IN lane-mobile | After the code, a ring with "Checking your AGI Cloud access…" and "Continue in Local Mode", then the chat | 120 s |
| 32 | Loading | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 33 | Repeated press | Set up PHONE-LOG-OUT | Signed out | 30 s |
| 34 | Repeated press | Tap "Cloud" at the top of Settings | "Log in or sign up" with "Continue as" | 10 s |
| 35 | Repeated press | Rapid-tap "Not you?" | "Continue as" is gone and the screen stays | 5 s |
| 36 | Repeated press | Type `agi-dev-lane-mobile+clerk_test@example.com` | The address is in the field | 3 s |
| 37 | Repeated press | Triple-tap "Continue" | The button shows a ring at the first tap; one code or password screen | 15 s |
| 38 | Repeated press | Rapid-tap "Send a new code" on "Check your email" | The screen stays; at most one red line. Write it if it is "Too many attempts. Try again later." | 15 s |
| 39 | Session ends while idle | Look | The screen names no signed-in account: a signed-out person has no session that could end here | 5 s |
| 40 | Session ends mid-action | Type `424` | Three digits in "6-digit code" | 3 s |
| 41 | Session ends mid-action | Set up PHONE-BACKGROUND | The phone’s home screen | 5 s |
| 42 | Session ends mid-action | Wait 2 minutes | Time passes | 125 s |
| 43 | Session ends mid-action | Tap the AGI icon | The same "Check your email" with "424" still in the field | 5 s |
| 44 | Input limits | Clear "Verification code" | The field is empty and "Continue" is faded | 3 s |
| 45 | Input limits | Type `000000` | At the sixth digit: "That code is incorrect. Check the latest email and try again." | 10 s |
| 46 | Input limits | Tap "Use a different email" | "Log in or sign up" | 5 s |
| 47 | Input limits | Clear the address field | The field is empty and "Continue" is faded | 3 s |
| 48 | Input limits | Type `مرحبا😀<b>` | The characters show as typed | 3 s |
| 49 | Input limits | Tap "Continue" | "Enter a valid email address." and the characters stay | 5 s |
| 50 | Input limits | Clear the address field | The field is empty | 3 s |
| 51 | Input limits | Type `nobody-74+clerk_test@example.com` | The address is in the field | 3 s |
| 52 | Input limits | Tap "Continue" | An address with no account goes to "Check your email" to make one | 15 s |
| 53 | Input limits | Tap "Use a different email" | "Log in or sign up" | 10 s |
| 54 | Input limits | Type `agi-dev-new2+clerk_test@example.com` | The address is in the field | 3 s |
| 55 | Input limits | Tap "Continue" | "Enter your password" | 15 s |
| 56 | Empty | Look | "Continue" is faded while "Your password" is empty | 2 s |
| 57 | Input limits | Type `wrong-password-74` | Dots in the field | 3 s |
| 58 | Input limits | Tap "Continue" | "The email and password do not match. Try again." | 10 s |
| 59 | Error | Tap "Use an email code instead" | "Check your email" | 10 s |
| 60 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 10 s |
| 61 | Error | Type `424242` | "AGI Cloud sign-in could not finish", "Could not confirm your age for AGI Cloud. Retry to continue.", "Try again", "Continue in Local Mode", "Log out" | 30 s |
| 62 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 63 | Offline | Tap "Try again" | The same screen and sentence. A phone with no network at all also shows "You're offline. Local chats still work on this device."; BLOCKED here, never turn Wi-Fi off | 20 s |
| 64 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 65 | Offline | Tap "Try again" | The chat screen, signed in | 20 s |
| 66 | Refresh | Set up PHONE-LOG-OUT | Signed out | 30 s |
| 67 | Refresh | Tap "Cloud" at the top of Settings | "Log in or sign up" with "Continue as" | 10 s |
| 68 | Refresh | Tap "Continue as agi-dev-new2+clerk_test@example.com" | "Enter your password" | 15 s |
| 69 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 70 | Refresh | Tap the AGI icon | The chat screen in Local mode, signed out: the half-done sign-in is not kept | 10 s |

### Pass

Each way in ends signed in or with a red sentence and a way to go on, one press sends once, and the address is never lost on an error.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the provider buttons seen and whether it was the code or password screen.

### Reset

1. Set up PHONE-LOG-OUT. Set up FRESH-APP if the remembered address should be gone.
2. Set up GATE-NORMAL.

## Flow MOBILE-FIRSTRUN-04: Turn on App Lock and see the screens for trouble

Covers: `panel:mobile/continuity-intro`, `panel:mobile/app-lock-offer`, `dialog:mobile/app-lock-overlay`, `dialog:mobile/account-access-notice`, `panel:mobile/secure-storage-unavailable`, `panel:mobile/frame-app-error`, `panel:mobile/frame-auth-error`, `panel:mobile/frame-public-error`, `panel:mobile/frame-root-error`, `panel:mobile/frame-root-not-found`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up FRESH-APP and finish the age and welcome pages. The phone has Face ID or a fingerprint enrolled (simulator: Features, Face ID, Enrolled) and a screen lock.
- State: App Lock is off and was never offered on this install. Gate on Normal.
- Anchors: a sheet with an x at the top right, "Protect AGI with App Lock", "Turn on App Lock" and "Skip for now".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SIGN-IN lane-mobile, and stop at the App Lock dialog | "Protect AGI with App Lock" | 60 s |
| 2 | Look | On iPhone "Use Face ID, Touch ID, or your device passcode when opening AGI.", on Android "Use your fingerprint, face unlock, or screen lock when opening AGI." | 3 s |
| 3 | Tap "Turn on App Lock" | The button says "Confirming…" and the phone asks to authenticate ("Turn On AGI App Lock") | 5 s |
| 4 | Choose a matching face or finger | The dialog closes and the app is usable | 10 s |
| 5 | Set up PHONE-BACKGROUND | The phone’s home screen | 5 s |
| 6 | Tap the AGI icon | "Locked" and "Authenticate to continue" over the app, and the phone asks to authenticate by itself | 5 s |
| 7 | Choose a matching face or finger | The same screen as before, nothing lost | 10 s |
| 8 | Set up PHONE-BACKGROUND | The phone’s home screen | 5 s |
| 9 | Tap the AGI icon | The phone asks to authenticate | 5 s |
| 10 | Tap "Cancel" on the phone's question | "Locked", "Authenticate to continue", "Unlock" and "Can’t unlock? Reset app lock" | 5 s |
| 11 | Tap "Can’t unlock? Reset app lock" ("Reset app lock") | "Erase AGI data on this device?" with "Local chats, memory, settings and downloaded models are deleted and you are signed out. Cloud chats stay in your account.", "Cancel" and "Erase and reset" | 5 s |
| 12 | Tap "Cancel" | "Locked" again | 3 s |
| 13 | Tap "Unlock" | The phone asks to authenticate | 5 s |
| 14 | Choose a matching face or finger | The app is back | 10 s |
| 15 | Run `xcrun simctl openurl booted agiworkforce:///settings/capabilities` (Android: `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///settings/capabilities`) | "Capabilities" with a row "Tasks" | 10 s |
| 16 | Tap "Tasks" | A sheet over Settings: "Start a task, then step away", "AGI Cloud keeps working while you’re away.", "Ask in any chat", "Get told when it’s ready", "Open it anywhere" and a blue "Start a chat" ("Start a chat in AGI Cloud"). On a plan without tasks: "Multi-step tasks aren’t included in your plan." and "Close" instead | 10 s |
| 17 | Tap the x ("Close") | "Capabilities" | 5 s |
| 18 | Tap "Tasks" | The sheet again | 5 s |
| 19 | Tap "Start a chat" | A new chat in AGI Cloud | 10 s |
| 20 | Run `xcrun simctl openurl booted agiworkforce:///no-such-page` (Android: the same `adb` command with `/no-such-page`) | "404", "Page Not Found", "The page you are looking for does not exist." and "Go Home" ("Go to home screen") | 10 s |
| 21 | Tap "Go Home" | The chat screen | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up PHONE-WELCOME | "Log in or sign up" | 120 s |
| 23 | Loading | Set up PHONE-SIGN-IN lane-mobile, and stop at the App Lock dialog | "Protect AGI with App Lock" | 60 s |
| 24 | Loading | Tap "Turn on App Lock" | The phone asks to authenticate | 5 s |
| 25 | Loading | Wait 10 seconds without answering | The button stays "Confirming…" | 12 s |
| 26 | Repeated press | Tap "Cancel" on the phone's question | The dialog stays and the button reads "Turn on App Lock" again | 5 s |
| 27 | Repeated press | Triple-tap "Turn on App Lock" | One phone question, not three | 5 s |
| 28 | Repeated press | Tap "Cancel" on the phone's question | The dialog is back | 5 s |
| 29 | Repeated press | Rapid-tap "Skip for now" | The dialog closes once and does not come back | 5 s |
| 30 | Session ends while idle | Tap the menu button | The side menu opens | 3 s |
| 31 | Session ends while idle | Tap "Settings" | The Settings page | 3 s |
| 32 | Session ends while idle | Tap "Safety" | A switch "App Lock", off | 5 s |
| 33 | Session ends while idle | Tap the "App Lock" switch | The phone asks to authenticate | 5 s |
| 34 | Session ends while idle | Choose a matching face or finger | The switch is on | 10 s |
| 35 | Session ends while idle | Set up PHONE-BACKGROUND | The phone’s home screen | 5 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 37 | Session ends while idle | Tap the AGI icon | The lock and the phone's question | 5 s |
| 38 | Session ends while idle | Choose a matching face or finger | The app, then within 90 seconds "Log in or sign up" with "Your session ended. Sign in again to continue."; no other account's data shows | 100 s |
| 39 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | Signed in again | 90 s |
| 40 | Session ends mid-action | Open the "Tasks" sheet as in step 16 | "Start a task, then step away" | 10 s |
| 41 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 42 | Session ends mid-action | Wait 90 seconds without touching the phone | "Log in or sign up" with "Your session ended. Sign in again to continue." replaces the sheet | 100 s |
| 43 | Input limits | Look at the "Tasks" sheet of step 16 | Buttons only, nothing to type into, so there is no input limit | 10 s |
| 44 | Empty | Set up PHONE-BACKGROUND | The phone’s home screen | 5 s |
| 45 | Empty | Tap the AGI icon | The phone asks to authenticate | 5 s |
| 46 | Empty | Tap "Cancel" on the phone's question | Only the fingerprint, "Locked", "Authenticate to continue", "Unlock" and the reset words; nothing of the app shows behind | 10 s |
| 47 | Error | Look for "Something went wrong", "Sign-in could not continue" or "Setup could not continue" after a crash | BLOCKED: nothing makes the app crash on purpose. Each has "Try Again" ("Retry", or "Try again" on the first) and "Go Back" ("Go back") | 5 s |
| 48 | Error | Look for "Secure storage unavailable" or "The app is taking longer to open" at start | BLOCKED on a simulator. The first says "Nothing has been deleted; unlock this device and try again.", the second "Try again to restart the app."; both have "Try again", which reads "Restarting" while it restarts | 5 s |
| 49 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 10 s |
| 50 | Offline | Set up PHONE-BACKGROUND | The phone’s home screen | 5 s |
| 51 | Offline | Tap the AGI icon | The phone asks to authenticate | 5 s |
| 52 | Offline | Choose a matching face or finger | Unlock works with no server | 10 s |
| 53 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 5 s |
| 54 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 10 s |
| 55 | Refresh | Tap the AGI icon | "Locked" and the phone's question come first, the app only after a match | 10 s |
| 56 | Refresh | Tap "Cancel" on the phone's question | "Locked" | 5 s |
| 57 | Refresh | Tap "Can’t unlock? Reset app lock" | "Erase AGI data on this device?" | 5 s |
| 58 | Refresh | Tap "Erase and reset" | The app restarts and asks "Your age"; App Lock is off | 60 s |

### Pass

App Lock is offered once, covers the app whenever it comes back, its reset erases only after a question, and the trouble screens always offer a way out.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the lock type of the phone and whether the offer showed.

### Reset

1. Set up FRESH-APP. This turns App Lock off and removes the test data.
2. Set up GATE-NORMAL.

## Flow MOBILE-FIRSTRUN-05: Needs more than this Mac

Covers: `mobile:/age-gate`, `mobile:/onboarding`, `panel:mobile/first-run-disclosure`, `panel:mobile/age-refused`, `mobile:/index`, `mobile:/`, `mobile:/app/index`, `panel:mobile/button`, `mobile:/login`, `panel:mobile/mobile-sign-up`, `panel:mobile/sign-up-password-step`, `panel:mobile/account-age-check`, `panel:mobile/mobile-sign-in`, `mobile:/reset-password`, `dialog:mobile/step-up`, `panel:mobile/idle-account-cover`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile, on the screen each step names.
- State: Each step needs an account a person must change, a phone without a local model, or a service that fails. Without it, write BLOCKED with what is missing.
- Anchors: the words each step quotes.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap "Continue as" for an account a person has deleted | "No account uses this email." with "Create an account instead" | 15 s |
| 2 | Tap "Create an account instead" | "Create an account" | 5 s |
| 3 | Type the address of a suspended account | The address is in the field | 3 s |
| 4 | Tap "Continue" | "This account is suspended. You can appeal if you think this is a mistake." with "Appeal this suspension" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Look at a button that is working, with a screen reader on | A button with a ring is read as "Loading..." | 10 s |
| 6 | Repeated press | Look for "Continue with another sign-up method" after a provider sign-up fails | One link; it opens the sign-in service's form, with "Already have an account?" and "Log in" under it | 30 s |
| 7 | Session ends while idle | Set up PHONE-SIGN-IN with a suspended account | A full screen "This account is suspended" with the server's reason, "Appeal this suspension", "When accounts are suspended" and "Sign out" | 30 s |
| 8 | Session ends mid-action | Tap "Sign out" on that screen | Signed out | 15 s |
| 9 | Input limits | Set up PHONE-SIGN-IN with an account that gave an age under 18 on the web | "Age requirement", "This account gave an age under 18, so AGI Cloud stays closed to it.", "Log out", "Account data and deletion" and "Continue in Local Mode" | 30 s |
| 10 | Empty | Look at the welcome page on a phone that can run no local model | "Continue without an account" with "You can look around, but no AI model runs on this device."; a tap opens a chat with "No compatible local models" and "Tap to use AGI Cloud instead." | 10 s |
| 11 | Error | Look for a failed model download | Red words, "Try again" ("Try download again") and "Continue to chat"; "Try again" starts the download again | 30 s |
| 12 | Error | Look for "Confirm it is you" after a protected action in Settings, "Security and login" | A field with "Cancel" and "Confirm"; as the account allows, "Email me a code instead", "Use a backup code instead", "Use your authenticator app instead", "Send code", "Sign in again" or "Try again" | 30 s |
| 13 | Offline | Tap "Continue" on sign-in with the whole network off on a real phone | "Could not reach the server. Check your connection and try again." | 20 s |
| 14 | Refresh | Set up PHONE-KILL while "Confirm it is you" shows | AGI Mobile is gone from the list of open apps | 10 s |
| 15 | Refresh | Tap the AGI icon | The app opens with no confirmation dialog and nothing was changed | 15 s |
| 16 | Offline | Tap "Sign out after inactivity" in Settings, "Security and login", until it reads "15 minutes" | "15 minutes" | 20 s |
| 17 | Offline | Set up PHONE-OFFLINE on a real phone with a Cloud chat open, and leave the phone untouched | "We could not log you out yet", "your account is hidden until you are logged out", "Retry" and "Continue in Local"; no chat, name or word of the account shows | 1000 s |
| 18 | Offline | Tap "Retry" | "Logging you out" ("Loading..."), then the same words again | 20 s |
| 19 | Refresh | Set up PHONE-RESTART from `settings-account-and-security.md` | The same screen comes before anything of the account shows | 40 s |
| 20 | Offline | Tap "Continue in Local" | A Local chat that works; "Cloud" in Settings brings the screen back | 10 s |
| 21 | Offline | Set up PHONE-ONLINE | "Logged out" with "You were logged out after 15 minutes without use, as your security settings ask." | 90 s |

### Pass

Every step that could be run shows what it says; a step that could not be run is written BLOCKED with what was missing, never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write which service, device or account was used.

### Reset

1. Delete any chat, file or setting these steps made, and sign out of any account used only here.
