# Phone settings: account, security, passkeys, delete the account

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Account pages of AGI Mobile, Security and login, Safety and Age, and deleting an account. The Workspace page is in `settings-workspace.md`; data pages are in `settings-privacy-and-data.md`; the sign-in screens are in `first-run-sign-in-and-age.md`. Rows marked "Web" open pages of the test server; when an address starts with `https://agiworkforce.com`, stop: the build is an old one. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/settings/account`
- `mobile:/settings/cloud-account`
- `panel:mobile/account-index`
- `panel:mobile/cloud-account-index`
- `mobile:/settings/account-security`
- `panel:mobile/account-security-index`
- `dialog:mobile/change-password`
- `panel:mobile/security-recommendation`
- `dialog:mobile/passkeys-section`
- `mobile:/settings/safety-security`
- `mobile:/settings/age`
- `panel:mobile/safety-security-index`
- `panel:mobile/common`
- `dialog:mobile/two-factor-section`
- `panel:mobile/workspace-mfa-banner`
- `dialog:mobile/device-accounts-card`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-SETTINGS.** Do PHONE-LINK settings. It opens the Settings page from every screen.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-CONFIRM.** When "Confirm it is you" shows, tap "Send code" if it is there, type `424242` in the code field and tap "Confirm". Test accounts get no mail.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.

## Flow MOBILE-SETACCT-01: Read the account, change the name, copy the ID and export the data

Covers: `mobile:/settings/account`, `mobile:/settings/cloud-account`, `panel:mobile/account-index`, `panel:mobile/cloud-account-index`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, row "Account", signed in as `lane-mobile` in Cloud mode. Set up PHONE-STACK and PHONE-SIGN-IN lane-mobile first. Gate on Normal.
- State: Write the display name before you start. The phone has at least one photo.
- Anchors: the title "Account"; a card with a round picture, a name and a small pencil on the picture; a row "Account details" with the address.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SETTINGS | "Settings" with "Account" as the first row | 5 s |
| 2 | Tap "Account" | The page "Account": a card with the round picture, the name and the address, then "Account details" with the address, "Plan" with "Ultra", "Usage", "Age" with "18 or older", and "Workspace" | 10 s |
| 3 | Tap the card, beside the picture (read aloud "Edit profile") | The page "Profile" | 5 s |
| 4 | Tap the back arrow ("Go back") | "Account" | 3 s |
| 5 | Tap "Plan" | The page "Plan" with "Current plan" | 5 s |
| 6 | Tap the back arrow ("Go back") | "Account" | 3 s |
| 7 | Tap "Usage" | The page "Usage" | 5 s |
| 8 | Tap the back arrow ("Go back") | "Account" | 3 s |
| 9 | Tap "Account details" | The page "Account details": a picture, the name with a pencil, "Email" with the address, "Current session" "Active", "Last synced" with a date and time | 5 s |
| 10 | Scroll down | "Copy User ID" with eight characters and "…", "Log out", "Your AGI Cloud data", "Export Cloud Data" with "JSON", and under "Danger Zone" a red "Delete Account". No "Copy Organization ID": this account is in no workspace | 3 s |
| 11 | Tap "Copy User ID" | The row reads "Copied!" with a tick for 2 seconds, then "Copy User ID" | 3 s |
| 12 | Tap "Log out" | A question "Log out" with "Log out of", the address and "on this device?" | 3 s |
| 13 | Tap "Cancel" | The question closes; the row reads "Log out", not "Logging out…" | 3 s |
| 14 | Tap "Email" | "Change your email" with "To change", the address and ", continue to AGI Workforce on the web.", "Cancel" and "Continue" | 3 s |
| 15 | Tap "Cancel" | The question closes and no browser opened | 3 s |
| 16 | Tap "Email" | The question shows again | 3 s |
| 17 | Tap "Continue" | The phone's browser opens the account page of `localhost:3000`, or its sign-in page when that browser is not signed in | 15 s |
| 18 | Switch to AGI Mobile | "Account details" with the same address | 5 s |
| 19 | Tap the name ("Edit display name") | A field with the name, "Save" faded, and "Cancel" | 3 s |
| 20 | Tap "Cancel" | The name with its pencil again, unchanged | 3 s |
| 21 | Tap the name ("Edit display name") | The field with the name | 3 s |
| 22 | Clear the field "Display name" | "Save" stays faded | 3 s |
| 23 | Type `QA Phone Name` | "Save" is bright | 3 s |
| 24 | Tap "Save" | "Saving…", then the new name with its pencil | 10 s |
| 25 | Tap the picture ("Change profile photo") | The phone's photo picker | 5 s |
| 26 | Choose a photo | The picker closes; within 20 seconds the round picture shows the photo | 20 s |
| 27 | Set up PHONE-LINK settings/account | The card shows the new photo and "QA Phone Name" | 5 s |
| 28 | Tap the pencil on the picture ("Change profile photo") | The phone's photo picker | 5 s |
| 29 | Tap "Cancel" in the picker | "Account" with the photo you chose before | 3 s |
| 30 | Tap "Account details" | "Account details" | 5 s |
| 31 | Tap "Export Cloud Data" | "Exporting…", then the phone's share sheet with one ".json" file. When the server left something out: "Your export is incomplete" with "Cancel" and "Save what's included"; write what it names | 60 s |
| 32 | Close the share sheet | The row reads "Export Cloud Data" again, with no message | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 34 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 35 | Loading | Set up PHONE-LINK settings/account | The name, "Plan" and every other row; "Plan" may turn a ring for a moment and then reads "Ultra". No empty page | 40 s |
| 36 | Repeated press | Set up PHONE-LINK settings/cloud-account | "Account details" | 5 s |
| 37 | Repeated press | Tap the name ("Edit display name") | The field opens | 3 s |
| 38 | Repeated press | Type ` 2` | The field reads "QA Phone Name 2" | 3 s |
| 39 | Repeated press | Rapid-tap "Save" | "Saving…" for about 5 seconds, then the name "QA Phone Name 2"; the list on the gate's page has one new line "PATCH /api/me" | 20 s |
| 40 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 41 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 42 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | Signed in again | 90 s |
| 43 | Session ends mid-action | Set up PHONE-LINK settings/cloud-account | The details page | 5 s |
| 44 | Session ends mid-action | Tap the name ("Edit display name") | The field opens | 3 s |
| 45 | Session ends mid-action | Type ` half` | The field reads "QA Phone Name 2 half" | 3 s |
| 46 | Session ends mid-action | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 47 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 48 | Input limits | Set up PHONE-LINK settings/cloud-account | The name is "QA Phone Name 2": " half" was not saved and is not kept | 5 s |
| 49 | Input limits | Tap the name ("Edit display name") | The field opens | 3 s |
| 50 | Input limits | Clear the field "Display name" | "Save" is faded, so an empty name cannot be saved | 3 s |
| 51 | Input limits | Paste a text of 130 letters | The field holds 120 of them and takes no more | 3 s |
| 52 | Input limits | Clear the field "Display name" | "Save" is faded | 3 s |
| 53 | Input limits | Type `<b>QA</b> 😀 سلام` | The characters stand as typed | 3 s |
| 54 | Input limits | Tap "Save" | The name reads `<b>QA</b> 😀 سلام`, with the tags as text and nothing bold | 10 s |
| 55 | Empty | Not applicable: a signed-in account always has these rows; with no name set the page reads "AGI Cloud account" instead of a blank. | - | - |
| 56 | Error | Tap the name ("Edit display name") | The field opens | 3 s |
| 57 | Error | Type ` x` | "Save" is bright | 3 s |
| 58 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 59 | Error | Tap "Save" | "Could not save your account name. Try again." under the field, which keeps your words | 20 s |
| 60 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 61 | Error | Tap "Save" | The name ends in " x" and the red line is gone | 10 s |
| 62 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 63 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 64 | Offline | Tap "Export Cloud Data" | "Export failed" with "AGI could not create your Cloud data export. Check your connection and try again." | 40 s |
| 65 | Offline | Tap "OK" | The message closes and the row reads "Export Cloud Data" | 3 s |
| 66 | Offline | Tap the picture ("Change profile photo") | The photo picker | 5 s |
| 67 | Offline | Choose a photo | "Photo may not have synced" with "The account photo could not be synced across devices. Check your connection and try again.": the picture went to the sign-in service, which the gate does not cut, and not to our server | 30 s |
| 68 | Offline | Tap "OK" | The message closes | 3 s |
| 69 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 70 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 71 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again in Cloud mode, still signed in | 40 s |
| 72 | Refresh | Set up PHONE-LINK settings/cloud-account | The name still ends in " x" | 10 s |
| 73 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; stop here without it) | The bar "You're offline. Local chats still work on this device." | 20 s |
| 74 | Offline | Tap "Log out" | The question "Log out" | 3 s |
| 75 | Offline | Tap "Log out" in the question | "Logged out on this phone" with "AGI Cloud could not be reached to confirm it, so this phone may stay in your list of signed-in devices. You can remove it there from another device." | 60 s |
| 76 | Offline | Tap "OK" | AGI Mobile is in Local mode and the account rows are gone | 3 s |
| 77 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 78 | Offline | Set up PHONE-RESTART | AGI Mobile starts signed out. It must not open signed in to the account that logged out | 40 s |
| 79 | Offline | Wait 30 s with the app open | Still signed out: the account does not come back after a moment | 40 s |
| 80 | Offline | Set up PHONE-SIGN-IN lane-mobile | Signed in again, for the reset | 90 s |

### Pass

The account pages showed this account's own name, address and plan, one press saved one name, a failed save kept the typed words, and the export reached the share sheet or said why not.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Add the last five lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL. Tap the name, type the name you wrote at the start, tap "Save". Run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-SETACCT-02: Look after security, devices and sign-out on Security and login

Covers: `mobile:/settings/account-security`, `panel:mobile/account-security-index`, `dialog:mobile/change-password`, `panel:mobile/security-recommendation`, `dialog:mobile/passkeys-section`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "Security and login", signed in as `lane-mobile` in Cloud mode, gate on Normal. A browser on the Mac is also signed in as `lane-mobile` (Set up SIGN-IN lane-mobile).
- State: "Sign out after inactivity" reads "Never" and "Lockdown mode" is off. If not, set them so first. The browser stays open.
- Anchors: the title "Security and login"; a row "Passkeys and security keys"; a part "Sessions"; a red "Log out of all devices".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 2 | Tap "Security and login" | The page "Security and login". Under "Sign-in methods" one row for each way this account signs in, with "Last used" and a date, or "Linked" | 10 s |
| 3 | Look | At the top "Security recommendations" with "Review where you're logged in" and "Log out of devices you don't recognize", because the browser is signed in too | 10 s |
| 4 | Tap "Review where you're logged in" | The page moves down to "Sessions" with a row for this phone, ending in "(this device)", and a row for the Mac's browser, each with "Active now" or a time such as "5m ago" | 3 s |
| 5 | Tap the browser's row | "Sign out this device?" with the row's words and "will lose access to your AGI account immediately.", "Cancel" and "Sign out" | 3 s |
| 6 | Tap "Cancel" | The question closes and the browser's row is still there | 3 s |
| 7 | Tap the browser's row | "Sign out this device?" | 3 s |
| 8 | Tap "Sign out" | "Signing out…" on the row, then the row is gone and "Security recommendations" too | 15 s |
| 9 | Tap "Sign out after inactivity" | "Saving…", then "15 minutes" | 10 s |
| 10 | Tap "Sign out after inactivity" | "Saving…", then "30 minutes". The next presses give "1 hour", "2 hours", "4 hours", "8 hours", "24 hours" and "Never" | 10 s |
| 11 | Tap "Passkeys and security keys" (it reads "0"; BLOCKED when it reads "Web", which opens the web page at once) | A page "Passkeys and security keys" with "No passkeys or security keys yet." and a row "Add a passkey or security key" with "Web" | 5 s |
| 12 | Tap "Add a passkey or security key" | The security page of `localhost:3000`, or its sign-in page: on iPhone in the phone's browser, on Android in a panel over the app | 15 s |
| 13 | Switch to AGI Mobile (Android: close the panel) | The page "Passkeys and security keys" | 5 s |
| 14 | Tap the back arrow ("Go back") | "Security and login" | 3 s |
| 15 | Tap "Set a password" | A dialog "Set a password" with "You sign in without a password now. Confirm it's you to set one.", "New password", "Confirm new password", "Cancel" and a faded "Set password" | 3 s |
| 16 | Tap "Cancel" | The dialog closes; the row still reads "Set a password" with "Set" | 3 s |
| 17 | Tap "Advanced Account Security" (Android only; an iPhone does not show the row) | A panel over the app with the security page of `localhost:3000`, or its sign-in page | 15 s |
| 18 | Close the panel (Android only) | "Security and login" | 3 s |
| 19 | Tap "Add or remove a sign-in method" (Android only) | The same web page in the panel | 15 s |
| 20 | Close the panel (Android only) | "Security and login" | 3 s |
| 21 | Tap "Open Web account" (Android only) | The panel with the account page of `localhost:3000`, or its sign-in page | 15 s |
| 22 | Close the panel (Android only) | "Security and login" | 3 s |
| 23 | Scroll to "Recent security activity" | "Sign-ins and account changes, newest first." and a line "Session revoke all" with a date and time for each SESSION-REVOKED of this account, equal lines joined with "×2" and so on | 10 s |
| 24 | Tap the switch "Lockdown mode" | It fades while it saves, then it is on; under it "Blocks connectors, web access, code execution and Deep Research." | 10 s |
| 25 | Tap the switch "Lockdown mode" | It fades while it saves, then it is off | 10 s |
| 26 | Tap the link "How account security works" at the bottom | A help article of `localhost:3000` in a browser panel | 15 s |
| 27 | Close the browser panel | "Security and login" | 3 s |
| 28 | Tap "Log out of all devices" | "Log out of all devices?" with "Every signed-in device, including this one, is signed out. You will need to sign in again.", "Cancel" and "Log out everywhere" | 3 s |
| 29 | Tap "Cancel" | The question closes and the phone is still signed in | 3 s |
| 30 | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 31 | Tap "Local" | "Profile" is the first row and "Security and login" is gone | 3 s |
| 32 | Set up PHONE-LINK settings/account-security | The page with a box and a button "Switch to AGI Cloud"; "Sign-in methods", "Sign out after inactivity" and "Devices" read "Cloud mode required" | 10 s |
| 33 | Tap "Switch to AGI Cloud" | The box is gone and the rows show their values | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 35 | Loading | Tap the back arrow ("Go back") | The Settings page | 5 s |
| 36 | Loading | Tap "Security and login" | "Checking…" on "Sign-in methods", "Passkeys and security keys", "Sign out after inactivity", "Devices" and "Activity"; each turns into its value after about 5 seconds, and "Lockdown mode" joins then | 40 s |
| 37 | Repeated press | Rapid-tap the switch "Lockdown mode" | One change: the switch fades for about 10 seconds and is then on | 30 s |
| 38 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 39 | Repeated press | Tap the switch "Lockdown mode" | The switch is off | 10 s |
| 40 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 41 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | Signed in again | 90 s |
| 42 | Session ends mid-action | Set up PHONE-LINK settings/account-security | "Security and login" | 10 s |
| 43 | Session ends mid-action | Tap "Set a password" | The dialog "Set a password" | 3 s |
| 44 | Session ends mid-action | Type `half-pass` in "New password" | Dots in the field | 3 s |
| 45 | Session ends mid-action | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." and the dialog is gone | 120 s |
| 46 | Session ends mid-action | Set up PHONE-SIGN-IN with-password | A chat; the account `with-password` has a password | 90 s |
| 47 | Input limits | Set up PHONE-LINK settings/account-security | The row reads "Change password" with "Change" | 10 s |
| 48 | Input limits | Tap "Change password" | A dialog "Change password" with "Your other signed-in sessions are signed out when the password changes.", "Current password", "New password", "Confirm new password" and its button faded | 3 s |
| 49 | Input limits | Type `1234567` in "New password" | "Use at least 8 characters." in red | 3 s |
| 50 | Input limits | Type `8` in "New password" | The red line is gone; the button stays faded | 3 s |
| 51 | Input limits | Type `other 😀<b>` in "Confirm new password" | "The new passwords do not match." and the button stays faded | 3 s |
| 52 | Input limits | Tap "Cancel" | The dialog closes and nothing was changed | 3 s |
| 53 | Empty | Scroll to "Recent security activity" | "No activity recorded yet" on an account whose devices were never logged out together; otherwise the lines of the step above | 10 s |
| 54 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 55 | Error | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 56 | Error | Tap "Security and login" | "Sign-in methods" reads "Unavailable"; "Passkeys and security keys", "Devices" and "Activity" read "Unavailable · Retry"; "Sign out after inactivity" reads "Unavailable" with a row "Could not load this setting. Retry loading it." and "Retry"; near the bottom the same words with "Retry lockdown" | 40 s |
| 57 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 58 | Error | Tap "Devices" | The list of devices | 15 s |
| 59 | Error | Tap "Activity" | The lines of activity, or "No activity recorded yet" | 15 s |
| 60 | Error | Tap "Passkeys and security keys" | "Checking…", then "0"; "Sign-in methods" shows its rows too | 15 s |
| 61 | Error | Tap the row with "Retry" under "Sign out after inactivity" | "Sign out after inactivity" shows its value and the row is gone | 15 s |
| 62 | Error | Tap the row with "Retry lockdown" | The switch "Lockdown mode" is there and the row is gone | 15 s |
| 63 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 64 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 65 | Offline | Tap "Sign out after inactivity" | "Saving…", then "Unavailable" with a row "The save could not be confirmed. Retry loading the setting before changing it." and "Retry" | 40 s |
| 66 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 67 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 68 | Offline | Tap the row with "Retry" | The value the server holds: the one from before the press | 15 s |
| 69 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 70 | Refresh | Set up PHONE-LINK settings/account-security | The same inactivity value, and "Lockdown mode" off | 15 s |

### Pass

Each row showed a real value or said it could not be read, only one device was signed out and only after the question, no password was changed, and every web row opened the test server.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the list of devices you saw.

### Reset

1. Set up GATE-NORMAL. As both accounts tap "Sign out after inactivity" until it reads "Never" and turn "Lockdown mode" off. Run `pnpm dev:accounts reset lane-mobile` and `pnpm dev:accounts reset with-password`.

## Flow MOBILE-SETACCT-03: Set the safeguards, App Lock and see the age

Covers: `mobile:/settings/safety-security`, `mobile:/settings/age`, `panel:mobile/safety-security-index`, `panel:mobile/common`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "Safety", signed in as `lane-mobile` in Cloud mode. On the iPhone simulator turn on Features, Face ID, Enrolled; on Android set a screen lock in the emulator first.
- State: "Reduce sensitive content" and "App Lock" are off.
- Anchors: the title "Safety"; a note "Content safeguards"; a switch "Reduce sensitive content"; a switch "App Lock".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 2 | Tap "Safety" | "Content safeguards" with "Stricter filtering, separate from device lock and permissions.", the switch "Reduce sensitive content" with "Filters clearly explicit and harmful requests in Local and Cloud chats.", the link "Learn more", "Device boundary", and the switch "App Lock" | 10 s |
| 3 | Tap the switch "Reduce sensitive content" | The switch is on | 10 s |
| 4 | Tap the switch "Reduce sensitive content" | The switch is off | 10 s |
| 5 | Tap "Learn more" | A help article about crisis resources, of `localhost:3000`, in a browser panel | 15 s |
| 6 | Close the browser panel | "Safety" | 3 s |
| 7 | Tap the switch "App Lock" | The phone asks for the face, finger or passcode with "Turn On AGI App Lock" | 5 s |
| 8 | Press the simulator's matching face (Features, Face ID, Matching Face) or enter the Android screen lock | The switch is on | 10 s |
| 9 | Tap the switch "App Lock" | The switch is off at once, without a question | 5 s |
| 10 | Set up PHONE-LINK settings/account | The "Account" page | 5 s |
| 11 | Tap "Age" | The page "Age" with "18 or older", "This service is for adults. You must be at least 18 years old to use it." and "AGI keeps only whether you meet the age, not your age." | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 13 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 14 | Loading | Set up PHONE-LINK settings/safety-security | "Reduce sensitive content" is faded with "Checking your account setting…" for about 5 seconds, then takes taps; "App Lock" takes taps from the start | 40 s |
| 15 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 16 | Repeated press | Rapid-tap the switch "App Lock" | One question from the phone | 5 s |
| 17 | Repeated press | Press Cancel in the phone's question | "App lock was not turned on" with "AGI could not confirm your device lock."; behind it the switch is off | 5 s |
| 18 | Repeated press | Tap "OK" | The message closes and no second one is behind it | 3 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 20 | Session ends while idle | Set up PHONE-LINK settings/account | "Sign in to AGI Cloud" with "Your plan and Cloud data need an account; Local Mode works without one." and "Sign in" | 10 s |
| 21 | Session ends while idle | Tap "Sign in" | "Log in or sign up" | 5 s |
| 22 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile, starting at "Email address" | Signed in; the app opens on the page "Account", the one that asked for the sign-in | 90 s |
| 23 | Session ends mid-action | Not applicable: both switches save as soon as they are tapped and the Age page only shows a value, so no unsaved work exists. | - | - |
| 24 | Input limits | Not applicable: these two pages have switches and fixed text and no field to type in. | - | - |
| 25 | Empty | Not applicable: both pages always show their own rows; an age that was never asked reads "Not set" and is not a blank page. | - | - |
| 26 | Error | Set up PHONE-LINK settings/safety-security | "Reduce sensitive content" takes taps | 10 s |
| 27 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 28 | Error | Tap the switch "Reduce sensitive content" | "Not saved" with "Reduce sensitive content could not be saved to your account. Check your connection and try again."; behind it the switch is off again | 30 s |
| 29 | Error | Tap "OK" | The message closes | 3 s |
| 30 | Error | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 31 | Error | Set up PHONE-LINK settings/safety-security | The switch is faded with "Could not load your account setting. Check your connection and open this page again." | 30 s |
| 32 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 33 | Error | Tap the back arrow ("Go back") | The page before | 3 s |
| 34 | Error | Set up PHONE-LINK settings/safety-security | "Reduce sensitive content" takes taps again | 15 s |
| 35 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 36 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 37 | Offline | Tap the switch "App Lock" | The phone's question: the lock needs no server | 5 s |
| 38 | Offline | Press the simulator's matching face, or enter the Android screen lock | The switch is on | 10 s |
| 39 | Offline | Tap the switch "App Lock" | The switch is off | 5 s |
| 40 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 41 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 42 | Refresh | Tap the switch "Reduce sensitive content" | The switch is on | 10 s |
| 43 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 44 | Refresh | Set up PHONE-LINK settings/safety-security | "Reduce sensitive content" is still on | 15 s |

### Pass

The safeguards switch saved to the account and survived a restart, App Lock turned on only after the phone confirmed it, and the age page showed no date of birth or number typed by you.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the phone's lock set-up.

### Reset

1. Set up GATE-NORMAL. Turn "Reduce sensitive content" and "App Lock" off.

## Flow MOBILE-SETACCT-04: Delete an account made for this test and take it back

Covers: `mobile:/settings/cloud-account`, `panel:mobile/cloud-account-index`

First run: to confirm

### Preconditions and visual anchors

- Start: WARNING: this flow schedules the deletion of an account. Use only an account made for it. Run `knowledge-base/70-qa/setup/web-local-kit/make-free-user.sh agi-dev-qadelete+clerk_test@example.com`, then Set up PHONE-SIGN-IN qadelete.
- State: Read the address under "Account details" before every delete step. It must be `agi-dev-qadelete+clerk_test@example.com`. Anything else: stop.
- Anchors: the page "Account details"; under "Danger Zone" a red row "Delete Account".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 2 | Tap "Account" | The Account page with the delete address | 5 s |
| 3 | Tap "Account details" | "Email" reads the delete address | 5 s |
| 4 | Scroll to "Danger Zone" | A red row "Delete Account"; "Check deletion status" stands there until the server has answered | 10 s |
| 5 | Tap "Delete Account" | A question "Delete Account" that begins "This schedules your AGI Cloud account, chats, projects, memory and artifacts for permanent deletion.", with "Cancel" and "Delete Account" | 3 s |
| 6 | Tap "Cancel" | The question closes; the row still reads "Delete Account" | 3 s |
| 7 | Tap "Delete Account" | The question shows again | 3 s |
| 8 | Tap "Delete Account" in the question | "Deleting…", then "Confirm it is you". Right after a sign-in the server may ask for no code and schedule at once; write which | 10 s |
| 9 | Set up PHONE-CONFIRM (BLOCKED when no code was asked for) | "Account deletion scheduled" with a sentence that names the deadline; behind it the phone is signed out | 40 s |
| 10 | Tap "OK" | "Log in or sign up", or a chat in Local mode. Write which | 5 s |
| 11 | Set up PHONE-SIGN-IN qadelete | Signed in: signing in does not cancel the deletion. Write any screen that speaks of it | 90 s |
| 12 | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 13 | Tap "Account" | "Account" with the delete address | 5 s |
| 14 | Tap "Account details" | "Account deletion scheduled" with "Cancellation deadline:", a date and "You can request cancellation before then." | 10 s |
| 15 | Scroll to "Danger Zone" | The row "Cancel Account Deletion". After the deadline it reads "Cancellation window closed"; when the server gives no protected way, "Protected cancellation unavailable. Refresh" | 5 s |
| 16 | Tap "Cancel Account Deletion" | "Cancel account deletion?" with "Keep deletion scheduled" and "Cancel deletion" | 3 s |
| 17 | Tap "Keep deletion scheduled" | The question closes; the row still reads "Cancel Account Deletion" | 3 s |
| 18 | Tap "Cancel Account Deletion" | The question shows again | 3 s |
| 19 | Tap "Cancel deletion" | "Cancelling…", then "Account deletion cancelled" with "Your account deletion was cancelled." | 20 s |
| 20 | Tap "OK" | The row reads "Delete Account" and the notice about the deletion is gone | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 22 | Loading | Tap the back arrow ("Go back") | "Account" | 5 s |
| 23 | Loading | Tap "Account details" | The danger row reads "Check deletion status" until the answer comes, then "Delete Account" | 40 s |
| 24 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 25 | Repeated press | Rapid-tap "Delete Account" | One question "Delete Account" | 3 s |
| 26 | Repeated press | Tap "Cancel" | No second question is behind it | 3 s |
| 27 | Session ends while idle | Set up SESSION-REVOKED (account qadelete) | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 28 | Session ends mid-action | Set up PHONE-SIGN-IN qadelete | A chat in Cloud mode | 90 s |
| 29 | Session ends mid-action | Set up PHONE-LINK settings/cloud-account | The details page | 5 s |
| 30 | Session ends mid-action | Tap "Delete Account" | The question is shown | 3 s |
| 31 | Session ends mid-action | Set up SESSION-REVOKED (account qadelete) | "Log in or sign up" with "Your session ended. Sign in again to continue."; nothing was scheduled | 120 s |
| 32 | Input limits | Not applicable: deleting asks with two buttons and, at most, a code field that belongs to the confirm dialog; there is no free text to fill. | - | - |
| 33 | Empty | Not applicable: the account this flow uses is new and empty already, and the page shows the same rows for it. | - | - |
| 34 | Error | Set up PHONE-SIGN-IN qadelete | A chat in Cloud mode | 90 s |
| 35 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 36 | Error | Set up PHONE-LINK settings/cloud-account | Under "Danger Zone" only "Could not check deletion status. Retry", so nothing can be deleted while the status is not known | 30 s |
| 37 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 38 | Error | Tap "Could not check deletion status. Retry" | The row turns into "Delete Account" | 15 s |
| 39 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 40 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 41 | Offline | Tap "Delete Account" | The question is shown | 3 s |
| 42 | Offline | Tap "Delete Account" in the question | "Could not confirm deletion scheduling" with "The scheduling outcome is unknown."; the phone stays signed in | 40 s |
| 43 | Offline | Tap "OK" | The row reads "Could not check deletion status. Retry" | 20 s |
| 44 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 45 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 46 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 47 | Refresh | Set up PHONE-LINK settings/cloud-account | No notice about a deletion, and "Delete Account" under "Danger Zone" | 15 s |

### Pass

Nothing was scheduled until the question was answered and the person confirmed, the deadline was shown, the deletion could be cancelled, and no other account was touched.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the address shown on "Account details".

### Reset

1. Set up GATE-NORMAL. If a deletion is still scheduled, cancel it with "Cancel Account Deletion", then "Cancel deletion". Log out with "Log out" and "Log out" again.

## Flow MOBILE-SETACCT-05: Needs more than this Mac

Covers: `mobile:/settings/account-security`, `dialog:mobile/two-factor-section`, `dialog:mobile/passkeys-section`, `panel:mobile/workspace-mfa-banner`, `dialog:mobile/device-accounts-card`

First run: to confirm

### Preconditions and visual anchors

- Start: A real phone, a Clerk set-up with authenticator apps, passkeys and several accounts on one phone, a workspace that requires two-factor sign-in, and a working mailbox.
- State: Write each step BLOCKED with what is missing. Only test accounts. Make a new account for the two-factor steps.
- Anchors: "Security and login" with a part "Two-factor sign-in"; "Switch account" on the Settings page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap "Set up authenticator app" on "Security and login" | "Confirm it is you", unless you signed in a moment ago | 30 s |
| 2 | Set up PHONE-CONFIRM | A sheet "Set up authenticator app" with a square code, a setup key, "Open authenticator app", "Copy setup key", the field "6-digit code", "Cancel" and "Turn on" faded | 30 s |
| 3 | Tap "Copy setup key" | The key is on the clipboard: pasting it in another app shows it | 3 s |
| 4 | Tap "Open authenticator app" | The phone's authenticator app with the new account, or "No authenticator app found" with "Copy the setup key and add it to your authenticator app by hand." | 10 s |
| 5 | Switch to AGI Mobile | The sheet with the same key | 5 s |
| 6 | Type the authenticator's code in "Authenticator code" | "Turn on" is bright | 3 s |
| 7 | Tap "Turn on" | "Save your backup codes" with "Save these now; each works once and they won't be shown again.", the codes, "Copy codes", "Save or share" and "I saved these codes" | 30 s |
| 8 | Tap "Copy codes" | The codes are on the clipboard | 3 s |
| 9 | Tap "Save or share" | The phone's share sheet with the codes | 5 s |
| 10 | Close the share sheet | The codes are still shown | 3 s |
| 11 | Tap "I saved these codes" | The sheet closes; "Authenticator app" reads "On", "Backup codes" reads "Ready", with "Generate new backup codes" and "Turn off two-factor" | 10 s |
| 12 | Tap "Generate new backup codes" | "Confirm it is you", then "Save your backup codes" with other codes than before | 30 s |
| 13 | Tap "I saved these codes" | The sheet closes | 3 s |
| 14 | Tap "Turn off two-factor" | "Turn off two-factor sign-in?" with "Cancel" and "Turn off" | 3 s |
| 15 | Tap "Cancel" | "Authenticator app" still reads "On" | 3 s |
| 16 | Tap "Turn off two-factor" | The question shows again | 3 s |
| 17 | Tap "Turn off" | "Confirm it is you", then "Authenticator app" reads "Off" with "Set up authenticator app" | 40 s |
| 18 | Tap "Remove" beside a passkey, on the page "Passkeys and security keys" | "Remove" with its name and "It can no longer sign in to your account.", "Cancel" and "Remove" | 5 s |
| 19 | Tap "Remove" in the question | "Confirm it is you" when it is asked for, "Removing…", then the passkey is gone. A key marked "Web" (read aloud "Manage", its name and "on the web") opens the web page instead | 40 s |
| 20 | Look at any page while the workspace requires two-factor | A banner "Your workspace requires two-factor authentication. Turn it on to keep using AGI." with "Turn on" | 15 s |
| 21 | Tap "Turn on" in the banner | iPhone: "Security and login". Android: a panel with the security page of the test server | 15 s |
| 22 | Tap "Switch account" on Settings, with two accounts on the phone | The page "Switch account": both accounts, a tick on the one in use, and "Add account" | 5 s |
| 23 | Tap the other account (read aloud "Switch to" and its address) | "Switching to" and the address over the page, then Settings with that account's name | 20 s |
| 24 | Tap "Add account" | "Log in or sign up"; the account in use stays signed in | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Look at "Security and login" opened with the gate on Slow | The part "Two-factor sign-in" is not there until its state is read, about 5 seconds, then it appears above "Sign-in methods" | 40 s |
| 26 | Repeated press | Tap "Turn on" five times fast | One set of backup codes | 30 s |
| 27 | Session ends while idle | Not applicable: ending the session is already checked on these pages in flow MOBILE-SETACCT-02. | - | - |
| 28 | Session ends mid-action | Set up SESSION-REVOKED with the setup sheet open | "Log in or sign up"; after signing in again "Authenticator app" reads "Off" | 120 s |
| 29 | Input limits | Type `ab-12 34567` in "Authenticator code" | The field reads "123456": digits only, at most 6 | 3 s |
| 30 | Empty | Tap "Passkeys and security keys" on a new account | "No passkeys or security keys yet." | 10 s |
| 31 | Error | Tap "Turn on" with `000000` typed | "That code did not work" with a reason; after "OK" the sheet and the key are still there | 30 s |
| 32 | Offline | Tap "Turn on" with the gate on No connection | "That code did not work" with "Could not reach the server. Check your connection and try again."; nothing is turned on | 40 s |
| 33 | Refresh | Set up PHONE-RESTART while the codes show | The codes are not shown again; "Authenticator app" reads "On" | 60 s |

### Pass

Two-factor, passkeys, the workspace banner, account switching and invitations worked on the real services, each change after a confirmation.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write which service was missing or failed.

### Reset

1. Turn two-factor off, revoke invitations and delete the accounts made for this flow.
