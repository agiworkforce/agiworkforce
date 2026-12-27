# Council: choose who takes part, with which models and limits

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

Council lets several models work on one question as a team. This file covers the way to it in the plus menu, the setup with "Default Council" and "Customize Council", saved councils, models, limits and the estimate. What happens after sending is in `chat/council-run.md`.

## Covers

- `dialog:web/council-setup`
- `panel:web/council-estimate-summary`
- `panel:web/council-customize`
- `menu:web/council-preset-bar`
- `panel:web/council-seat-group`
- `menu:web/council-model-picker`
- `panel:web/council-limit-fields`

## Set up for this file

- **COUNCIL-ON.** On `http://localhost:3000/chat`, click the plus ("Add attachments and tools"), then click "Council". The menu closes and "Council" with a pair of scales stands in the message box.
- **COUNCIL-SETUP.** COUNCIL-ON, then click "Council" in the message box. The dialog "Council" opens.
- Only a step marked **Uses usage** starts a council. A council is very high cost: with real models run such a step only where the run allows it, and mark it BLOCKED otherwise. With the test model of the README it costs no money and still uses the share of the test account.
- Council is released when no feature flag `council.release` closes it and the database has its tables. Without that the plus menu gives a reason in place of the choice, and every flow here is BLOCKED.

## Flow CHAT-COUNCIL-SETUP-01: Turn on Council, read what it will use and send

Covers: `dialog:web/council-setup`, `panel:web/council-estimate-summary`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset premium` first. The message box is empty, "Council" is not in it, and the model is a Cloud one.
- Anchors: the plus ("Add attachments and tools") at the bottom left of the message box; in its menu "Council" under "Deep Research", with the grey words "Very high cost"; in the dialog the title "Council" at the top left and an x ("Close") at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the plus ("Add attachments and tools") | The menu, with "Council" under "Deep Research" and "Very high cost" at the end of its line. It has no tick: nobody turned it on for you | 5 s |
| 2 | Click "Council" | The menu closes. "Council" with a pair of scales and an x ("Turn off Council") stands in the row of the message box, and nothing was sent. A moment later "Very high cost", "Usually" and "at most" with shares of your week stand above the box, and no model is named | 2 s |
| 3 | Click "Council" in the message box ("Set up Council") | A dialog "Council" with "Several models plan, answer, review and decide as a team. This uses much more than one reply." and two tabs, "Default Council" (selected) and "Customize Council" | 5 s |
| 4 | Look at the list | One line for each who takes part: "Architect", "Independent responder" three times, "Critic" twice and "Adjudicator", each with the name of a model at the right. Staff can change these numbers; write the ones you see | 10 s |
| 5 | Look at the end of the dialog | "Usually" with a share of your week, then "At most, then it stops" with a share; below them the number of agents, "about" a number of model calls, and tokens. No amount of money anywhere | 10 s |
| 6 | Look at the two shares again | "Usually" is never higher than "At most, then it stops" | 2 s |
| 7 | Click "Use this council", bottom right | The dialog closes and "Council" is still in the message box | 2 s |
| 8 | Click the x ("Turn off Council") in the message box | "Council" is gone from the message box | 2 s |
| 9 | Set up COUNCIL-SETUP | The dialog "Council" on "Default Council" | 10 s |
| 10 | Click "Turn off Council", bottom left of the dialog | The dialog closes and "Council" is gone from the message box | 2 s |
| 11 | Set up COUNCIL-ON | "Council" stands in the message box | 5 s |
| 12 | Type `QA short` | The words are in the box beside "Council" | 2 s |
| 13 | Press Return | **Uses usage.** "QA short" stands once at the right of the transcript; below it a line of work with a clock and "Follow along", and "Council" is gone from the message box: it was for one message | 30 s |
| 14 | Look | An answer, above it "Council of 7 agents" and a time, and "Open report". With the test model also "Finished with gaps." because it writes no plan and no review a council can read | 600 s |

A yellow sentence under the figures says when a part of your plan would not last, such as "This usually needs more than what is left of your week, so the council may have to wait.", and "the rest would be paid with your usage credits." where they are on. The council is held to the limit that was shown. When what you send is much larger than what the figures counted, it is refused with "What you are sending is larger than what this limit was worked out for. Look at the new estimate, then send it again.": the words are back in the box and the new figures stand above it. BLOCKED on the test stack when the figures were read again before you sent.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 16 | Loading | Set up COUNCIL-SETUP | Grey shapes in the dialog, then the tabs, the list and the figures in the same place. Never "Council is not available for your account." first | 30 s |
| 17 | Loading | Click "Customize Council" | The figures at the end stay while new ones come, with a small turning ring beside them; nothing jumps | 20 s |
| 18 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 19 | Repeated press | Press Escape | The dialog closes and "Council" is in the message box: closing keeps the choice | 2 s |
| 20 | Repeated press | Type `QA short` | The words are in the box | 2 s |
| 21 | Repeated press | Rapid-click the arrow ("Send message") | **Uses usage.** "QA short" stands once and one council starts. A later press may open "Stop this council?" | 30 s |
| 22 | Repeated press | Click "Keep going" if the question is open | The question closes and the council goes on. Write PASS when no question opened | 5 s |
| 23 | Repeated press | Wait | The answer with "Open report" above it | 600 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | The chat still shows | 75 s |
| 25 | Session ends while idle | Set up COUNCIL-SETUP | The sign-in page, or "The council setup did not load." with "Try again". Never an endless wait | 30 s |
| 26 | Session ends mid-action | Set up SIGN-IN premium | The chat page, with your chats | 30 s |
| 27 | Session ends mid-action | Set up COUNCIL-ON | "Council" stands in the message box | 5 s |
| 28 | Session ends mid-action | Type `QA short` | The words are in the box | 2 s |
| 29 | Session ends mid-action | Set up SESSION-END | In the first tab the chats are gone | 30 s |
| 30 | Session ends mid-action | Press Return | Nothing is sent as a council; a sign-in page or words that say the session ended | 30 s |
| 31 | Session ends mid-action | Set up SIGN-IN premium | No new chat was made and no council started | 30 s |
| 32 | Input limits | Set up COUNCIL-ON | "Council" stands in the message box | 5 s |
| 33 | Input limits | Press Return in the empty message box | Nothing is sent and "Council" stays | 2 s |
| 34 | Input limits | Drag `notes.txt` from the Finder onto the message box | Above the box "Council reads the text of this chat, not attached files." with "Remove attachment" and "Turn off Council", and nothing can be sent | 10 s |
| 35 | Input limits | Click "Remove attachment" | The file and the words about it are gone; "Council" stays | 2 s |
| 36 | Empty | Set up COUNCIL-SETUP | "Default Council" works on an account that never saved a council: there is always one ready to go | 10 s |
| 37 | Empty | Press Escape | The dialog closes | 2 s |
| 38 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 39 | Error | Click "Council" in the message box ("Set up Council") | "The council setup did not load." and "Try again" | 20 s |
| 40 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Error | Click "Try again" | The tabs, the list and the figures | 10 s |
| 42 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 43 | Error | Click "Customize Council" | The tab opens | 5 s |
| 44 | Error | Click "Economy" | At the end of the dialog "The estimate could not be read." with "Try again" | 20 s |
| 45 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 46 | Error | Click "Try again" | "Usually" with a share of your week | 10 s |
| 47 | Error | Press Escape | The dialog closes and the message box says "Your Council" | 2 s |
| 48 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 49 | Offline | Type `QA short` | The words are in the box | 2 s |
| 50 | Offline | Press Return | "The council could not start. Try again." or that the connection failed. This chat is new and could not be saved, so the words and "Your Council" are back in the box, and no answer waits in the transcript. A start that is lost in a saved chat is in CHAT-COUNCIL-RUN-04 | 60 s |
| 51 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 52 | Refresh | Reload | "QA short" is in the box again and Council is off: it is never on when a page opens | 15 s |
| 53 | Refresh | Clear the message box | The box is empty | 2 s |

### Pass

Council was never on by itself, its cost was shown before anything started, one press started one council, and a start that failed gave the words and the council back.

### Fail

Take a screenshot of the whole window with the dialog open, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the last five lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL, and delete the chats you made.
2. Run `pnpm dev:accounts reset premium`.

## Flow CHAT-COUNCIL-SETUP-02: Build a council of your own, save it and use it again

Covers: `panel:web/council-customize`, `menu:web/council-preset-bar`, `panel:web/council-seat-group`, `menu:web/council-model-picker`, `panel:web/council-limit-fields`, `dialog:web/council-setup`, `panel:web/council-estimate-summary`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal, then set up COUNCIL-SETUP.
- State: no saved council yet: "Start from" has no part "Saved". No step here starts a council.
- Anchors: the tab "Customize Council"; at its top a list ("Start from") that reads "Default Council", a button "Save as…" and a three-dot button ("More for this council"); below it "Who takes part", "How it runs" and "Limits".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Customize Council" | The list ("Start from"), "Who takes part" with seven parts: "Architect", "Second architects", "Specialists", "Independent responders", "Critics", "Fact checkers" and "Adjudicator", each with a sentence on what it does | 5 s |
| 2 | Click the list ("Start from") | "Default Council", then under "Ready-made" the lines "General research", "Software engineering", "Product strategy", "Business analysis", "Deep reasoning" and "Low cost" | 3 s |
| 3 | Choose "Low cost" | Fewer lines: one architect, two responders, one critic, one adjudicator. "Usually" becomes smaller within a few seconds | 10 s |
| 4 | Click "Add" beside "Specialists" ("Add to Specialists") | A new line with a role, a model with "Chosen for you", and an x. The figures below change | 10 s |
| 5 | Click the role of the new line ("Role") | A list of roles, among them "Researcher", "Data analyst", "Domain expert" and, last, "Custom role" | 3 s |
| 6 | Choose "Custom role" | Two fields under the line: "Role name" ("Role name, such as Contract lawyer") and "Instructions for this role" ("What this role should look at, and what it should leave to others") | 3 s |
| 7 | Click "Use this council" | The dialog stays open. "Name this role." stands under the field and "Name your custom role before you continue." at the end | 3 s |
| 8 | Type `Tax reader` in "Role name" | Both sentences are gone | 3 s |
| 9 | Type `Look only at the tax side.` in "Instructions for this role" | The words are in the field | 3 s |
| 10 | Click the model of the line "Architect" ("Model for Architect: Chosen for you") | A list opens: first "Chosen for you" with "The council picks a model that fits the role." and a tick, then "Search models" and the makers of models | 5 s |
| 11 | Click one model your plan has | The list closes and its name stands on the line, without "Chosen for you" under it | 5 s |
| 12 | Click that model again | The list, with "Chosen for you" first and no tick at it | 5 s |
| 13 | Click "Chosen for you" | The line says "Chosen for you" again | 5 s |
| 14 | Click "Quality" beside "Priority" | "Picks the strongest models and uses much more." and "Usually" becomes higher | 10 s |
| 15 | Click "Any" beside "Models the council picks" | "Any" is selected in place of "One per maker" | 3 s |
| 16 | Click the switch "Ask me before starting" | It is on. The others are "Web research", "Run code" and "Let the council add specialists"; one your account may not use is greyed out with "Not available for your account." | 3 s |
| 17 | Click "Limits" | Eight fields open: "Maximum usage", "Revision rounds", "Maximum agents", "Agents at the same time", "Maximum minutes", "Maximum input tokens", "Maximum output tokens" and "Maximum share per agent"; "None" in grey where no number is needed | 3 s |
| 18 | Clear the field "Maximum minutes" | The field is empty | 2 s |
| 19 | Type `20` in "Maximum minutes" | "20" stands in the field | 2 s |
| 20 | Click "Save as…" | A field "Name for this council" with "Save" and "Cancel"; "Save" is greyed out | 3 s |
| 21 | Type `QA council` | "Save" can be pressed | 2 s |
| 22 | Click "Save" | "Saving…" for a moment, then the list ("Start from") reads "QA council" and the button beside it is a greyed out "Save" | 10 s |
| 23 | Click "Balanced" beside "Priority" | "Changed since you picked it." under the list, and "Save" can be pressed | 3 s |
| 24 | Click "Save" | "Changed since you picked it." is gone | 10 s |
| 25 | Click "Use this council" | The dialog closes and the message box says "Your Council" | 2 s |
| 26 | Click "Your Council" in the message box | "Customize Council" is selected and the list reads "QA council", with "Tax reader" and your 20 minutes | 10 s |
| 27 | Click the three-dot button ("More for this council") | "Save as a new council", "Rename", "Delete" and "Reset to the default" | 3 s |
| 28 | Click "Save as a new council" | The field "Name for this council" holds "QA council copy" | 3 s |
| 29 | Click "Cancel" | The field is gone and nothing was saved | 2 s |
| 30 | Click the three-dot button ("More for this council") | The same menu | 3 s |
| 31 | Click "Rename" | The field holds "QA council" and the button reads "Rename" | 3 s |
| 32 | Clear the field "Name for this council" | The field is empty and "Rename" is greyed out | 2 s |
| 33 | Type `QA council two` | "Rename" can be pressed | 2 s |
| 34 | Click "Rename" | The list reads "QA council two" | 10 s |
| 35 | Click the three-dot button ("More for this council") | The same menu | 3 s |
| 36 | Click "Reset to the default" | The list reads "Default Council" and seven lines of who takes part are back | 5 s |
| 37 | Click the list ("Start from") | "Saved" with "QA council two" stands under "Ready-made" | 3 s |
| 38 | Choose "QA council two" | "Tax reader" and your limits are back | 5 s |
| 39 | Click the x of the line "Tax reader" ("Remove Tax reader") | The line is gone | 3 s |

What only some accounts see: "In credits. Empty uses the estimate’s upper figure." under "Maximum usage" where bought credits pay (`window-full-extra-usage`), "As a share of your week. Empty uses the estimate’s upper figure." where the plan pays, and "The estimate is unavailable because a model here has no price." when a model has none.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 40 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 41 | Loading | Click "Economy" beside "Priority" | The old figures stay with a small turning ring beside them until the new ones are there | 20 s |
| 42 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 43 | Repeated press | Click the three-dot button ("More for this council") | The menu opens | 3 s |
| 44 | Repeated press | Click "Save as a new council" | The field holds "QA council two copy" | 3 s |
| 45 | Repeated press | Rapid-click "Save" | One new saved council. The list ("Start from") holds "QA council two copy" once | 15 s |
| 46 | Session ends while idle | Set up SESSION-REVOKED | The dialog still shows | 75 s |
| 47 | Session ends while idle | Click "Quality" beside "Priority" | The figures cannot be read, or the sign-in page. Your settings stay on screen until then | 30 s |
| 48 | Session ends mid-action | Set up SIGN-IN premium | The chat page. The changes that were not saved are gone; the saved councils are in the list ("Start from") | 30 s |
| 49 | Session ends mid-action | Set up COUNCIL-SETUP | The dialog on "Default Council" | 10 s |
| 50 | Session ends mid-action | Click "Customize Council" | The tab opens | 3 s |
| 51 | Session ends mid-action | Click "Save as…" | The field "Name for this council" | 3 s |
| 52 | Session ends mid-action | Type `Lost?` | The word is in the field | 2 s |
| 53 | Session ends mid-action | Set up SESSION-END | In the first tab the chats are gone; the dialog may close with them | 30 s |
| 54 | Session ends mid-action | Set up SIGN-IN premium | No council "Lost?" was saved: the list ("Start from") shows it nowhere | 30 s |
| 55 | Input limits | Set up COUNCIL-SETUP | The dialog | 10 s |
| 56 | Input limits | Click "Customize Council" | The tab opens | 3 s |
| 57 | Input limits | Click "Limits" | The eight fields | 3 s |
| 58 | Input limits | Clear the field "Revision rounds" | The field is empty | 2 s |
| 59 | Input limits | Type `99` in "Revision rounds" | "99" stands in the field | 2 s |
| 60 | Input limits | Press Tab | The highest number allowed stands there, 3 where staff changed nothing | 2 s |
| 61 | Input limits | Click "Add" beside "Critics" ("Add to Critics") until it is greyed out | No more than five critics, and no more agents than "Maximum agents" allows | 10 s |
| 62 | Input limits | Click "Save as…" | The field "Name for this council" | 3 s |
| 63 | Input limits | Paste 81 letters into "Name for this council" | The field stops at 80 | 3 s |
| 64 | Input limits | Click "Cancel" | The field is gone | 2 s |
| 65 | Empty | Look at a line "Independent responder" | With two of them left neither has an x: a council needs two answers | 3 s |
| 66 | Empty | Look for a line with "Use" and a model | It stands only under a model that cannot be used now, with the reason in yellow. BLOCKED when no model is refused | 3 s |
| 67 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 68 | Error | Click "Save as…" | The field "Name for this council" | 3 s |
| 69 | Error | Type `Kept name` | The words are in the field | 2 s |
| 70 | Error | Click "Save" | "Your councils could not be changed." and the field still holds "Kept name" | 20 s |
| 71 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 72 | Error | Click "Save" | The list reads "Kept name" | 10 s |
| 73 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 74 | Offline | Click "Any" beside "Models the council picks" | "The estimate could not be read." with "Try again"; the choice stays | 20 s |
| 75 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 76 | Offline | Click "Try again" | The figures | 10 s |
| 77 | Refresh | Reload | The chat page with Council off | 15 s |
| 78 | Refresh | Set up COUNCIL-SETUP | The dialog on "Default Council" | 10 s |
| 79 | Refresh | Click "Customize Council" | The tab opens | 3 s |
| 80 | Refresh | Click the list ("Start from") | "Saved" with "Kept name", "QA council two copy" and "QA council two" | 3 s |
| 81 | Refresh | Choose "Kept name" | The list reads "Kept name" | 3 s |
| 82 | Refresh | Click the three-dot button ("More for this council") | The menu | 3 s |
| 83 | Refresh | Click "Delete" | A question "Delete “Kept name”?" that says it "cannot be recovered" and that councils that already ran keep their answers, with "Cancel" and "Delete" | 3 s |
| 84 | Refresh | Click "Delete" in the question | The list reads "Default Council" and "Kept name" is not in it | 10 s |

### Pass

Every choice changed the estimate, nothing could be left half set, a saved council came back whole after a reload, and deleting one asked first.

### Fail

Take a screenshot of the whole window with the dialog open, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the name in the list ("Start from") and the figures at the end.

### Reset

1. Set up GATE-NORMAL.
2. Delete the councils "QA council two" and "QA council two copy" with "More for this council".
3. Turn off Council in the message box.

## Flow CHAT-COUNCIL-SETUP-03: See Council where it cannot be used, on a small window and by keyboard

Covers: `dialog:web/council-setup`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `free` (Set up SIGN-IN free), window 1280 by 800, gate on Normal.
- State: run `pnpm dev:accounts reset free` and `pnpm dev:accounts reset premium` first. No step here starts a council.
- Anchors: the plus ("Add attachments and tools"); "Council" under "Deep Research" in its menu.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the plus ("Add attachments and tools") | "Council" with "Upgrade" at the end of its line and no "Very high cost" | 10 s |
| 2 | Click "Council" | The dialog with the plans opens and says which plans have Council. Council is not turned on | 10 s |
| 3 | Press Escape | The dialog closes; no "Council" in the message box | 3 s |
| 4 | Set up SIGN-IN premium | The chat page | 30 s |
| 5 | Click the plus ("Add attachments and tools") | The menu | 5 s |
| 6 | Click "More" | More lines, among them "Temporary chat" | 3 s |
| 7 | Click "Temporary chat" | The chat is a temporary one | 5 s |
| 8 | Click the plus ("Add attachments and tools") | "Council" is greyed out, and under it "Council needs a saved chat. Turn off temporary chat." | 5 s |
| 9 | Press Escape | The menu closes | 2 s |
| 10 | Open `http://localhost:3000/chat` | A new chat. When it still is a temporary one, a press on "Temporary chat" under "More" ends that | 10 s |
| 11 | Set up PHONE-WIDTH | The page at 390 by 844 | 5 s |
| 12 | Set up COUNCIL-ON | "Council" with the scales stands in the message box and nothing runs out of it | 5 s |
| 13 | Click "Council" in the message box ("Set up Council") | A sheet from the bottom that fills nearly the whole height, with the title "Council" and an x ("Close"). The figures and "Use this council" stay at the bottom while the list moves | 10 s |
| 14 | Click "Customize Council" | Each line of who takes part has its role above its model; nothing is cut off and the page does not move sideways | 5 s |
| 15 | Click the x ("Close") | The sheet closes and "Council" is still in the message box | 3 s |
| 16 | Resize the window to 1280 by 800, without the phone view | The wide page with "Council" in the message box | 5 s |
| 17 | Press Tab until "Council" in the message box has the ring | A ring stands around it | 10 s |
| 18 | Press Return | The dialog opens | 5 s |
| 19 | Press Tab until "Default Council" has the ring | The ring is on the tab and never outside the dialog | 10 s |
| 20 | Press Right arrow | "Customize Council" is selected | 3 s |
| 21 | Press Tab | The ring moves to the first control below the tabs | 3 s |
| 22 | Press Escape | The dialog closes, the ring is back on "Council" and Council is still on | 3 s |
| 23 | Open `http://localhost:3000/chat#settings/capabilities` | "Lockdown mode" with its switch | 10 s |
| 24 | Click the switch "Lockdown mode" | It is on, with "Saved." | 10 s |
| 25 | Set up COUNCIL-SETUP | The dialog, and under the figures in yellow "Lockdown mode is on, so nobody in the council can search the web or run code." The report of a council that ran so says it too | 15 s |
| 26 | Press Escape | The dialog closes | 2 s |
| 27 | Open `http://localhost:3000/chat#settings/capabilities` | "Lockdown mode" is on | 10 s |
| 28 | Click the switch "Lockdown mode" | It is off | 10 s |
| 29 | Open `http://localhost:3000/chat` | A new chat | 10 s |

In a chat with a model on this Mac (Set up from chat/models-and-effort.md, "Use models on this device") "Council" is greyed out with "Council runs in the cloud. Choose a cloud model in a new chat to use it." A chat with an agent has no "Council" at all. A council in a chat whose project was archived is refused like a message: "This project is archived, deleted, or unavailable. Remove the conversation from the project or restore the project before retrying." In a chat with connected account or health data a model that trains on it is refused by name in the setup, with one offered in its place. Where staff turned it off, the line gives that reason. The workspace switch is "Council" in the workspace console.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 31 | Loading | Reload | The chat page | 30 s |
| 32 | Loading | Click the plus ("Add attachments and tools") | While the plan is read, "Council" is greyed out with "Checking your plan…", never "Upgrade" for `premium` | 20 s |
| 33 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 34 | Repeated press | Double-click "Council" in the menu | Council is on and the menu is closed. Write it when Council ended off | 5 s |
| 35 | Session ends while idle | Not applicable: the way to the setup after a session that ended is in CHAT-COUNCIL-SETUP-01. | - | - |
| 36 | Session ends mid-action | Not applicable: unsaved work in the setup when a session ends is in CHAT-COUNCIL-SETUP-02. | - | - |
| 37 | Input limits | Not applicable: nothing is typed in this flow; the limits of the fields are in CHAT-COUNCIL-SETUP-02. | - | - |
| 38 | Empty | Not applicable: the setup always shows the Default Council, so there is no screen without content here. | - | - |
| 39 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 40 | Error | Reload | The page, with an error where the server is needed | 30 s |
| 41 | Error | Click the plus ("Add attachments and tools") | "Council" with "Retry", or greyed out with "Checking your plan…". Never on | 20 s |
| 42 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 43 | Offline | Set up BROWSER-OFFLINE | The page stays | 3 s |
| 44 | Offline | Click the plus ("Add attachments and tools") | The menu opens; "Council" can be turned on or says why not, and nothing is sent | 5 s |
| 45 | Offline | Set up BROWSER-ONLINE | The page works again | 5 s |
| 46 | Refresh | Reload | Council is off again | 15 s |

### Pass

Whoever cannot use Council is told why before anything is chosen, the setup fits a phone, and every control can be reached and left with the keys.

### Fail

Take a screenshot of the whole window with the dialog open, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and close Chrome's tools.
2. Turn off Council in the message box if it is on.
