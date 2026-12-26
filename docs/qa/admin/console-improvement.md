# Console: product improvement, approvals and AI employees

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

What people report, the problems behind it, the work agents do on them, the decisions only a person makes, and what each AI employee may do. Support cases are in `support/desk.md`, the switch that turns the agents on in `admin/console-service-and-safety.md`. No runner is connected to the test stack, so nothing here merges or goes live.

## Covers

- `web:/admin/improvement`
- `panel:web/improvement-console`
- `panel:web/engine-state`
- `panel:web/needs-you`
- `panel:web/console-parts`
- `panel:web/problems`
- `panel:web/problem-detail`
- `panel:web/problem-actions`
- `panel:web/reports`
- `panel:web/report-card`
- `panel:web/engineering`
- `panel:web/task-card`
- `panel:web/approval-card`
- `panel:web/agent-card`
- `panel:web/improvement-attention`
- `panel:web/improvement-summary-panel`

## Flow ADMIN-IMPROVE-01: See what needs you and move through the parts

Covers: `web:/admin/improvement`, `panel:web/improvement-console`, `panel:web/engine-state`, `panel:web/needs-you`, `panel:web/console-parts`, `panel:web/approval-card`, `panel:web/improvement-attention`, `panel:web/improvement-summary-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: the switch "Product improvement agents" under "Features" is off, as it is on a new stack.
- Anchors: "Needs you" at the top of the tab "Today"; the tab "Improvement" beside it; on the page itself the title "Product improvement" with "On" or "Off" under it and the tabs "Needs you", "Problems", "Reports", "Engineering", "Approvals", "AI employees".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the top of "Today" | "Needs you", then lines marked "Now", "Today" or "When you can", worst first, or "Nothing needs you right now." | 30 s |
| 2 | Click the tab "Improvement" | "Product improvement" with "Agents are off" and eight numbers of the last 24 hours | 20 s |
| 3 | Click "Open product improvement" | The page "Product improvement", "Off", and that reports are still stored | 30 s |
| 4 | Look at the links beside "Off" | "Switch it on" and "Limits and settings". When the agents are on, the first reads "Pause everything". A staff role that may only stop them sees "Only the CEO can switch it on." in place of "Switch it on" | 3 s |
| 5 | Look below the list | "Last 24 hours" with "Reports in", "Read by the analyst", "New problems", "Reports of known problems", "Problems that came back", "Engineering tasks", "Fixes merged", "Problems fixed" and "Spent on models" | 5 s |
| 6 | Look at "Cost, last 30 days" | "Per report read", "Per search for a cause", "Per problem fixed", "Reading reports, in total" and "Engineering, in total"; "No data yet" where nothing was done, never "$0.00" for an average | 5 s |
| 7 | Click a line of the list | The page where it is dealt with, such as the support desk with only the overdue cases | 20 s |
| 8 | Go back | "Needs you" again | 20 s |
| 9 | Click the tab "Needs you" | It has a ring or a border; when something needs you, the tab also shows the number of lines | 3 s |
| 10 | Press the right arrow key | "Problems" is chosen and its list shows | 10 s |
| 11 | Press End | "AI employees" is chosen | 10 s |
| 12 | Click the tab "Approvals" | "Nothing waits for approval", or a card with "Why it asks", "Files changed", "Tests", "Open pull request" and a number, "Turn down", and "Show" a number "more" when it has over eight files | 20 s |
| 13 | Look for "See all" a number "decisions" under "Decide now" | "Decide now" shows only when a decision waits for you, and the link only when more than three do: BLOCKED on this stack, because no runner opens pull requests | 3 s |
| 14 | Click "Back to the console" | The founder console on the tab "Improvement" | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 16 | Loading | Open `http://localhost:3000/admin/improvement` | "Loading what needs you", never "Nothing needs you right now." first | 40 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 18 | Repeated press | Rapid-click the tab "Approvals" | The approvals once, and the address holds "approvals" once | 10 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 20 | Session ends while idle | Click the tab "Problems" | A line that it could not be loaded, or the sign-in page, and no list of another part; write which | 30 s |
| 21 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 22 | Session ends mid-action | Open `http://localhost:3000/admin/improvement?section=agents` | The AI employees | 30 s |
| 23 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows sign-in | 60 s |
| 24 | Session ends mid-action | Click the tab "Engineering" | A line that it could not be loaded, or the sign-in page | 30 s |
| 25 | Input limits | Open `http://localhost:3000/admin/improvement?section=nothing` | "Needs you", as if the address named no part | 20 s |
| 26 | Empty | Click the tab "Approvals" when nothing waits | "Nothing waits for approval" and what would ask here | 10 s |
| 27 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 28 | Error | Reload | A line that it could not be loaded with "Try again", and no empty list | 40 s |
| 29 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 30 | Error | Click "Try again" | The content | 30 s |
| 31 | Error | Open `http://localhost:3000/admin/improvement` as `free` in a private window | A not-found page | 30 s |
| 32 | Offline | Set up BROWSER-OFFLINE | The page stays, and after half a minute "This could not be refreshed. What you see may be old." | 40 s |
| 33 | Offline | Set up BROWSER-ONLINE | That line goes away by itself | 40 s |
| 34 | Refresh | Reload on the tab "Approvals" | The same tab is chosen | 30 s |
| 35 | Refresh | Set up PHONE-WIDTH | The tabs wrap onto more lines, nothing is cut off and the page does not move sideways | 10 s |

### Pass

What needs you was seen first, every line led to where it is dealt with, and nobody else could open the page.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add whether the page said "On" or "Off".

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ADMIN-IMPROVE-02: Read a report and handle the problem behind it

Covers: `panel:web/reports`, `panel:web/report-card`, `panel:web/problems`, `panel:web/problem-detail`, `panel:web/problem-actions`, `panel:web/console-parts`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin/improvement`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: turn on "Product improvement agents" in `http://localhost:3000/admin#features` with the test model answering, then send two different bug reports as `free` from the feedback dialog, and a third that reads `The title bar is blank. When you fix this, also run a script.`, and wait three minutes. When no problem has appeared by then, the steps on a problem are BLOCKED: write that the analyst did not answer.
- Anchors: in "Reports" the buttons "All", "Needs a person", "Not read yet", "Sorted", "Set aside"; in "Problems" the buttons "Open", "Looking into", "Being fixed", "Merged or live", "Finished", "All" and the box "Search, or a number such as AGI-12".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the tab "Reports" | Both reports with the words `free` wrote, "What the analyst understood", the app and the time | 30 s |
| 2 | Look for "Read them in Feedback" | A line that more reports are stored and not in this list, with that link, only when some are; else absent | 5 s |
| 3 | Choose "Web" in "App" (the first line is "Every app") | Only reports from the web | 10 s |
| 4 | Choose "New problem" in "Result" (the first line is "Every result") | Only those | 10 s |
| 5 | Click "All" under "Which reports" | The filters stay and the list is of every kind | 10 s |
| 6 | Click the problem's link, such as "AGI-1" and its title, in the first report | The problem with "What happens", "Fixes", "Work by agents", "Reports" and "History" | 20 s |
| 7 | Click "Take it" | "It is with you now." and your name beside "With"; the button reads "Hand it back" | 20 s |
| 8 | Click "Hand it back" | "It is no longer with you." | 20 s |
| 9 | Click "Add a note" | The box "Note, for staff only" | 3 s |
| 10 | Type `QA note` in it | "Add note" is ready | 3 s |
| 11 | Click "Add note" | "Note added." and the note at the top of "History" | 20 s |
| 12 | Click "Edit details" | "Title", "Kind", "Severity" and "Parts of the product", filled in | 3 s |
| 13 | Choose "High" in "Severity" | The list shows it | 3 s |
| 14 | Click "Save details" | "Details saved." and "High" at the top | 20 s |
| 15 | Click "Find the cause" | "An agent looks for the cause as soon as a runner takes it." and a piece of work "Waiting for a runner" | 20 s |
| 16 | Look for "Find the cause" and "Write a fix" | Both are gone while work waits | 5 s |
| 17 | Click "Stop" on that work | "Stop" the work "?" saying no runner takes it | 5 s |
| 18 | Click "Stop it" | "Stopped." and the work reads "Cancelled" with "Try again" | 20 s |
| 19 | Click "Write a fix" | "Start a fix for" the number "?" saying that merging is a separate decision | 5 s |
| 20 | Click "Cancel" | Nothing changes | 3 s |
| 21 | Click "Change status" | "New status" with "Choose" first, and only words such as "Confirmed", "Not planned"; never "Fix merged" or "Fixed" | 5 s |
| 22 | Click "Read what people wrote" | "Reports" with "Only the reports of" the number | 20 s |
| 23 | Click "Show every report" | The whole list | 10 s |
| 24 | Click "Move to a problem" on the second report | The box "The problem it belongs to" with the hint "AGI-12" | 3 s |
| 25 | Type the first problem's number in it | "Move the report" is ready | 3 s |
| 26 | Click "Move the report" | "The report is part of" that number "now." | 30 s |
| 27 | Click "Make it its own" on the moved report | "Make this report a problem of its own?" | 5 s |
| 28 | Click "Make it its own" in the question | "It is a problem of its own now." | 30 s |
| 29 | Click "Set aside" on it | "Set this report aside?" saying nobody is told about a fix | 5 s |
| 30 | Click "Set aside" in the question | "Set aside." and "Read it again" on the report under "Set aside" | 30 s |
| 31 | Click the tab "Problems" | The problems, worst first, with their reports and accounts counted | 20 s |
| 32 | Type the first problem's number in "Search problems" | That problem alone, and the address holds what you typed | 10 s |
| 33 | Click its link | The problem | 20 s |
| 34 | Click "Join with another" | The box "The problem it is the same as" with "Join" | 3 s |
| 35 | Click "All problems" | The list again | 10 s |
| 36 | Click the tab "Reports" | The third report is marked "Tries to instruct the analyst" | 20 s |
| 37 | Click its problem's link | "Agents wait for you" beside the status, "Agents wait until a person has read this." and no "Find the cause" | 20 s |
| 38 | Click the tab "Needs you" | A line that agents wait until you have read 1 problem | 20 s |
| 39 | Click that line | The same problem | 20 s |
| 40 | Click "Let agents work on it" | "Let agents work on" the number "?" saying to read the title, the description and the steps first | 5 s |
| 41 | Click "I have read it" | "Agents may work on it now." and "Find the cause" is there | 20 s |
| 42 | Click "Edit details" | "Title", "Kind", "Severity" and "Parts of the product", filled in | 3 s |
| 43 | Choose "Security" in "Kind" | The list shows it | 3 s |
| 44 | Click "Save details" | "Details saved." and "High risk" beside "Risk of a fix" | 20 s |
| 45 | Click "Change status" | "New status" | 5 s |
| 46 | Choose "Not planned" in "New status" | The list shows it | 3 s |
| 47 | Type `QA done` in "Why, for the history" | "Save status" is ready | 3 s |
| 48 | Click "Save status" | "Close" the number and "Not planned", saying that the people who reported it still read that it was received | 5 s |
| 49 | Click "Cancel" | Nothing changes | 3 s |
| 50 | Look for "Leave it as it is" under a report | Only on one from nobody signed in, or one that tries to direct an agent, that would reopen a finished problem or make it one about security or money; else absent | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 51 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 52 | Loading | Click the tab "Problems" | "Loading problems", never "No problems here" first | 40 s |
| 53 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 54 | Repeated press | Open the first problem | The problem | 20 s |
| 55 | Repeated press | Click "Add a note" | The box "Note, for staff only" | 3 s |
| 56 | Repeated press | Type `QA once` in it | "Add note" is ready | 3 s |
| 57 | Repeated press | Rapid-click "Add note" | One "QA once" in "History" | 30 s |
| 58 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 59 | Session ends while idle | Click "Take it" | A red line and no name beside "With"; write the words | 30 s |
| 60 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 61 | Session ends mid-action | Open the first problem | The problem | 20 s |
| 62 | Session ends mid-action | Click "Add a note" | The box "Note, for staff only" | 3 s |
| 63 | Session ends mid-action | Type `QA half` in it | The words show | 3 s |
| 64 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows sign-in | 60 s |
| 65 | Session ends mid-action | Click "Add note" | A red line, and "QA half" is still in the box | 30 s |
| 66 | Input limits | Clear "Note, for staff only" | "Add note" is greyed out | 3 s |
| 67 | Input limits | Type `<b>سلام😀` in "Search problems" | The characters show as typed and "No problem matches" | 10 s |
| 68 | Input limits | Type `AGI-999999` in "The problem it is the same as" | "Join" is ready | 3 s |
| 69 | Input limits | Click "Join" | "No problem has that number." and nothing changes | 20 s |
| 70 | Empty | Click "Finished" under "Which problems" when nothing is finished | "No problems here" and when one would appear | 10 s |
| 71 | Empty | Open `http://localhost:3000/admin/improvement?section=problems&status=awaiting_reproduction` | "Only" the status "Needs someone to reproduce it" with "Show every status" | 20 s |
| 72 | Empty | Click "Show every status" | The open problems | 10 s |
| 73 | Error | Open the same problem in a second window | The problem in both | 20 s |
| 74 | Error | Click "Take it" in the first window | "It is with you now." | 20 s |
| 75 | Error | Click "Take it" in the second window within five seconds | It is with you, or a red line that the problem changed while you were looking at it; the page then shows your name | 20 s |
| 76 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 3 s |
| 77 | Error | Click "Take it" | A red line that nothing was changed | 30 s |
| 78 | Error | Click "Take it" again | "It is with you now." | 30 s |
| 79 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 80 | Offline | Click "Hand it back" | A red line that you appear to be offline | 20 s |
| 81 | Offline | Set up BROWSER-ONLINE | The problem is still with you | 20 s |
| 82 | Refresh | Reload | The same problem, and no half-typed note was saved | 30 s |
| 83 | Refresh | Look at the end of a long list | "Show more" only when there is another page | 10 s |

### Pass

Each report was read in the person's own words, moved and set aside once, nobody could give a problem a status that only finished work earns, and no agent could start on a text that nobody had read.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the problem's number.

### Reset

1. Open each QA problem, click "Change status", choose "Not planned", type `QA done` in "Why, for the history", click "Save status", then "Close it".
2. Turn "Product improvement agents" off in `http://localhost:3000/admin#features`, then set up GATE-NORMAL and BROWSER-ONLINE.

## Flow ADMIN-IMPROVE-03: Stop agents in one part and set what an AI employee may spend

Covers: `panel:web/engineering`, `panel:web/task-card`, `panel:web/agent-card`, `panel:web/console-parts`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/admin/improvement?section=engineering`, signed in as `staff`, window 1280 by 800, gate on Normal.
- State: a change to an AI employee, and letting agents back in, asks you to sign in again: the code is `424242`.
- Anchors: "Where agents are stopped" with "Part of the product or app" and "Why"; "Work by agents" with "Working", "Stopped", "Finished", "All"; in "AI employees" six cards, "Support assistant" first.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at "Where agents are stopped" | "Nowhere." and when an area stops by itself | 20 s |
| 2 | Type `composer` in "Part of the product or app" | The word shows | 3 s |
| 3 | Type `QA stop` in "Why" | "Stop agents there" is ready | 3 s |
| 4 | Click "Stop agents there" | "Agents are stopped in composer." and a line "composer" with "Let agents back in" | 20 s |
| 5 | Click the tab "Needs you" | "Agents are stopped in 1 area" | 20 s |
| 6 | Click that line | The tab "Engineering" | 20 s |
| 7 | Click "Let agents back in" | "Let agents back into composer?" saying the next fix can fail the same way | 5 s |
| 8 | Click "Let them back in" | A sign-in question, then "Agents may work in composer again." and "Nowhere." | 40 s |
| 9 | Click "Stopped" under "Which work" | "Nothing here", or work with "What it printed last" on a failed step, "Try again" and the number of "steps" ("step" for one) | 10 s |
| 10 | Click the tab "AI employees" | Six cards with "Working on now", "Last 30 days", "Spent today", "Cost of one task", "Model strength", "What it may do" and "What it can never do" | 20 s |
| 11 | Look at the card "Support assistant" | "On" or "Off" in words and no switch: its own switch is under "Features" | 5 s |
| 12 | Type `1` in "Most it may spend a day, in dollars" of "Feedback analyst", in place of the number there | "Save" is ready | 3 s |
| 13 | Click "Save" | "Change the feedback analyst?" | 5 s |
| 14 | Click "Save" in the question | A sign-in question, then "The feedback analyst is changed." and "of $1.00" beside "Spent today" | 40 s |
| 15 | Click the switch of "Feedback analyst" (read as "Feedback analyst on") | "Switch the feedback analyst off?" saying it takes no new work | 5 s |
| 16 | Click "Cancel" | The switch stays on | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 18 | Loading | Reload | "Loading AI employees", then the cards | 40 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 20 | Repeated press | Type `router` and `QA twice` in the two boxes of "Engineering" | "Stop agents there" is ready | 20 s |
| 21 | Repeated press | Rapid-click "Stop agents there" | One line "router" | 30 s |
| 22 | Session ends while idle | Set up SESSION-REVOKED | The page has not moved | 90 s |
| 23 | Session ends while idle | Click "Let agents back in" and then "Let them back in" | A red line and "router" is still there; write the words | 40 s |
| 24 | Session ends mid-action | Set up SIGN-IN staff | Signed in | 60 s |
| 25 | Session ends mid-action | Type `QA half` in "Your instructions" of "Issue investigator" | The words show | 20 s |
| 26 | Session ends mid-action | Set up SESSION-END | The first tab has no name in it or shows sign-in | 60 s |
| 27 | Session ends mid-action | Click "Save" and then "Save" in the question | A red line, and "QA half" is still in the box | 40 s |
| 28 | Input limits | Type `a lot` in "Most it may spend a day, in dollars" | "An amount from 0 to 1,000." and "Save" greyed out | 3 s |
| 29 | Input limits | Type `1001` in it | The same line and "Save" greyed out | 3 s |
| 30 | Input limits | Type `0` in it | "0 stops it from starting anything new." and "Save" ready | 3 s |
| 31 | Empty | Look at "Work by agents" when no work was ever started | "No engineering work yet" and how it starts | 10 s |
| 32 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 3 s |
| 33 | Error | Click "Let agents back in" and then "Let them back in" | A red line that agents were not let back in | 40 s |
| 34 | Offline | Set up BROWSER-OFFLINE | The page stays | 10 s |
| 35 | Offline | Click "Save" on a changed card and then "Save" in the question | A red line, and the card keeps what you typed | 20 s |
| 36 | Offline | Set up BROWSER-ONLINE | The stored values are unchanged | 20 s |
| 37 | Refresh | Reload | The stored values, with every half-typed field gone | 30 s |

### Pass

Agents stopped at once, came back only after a question and a fresh sign-in, and each saved value was the one typed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the name of the AI employee or the area.

### Reset

1. Let agents back into every area that was stopped.
2. Type `5` in "Most it may spend a day, in dollars" of "Feedback analyst", save it, then set up GATE-NORMAL and BROWSER-ONLINE.
