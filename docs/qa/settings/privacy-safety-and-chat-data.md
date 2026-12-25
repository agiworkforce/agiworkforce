# Settings: Privacy, safety and your chat data

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The "Privacy" entry of the settings window with "Safety" under it, archived chats, recently deleted chats, shared links, published pages and the lockdown switch. Memory is in `settings/personalization-and-memory.md`; the data export is in `settings/account-and-deletion.md`.

## Covers

- `settings:web/privacy`
- `settings:web/safety`
- `settings:web/archived`
- `settings:web/deleted-chats`
- `settings:web/shared-links`
- `web:/settings/ads`
- `panel:web/privacy-section`
- `panel:web/safety-section`
- `panel:web/archived-chats-section`
- `panel:web/deleted-chats-section`
- `dialog:web/shared-links-section`
- `panel:web/published-artifacts-section`
- `panel:web/bulk-conversation-controls`
- `panel:web/us-only-routing-panel`
- `panel:web/named-provider-consent-rows`
- `panel:web/lockdown-mode-panel`

## Flow SET-PRIV-01: Privacy and safety choices

Covers: `settings:web/privacy`, `settings:web/safety`, `panel:web/privacy-section`, `panel:web/safety-section`, `panel:web/us-only-routing-panel`, `panel:web/named-provider-consent-rows`, `panel:web/lockdown-mode-panel`, `web:/settings/ads`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/privacy`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: every switch as seeded.
- Anchors: the title "Privacy" with "How privacy controls work", the row "Privacy Policy" with "View", and lower "Safety".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "View" beside "Privacy Policy" | A new tab with the privacy policy | 15 s |
| 2 | Close the new tab | The settings window | 3 s |
| 3 | Click "How we protect your data" | It opens: text about Local Mode, your key, encryption, how long data is kept, and a link "/subprocessors" | 3 s |
| 4 | Click "Where each feature processes your data" | It opens: a list from "Chat" to "Connectors", "Cloud runs on our own server in the United States." and a link "/subprocessors" | 3 s |
| 5 | Click "How we use your data" | It opens: "Browser crash reports help us fix bugs faster, and product analytics, when you allow it, shows which parts of the product work." | 3 s |
| 6 | Click the switch "Share crash and error reports" | "Updating account settings...", then "Your privacy setting was saved." and the switch on the other side; under it "Send error reports, with sensitive fields removed." | 10 s |
| 7 | Click the switch "Only use models that do not train on your chats" | "Your privacy setting was saved." and the switch on the other side; under it "Keeps your chats off models whose provider may train on them." | 10 s |
| 8 | Look at "Help improve AGI models" | "Use my chats" and "Use my voice", both off, and a note starting "Both are off unless you turn them on. Nothing is used for this today." | 3 s |
| 9 | Click the switch "Use my chats" (read aloud as "Use my chats to improve AGI models") | It is on | 10 s |
| 10 | Click the switch "Use my voice" (read aloud as "Use my voice recordings to improve AGI models") | It is on | 10 s |
| 11 | Look for a question about one named AI company | No such row: a row shows only on an account that answered one AI company's notice | 3 s |
| 12 | Scroll to "Only use AI providers based in the US" | A greyed out switch and "Available on Max and Enterprise." | 5 s |
| 13 | Scroll to "Start new chats as temporary" | "Not saved to history or search, and deleted after 30 days. Project chats are saved." and a switch | 3 s |
| 14 | Click the switch "Start new chats as temporary" | It is on | 5 s |
| 15 | Click the switch "Start new chats as temporary" | It is off | 5 s |
| 16 | Look at "Privacy requests" | "Review your consent record, or ask us to access, correct, or erase your data." and "Open" | 3 s |
| 17 | Click "Open" | The page "Exercise your rights." with "01 · Consent recorded against your account." | 15 s |
| 18 | Go back | The chat page or the settings window on "Privacy". Write which | 15 s |
| 19 | Open `http://localhost:3000/chat#settings/privacy` | "Uploaded files" with "Files and generated media. Review or delete them in your Library." and "Manage" | 10 s |
| 20 | Look under the data rows | "Artifacts you create here are synced to your account; conversations are stored in your account directly, not synced from this browser.", "Memory preferences" with "Manage", and "Danger zone" with "Permanently deleting your account, including all your conversations, is handled from Account settings." | 3 s |
| 21 | Click "Manage" beside "Memory preferences" | "Personalization" | 10 s |
| 22 | Open `http://localhost:3000/chat#settings/safety` | "Safety" with "Reduce sensitive content", "Refuse explicit or harmful how-to prompts. Does not monitor chats, alert anyone or replace emergency services." and "Learn more" | 10 s |
| 23 | Click the switch "Reduce sensitive content" | "Saving…" and then it is on | 10 s |
| 24 | Click "Learn more" | A new tab with a help article about crisis resources | 15 s |
| 25 | Close the new tab | The settings window | 3 s |
| 26 | Open `http://localhost:3000/chat#settings/capabilities` | A part "Lockdown mode" with "Refuse connector tools and web tools" and "Turns off connector tools, web search, code execution and Deep Research. Connectors stay connected." | 10 s |
| 27 | Click the switch "Lockdown mode" | It is on, with "Connector tools and web tools are unavailable in every chat on this account." and "Saved." | 10 s |
| 28 | Click the switch "Lockdown mode" | It is off and the warning is gone | 10 s |
| 29 | Open `http://localhost:3000/settings/ads` | The page "That page is not here.": ads are off on the local stack | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Refresh | Open `http://localhost:3000/chat#settings/privacy` | The switches as left in steps 6 to 10 | 20 s |
| 31 | Repeated press | Rapid-click "Share crash and error reports" | "Updating account settings..." with the switch greyed out, then "Your privacy setting was saved." once; the switch moved one time and a reload keeps it | 15 s |
| 32 | Input limits | Not applicable: this part holds only switches, links and fold-out texts, so nothing can be typed. | - | - |
| 33 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 34 | Loading | Reload | The switches are greyed out until their saved values are there | 40 s |
| 35 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 36 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 37 | Error | Reload | "The latest privacy settings could not be loaded. Retry loading them." with "Retry loading" at the top, and "Your provider location setting could not be loaded. Retry loading it." with "Retry loading" beside the US providers row | 40 s |
| 38 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 39 | Error | Click "Retry loading" at the top | The switches with their values | 15 s |
| 40 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 41 | Error | Open `http://localhost:3000/settings/safety` | "Reduce sensitive content" greyed out, a red line and "Retry loading" | 40 s |
| 42 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 43 | Error | Click "Retry loading" | The switch with its saved value can be pressed and the red line is gone | 15 s |
| 44 | Error | Open `http://localhost:3000/chat#settings/privacy` | "Privacy" with its switches | 20 s |
| 45 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 46 | Offline | Click the switch "Share crash and error reports" | "We could not confirm whether your change was saved. Review the latest settings before choosing again. The latest privacy settings could not be loaded. Retry loading them." with "Retry loading" | 20 s |
| 47 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 48 | Offline | Click "Retry loading" | The switches with their values | 15 s |
| 49 | Offline | Look at "Share crash and error reports" | It is on. When it is off, click it once and wait for "Your privacy setting was saved." | 10 s |
| 50 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 51 | Offline | Click the switch "Share crash and error reports" | The switch is off, with the two lines of step 46 | 20 s |
| 52 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 53 | Offline | Reload | "Telemetry is off on this browser. Review your account setting before choosing again." and "Keep telemetry off for my account" | 20 s |
| 54 | Offline | Click "Keep telemetry off for my account" | "Your privacy setting was saved." and the switch off | 15 s |
| 55 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 56 | Session ends mid-action | Click the switch "Use my chats" | "We could not confirm whether your change was saved. Review the latest settings before choosing again. The latest privacy settings could not be loaded. Retry loading them." with "Retry loading", or the sign-in page. Never "Your privacy setting was saved." | 20 s |
| 57 | Session ends mid-action | Set up SIGN-IN free | A signed-in page | 30 s |
| 58 | Session ends while idle | Open `http://localhost:3000/chat#settings/privacy` | "Use my chats" still on | 20 s |
| 59 | Empty | Set up SIGN-IN new | A new account's chat page | 30 s |
| 60 | Empty | Open `http://localhost:3000/chat#settings/safety` | "Reduce sensitive content" off | 15 s |

### Pass

Every switch showed its saved value or nothing, a change survived a reload, and a failed change said so.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. As `free` set "Share crash and error reports" and "Only use models that do not train on your chats" as at the start, and turn off "Use my chats", "Use my voice", "Reduce sensitive content" and "Lockdown mode".

## Flow SET-PRIV-02: Archived chats and recently deleted chats

Covers: `settings:web/archived`, `settings:web/deleted-chats`, `panel:web/archived-chats-section`, `panel:web/deleted-chats-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as a `new` account made for this flow, window 1280 by 800, gate on Normal.
- State: two chats, each made with `QA short`, both archived from the sidebar (right-click, "Archive").
- Anchors: the sidebar holds neither chat.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/chat#settings/privacy` | Rows "Shared links", "Archived chats" ("Restore archived chats or move them to Recently deleted.") and "Recently deleted" ("Put back a chat you deleted in the last 30 days."), each with "Manage" | 15 s |
| 2 | Click "Manage" beside "Archived chats" | A back link "Privacy", the title "Archived chats", "Restore chats to the sidebar or move them to Recently deleted.", two rows each with "Restore" and "Delete", and "Delete all archived" | 15 s |
| 3 | Click "Restore" in the first row | A line "Restored" with the chat's name; the row is gone and the chat is in the sidebar | 15 s |
| 4 | Click "Delete" in the other row | A question "Delete archived chat?" saying the chat leaves your history, can be restored from Recently deleted for 30 days, and "Its share links stop working and stay off if you restore it, and pages published from it are deleted for good.", with "Cancel" and "Delete chat" | 5 s |
| 5 | Click "Cancel" | The row stays | 3 s |
| 6 | Click "Delete" in the row | The question again | 5 s |
| 7 | Click "Delete chat" | A line "Deleted" with the name, and "No archived chats" with "Chats you archive will appear here." | 15 s |
| 8 | Click "Privacy", the back link at the top | "Privacy" | 10 s |
| 9 | Click "Manage" beside "Recently deleted" | The title "Recently deleted", "Deleted chats stay here for 30 days. Restoring puts one back where it was, without its share links or published pages.", and a row with "Last updated" and a date and "Restore" | 15 s |
| 10 | Click "Restore" | "Restoring…", the row is gone and "No deleted chats" with "Chats you delete will appear here so you can put them back." | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Empty | Open `http://localhost:3000/chat#settings/archived` | The restored chat is under "Archived chats" again, because that is where it was | 15 s |
| 12 | Repeated press | Click "Delete all archived" | A question "Delete all archived chats in this workspace?" with "Every archived chat in this workspace will leave your history. Other chats are not affected. You can restore deleted chats from Recently deleted for 30 days. Their share links stop working and stay off if you restore them, and pages published from them are deleted for good." | 5 s |
| 13 | Repeated press | Rapid-click "Delete all archived" in the question | "Deleting…", then a line "Deleted 1 archived chat." once | 20 s |
| 14 | Input limits | Not applicable: these parts hold only rows and buttons, so nothing can be typed; a chat with a very long name is tested in the chats list file. | - | - |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 16 | Loading | Open `http://localhost:3000/chat#settings/deleted-chats` | "Loading deleted chats…" and never "No deleted chats" first | 40 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 19 | Error | Reload | "Deleted chats could not be loaded", "This is not the same as having no deleted chats. Retry above to load them." and "Retry" | 40 s |
| 20 | Error | Open `http://localhost:3000/chat#settings/archived` | "Archived chats could not be loaded", "This is not the same as having no archived chats. Retry above to load them." and "Retry" | 40 s |
| 21 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Error | Click "Retry" | "No archived chats" | 15 s |
| 23 | Offline | Open `http://localhost:3000/chat#settings/deleted-chats` | The row of the deleted chat | 15 s |
| 24 | Offline | Set up BROWSER-OFFLINE | The row stays | 2 s |
| 25 | Offline | Click "Restore" | A line "We could not confirm whether your chats were updated. Check the refreshed list before choosing another action." or "The chat update could not be started." (write which), then "Deleted chats could not be loaded" with "Retry" | 20 s |
| 26 | Offline | Set up BROWSER-ONLINE | The same words stay | 2 s |
| 27 | Refresh | Reload | The same row | 20 s |
| 28 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the row | 5 s |
| 29 | Session ends mid-action | Click "Restore" | One of the two lines of step 25 and never a "Restored" line, or the sign-in page | 20 s |
| 30 | Session ends mid-action | Set up SIGN-IN with this account | A signed-in page | 30 s |
| 31 | Session ends while idle | Open `http://localhost:3000/chat#settings/deleted-chats` | The row is still there | 15 s |

### Pass

A restored chat came back, a deleted chat went to "Recently deleted" only after the question, and a list that could not load never looked empty.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete this flow's chats from the sidebar.

## Flow SET-PRIV-03: Archive all chats and delete all chats

Covers: `panel:web/bulk-conversation-controls`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as a `new` account made for this flow, window 1280 by 800, gate on Normal. Never do this flow on a seeded account.
- State: exactly two chats, each made with `QA short`. No answer is being written.
- Anchors: in "Privacy", two rows "Archive all chats in this workspace" and "Delete all chats in this workspace".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/chat#settings/privacy` | "Move every chat out of the sidebar. You can restore them later." with "Archive all", and "Remove every active and archived conversation in this workspace from history. Restore them from Recently deleted within 30 days." with "Delete all" | 15 s |
| 2 | Click "Archive all" | "Preparing…", then a question "Archive all chats in this workspace?" with "All 2 chats in the current workspace will move out of the sidebar. You can restore them from Archived chats at any time; this does not delete anything." | 15 s |
| 3 | Click "Cancel" | Nothing is archived | 5 s |
| 4 | Click "Archive all" | The question again | 15 s |
| 5 | Click "Archive all" in the question | "Archiving…", then "Archived 2 chats." and the sidebar holds no chat | 20 s |
| 6 | Click "Delete all" | A question "Delete all chats in this workspace?" saying all 2 chats, active and archived, leave your history, can be restored for 30 days, "Their share links stop working and stay off if you restore them, and pages published from them are deleted for good.", and that memories learned from them stay | 15 s |
| 7 | Click "Cancel" | Nothing is deleted | 5 s |
| 8 | Click "Delete all" | The question again | 15 s |
| 9 | Click "Delete all chats" | "Deleting…", then "Deleted 2 chats." | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Empty | Click "Archive all" | A question "Archive all chats in this workspace?" that says "All 0 chats" | 15 s |
| 11 | Empty | Click "Cancel" | The question closes; nothing changed | 5 s |
| 12 | Refresh | Reload | The same two rows; no line about the last action | 20 s |
| 13 | Input limits | Not applicable: the two rows hold one button each and nothing can be typed. | - | - |
| 14 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 15 | Loading | Reload | Both buttons greyed out and "Your current workspace must finish loading before you can manage all chats." until the page is ready | 40 s |
| 16 | Repeated press | Rapid-click "Delete all" | "Preparing…" once and at most one question | 30 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 19 | Error | Reload | Both buttons greyed out, "Your current workspace must finish loading before you can manage all chats." and "Retry loading workspace" | 40 s |
| 20 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Offline | Reload | The two rows | 30 s |
| 22 | Offline | Set up BROWSER-OFFLINE | The rows stay | 2 s |
| 23 | Offline | Click "Archive all" | A question "Archive all chats in this workspace?" without a number: "Every chat in the current workspace will move out of the sidebar." | 20 s |
| 24 | Offline | Click "Archive all" in the question | "We could not confirm whether your chats were updated. Check your chat history before starting another bulk action." or "The chat update could not be started. Try again." (write which), and never "Archived" | 20 s |
| 25 | Offline | Set up BROWSER-ONLINE | The rows stay | 2 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the rows | 5 s |
| 27 | Session ends mid-action | Click "Delete all" | A question "Delete all chats in this workspace?" without a number | 20 s |
| 28 | Session ends mid-action | Click "Delete all chats" | One of the two lines of the Offline steps, or the sign-in page. Never "Deleted" | 20 s |
| 29 | Session ends mid-action | Set up SIGN-IN with this account | A signed-in page | 30 s |

### Pass

Nothing was archived or deleted without the question, the counts were right, and a failure changed nothing.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Leave the account.

## Flow SET-PRIV-04: Shared links and published pages

Covers: `settings:web/shared-links`, `dialog:web/shared-links-section`, `panel:web/published-artifacts-section`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: one chat made with `QA short` and shared with a link (`chat/share-and-continue.md`). One page published from a `QA html` answer (`chat/shared-artifacts-and-gallery.md`); if you could not publish, mark steps 9 to 17 BLOCKED.
- Anchors: the row "Shared links" in "Privacy" with "Manage".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/chat#settings/shared-links` | A back link "Privacy", the title "Shared links", "Links and pages you have shared.", "How sharing works", and a row with the chat's name, its number of messages, "Anyone with the link" and "Expires" with a date (a workspace link says "Workspace only") | 20 s |
| 2 | Click "Open" in the row | A new tab with the shared chat | 15 s |
| 3 | Close the new tab | The settings window | 3 s |
| 4 | Click "Copy" in the row | "Copied the link for" with the chat's name | 10 s |
| 5 | Click "Revoke" | A question "Revoke this public link?" with "Anyone using the link for" the chat's name "will immediately lose access. This cannot be undone.", "Cancel" and "Revoke link" | 5 s |
| 6 | Click "Cancel" | The row stays | 3 s |
| 7 | Click "Revoke" | The question again | 5 s |
| 8 | Click "Revoke link" | "Revoking…", then "Revoked the link for" with the name, and "No shared links" with "Links you create from a conversation will appear here." | 20 s |
| 9 | Scroll to "Published artifacts" | "Public pages open for anyone with the link, workspace pages for members. They stay up until unpublished.", "One page at a time, newest publications first.", "Refresh", "Back to newest", "Older" and a row with the page's name, who may open it, its kind, size and "Published" with a date | 20 s |
| 10 | Click "Refresh" | The row stays | 15 s |
| 11 | Look at "Back to newest" and "Older" | Both greyed out while there is only one page | 3 s |
| 12 | Click "Open" in the row | A new tab with the published page | 15 s |
| 13 | Close the new tab | The settings window | 3 s |
| 14 | Click "Copy" in the row | A line that the link was copied | 10 s |
| 15 | Click "History" | Under the row a list with "Version 1" and a date | 10 s |
| 16 | Click "Unpublish" | A question "Unpublish this artifact?" saying anyone using the link loses access at once, the data the site saved for its visitors is deleted and this cannot be undone, with "Cancel" and "Unpublish artifact" | 5 s |
| 17 | Click "Cancel" | The row stays | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Refresh | Reload | "No shared links"; the published page is still listed | 20 s |
| 19 | Input limits | Not applicable: these lists hold rows and buttons only, so nothing can be typed. | - | - |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Reload | "Loading shared links…" and "Loading published artifacts…", never "No shared links" first | 40 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 24 | Error | Reload | "Shared links could not be loaded" with "Retry" above, and "Published artifacts are not confirmed. Retry above to reload the list." | 40 s |
| 25 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Error | Click the first "Retry" | The shared links list | 15 s |
| 27 | Offline | Reload | Both lists | 30 s |
| 28 | Offline | Set up BROWSER-OFFLINE | The lists stay | 2 s |
| 29 | Offline | Click "Refresh" | A red line, "The previously loaded page is still shown and may be out of date." and "Retry" | 20 s |
| 30 | Offline | Set up BROWSER-ONLINE | The lists stay | 2 s |
| 31 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the lists | 5 s |
| 32 | Session ends mid-action | Click "Unpublish" | The question "Unpublish this artifact?" | 10 s |
| 33 | Session ends mid-action | Click "Unpublish artifact" | "Could not confirm whether the artifact was unpublished. Reload the list to check." or "Could not start unpublishing the artifact. Please try again." (write which), or the sign-in page. Never "Unpublished" | 20 s |
| 34 | Session ends mid-action | Set up SIGN-IN premium | A signed-in page | 30 s |
| 35 | Repeated press | Open `http://localhost:3000/chat#settings/shared-links` | The published page is listed | 20 s |
| 36 | Repeated press | Click "Unpublish" | The question | 5 s |
| 37 | Repeated press | Rapid-click "Unpublish artifact" | "Unpublishing…", the row is gone once and no red line | 20 s |
| 38 | Empty | Look | "No shared links" and "No published artifacts" with "Use Older or Back to newest to browse pages, or publish an artifact from chat." | 10 s |

### Pass

A revoked link and an unpublished page were gone, each only after its question, and a list that could not load never looked empty.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete this flow's chats from the sidebar.

## Needs more than this Mac

| What | Why it cannot run here |
| --- | --- |
| "Load more" and "Loading…" under archived or deleted chats; "Older" and "Back to newest" that work; "No artifacts on this page" | Needs more than one page of chats or pages |
| "Finish or stop active replies before deleting archived chats." | An archived chat cannot have an answer running without a second device |
| "Put live" and "Putting live…" under "History" | Needs a page published twice; do it after `chat/shared-artifacts-and-gallery.md` |
| The switch "Only use AI providers based in the US" working, "Updating your latest setting…" | Needs `max` or an Enterprise account; the same steps with `max` |
| A named AI company's row in "Privacy" | Shows only after that company's notice was answered, which needs a live free model |
| "No shared links shown", "This list may be incomplete. Links not shown may still work.", "Could not confirm whether" lines | Needs more links than one read returns, or a lost answer |
