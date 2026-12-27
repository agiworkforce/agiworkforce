# Phone settings: shared links, storage, erase the phone

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Shared Links and Storage of AGI Mobile, deleting the chats on the phone and erasing all of AGI from it. The card "Cloud files" on Storage is in `settings-media-and-performance.md`; the Privacy page and Data controls in Cloud mode are in `settings-privacy-and-data.md`. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/settings/shared-links`
- `mobile:/settings/storage`
- `mobile:/settings/data-controls`
- `panel:mobile/data-controls-index`
- `mobile:/settings/archived-chats`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.

## Flow MOBILE-STORAGE-01: Manage shared links and Storage

Covers: `mobile:/settings/shared-links`, `mobile:/settings/storage`

First run: to confirm

### Preconditions and visual anchors

- Start: Signed in as `lane-mobile` in Cloud mode. Make one shared link: send `QA short` in a new chat, tap "Conversation menu", "Share", then "Create link", and close the share sheet.
- State: Gate on Normal.
- Anchors: on "Shared Links" a card with the chat's title; on "Storage" the card "On this device".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/shared-links | "Loading your shared links…", then a card with the chat's title, "2 messages · Anyone with the link · shared" and today's date, "Expires" and a date, "Share link" and "Revoke" | 15 s |
| 2 | Tap "Share link" (read aloud "Share link to" and the title) | The phone's share sheet with a link | 5 s |
| 3 | Close the share sheet | "Shared Links" with the card | 3 s |
| 4 | Tap "Revoke" (read aloud "Revoke link to" and the title) | "Revoke this link?" with the title and "will stop opening for anyone who has the URL.", "Cancel" and "Revoke" | 3 s |
| 5 | Tap "Cancel" | The question closes and the card is still there | 3 s |
| 6 | Tap "Revoke" | "Revoke this link?" | 3 s |
| 7 | Tap "Revoke" in the question | "Revoking…", then the card is gone | 15 s |
| 8 | Look | "No shared links yet" with "Links you share appear here so you can revoke them." | 3 s |
| 9 | Tap "How shared links work" | Its help article of `localhost:3000` in a browser panel | 15 s |
| 10 | Close the browser panel | "Shared Links" | 3 s |
| 11 | Set up PHONE-LINK settings/storage | "Measuring…", then "AGI uses", a size, "of", the phone's size and "on this device" with a bar under it; a card "On this device" with "Downloaded models (estimated)", "Cache" and "Free space", each with a size | 20 s |
| 12 | Look | No "Unavailable" and no "Try again" (read aloud "Try reading storage again"): both show only when the phone cannot be read | 3 s |
| 13 | Scroll to "Download over cellular" | A switch with "Off waits for Wi-Fi. Models are several gigabytes.", off | 3 s |
| 14 | Tap the switch "Download over cellular" (read aloud "Download models over cellular") | The switch is on | 3 s |
| 15 | Scroll to "Downloaded models" | "No models downloaded. Get one in Settings → General → Models." | 3 s |
| 16 | Tap "Clear cache" | "Clear cache?" with "This removes temporary files. Your conversations and downloaded models are not affected.", "Cancel" and "Clear" | 3 s |
| 17 | Tap "Cancel" | The question closes; "Clear cache" still shows "Removes temp files ·" and the same size | 3 s |
| 18 | Tap "Clear cache" | "Clear cache?" | 3 s |
| 19 | Tap "Clear" | "Clear cache" shows "Removes temp files · 0 B" | 10 s |
| 20 | Tap "Export all my data" | "GDPR / DPDP Act portable export" gives way to lines such as "Exporting conversations…" with a ring, then the phone's share sheet with one file | 60 s |
| 21 | Close the share sheet | "GDPR / DPDP Act portable export" is back under the row | 3 s |
| 22 | Scroll to "Danger Zone" | "Delete everything" with "Wipes all conversations, memory, and models from this device". Do not tap it in this flow | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 24 | Loading | Set up PHONE-LINK settings/shared-links | "Loading your shared links…" for about 5 seconds, then "No shared links yet" | 40 s |
| 25 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 26 | Repeated press | Set up PHONE-LINK settings/storage | "Storage" | 15 s |
| 27 | Repeated press | Rapid-tap "Clear cache" | One question "Clear cache?" | 3 s |
| 28 | Repeated press | Tap "Cancel" | No second question is behind it | 3 s |
| 29 | Repeated press | Rapid-tap "Export all my data" | One line of progress and one share sheet; the row takes no second press while it works | 60 s |
| 30 | Repeated press | Close the share sheet | "Storage" | 3 s |
| 31 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 32 | Session ends mid-action | Not applicable: nothing on these two pages is typed or left half saved, and a link is revoked only after its own question. | - | - |
| 33 | Input limits | Not applicable: neither page has a field to type in. | - | - |
| 34 | Empty | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 35 | Empty | Set up PHONE-LINK settings/shared-links | "No shared links yet" after the revoke | 15 s |
| 36 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 37 | Error | Swipe down from the top of the page | "Could not load shared links" with "Check your connection and try again." and "Retry" | 30 s |
| 38 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 39 | Error | Tap "Retry" (read aloud "Retry loading shared links") | "No shared links yet" | 15 s |
| 40 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 41 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 42 | Offline | Set up PHONE-LINK settings/storage | The three sizes of "On this device", read on the phone | 15 s |
| 43 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 44 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 45 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 46 | Refresh | Set up PHONE-LINK settings/storage | "Download over cellular" is on, as you left it | 15 s |

### Pass

A link could be shared and revoked after a question, Storage showed measured sizes, clearing the cache asked first, and nothing left the phone.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the sizes shown.

### Reset

1. Set up GATE-NORMAL. Turn "Download over cellular" off. Delete the chat you made and run `pnpm dev:accounts reset lane-mobile`.

## Flow MOBILE-STORAGE-02: Delete local chats and erase everything on the phone

Covers: `mobile:/settings/storage`, `mobile:/settings/data-controls`, `panel:mobile/data-controls-index`

First run: to confirm

### Preconditions and visual anchors

- Start: WARNING: this flow erases all AGI data on the phone. Use only a simulator or emulator made for tests, with AGI Mobile freshly installed (Set up FRESH-APP, then the first run without signing in), in Local mode.
- State: Nothing on this phone is worth keeping. No account is signed in.
- Anchors: on "Data controls" a part "Local chats"; on "Storage" the red "Delete everything".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/data-controls | "Privacy" alone in the first card, "Export Local Data", and "Local chats" with "Deletes chats on this device only. AGI Cloud is untouched." and "Delete all chats"; no "Chat history" | 10 s |
| 2 | Scroll to the bottom | "Sync Local Chats to Cloud" with "Requires AGI Cloud sign-in"; "Export Cloud data" and "Delete account" with "Sign in required" | 3 s |
| 3 | Tap "Sync Local Chats to Cloud" | "AGI Cloud required" with "Sign in to AGI Cloud to copy local chats to the cloud." | 3 s |
| 4 | Tap "OK" | The message closes | 3 s |
| 5 | Tap "Delete account" (read aloud "Delete account. Sign in required") | "Log in or sign up"; nothing is deleted | 5 s |
| 6 | Set up PHONE-LINK settings/data-controls | "Data controls" | 10 s |
| 7 | Tap "Delete all chats" (read aloud "Delete all local chats") | "No local chats" with "There are no chats stored on this device." With chats on the phone the question "Delete all local chats?" shows instead, with "Cancel" and "Delete all" | 3 s |
| 8 | Tap "OK" ("Cancel" on the question) | The message closes and the chats, if any, are still there | 3 s |
| 9 | Set up PHONE-LINK settings/storage | "Storage" | 15 s |
| 10 | Tap "Delete everything" at the bottom (read aloud "Delete all local data") | "Delete all local data?" with "This permanently deletes all conversations, memory, settings, and downloaded models from this device. This action cannot be undone.", "Cancel" and "Delete Everything" | 3 s |
| 11 | Tap "Cancel" | The question closes and "Storage" shows as before | 3 s |
| 12 | Tap "Delete everything" | "Delete all local data?" | 3 s |
| 13 | Tap "Delete Everything" | "Are you absolutely sure?" with "All local data will be wiped. You will be signed out and returned to onboarding.", "Cancel" and "Yes, delete everything" | 3 s |
| 14 | Tap "Cancel" | The question closes and nothing was erased | 3 s |
| 15 | Tap "Delete everything" | "Delete all local data?" | 3 s |
| 16 | Tap "Delete Everything" | "Are you absolutely sure?" | 3 s |
| 17 | Tap "Yes, delete everything" | A ring over the page with "Deleting all local data…", then the first screen, "Your age" with an empty field | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Look | The ring covered the whole page while it worked, so no row could be tapped; write how long it stood | 3 s |
| 19 | Repeated press | Set up PHONE-LINK settings/storage, after the first run is finished again | "Storage" | 60 s |
| 20 | Repeated press | Rapid-tap "Delete everything" | One question "Delete all local data?" | 3 s |
| 21 | Repeated press | Tap "Cancel" | No second question is behind it | 3 s |
| 22 | Session ends while idle | Not applicable: this flow runs with no account signed in, so there is no session that could end. | - | - |
| 23 | Session ends mid-action | Not applicable: erasing happens on the phone alone and no session takes part in it. | - | - |
| 24 | Input limits | Not applicable: the two questions are answered with buttons; nothing is typed. | - | - |
| 25 | Empty | Not applicable: the storage and data pages always show their erase rows, also on an empty phone. | - | - |
| 26 | Error | Not applicable: erasing works on the phone alone and asks no server, so a failing server has nothing to break. | - | - |
| 27 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 28 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 29 | Offline | Tap "Delete everything" | The question shows without a connection | 3 s |
| 30 | Offline | Tap "Cancel" | The question closes and nothing was erased | 3 s |
| 31 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 32 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 33 | Refresh | Set up PHONE-RESTART | AGI Mobile opens on a chat, not on "Your age": the first run you finished is kept | 40 s |

### Pass

Each erase asked before it did anything, the two-step erase wiped the phone and returned to the first screen, and no Cloud data was touched.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write which question you were on.

### Reset

1. Set up GATE-NORMAL. Finish the first run again if the next test needs it.

## Flow MOBILE-STORAGE-03: Needs more than this Mac

Covers: `mobile:/settings/storage`, `mobile:/settings/data-controls`, `mobile:/settings/archived-chats`, `mobile:/settings/shared-links`

First run: to confirm

### Preconditions and visual anchors

- Start: A real phone with a downloaded on-device model and local chats, and a test account with more than one page of archived chats and a workspace-only link.
- State: On a simulator write these steps BLOCKED with "no local model or chats".
- Anchors: "Downloaded models" on Storage; "Load more" on Archived Chats.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the red bin of a model on Storage (read aloud "Delete" and its name) | "Delete" and its name with "This removes the downloaded model files. You can re-download the model later.", "Cancel" and "Delete" | 3 s |
| 2 | Tap "Delete" | The row is gone and "Downloaded models (estimated)" is smaller. A model that is answering stays, with "Model removal failed" | 30 s |
| 3 | Tap "Sync Local Chats to Cloud" on Data controls, in Cloud mode | "Sync Local Chats to AGI Cloud?" with the number of chats and messages, "Cancel" and "Sync to Cloud" | 5 s |
| 4 | Tap "Sync to Cloud" | "Syncing...", then "Selected text copied" with the number of chats and messages and "Local originals are unchanged." | 120 s |
| 5 | Tap "Load more" on Archived Chats (read aloud "Load more archived chats") | "Loading…", then more cards under the first ones | 15 s |
| 6 | Look at a link of a workspace on Shared Links | "Workspace only" instead of "Anyone with the link" | 5 s |
| 7 | Look at a link past its date | "Expired, no longer opens", with "Revoke" and without "Share link" | 5 s |
| 8 | Tap "Delete all chats" on Data controls, in Local mode with chats on the phone | "Delete all local chats?" with "Memory, settings, projects and downloaded models stay. This cannot be undone.", "Cancel" and "Delete all" | 3 s |
| 9 | Tap "Delete all" | "Chats deleted" with the number and "deleted from this device."; the Cloud chats are still in Cloud mode, and "Artifacts" lists nothing those Local chats made | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Look at Archived Chats with the gate on Slow while "Load more" works | "Loading…" in place of "Load more", and the cards stay where they are | 40 s |
| 11 | Repeated press | Rapid-tap "Load more" | Every card shows once; no chat is listed twice | 30 s |
| 12 | Session ends while idle | Not applicable: ending the session is checked on these pages in the flows above. | - | - |
| 13 | Session ends mid-action | Set up SESSION-REVOKED while "Syncing..." shows | "Log in or sign up"; write how many chats reached Cloud. The local chats are all still on the phone | 120 s |
| 14 | Input limits | Not applicable: these steps tap rows and buttons only. | - | - |
| 15 | Empty | Tap "Sync Local Chats to Cloud" with only temporary or empty local chats | "No eligible text to copy" | 5 s |
| 16 | Error | Tap "Sync to Cloud" with the gate on Server errors | "Copy not fully confirmed" with "Some text may already be in Cloud." or "Copy outcome unknown" when no chat could be started. Write which | 60 s |
| 17 | Offline | Tap "Delete" on a model with the gate on No connection | The row is gone: the model is on the phone | 20 s |
| 18 | Refresh | Set up PHONE-RESTART | The removed model is not listed on Storage and the copied chats are in the Cloud chat list | 40 s |

### Pass

Model removal, the copy to Cloud and long lists did what their questions said, and local originals stayed after the copy.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the counts shown.

### Reset

1. Delete the copied chats in Cloud and download the model again if needed.
