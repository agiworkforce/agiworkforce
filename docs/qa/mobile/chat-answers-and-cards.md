# Phone chat: tables, code, cards, maps, sources and tools

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What an answer can contain on AGI Mobile and what each part does when touched. The test model can make text, tables, code and a web page. Cards, maps, charts and connected tools need a live model, so those steps are written fully and marked BLOCKED with the test model.

## Covers

- `panel:mobile/markdown-inline`
- `panel:mobile/markdown-image`
- `panel:mobile/markdown-details`
- `dialog:mobile/code-card`
- `panel:mobile/code-execution-block`
- `panel:mobile/code-run-again`
- `panel:mobile/code-execution-plots`
- `panel:mobile/citation-chip`
- `dialog:mobile/web-image-row`
- `panel:mobile/past-chat-citations`
- `panel:mobile/agent-activity-timeline`
- `dialog:mobile/tool-call-timeline`
- `panel:mobile/cloud-tool-approval-controls`
- `panel:mobile/chat-tool-grant-control`
- `panel:mobile/tool-detail-actions`
- `panel:mobile/web-search-tool-card`
- `panel:mobile/run-steer-input`
- `panel:mobile/agi-work-plan-review`
- `panel:mobile/clarify-card`
- `panel:mobile/answer-ui-card`
- `panel:mobile/assistant-surface`
- `panel:mobile/answer-form-surface`
- `panel:mobile/answer-media-surfaces`
- `dialog:mobile/draft-surfaces`
- `panel:mobile/quiz-card`
- `panel:mobile/places-card`
- `sheet:mobile/place-detail`
- `dialog:mobile/map-viewer`
- `panel:mobile/answer-ui-map`
- `panel:mobile/answer-ui-scatter`
- `panel:mobile/stock-quote-card`
- `panel:mobile/currency-card`
- `panel:mobile/product-comparison-card`
- `panel:mobile/message-format-card`
- `panel:mobile/report-chart`
- `panel:mobile/mermaid-diagram-block`
- `panel:mobile/mermaid-diagram-view`

## Set up for this file

These add to the shared steps of the README. Every flow starts with the app already on the simulator or emulator.

- **PHONE-STACK.** Run "Start the stack" from the README, then start AGI Mobile as the README's table says. On the Android emulator also Run `adb reverse tcp:3000 tcp:3000`, so that the phone reaches the network gate.
- **PHONE-SIGN-IN name.** Open AGI Mobile. Tap the menu button at the top left, tap "Settings", tap "Cloud" at the top. On "Log in or sign up", tap "Email address", type the account's address and tap "Continue". If "Enter your password" shows, tap "Use an email code instead". Type `424242`. Agree to the Terms if asked. If "Tasks" shows, tap "Not now"; if "Protect AGI with App Lock" shows, tap "Skip for now". When "Share with AI providers?" shows, tap "Allow".
- **PHONE-KILL.** iPhone: swipe up from the bottom edge and pause, then swipe the AGI card up off the screen. Android: tap the square overview button, then swipe the AGI card away.
- **PHONE-BACKGROUND.** iPhone: swipe up from the bottom edge. Android: tap the home button. Tap the AGI icon to return.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.

## Flow MOBILE-ANSWERS-01: Read text, tables, code and links in an answer

Covers: `panel:mobile/markdown-inline`, `panel:mobile/markdown-image`, `panel:mobile/markdown-details`, `dialog:mobile/code-card`, `panel:mobile/code-execution-block`, `panel:mobile/code-run-again`, `panel:mobile/code-execution-plots`, `panel:mobile/citation-chip`, `dialog:mobile/web-image-row`, `panel:mobile/past-chat-citations`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat as `lane-mobile`.
- State: Gate on Normal.
- Anchors: your message at the right; the answer at the left; inside code a header with the language and icons for copy and expand.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA markdown` | The typed words are shown in the field | 5 s |
| 2 | Tap the arrow | A heading, a paragraph with a link, two lists and a quote, drawn as formatted text | 15 s |
| 3 | Tap the link | The page opens in a browser sheet over the app, with no question first; "Could not open link" if it cannot | 8 s |
| 4 | Close the browser sheet | The chat | 5 s |
| 5 | Long-press the link | A list titled with the link: "Open", "Copy Link", "Share Link" and "Cancel" | 5 s |
| 6 | Tap "Copy Link" | The list closes and a short message says the link was copied | 5 s |
| 7 | Paste into the message box | The link's address | 3 s |
| 8 | Clear the message box | The box is empty | 3 s |
| 9 | Long-press the link again | A list of actions opens | 5 s |
| 10 | Tap "Share Link" | The share sheet | 8 s |
| 11 | Close the share sheet | It is closed and the screen under it is shown | 5 s |
| 12 | Tap "Cancel" if the list is still open | The chat as before | 3 s |
| 13 | Type `QA echo https://example.com/a` | The typed words are shown in the field | 5 s |
| 14 | Click the send button | The message appears at the right of the transcript | 5 s |
| 15 | Tap the address in the answer | The page opens in a browser sheet | 15 s |
| 16 | Close the browser sheet | The chat | 5 s |
| 17 | Type `QA code` | The typed words are shown in the field | 5 s |
| 18 | Tap the arrow ("Send message") | A code block of 3 lines between two sentences, headed by its language or "Plain text" | 15 s |
| 19 | Tap the copy icon on the code | The icon changes to a tick | 3 s |
| 20 | Tap "Expand code" | The code fills the screen | 3 s |
| 21 | Close it | Back in the chat | 3 s |
| 22 | Tap "Edit code" | A code editor opens; BLOCKED if the block has no such icon | 8 s |
| 23 | Type `x` at the end and save | The block shows the changed code; a failure says "Edit failed" | 8 s |
| 24 | Tap the download icon ("Download" and the file name) | The share sheet with a code file; "Download failed" if it cannot be saved | 10 s |
| 25 | Look under the three lines of code | No "Show more" line: only a long block has "Show more" ("Show more code") and later "Show less" ("Show less code") | 5 s |
| 26 | Type `QA html` | The typed words are shown in the field | 5 s |
| 27 | Tap the arrow ("Send message") | A code block with "Preview" ("Preview HTML") | 15 s |
| 28 | Tap "Preview" | "HTML preview" with the page "Test page" and the button "Press me"; while the block is unfinished it says "The HTML preview will appear when this block is complete." | 10 s |
| 29 | Tap "Press me" inside the preview | Nothing outside the preview changes | 3 s |
| 30 | Tap the x ("Close HTML preview") | The chat | 3 s |
| 31 | Type `QA echo ![cat](https://example.com/cat.png)` | The typed words are shown in the field | 5 s |
| 32 | Tap the arrow ("Send message") | A card "Image from example.com" with "Load image" ("Load image from example.com"); no picture is fetched before you tap | 15 s |
| 33 | Tap "Load image" ("Load image from example.com") | "Image failed to load" with "Retry" and "Open image": the address holds no picture | 15 s |
| 34 | Tap "Retry" | The load fails again; "Retry" is gone and "Open image" stays | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 35 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 30 s |
| 36 | Loading | Tap the arrow ("Send message") to send `QA code` | The words arrive bit by bit; the block grows without jumping | 40 s |
| 37 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 38 | Repeated press | Rapid-tap "Expand code" | One full screen, one close returns | 5 s |
| 39 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 40 | Session ends while idle | Wait 90 seconds | "Log in or sign up" with "Your session ended. Sign in again to continue." replaces the chat | 100 s |
| 41 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat again | 90 s |
| 42 | Session ends mid-action | Type `QA long` | The words are in the box | 3 s |
| 43 | Session ends mid-action | Tap the arrow ("Send message") | Numbered lines arrive | 10 s |
| 44 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 45 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" with "Your session ended. Sign in again to continue." replaces the chat | 100 s |
| 46 | Input limits | Set up PHONE-SIGN-IN lane-mobile | The chat again; the answer holds the part that arrived | 90 s |
| 47 | Input limits | Type `QA echo \| a \| b \|` | The typed words are shown in the field | 5 s |
| 48 | Input limits | Tap the arrow ("Send message") | The bars show as text or a table; nothing breaks | 15 s |
| 49 | Input limits | Type `QA echo <script>alert(1)</script> مرحبا 😀` | The typed words are shown in the field | 5 s |
| 50 | Input limits | Tap the arrow ("Send message") | The words show as text and nothing runs | 15 s |
| 51 | Empty | Type `QA empty` | The typed words are shown in the field | 5 s |
| 52 | Empty | Tap the arrow ("Send message") | No empty code block or table appears | 30 s |
| 53 | Error | Type `QA cut` | The typed words are shown in the field | 5 s |
| 54 | Error | Tap the arrow ("Send message") | Half a sentence, then a way to try again or "Continue generating"; write which, never a ring for ever | 40 s |
| 55 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 30 s |
| 56 | Offline | Tap "Expand code" on the code block | The code fills the screen with no connection | 5 s |
| 57 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 30 s |
| 58 | Offline | Close the full screen | The chat | 5 s |
| 59 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 60 | Refresh | Open the chat from the side menu | Code, tables and links are drawn as before, and the picture card asks "Load image" again | 20 s |

### Pass

Every part is readable, a picture from outside is fetched only after a tap, and links ask before leaving the app.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the message typed and what was drawn.

### Reset

1. Delete the chats made here.

## Flow MOBILE-ANSWERS-02: Watch the agent work, approve, deny and steer

Covers: `panel:mobile/agent-activity-timeline`, `dialog:mobile/tool-call-timeline`, `panel:mobile/cloud-tool-approval-controls`, `panel:mobile/chat-tool-grant-control`, `panel:mobile/tool-detail-actions`, `panel:mobile/web-search-tool-card`, `panel:mobile/run-steer-input`, `panel:mobile/agi-work-plan-review`, `panel:mobile/clarify-card`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat as `lane-mobile` with a tool that asks first.
- State: Approvals set to ask.
- Anchors: a line that says "Working…" or "Worked for" under your message; a card asking to approve.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA tool write_file {"path":"a.txt","content":"hi"}` | The typed words are shown in the field | 5 s |
| 2 | Tap the arrow ("Send message") | A line "Working…", then a card with a risk word such as "Medium risk", "Allow once", "Deny" and "Add guidance", and under the answer "Waiting for approval. This response is partial; review the tool request to continue." If the tool is not offered to the phone, write BLOCKED for steps 2 to 17 | 30 s |
| 3 | Tap "Raw JSON" on the card | The call's details are shown | 3 s |
| 4 | Tap "Add guidance" ("Add guidance for" the call) | The field "Tell the agent what to do instead" opens | 5 s |
| 5 | Type `use b.txt` in "Tell the agent what to do instead" ("Guidance for" the call) | The words are in the field | 3 s |
| 6 | Tap "Deny" on the card | The button reads "Denied" at once, with no second question, and nothing is written | 8 s |
| 7 | Type the same message again | The typed words are shown in the field | 5 s |
| 8 | Click the send button | The message appears at the right of the transcript | 5 s |
| 9 | Tap "Allow once" | The button reads "Allowed", the step runs and "Created a file" shows with "Open" and the file name | 20 s |
| 10 | Tap "Show" agent activity ("Show agent activity:" and a summary) | The steps open with "Request" or "Code", "Result" or "Output", and "Error" on a failed one; more steps "Show" a number "earlier steps" | 8 s |
| 11 | Tap "Hide" agent activity ("Hide agent activity:") | They fold up | 3 s |
| 12 | Tap a step, then "View full output" ("View full output for" the tool) | A full view with "Share" and an x ("Close tool details") | 5 s |
| 13 | Type the words of step 1 again | The words are in the box | 3 s |
| 14 | Tap the arrow ("Send message") | A new card | 30 s |
| 15 | Tap "Allow for this chat" | "Allowed for this chat" with "Stop allowing" (read "Stop allowing" the tool "in this chat"), after the note "Conversation approvals last until you delete this chat or reset the tool in Settings, Connectors for this workspace." | 30 s |
| 16 | Tap "Stop allowing" | A question with "Cancel" and a button that stops it | 8 s |
| 17 | Tap the button that stops it | A line says it was stopped; the next call asks again | 8 s |
| 18 | Look at a step that failed or lapsed | "Retry" or "Resend" (and the step name); a lapsed one reads "Approval expired" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up GATE-SLOW and repeat step 1 | "Working…" stays until the card comes | 60 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Repeated press | Rapid-tap "Allow once" on a new card | The card's buttons are off after the first tap; the tool runs once and Terminal 1 shows one follow-up answer | 30 s |
| 22 | Session ends while idle | Set up SESSION-REVOKED while a card waits | The second browser has logged the account out everywhere, and the phone has not changed yet | 30 s |
| 23 | Session ends while idle | Wait 90 seconds | "Log in or sign up" replaces the card; the tool did not run | 100 s |
| 24 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat, with the card still waiting or "Approval expired"; write which | 90 s |
| 25 | Input limits | Paste 4001 characters into "Tell the agent what to do instead" | The field stops at 4,000 | 10 s |
| 26 | Input limits | Type `😀<b>` into the field | Tags show as text | 3 s |
| 27 | Empty | Open a chat with no tool use | No activity line and no cards | 3 s |
| 28 | Error | Set up GATE-FAIL-ONCE | The gate’s page says "Network gate: One server error" | 30 s |
| 29 | Error | Tap "Allow once" | The card goes back to waiting with its buttons working, and a sentence says why | 20 s |
| 30 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 30 s |
| 31 | Offline | Tap "Deny" | "Denied", then the card goes back to waiting with its buttons working, and a sentence says why | 30 s |
| 32 | Offline | Set up GATE-NORMAL | The gate’s page says "Network gate: Normal" | 30 s |
| 33 | Offline | Tap "Deny" | "Denied" and it stays | 20 s |
| 34 | Refresh | Set up PHONE-KILL with a card waiting | AGI Mobile is gone from the list of open apps | 30 s |
| 35 | Refresh | Open the chat | The card waits again or says it expired; the tool never ran by itself | 20 s |

### Pass

Nothing runs without the answer given, once, and every step can be read back.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the card's title and buttons.

### Reset

1. Delete the chat; stop allowing any tool.

## Flow MOBILE-ANSWERS-03: Needs more than this Mac

Covers: `panel:mobile/answer-ui-card`, `panel:mobile/assistant-surface`, `panel:mobile/answer-form-surface`, `panel:mobile/answer-media-surfaces`, `dialog:mobile/draft-surfaces`, `panel:mobile/quiz-card`, `panel:mobile/places-card`, `sheet:mobile/place-detail`, `dialog:mobile/map-viewer`, `panel:mobile/answer-ui-map`, `panel:mobile/answer-ui-scatter`, `panel:mobile/stock-quote-card`, `panel:mobile/currency-card`, `panel:mobile/product-comparison-card`, `panel:mobile/message-format-card`, `panel:mobile/report-chart`, `panel:mobile/mermaid-diagram-block`, `panel:mobile/mermaid-diagram-view`, `panel:mobile/markdown-inline`, `panel:mobile/markdown-image`, `panel:mobile/markdown-details`, `dialog:mobile/code-card`, `panel:mobile/code-execution-block`, `panel:mobile/code-run-again`, `panel:mobile/code-execution-plots`, `panel:mobile/citation-chip`, `dialog:mobile/web-image-row`, `panel:mobile/past-chat-citations`, `panel:mobile/agent-activity-timeline`, `dialog:mobile/tool-call-timeline`, `panel:mobile/cloud-tool-approval-controls`, `panel:mobile/chat-tool-grant-control`, `panel:mobile/tool-detail-actions`, `panel:mobile/web-search-tool-card`, `panel:mobile/run-steer-input`, `panel:mobile/agi-work-plan-review`, `panel:mobile/clarify-card`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`. Each step names its screen; reach it as the flows above do. A step needs a real phone, a live cloud service, a store account, a real mailbox or a second machine that the local stack does not have.
- State: Without that service or device, write each such step BLOCKED with what is missing. A person who has it may run the step.
- Anchors: the control or words that the step quotes, on the screen the step names.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA table` | The words are in the box | 3 s |
| 2 | Click the send button | The message appears at the right of the transcript | 5 s |
| 3 | Look for a table card | A table with columns Item, Count, Price | 15 s |
| 4 | Type `chart that table` | The typed words are shown in the field | 5 s |
| 5 | Tap the arrow ("Send message") | "Show data" then "Hide data", "Save image" ("Save the chart as an image", "Saving…"). BLOCKED with the test model | 15 s |
| 6 | Type `scatter plot of two columns` | The typed words are shown in the field | 5 s |
| 7 | Tap the arrow ("Send message") | A chart with "Show data" and "Hide data"; if it cannot draw "This chart could not be drawn. The data table below has its values." BLOCKED | 15 s |
| 8 | Type `draw a flow diagram` | The typed words are shown in the field | 5 s |
| 9 | Tap the arrow ("Send message") | "Drawing diagram…" then "Diagram" with "Expand diagram", "Show source" ("Show the diagram source", "View source", later "Hide source"). BLOCKED | 15 s |
| 10 | Type `give me a form with a date and a choice` | The typed words are shown in the field | 5 s |
| 11 | Tap the arrow ("Send message") | "Choose a date", "Clear" ("Clear" the field name), "Choose an option", and "(send to chat)" on the send button with "Selected values will be sent as your next message." BLOCKED | 15 s |
| 12 | Type `let me choose with buttons` | The typed words are shown in the field | 5 s |
| 13 | Tap the arrow ("Send message") | "Choose…" or "Choose an option", "Reset", "Share" and "Open" a page; choosing sends the words. BLOCKED | 15 s |
| 14 | Type `show a picture gallery` | The typed words are shown in the field | 5 s |
| 15 | Tap the arrow ("Send message") | "Previous", "Next", "Open image:" and "Copy image URL:" then "Copied image URL:". BLOCKED | 15 s |
| 16 | Type `draft an email to a test address` | The typed words are shown in the field | 5 s |
| 17 | Tap the arrow ("Send message") | A card "Email" with "Subject", "Bcc" when used, "Copy email", "Edit", "Open in Mail" and "Open larger to read and edit" | 15 s |
| 18 | Tap "Edit" ("Edit" the draft), change a word, then "Cancel" | A question "Discard unsaved changes?" with "Your unsaved changes to this draft will be lost.", "Keep editing", "Discard changes". BLOCKED | 8 s |
| 19 | Tap "Save changes" and then "Open in Mail" | "Saving…", then the mail app with the draft; close without sending. BLOCKED; a long draft says it was copied instead | 10 s |
| 20 | Type `quiz me` | The typed words are shown in the field | 5 s |
| 21 | Tap the arrow ("Send message") | "Quiz" and "Flashcards" tabs, "Show a hint", "Next" then "See score", "Correct." or "Not quite. The answer is", "Try again". BLOCKED | 15 s |
| 22 | Tap a flashcard | "Tap to turn over" turns it ("Show the answer." and "Show the question."); "Previous" and "Next" move. BLOCKED | 5 s |
| 23 | Type `cafes near Pune` | The typed words are shown in the field | 5 s |
| 24 | Tap the arrow ("Send message") | "Place 1" rows with "Open in Google Maps" ("Place 1, open in Google Maps"), "Terms"; no result says "No places matched this search." BLOCKED | 20 s |
| 25 | Tap a place | A sheet with photos ("Show photo 2 of 3"), "Directions", "Website", "View on Google Maps", "Previous place", "Next place", "Terms" and "Close place details". BLOCKED | 10 s |
| 26 | Type `show a map of Pune` | The typed words are shown in the field | 5 s |
| 27 | Tap the arrow ("Send message") | "Open" a pin "in Maps", "Full screen map", "Zoom in", "Zoom out", "Close"; a map that fails says "The map could not be loaded." BLOCKED | 20 s |
| 28 | Type `share price of a company` | The typed words are shown in the field | 5 s |
| 29 | Tap the arrow ("Send message") | A chart ("price chart"), ranges, "Previous close", "Live" or "At close", "Pre-market" or "After hours", "Data from" its source, "Prices may be delayed.". BLOCKED | 20 s |
| 30 | Type `convert 10 dollars to euros` | The typed words are shown in the field | 5 s |
| 31 | Tap the arrow ("Send message") | A field "Amount in" the code; typing changes the other side. BLOCKED | 15 s |
| 32 | Type `compare two phones` | The typed words are shown in the field | 5 s |
| 33 | Tap the arrow ("Send message") | A table with "Spec", "Price not found", "Not listed", "Prices checked" and sources ("Source 1," the title). BLOCKED | 20 s |
| 34 | Type `a recipe for tea` | The typed words are shown in the field | 5 s |
| 35 | Tap the arrow ("Send message") | "Prep", "Cook", "Total", "Servings", "Mark" an item "as gathered", "Mark step 1 complete" and "Mark step 1 incomplete", "Toggle calculation steps", "intermediate" steps and "Share result". BLOCKED | 20 s |
| 36 | Look at an answer with a details block, a footnote or an inline picture link | A folding line that opens on tap; "Footnote 1" opens its words; a picture link reads "Image". BLOCKED if the test model cannot make them | 8 s |
| 37 | Tap a small numbered source chip in a searched answer (use `QA search`; BLOCKED without a search model) | The chip is read "Citation 1:" and the source's title. A question with the title and site, "Cancel" and "Open page" | 15 s |
| 38 | Look at a run that used the code sandbox | "Code Execution" with output, "Run again" ("Run this code again"), "Stop" ("Stop the run") while it runs, and pictures with "Retry" when one fails ("Retry" and the file name). BLOCKED: the sandbox is not part of the test model | 10 s |
| 39 | Look at an answer that used an older chat | A line naming the source: a tap on "Open the source conversation" and its title opens that chat. BLOCKED unless memory of past chats made one | 10 s |
| 40 | Look at a picture row answer | "Photos:" with small pictures; a tap opens one with "Visit" and the site name and "Close". BLOCKED: needs a live search | 10 s |
| 41 | Look at a searched step's source rows | "Open source 1," and the title; "Show" a number "more sources" then "Show fewer" ("Show fewer sources"). BLOCKED without real search | 10 s |
| 42 | Look during a long agent run for "Add instructions or change course" | A field "Message the agent" ("Message for the agent") and "Send to the agent" ("Send this message to the agent"); the words reach the running agent. BLOCKED without an agent run | 15 s |
| 43 | Look at a plan card "Review the plan" | "Edit any step before you start. The agent follows this plan.", fields "Step 1", "Remove this step", "Add a step", "Start task", "Cancel", and later "Plan · 1 of 3 done" with "Retry from this step". BLOCKED without a planning model | 15 s |
| 44 | Look at a question card | Choices, a field "Something else…" ("Other answer for" the header), "Send answers" ("Sending" while it goes) and "I'll just type it". BLOCKED without a model that asks | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 45 | Loading | Set up GATE-SLOW | The gate’s page says "Network gate: Slow" | 10 s |
| 46 | Loading | Tap a range on a price chart ("Chart range"); BLOCKED with the test model | "Loading chart…", then the chart or "Chart not available for this range." | 30 s |
| 47 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 48 | Repeated press | Rapid-tap a card's "Share" | One share sheet. BLOCKED without a card | 8 s |
| 49 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere, and the phone has not changed yet | 30 s |
| 50 | Session ends while idle | Tap a button that sends a message from a card | Sign-in is asked before anything is sent. BLOCKED without a card | 20 s |
| 51 | Session ends mid-action | Set up SESSION-REVOKED with a changed draft | The second browser has logged the account out everywhere, and the phone has not changed yet | 30 s |
| 52 | Session ends mid-action | Tap "Save changes" | "Changes could not be saved. Your draft is kept here; try again." BLOCKED without a draft | 20 s |
| 53 | Input limits | Type letters into "Amount in" | Only numbers stay, or "Enter a valid value for" the field. BLOCKED without a card | 5 s |
| 54 | Empty | Type `QA table` | The typed words are shown in the field | 5 s |
| 55 | Empty | Tap the arrow ("Send message") | No card other than the table appears for a plain answer | 15 s |
| 56 | Error | Set up GATE-FAILING | The gate’s page says "Network gate: Server errors" | 30 s |
| 57 | Error | Tap "Save changes" on a draft | "Changes could not be saved. Your draft is kept here; try again." or "Could not share". BLOCKED without a draft | 20 s |
| 58 | Offline | Set up GATE-OFFLINE | The gate’s page says "Network gate: No connection" | 30 s |
| 59 | Offline | Tap "Open in Maps" | "Could not open this place" with "Check your connection and try again." BLOCKED without a card | 10 s |
| 60 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 61 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 62 | Refresh | Open a chat with a card | The card is drawn again, or says "Place details are not saved with the chat. Ask again to see them." or "This result expired or is unavailable." | 15 s |

### Pass

Each card that can be made shows the parts above and does nothing on its own; a card that cannot be made is BLOCKED, never PASS.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the question asked and the card title.

### Reset

1. Delete the chat made for these cards.
