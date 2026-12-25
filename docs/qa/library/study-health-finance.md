# Study, Health and Finance

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Study sessions with a chat that teaches, the Health space and the read-only bank view. Health and Finance need services that the local stack may not have.

## Covers

- `web:/chat/study`, `panel:web/study-page`, `panel:web/study-mode-indicator`, `web:/chat/health`, `web:/chat/finance`
- `panel:web/health-space-landing`, `panel:web/finance-dashboard`, `panel:web/linked-banks`

## Flow LIBRARY-STUDY-01: Study a subject and leave study mode

Covers: `web:/chat/study`, `panel:web/study-page`, `panel:web/study-mode-indicator`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/study`, signed in as `premium` (Set up SIGN-IN premium), 1280 by 800, gate on Normal.
- State: No study session yet.
- Anchors: Heading "Study" with "Work through a subject one idea at a time. Sessions stay in your chat history.", "Start a session", "Your sessions".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Nothing yet. Subjects you study show up here." under "Your sessions" | 15 s |
| 2 | Look | "What are you studying?" with grey "e.g. eigenvalues, the Krebs cycle, German dative case"; choices "Learn it", "Practise it", "Revise it"; "Where you are with it" with "New to it", "Some background", "Know it well"; "Course material" with "None" and "Add notes, a syllabus or slides to a project, and the session teaches from them."; "Start with a personal study plan"; "Start studying" | 5 s |
| 3 | Click "Practise it" | It is chosen and its line reads "Answer questions on it and get told where the answer went wrong." | 2 s |
| 4 | Click "Revise it" | "Go back over what you covered before and find the gaps." | 2 s |
| 5 | Click "Learn it" | "Work through the subject from the start, one idea at a time." | 2 s |
| 6 | Type `QA photosynthesis` in "What are you studying?" | The words are in the field | 2 s |
| 7 | Click "Start studying" | "Starting..." with a ring, then a chat named for the subject with study mode on | 20 s |
| 8 | Look | Near the message box "Leave study mode" | 10 s |
| 9 | Click "Leave study mode" | "Study mode is off. This chat and its messages stay." and "Turn study mode back on"; on hover before, the words "Turns off tutoring for this chat. The chat and its messages stay." | 10 s |
| 10 | Click "Turn study mode back on" | "Leave study mode" again | 10 s |
| 11 | Open `http://localhost:3000/chat/study` | "QA photosynthesis" listed with "· running" and "Leave study mode" | 15 s |
| 12 | Click "Leave study mode" on the row | The row offers "Resume study mode" | 10 s |
| 13 | Click "Resume study mode" | "· running" again | 10 s |
| 14 | Click the bin ("Delete chat: QA photosynthesis", on hover "Delete chat") | "Delete chat?" saying it moves to Recently deleted for 30 days, "Delete chat" | 5 s |
| 15 | Click "Delete chat" | The row is gone and the empty words are back | 10 s |
| 16 | Set up PHONE-WIDTH | "What are you studying?", its choices and the session list fit 390 wide with no sideways scrolling | 5 s |
| 17 | Resize the window to 1280 by 800 | The wide layout is back | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 19 | Loading | Reload | A ring ("Loading your study history"), never "Nothing yet" before the answer | 60 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Repeated press | Type `QA twice` in "What are you studying?" | The field is filled | 2 s |
| 22 | Repeated press | Rapid-click "Start studying" | One session and one new chat | 20 s |
| 23 | Session ends while idle | Set up SESSION-REVOKED | The page still shows | 5 s |
| 24 | Session ends while idle | Click "Start studying" | "The study session could not be started." or the sign-in page | 10 s |
| 25 | Session ends while idle | Set up SIGN-IN premium | Study page again | 30 s |
| 26 | Session ends mid-action | Type `QA half` | The words are in the field | 2 s |
| 27 | Session ends mid-action | Set up SESSION-REVOKED | They stay on screen | 5 s |
| 28 | Session ends mid-action | Set up SIGN-IN premium | Write whether "QA half" is still in the field | 30 s |
| 29 | Input limits | Clear the field | "Start studying" is greyed or refuses an empty subject | 2 s |
| 30 | Input limits | Type `   ` | Spaces alone start nothing | 2 s |
| 31 | Input limits | Run `head -c 300 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready | 3 s |
| 32 | Input limits | Switch to the browser | The study page | 2 s |
| 33 | Input limits | Press Command V in the field | Only 200 characters stay | 3 s |
| 34 | Input limits | Clear the field | The field is empty | 2 s |
| 35 | Input limits | Type `<b>😀 سلام` | The characters stand as typed | 2 s |
| 36 | Empty | Look | The empty words show when no session exists | 3 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 38 | Error | Reload | "Your study history could not be loaded." | 20 s |
| 39 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 40 | Error | Reload | The page is back | 15 s |
| 41 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 42 | Offline | Click "Start studying" | "The study session could not be started."; the subject stays in the field | 10 s |
| 43 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 44 | Refresh | Reload | Sessions are listed as before, the field is empty | 20 s |

### Pass

A session starts a teaching chat, study mode turns off and on without losing the chat, and deleting asks first.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Note "Study mode could not be turned back on." or "The study session could not be closed." if either shows.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, delete the study chats you made.
2. Run `pnpm dev:accounts reset premium`.

## Flow LIBRARY-STUDY-02: Open Health and Finance

Covers: `web:/chat/health`, `web:/chat/finance`, `panel:web/health-space-landing`, `panel:web/finance-dashboard`, `panel:web/linked-banks`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/health`, signed in as `premium`, gate on Normal.
- State: No bank is linked. Never link a real bank account.
- Anchors: The Health heading with "Health stays out of your other chats, and only uses models that keep chats out of training."

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/chat/health` | "Opening Health", then the Health project, or "Health is not available yet.", "Health is available in the United States only.", "Health is part of your personal account. Switch to your personal account to use it." or "Health could not be opened. Try again in a moment." with "Try again". Write which | 20 s |
| 2 | Open `http://localhost:3000/chat/finance` | "Finances", "A read-only view of your banks through Plaid. Nothing here can move money." | 20 s |
| 3 | Look | With no bank: "Connect a bank account to see your balances and spending here." with "Connect a bank account" | 5 s |
| 4 | Click "Connect a bank account" | The connections page; stop there | 10 s |
| 5 | Go back | Finances | 10 s |
| 6 | Look | BLOCKED without a test bank: a "Period" choice "Last 30 days", "Last 90 days", "Last 12 months" and boxes "Spending", "Income", "Accounts" | 10 s |
| 7 | Look | BLOCKED without a test bank: "Where your money went", "By month" with "Month", "Spending", "Income", "Recent transactions" with "Date", "Description", "Category", "Amount", and "Totals cover only the most recent transactions in this period." | 10 s |
| 8 | Look | BLOCKED without a test bank: "Linked banks" with each bank and "Remove bank"; it asks "Remove " the bank "?" and says its accounts stop appearing; "Unchecked accounts stay linked but are left out of chats and this view." | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 10 | Loading | Reload | "Loading your finances" and "Loading your linked banks", never zero amounts | 60 s |
| 11 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 12 | Repeated press | Open `http://localhost:3000/chat/health` | Health opens | 20 s |
| 13 | Repeated press | Rapid-click "Try again" | If it shows, one retry; otherwise write BLOCKED | 10 s |
| 14 | Session ends while idle | Set up SESSION-REVOKED | The page still shows | 5 s |
| 15 | Session ends while idle | Reload | The sign-in page | 15 s |
| 16 | Session ends while idle | Set up SIGN-IN premium | Back where you were | 30 s |
| 17 | Session ends mid-action | Look | Neither page has a field, so nothing half typed can be lost | 2 s |
| 18 | Input limits | Look | There is no text field on either page | 2 s |
| 19 | Empty | Open `http://localhost:3000/chat/finance` | The invitation to connect a bank, not an empty table | 20 s |
| 20 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 21 | Error | Reload | "Your finances could not be loaded. Try again in a moment." or "Your linked banks could not be loaded." | 20 s |
| 22 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Error | Reload | The page is back | 15 s |
| 24 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 25 | Offline | Open `http://localhost:3000/chat/health` | The offline page or "Health could not be opened. Try again in a moment." | 10 s |
| 26 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 27 | Refresh | Reload | The same state as before | 20 s |

### Pass

Health opens or says plainly why not, and Finance never shows made-up amounts.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Write also if a bank shows as "Linked bank", "The bank asks you to sign in again before it shares its accounts.", "The bank did not answer, so its accounts could not be listed.", "Your bank is still preparing transactions. Check back in a few minutes.", "Reconnect bank accounts", "Not reported" or "That change was not saved. Try again."

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, run `pnpm dev:accounts reset premium`.
