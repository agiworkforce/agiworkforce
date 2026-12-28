# Header of a chat, notices and leaving the page

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-27

The header of a chat, the notices around the page and the question before unsaved work is left. The sidebar and the account menu are in `chat/sidebar-and-shell.md`.

## Covers

- `sheet:web/web-chat-page`
- `menu:web/temporary-chat-state`
- `panel:web/embedded-page`
- `panel:web/service-notices`
- `panel:web/product-notice`
- `panel:web/release-notice`
- `panel:web/offline-indicator`
- `outside:browser/leave-page-question`

## Flow CHAT-HEADER-01: Header, notices and leaving the page

Covers: `sheet:web/web-chat-page`, `menu:web/temporary-chat-state`, `panel:web/offline-indicator`, `panel:web/service-notices`, `panel:web/product-notice`, `panel:web/release-notice`, `panel:web/embedded-page`, `outside:browser/leave-page-question`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, gate on Normal, in a browser profile that was never asked for notifications.
- Anchors: the empty header row; the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA short` | The words are in the box | 2 s |
| 2 | Press Return | The answer, and "Share" at the top right | 15 s |
| 3 | Click "Share" (read as "Share chat") | The share dialog | 10 s |
| 4 | Press Escape | The dialog closes | 3 s |
| 5 | Type `QA stall` | The words are in the box | 2 s |
| 6 | Press Return | Three words and then nothing more | 15 s |
| 7 | Wait | A bar "Get notified when the response is ready." with "Enable" and an x ("Dismiss notification prompt") | 125 s |
| 8 | Click the x ("Dismiss notification prompt") | The bar is gone. Do not click "Enable": it asks a system permission | 3 s |
| 9 | Press Escape | The answer stops | 3 s |
| 10 | Open `http://localhost:3000/chat` | An empty chat | 10 s |
| 11 | Click the plus ("Add attachments and tools") | The menu of the message box | 3 s |
| 12 | Click "More" | "Temporary chat" among the lines | 2 s |
| 13 | Click "Temporary chat" | At the top the title and after it the word "Temporary" | 5 s |
| 14 | Click "Temporary" | A card: "Not saved to your history, search or memory.", "Personalized uses your profile, instructions and response style." and the switch "Personalized", on | 3 s |
| 15 | Click the switch "Personalized" | It is off | 3 s |
| 16 | Click the switch "Personalized" | It is on again | 3 s |
| 17 | Type `QA short` | The words are in the box | 2 s |
| 18 | Press Return | The answer; the top says "Temporary" after the title, there is no "Share" and no new row in the sidebar | 15 s |
| 19 | Open `http://localhost:3000/quick-ask` | A small chat with a message box and no sidebar | 10 s |
| 20 | Type `QA short` | The words are in the box | 2 s |
| 21 | Press Return | The answer, and a top row with "Open full chat" and a pencil ("New chat") | 15 s |
| 22 | Click "Open full chat" | The same chat on the full page | 15 s |
| 23 | Press Command Option J | The browser's console opens | 3 s |
| 24 | Type `localStorage.setItem('agi-last-seen-release','2000-01-01')` | The line stands in the console | 2 s |
| 25 | Press Return | The console answers "undefined" | 2 s |
| 26 | Reload | A notice at the top that starts "What's new:", with "Read more" and an x ("Dismiss this notice"); "Show more" where it is cut | 20 s |
| 27 | Click the x ("Dismiss this notice") | The notice is gone | 3 s |
| 28 | Reload | It does not come back | 15 s |
| 29 | Open `http://localhost:3000/chat/schedules` | The page "Scheduled" with "New task" | 15 s |
| 30 | Click "New task" | A window with fields for the task | 5 s |
| 31 | Type `Half a task` | The words stand in the first field | 3 s |
| 32 | Press Command R | The browser asks "Reload site?" | 5 s |
| 33 | Press Escape | The window is still open with "Half a task" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Open `http://localhost:3000/chat` | The browser asks "Leave site?" | 5 s |
| 35 | Loading | Click "Leave" | An empty chat | 15 s |
| 36 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 37 | Loading | Reload | The page comes in parts; the message box does not jump after it shows | 60 s |
| 38 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 39 | Repeated press | Open a chat with an answer | "Share" at the top right | 10 s |
| 40 | Repeated press | Rapid-click "Share" | One dialog | 3 s |
| 41 | Refresh | Reload | The chat, with no dialog | 15 s |
| 42 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the chat | 10 s |
| 43 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 44 | Session ends while idle | Click "Share" | No link: a sign-in page, or words in the dialog that the chat's link could not be checked. Write which | 20 s |
| 45 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 46 | Session ends mid-action | Type `Half a thought` | The words are in the box | 2 s |
| 47 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 48 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 49 | Session ends mid-action | Open the same chat | "Half a thought" is in the box again: the draft of a saved chat belongs to the account | 15 s |
| 50 | Input limits | Resize the window to 390 by 844 | A top row that starts with "Open list" and "New chat"; no control lies over another and nothing scrolls sideways | 5 s |
| 51 | Input limits | Resize the window to 1280 by 800 | The sidebar is back | 5 s |
| 52 | Empty | Open `http://localhost:3000/chat` | The header has only "Temporary chat" and "Open side panel"; no "Share" button and no error line | 10 s |
| 53 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 54 | Error | Type `QA short` | The words are in the box | 2 s |
| 55 | Error | Press Return | A bar above the message box: "Something went wrong on our side. Try again shortly." with "Retry". While no message is shown the bar stands at the top, with an x ("Dismiss chat error") | 30 s |
| 56 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 57 | Offline | Set up BROWSER-OFFLINE | A box "Offline" at the top; nothing more while the message box is empty | 10 s |
| 58 | Offline | Type `QA short` | Under the message box "You are offline. Your draft is saved here and can be sent after you reconnect." | 5 s |
| 59 | Offline | Set up BROWSER-ONLINE | Both are gone | 10 s |

### Pass

Each notice could be dismissed or acted on, and leaving with unsaved work asked first.

### Fail

Take a screenshot with the notice, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, turn off the temporary chat, resize to 1280 by 800, delete chats, reset `premium`.

## Flow CHAT-HEADER-02: Needs more than this Mac

Covers: `sheet:web/web-chat-page`, `panel:web/offline-indicator`, `panel:web/service-notices`, `panel:web/embedded-page`

First run: to confirm

### Preconditions and visual anchors

- Start: each step is BLOCKED on the local stack for the reason in its "See".
- Anchors: the header and the transcript.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at a turn that failed | "Retry" (read as "Retry this turn") under it; a failed picture says "Retry this image" and "Status". BLOCKED: needs a picture provider | 10 s |
| 2 | Look at a refused turn | "Turn on two-factor" where a workspace demands it. BLOCKED: no such policy is seeded | 10 s |
| 3 | Look at a research plan | "Plan cancelled" after cancelling it. BLOCKED: needs research | 10 s |
| 4 | Look at a reached limit | A button that starts "Use" and names another model. BLOCKED here: see the limits file | 10 s |
| 5 | Look at the offline box | With messages waiting to sync it says "Syncing…", and after a failure "Retry" (read as "Retry sync"). BLOCKED: nothing queues on demand | 10 s |
| 6 | Look at the top | A service notice from the staff with a link and "Dismiss this notice". BLOCKED: none is published | 10 s |
| 7 | Open a page inside AGI Desktop | The page without the website's own header. BLOCKED: needs the Desktop app | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Reload | BLOCKED: as above | 20 s |
| 9 | Repeated press | Rapid-click "Retry" | One new try. BLOCKED: as above | 30 s |
| 10 | Session ends while idle | Set up SESSION-REVOKED | BLOCKED: as above | 10 s |
| 11 | Session ends mid-action | Set up SESSION-END | BLOCKED: as above | 20 s |
| 12 | Input limits | Look at a long notice | It is cut at two lines with "Show more", which shows all of it and then says "Show less" | 5 s |
| 13 | Empty | Look | With nothing to say there is no box at all | 3 s |
| 14 | Error | Set up GATE-FAILING | A notice already shown stays | 3 s |
| 15 | Offline | Set up BROWSER-OFFLINE | The "Offline" box | 5 s |
| 16 | Refresh | Set up BROWSER-ONLINE | A dismissed service notice stays away until the tab is closed | 5 s |

### Pass

Each step was BLOCKED with its reason, or was seen where the missing part exists.

### Fail

Take a screenshot and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
