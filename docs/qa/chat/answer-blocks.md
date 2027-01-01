# Answers on screen: tables, code, cards, maps, diagrams, files and sources

Status: Current

Owner: Repository maintainers

Last updated: 2027-01-01

What an answer can hold and what each control in it does. Copying, editing and rating whole messages are in `chat/transcript-and-message-actions.md`; the artifact panel is in `chat/artifacts-panel.md`.

The test model makes each block from its own cue (README, "The same answer every time"), plus one line with `QA echo` and a card with `QA tool`. Cards that need an outside service cannot be made on the test stack; their steps are BLOCKED.

## Covers

- `panel:web/markdown-content`
- `dialog:web/markdown-table`
- `panel:web/delimited-table`
- `dialog:web/code-block`
- `panel:web/html-code-preview`
- `menu:web/artifact-renderer`
- `dialog:web/message-generated-files`
- `panel:web/image-trust`
- `dialog:web/web-image-strip`
- `panel:web/citation-chip`
- `panel:web/citation-pill`
- `panel:web/web-search-card`
- `panel:web/project-file-citation-chip`
- `panel:web/answer-ui-card`
- `panel:web/answer-ui-map`
- `panel:web/clarify-card`
- `panel:web/quiz-card`
- `panel:web/translation-card`
- `panel:web/answer-surface`
- `panel:web/answer-form`
- `panel:web/answer-gallery`
- `panel:web/answer-map`
- `panel:web/email-block`
- `dialog:web/writing-block`
- `dialog:web/mermaid-diagram`
- `panel:web/svg-concept-gallery`
- `panel:web/message-format-card`
- `panel:web/recipe-card`
- `panel:web/steps-card`
- `panel:web/calculation-card`
- `panel:web/currency-card`
- `panel:web/itinerary-card`
- `panel:web/places-card`
- `panel:web/place-row`
- `panel:web/place-photo-carousel`
- `panel:web/leaflet-map-canvas`
- `panel:web/map-search-card`
- `panel:web/news-stories-card`
- `panel:web/stock-quote-card`
- `panel:web/product-comparison-card`
- `panel:web/weather-card`
- `panel:web/mcp-app-card`
- `panel:web/mcp-resource-list`

## Flow CHAT-BLOCKS-01: Tables, code, links, images and a web page preview

Covers: `panel:web/markdown-content`, `dialog:web/markdown-table`, `panel:web/delimited-table`, `dialog:web/code-block`, `panel:web/html-code-preview`, `menu:web/artifact-renderer`, `panel:web/image-trust`, `dialog:web/message-generated-files`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: a text editor is open; the Downloads folder is visible in the Finder.
- Anchors: the message box; answers at the left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA markdown` | The words stand in the field | 2 s |
| 2 | Press Return | A heading "Test heading", bold and italic words, a link, two lists and a quote; no `#` or `*` showing | 20 s |
| 3 | Click the link | The other site opens in a new tab. Close the tab | 10 s |
| 4 | Type `QA table` | The words stand in the field | 2 s |
| 5 | Press Return | A table "Item", "Count", "Price" with 3 rows and icons "Copy table", "Download as CSV", "Expand table". An answer that holds comma-separated text shows the same kind of table, with "Open this table beside the chat" | 20 s |
| 6 | Click "Copy table" | The tick and "Table copied"; pasting gives the 3 rows | 3 s |
| 7 | Click "Download as CSV" | A file of the table in Downloads | 5 s |
| 8 | Click "Expand table" | "Close expanded table" is on screen | 2 s |
| 9 | Click "Close expanded table" | The table large, then as before | 3 s |
| 10 | Type `QA code` | The words stand in the field | 2 s |
| 11 | Press Return | A block of JavaScript with "Copy code", "Download " the file kind, "Edit this code beside the chat", "Expand code" | 20 s |
| 12 | Click "Copy code" | "Copied" ("Code copied"); pasting gives the 3 lines. A refusal says "Copy failed" | 3 s |
| 13 | Click "Expand code" | "Close expanded code" is on screen | 2 s |
| 14 | Click "Close expanded code" | Large, then as before | 3 s |
| 15 | Click "Download " the file kind | A file in Downloads | 5 s |
| 16 | Click "Edit this code beside the chat" | A panel beside the chat with the code; the box in the answer stays as it is | 5 s |
| 17 | Look at the panel's buttons | Such as "Run" ("Stop" while running, "Run again"), "Apply code to file", "Copy to clipboard" ("Copied!"), "Download or export artifact" | 5 s |
| 18 | Click "Download or export artifact" | Lines such as "Download as " a kind, "Download as text", "Export as PDF", "Export as Word", "Export as Excel", "Copy as Markdown" | 3 s |
| 19 | Press Escape | The list of download lines is closed | 2 s |
| 20 | Type `x` in the code | The box in the answer becomes a card of that file | 3 s |
| 21 | Close the panel | The chat alone | 3 s |
| 22 | Type `QA html` | The words stand in the field | 2 s |
| 23 | Press Return | A code block and a preview of "Test page" with "Press me"; if it fails, "Retry preview" or "Retry isolated preview" | 30 s |
| 24 | Click "Press me" in the preview | It reads "Pressed" | 3 s |
| 25 | Type `QA echo ![cat](https://example.com/cat.png)` | The words stand in the field | 2 s |
| 26 | Press Return | No picture loads by itself: a box "Load image from example.com" or "Load image" | 15 s |
| 27 | Click it | The picture, or a failure with "Retry image" or "Retry" (there is no such picture) | 15 s |
| 28 | Type `QA echo - [ ] buy milk` | The words stand in the field | 2 s |
| 29 | Press Return | A tick box; its label reads "Mark as done" | 15 s |
| 30 | Click the box | The box is ticked | 3 s |
| 31 | Click it again | Ticked ("Mark as not done"), then empty | 3 s |

A made picture or a loaded one may offer "Download image" and "Open image in a new tab". Files an answer made stand as cards with "Download" and a file name, "Download all" ("Download all generated files"), "Retry download of " a name, "Retry preview" and "Close" on an opened preview; BLOCKED unless an answer made a file.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 32 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 40 s |
| 33 | Loading | Type `QA table` | The words stand in the field | 2 s |
| 34 | Loading | Press Return | The table builds without the page jumping up and down | 40 s |
| 35 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 10 s |
| 36 | Repeated press | Rapid-click "Download as CSV" | One file in Downloads for each of the five presses (Chrome may ask once to allow several); the page stays usable | 10 s |
| 37 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the same page | 3 s |
| 38 | Session ends while idle | Click "Copy code" | Copying works from the page | 3 s |
| 39 | Session ends mid-action | Wait 70 seconds | The page still shows the chat; the old sign-in ticket has run out | 75 s |
| 40 | Session ends mid-action | Reload | The sign-in page, or a page headed "Your session expired." with "Sign in again". Write which | 15 s |
| 41 | Session ends mid-action | Set up SIGN-IN premium | The chat with the same blocks | 15 s |
| 42 | Input limits | Type `QA echo <script>alert(1)</script> 😀 سلام` | The words stand in the field | 2 s |
| 43 | Input limits | Press Return | The tag shows as text or is removed; no alert box opens | 15 s |
| 44 | Input limits | Type `QA long` | The words stand in the field | 2 s |
| 45 | Input limits | Press Return | 120 lines scroll inside the chat; no sideways scroll of the page | 60 s |
| 46 | Empty | Type `QA empty` | The words stand in the field | 2 s |
| 47 | Empty | Press Return | No empty code block or table; a row says there was no answer | 45 s |
| 48 | Error | Type `QA cut` | The words stand in the field | 2 s |
| 49 | Error | Press Return | The half sentence stays with a line about the failure | 45 s |
| 50 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 5 s |
| 51 | Offline | Click "Copy table" | "Expand table" is on screen | 2 s |
| 52 | Offline | Click "Expand table" | Both work | 5 s |
| 53 | Offline | Set up BROWSER-ONLINE | No error is left | 5 s |
| 54 | Refresh | Reload | Every block is back as before; the preview asks to load images again | 20 s |

### Pass

Each block copied, downloaded or opened exactly what it showed, and nothing from outside loaded without a press.

### Fail

Take a screenshot of the block, and write the step number, the control and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Delete the downloaded files and the chats, and reset `premium`.

## Flow CHAT-BLOCKS-02: Interactive cards inside an answer

Covers: `panel:web/answer-ui-card`, `panel:web/answer-ui-map`, `panel:web/answer-surface`, `panel:web/clarify-card`, `panel:web/quiz-card`, `panel:web/translation-card`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`, gate on Normal.
- State: when an answer says "The tool … was not offered", write BLOCKED with that answer.
- Anchors: the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `Show a card. QA tool render_answer_ui {"title":"Plan","blocks":[{"type":"checklist","id":"c","title":"Todo","items":[{"label":"Milk","checked":false}]},{"type":"choice","id":"p","label":"Size","style":"dropdown","options":["S","L"],"readout":"Picked {p}"}]}` | The words stand in the field | 2 s |
| 2 | Press Return | A card "Plan" with a tick box "Milk" and a list "Size" that reads "Choose…" first | 30 s |
| 3 | Click the box "Milk" | It is ticked; "Copy checklist" copies the list | 3 s |
| 4 | Click the list | "L" is on screen | 2 s |
| 5 | Choose "L" | The line reads "Picked L" | 3 s |
| 6 | Click "Reset" where the card has it | The card is as first shown | 3 s |
| 7 | Type `Ask me. QA tool ask_clarifying_questions {"questions":[{"header":"Color","question":"Which color?","options":["Red","Blue"]}]}` | The words stand in the field | 2 s |
| 8 | Press Return | A card with the question, "Red", "Blue", "Something else…", "Send answers" and "I'll just type it" | 30 s |
| 9 | Click "Something else…" | A field "Other answer for Color" takes the cursor | 2 s |
| 10 | Type `Green` in "Other answer for Color" | The words are in the field | 3 s |
| 11 | Click "Send answers" | "Sending", then your answer is in the chat and the card says it is answered | 20 s |
| 12 | Type `Quiz me. QA tool create_quiz {"title":"Sums","questions":[{"prompt":"2+2?","options":["4","5"],"correct_option":0,"explanation":"Basic","hint":"Count"}]}` | The words stand in the field | 2 s |
| 13 | Press Return | A card "Sums" with "Quiz" and "Flashcards", "2+2?", "Show a hint". After a click the right answer reads "Correct" with a check, and a wrong one you chose reads "Your answer" with a cross | 30 s |
| 14 | Click "Show a hint" | "5" is on screen | 2 s |
| 15 | Click "5" | "Count"; then "Not quite. The answer is 4." and "See score" | 5 s |
| 16 | Click "See score" | A score line and "Try again" | 3 s |
| 17 | Click "Try again" | "Flashcards" is on screen | 2 s |
| 18 | Click "Flashcards" | The question as a card with "Select to turn over", "Previous" and "Next" | 3 s |
| 19 | Click the card | The answer with "Select to turn back" | 3 s |
| 20 | Type `Translate hello into Spanish. QA tool show_translation {"source_language":"English","translations":[{"target_language":"Spanish","translation":"hola"}]}` | The words stand in the field | 2 s |
| 21 | Press Return | A card with "hola" and a copy button | 30 s |
| 22 | Click the copy button | "Copied"; pasting gives "hola" | 3 s |

A card may also hold charts, sliders, text fields, a clock, a map with "Open … in Maps (opens in a new tab)" and "Maps", buttons that send, copy or open a link, "Choose an option", and pictures. Links that leave the site say "(opens in a new tab)". In a shared or read-only view the clarify card says "Answering is not available in this view." or "These questions are no longer answerable".

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 24 | Loading | Click "Retry from here" under your message of step 1 | A working line, then the card; never raw text of the card | 40 s |
| 25 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Repeated press | Type `Ask me. QA tool ask_clarifying_questions {"questions":[{"header":"Color","question":"Which color?","options":["Red","Blue"]}]}` | The words are in the box | 2 s |
| 27 | Repeated press | Press Return | The card with "Red" and "Blue" | 30 s |
| 28 | Repeated press | Click "Red" | "Red" is selected | 2 s |
| 29 | Repeated press | Rapid-click "Send answers" after choosing "Red" | One answer is sent, one numbered line in Terminal 1 | 20 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the card | 5 s |
| 31 | Session ends while idle | Click the box "Milk" | The tick shows and no error appears | 5 s |
| 32 | Session ends mid-action | Wait 70 seconds | The page still shows the chat; the old sign-in ticket has run out | 75 s |
| 33 | Session ends mid-action | Click "Blue" on the clarify card | "Blue" is selected | 2 s |
| 34 | Session ends mid-action | Click "Send answers" | The sign-in page or a sign-in sentence; the answer is not shown as sent | 15 s |
| 35 | Session ends mid-action | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 36 | Input limits | Type `<b>😀</b>` in "Other answer for Color" | The characters show as typed | 3 s |
| 37 | Input limits | Type only spaces in that field | "Send answers" does not send an empty answer | 3 s |
| 38 | Empty | Type the card message of step 1 with `"blocks":[]` | The words stand in the field | 2 s |
| 39 | Empty | Press Return | No card; the answer is words only | 30 s |
| 40 | Error | Type the card message of step 1 with its last brace missing | The words stand in the field | 2 s |
| 41 | Error | Press Return | "The input after render_answer_ui is not valid JSON." | 20 s |
| 42 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 3 s |
| 43 | Offline | Click "Flashcards" and turn a card | It works from the page | 3 s |
| 44 | Offline | Set up BROWSER-ONLINE | No error is left | 5 s |
| 45 | Refresh | Reload | The cards are back; write whether ticks and quiz answers were kept | 15 s |

### Pass

Each card drew from the answer, one press sent one reply, and a reload kept the card.

### Fail

Take a screenshot of the card, and write the step number, the message you typed and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Delete the chats and reset `premium`.

## Flow CHAT-BLOCKS-03: Diagrams, drafts, forms, drawings, maps and cards

Covers: `panel:web/answer-form`, `panel:web/answer-gallery`, `panel:web/answer-map`, `panel:web/email-block`, `dialog:web/writing-block`, `dialog:web/mermaid-diagram`, `panel:web/svg-concept-gallery`, `panel:web/message-format-card`, `panel:web/recipe-card`, `panel:web/steps-card`, `panel:web/calculation-card`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`, window 1280 by 800, gate on Normal. A text editor is open to paste into.
- State: the test model is running; each block is made by its own cue.
- Anchors: the block inside the answer.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA diagram` | The words stand in the field | 2 s |
| 2 | Press Return | A drawing of three boxes "Start", "Check", "Done" with "Show source", "Copy diagram source" and "Expand diagram" | 30 s |
| 3 | Click "Show source" | The diagram's text under the drawing; the button reads "Hide source" | 3 s |
| 4 | Click "Hide source" | The text is gone | 3 s |
| 5 | Click "Copy diagram source" | "Source copied". A refusal says "Copy failed" | 3 s |
| 6 | Click "Expand diagram" | A large view headed "Diagram" with "Actual size", "Copy diagram source" and "Close" | 3 s |
| 7 | Click "Actual size" | The button reads "Fit to window" and the drawing has its own size | 3 s |
| 8 | Click "Close" | The chat again | 3 s |
| 9 | Type `QA email` | The words stand in the field | 2 s |
| 10 | Press Return | A card headed "Test email" with "To" ada@example.com, "Subject" and the message "Hello Ada,"; buttons "Copy email", "Edit email" and "Open in mail app", and "Connect" where a mail account can be connected. Press neither of the last two | 30 s |
| 11 | Click "Copy email" | "Email copied" (a tick); pasting gives the draft | 3 s |
| 12 | Click "Edit email" | The fields "Cc" and "Bcc" and a field "Message" that can be typed in | 3 s |
| 13 | Type ` Bye.` at the end of "Message" | "Save changes" and "Cancel" appear | 3 s |
| 14 | Click "Save changes" | "Saving…", then the buttons go and the words stay | 15 s |
| 15 | Type `QA writing` | The words stand in the field | 2 s |
| 16 | Press Return | A block headed "Writing" with the two test lines, "Copy this text", "Edit text" ("Edit") and "Open larger to read and edit" | 30 s |
| 17 | Click "Copy this text" | "Copied" ("Text copied") | 3 s |
| 18 | Click "Edit" | A field with the two lines and "Cancel" | 3 s |
| 19 | Type ` changed` | "Save changes" is dark | 3 s |
| 20 | Click "Save changes" | "Saving…", then the block shows the changed text | 15 s |
| 21 | Click "Open larger to read and edit" | A large view with the text | 3 s |
| 22 | Press Escape | The chat again | 3 s |
| 23 | Type `QA form` | The words stand in the field | 2 s |
| 24 | Press Return | A form "Test form": "Name *" holding "Ada", "Size" on "Medium", ticks "Milk" and "Sugar", a slider "Cups" at 2, "Send it (send to chat)" and "Selected values will be sent as your next message." | 30 s |
| 25 | Click the tick box "Milk" | It is ticked | 3 s |
| 26 | Click "Send it (send to chat)" | A new message of yours with the chosen values, and an answer that starts "Test model answer to:"; under the form "Applied values" | 20 s |
| 27 | Type `QA drawings` | The words stand in the field | 2 s |
| 28 | Press Return | One blue square with "Prev" (greyed out), "1 / 3" and "Next" | 30 s |
| 29 | Click "Next" | A green square and "2 / 3" | 3 s |
| 30 | Click "Prev" | The blue square and "1 / 3" | 3 s |
| 31 | Type `QA map` | The words stand in the field | 2 s |
| 32 | Press Return | A map "Map of the listed places" with the stops Chicago, Indianapolis and Louisville, "Open in Maps" for each and "Open route" | 30 s |
| 33 | Click the stop "Chicago" on the list | It is marked on the map | 3 s |
| 34 | Click "Open in Maps" beside Chicago | A new tab with a map search for Chicago. Close the tab | 10 s |
| 35 | Type `QA recipe` | The words stand in the field | 2 s |
| 36 | Press Return | A card "Test pancakes" with a switch "Recipe" and "Text", "Servings" 4, "Print recipe" and the ingredients to tick | 30 s |
| 37 | Click "More servings" | 5 servings and the amounts grow | 3 s |
| 38 | Click "Fewer servings" | 4 servings and "200 g flour" again | 3 s |
| 39 | Click the box "Mark 200 g flour as gathered" | It is ticked | 3 s |
| 40 | Click "Text" | The answer as plain text | 3 s |
| 41 | Click "Recipe" | The card again | 3 s |
| 42 | Type `QA steps` | The words stand in the field | 2 s |
| 43 | Press Return | The steps as text with "View as steps view" under them | 30 s |
| 44 | Click "View as steps view" | A card with three numbered steps and "0% complete"; the button reads "Hide steps view" | 3 s |
| 45 | Click the circle of step 1 ("Mark step 1 complete") | It is ticked, the title is struck through, "33% complete" | 3 s |
| 46 | Type `QA sum` | The words stand in the field | 2 s |
| 47 | Press Return | The calculation as text with "View as calculation view" under it | 30 s |
| 48 | Click "View as calculation view" | A card with 4.80 and "Copy result" ("Copy") | 3 s |
| 49 | Click "Copy result" | "Copied" ("Result copied"); pasting gives 4.80 | 3 s |

"Edit text" also has "Hide" and "Show" with "Previous version" and "Next version" ("Version 2 of 2") once a later answer has rewritten the same text; the test model never does, so write BLOCKED for them. A list of pictures ("Open image: " a title, "Copy image URL: " a title, "Copied", "Copy URL", "Previous", "Next") has no cue: BLOCKED. A form's empty list reads "Choose an option"; a map with several days has "All days", "Show stop … on the map", "Open " a place " in Maps" and "Open route, " a part. A calculation with steps has a line with their number, such as "3 intermediate steps", which opens them. "Copy" reads "Copied". Pressing a ticked step's circle again ("Mark step 1 incomplete") clears it.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 50 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 51 | Loading | Type `QA diagram` | The words stand in the field | 2 s |
| 52 | Loading | Press Return | A placeholder or a working line, then the drawing; never the diagram's text on its own | 60 s |
| 53 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 54 | Repeated press | Type `QA form` | The words stand in the field | 2 s |
| 55 | Repeated press | Press Return | The form "Test form" | 30 s |
| 56 | Repeated press | Rapid-click "Send it (send to chat)" | One new message of yours and one numbered line in Terminal 1, not five (report five) | 30 s |
| 57 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the same page | 5 s |
| 58 | Session ends while idle | Click "Show source" under a diagram | It opens | 3 s |
| 59 | Session ends mid-action | Click "Edit" on the writing block | A field with its text | 3 s |
| 60 | Session ends mid-action | Type ` late` | "Save changes" is dark | 3 s |
| 61 | Session ends mid-action | Wait 70 seconds | The page still shows the block, or your chats are gone from it. Write which | 75 s |
| 62 | Session ends mid-action | Click "Save changes" | "Changes could not be saved. Your draft is kept here; try again.", or the block is gone with your chats. Write which; a save that looks done is FAIL | 15 s |
| 63 | Input limits | Set up SIGN-IN premium | The account button at the bottom of the sidebar shows your name | 15 s |
| 64 | Input limits | Click the chat in the sidebar | The blocks are there | 15 s |
| 65 | Input limits | Click "Edit" on the writing block | A field with its text | 3 s |
| 66 | Input limits | Type `<b>😀 سلام` | The words stand in the field | 2 s |
| 67 | Input limits | Click "Save changes" | The characters are kept as typed, shown as text | 15 s |
| 68 | Empty | Click "Edit" on the writing block | A field with its text | 3 s |
| 69 | Empty | Clear the field | It is empty and "Save changes" is dark; do not press it | 3 s |
| 70 | Empty | Click "Cancel" | A question "Discard unsaved changes?" with "Discard changes" and "Keep editing" | 3 s |
| 71 | Empty | Click "Discard changes" | The old text is back | 3 s |
| 72 | Empty | Clear "Name" in the test form | The field is empty | 3 s |
| 73 | Empty | Click "Send it (send to chat)" | "Enter a valid value for Name." and nothing is sent | 3 s |
| 74 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 15 s |
| 75 | Error | Click "Edit" on the writing block | A field with its text | 3 s |
| 76 | Error | Type ` again` | "Save changes" is dark | 3 s |
| 77 | Error | Click "Save changes" | "Changes could not be saved. Your draft is kept here; try again." and the words stay | 30 s |
| 78 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 79 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 15 s |
| 80 | Offline | Click "Next" under the drawings | The next square: it needs no connection | 3 s |
| 81 | Offline | Set up BROWSER-ONLINE | The list in Chrome's Network tab says "No throttling" | 20 s |
| 82 | Refresh | Reload | Saved changes are still there; step 1 of the steps card is still ticked; the flour is no longer ticked | 20 s |

### Pass

Every block's controls did what their words say and edits were kept or their loss was said.

### Fail

Take a screenshot of the block, and write the step number, the cue and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, delete the chats and reset `premium`.

## Flow CHAT-BLOCKS-04: Cards from outside services, sources and apps

Covers: `panel:web/currency-card`, `panel:web/itinerary-card`, `panel:web/places-card`, `panel:web/place-row`, `panel:web/place-photo-carousel`, `panel:web/leaflet-map-canvas`, `panel:web/map-search-card`, `panel:web/news-stories-card`, `panel:web/stock-quote-card`, `panel:web/product-comparison-card`, `panel:web/weather-card`, `panel:web/mcp-app-card`, `panel:web/mcp-resource-list`, `panel:web/citation-chip`, `panel:web/citation-pill`, `panel:web/web-search-card`, `panel:web/project-file-citation-chip`, `dialog:web/web-image-strip`

First run: to confirm

### Preconditions and visual anchors

- Start: a new chat, signed in as `premium`. Steps 2 to 14 need services or keys the test stack lacks: write BLOCKED with the one missing. Step 18 runs with a Google model and `QA search`.
- State: a project with `notes.txt` for step 22.
- Anchors: the card under or inside the answer.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type a request for the weather or an exchange rate | The words stand in the field | 2 s |
| 2 | Press Return | A weather or currency card with the place or amounts and where they come from | 45 s |
| 3 | Type a request for a share price | The words stand in the field | 2 s |
| 4 | Press Return | A card with "View chart data", a table "… prices" with "Date and time" and "Price" | 45 s |
| 5 | Type a request for places nearby | The words stand in the field | 2 s |
| 6 | Press Return | Rows of "Place" with "Open in Google Maps", "Directions", "Website", photos ("Show photo … of …", "View on Google Maps") and "Terms"; a map with "Zoom in", "Zoom out", "Full screen map", "Exit full screen" | 45 s |
| 7 | Type a request for a route or a trip plan | The words stand in the field | 2 s |
| 8 | Press Return | A plan with "Google Maps" and "Terms"; a map card with "Open route" and "Open in Maps" | 45 s |
| 9 | Type a request for today's news on a topic | The words stand in the field | 2 s |
| 10 | Press Return | Stories, each link marked "(opens in a new tab)" | 45 s |
| 11 | Type a request to compare two products | The words stand in the field | 2 s |
| 12 | Press Return | A card with "View product", "Buy at " a shop, and links "(opens in a new tab)" | 45 s |
| 13 | Type a request that uses a connected app with its own card | The words stand in the field | 2 s |
| 14 | Press Return | A card asking "Allow once" or "Deny" before it acts; its resources list with "Try again" on failure | 45 s |
| 15 | Press Command Shift K | The list "Models" opens | 3 s |
| 16 | Choose a Google model | The list closes and its name stands in the message box | 5 s |
| 17 | Type `QA search` | The words stand in the field | 2 s |
| 18 | Press Return | Two sentences with small numbered sources. Hover one for its page; a list may read "Web search: " words, "… results", "Open in new tab", "Show more (… more)" and "Open citation: " a title | 45 s |
| 19 | Type `QA badsource` | The words stand in the field | 2 s |
| 20 | Press Return | Two sentences and two sources: "Example Domain" is a link, "Unsafe Example" is plain text and no link | 45 s |
| 21 | Type a question about the code word in the project chat | The words stand in the field | 2 s |
| 22 | Press Return | A small chip naming `notes.txt` that opens the file. BLOCKED without real retrieval | 45 s |
| 23 | Type a request for pictures of a thing | The words stand in the field | 2 s |
| 24 | Press Return | A strip of pictures with "View larger: " and "Visit "; a press opens one large | 45 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 45 s |
| 26 | Loading | Type `QA search` | The words stand in the field | 2 s |
| 27 | Loading | Press Return | A working line, then sources | 45 s |
| 28 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 10 s |
| 29 | Repeated press | Rapid-click a source | One tab opens, not five | 10 s |
| 30 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the same page | 3 s |
| 31 | Session ends while idle | Hover a source | The preview still shows | 3 s |
| 32 | Session ends mid-action | Wait 70 seconds | The page still shows the chat; the old sign-in ticket has run out | 75 s |
| 33 | Session ends mid-action | Reload | The sign-in page, or a page headed "Your session expired." with "Sign in again". Write which | 15 s |
| 34 | Session ends mid-action | Set up SIGN-IN premium | The same chat with its sources | 15 s |
| 35 | Input limits | Type `QA search <b>😀` | The words stand in the field | 2 s |
| 36 | Input limits | Press Return | The sources come and the tag stays text in your message | 45 s |
| 37 | Empty | Type `QA short` | The words stand in the field | 2 s |
| 38 | Empty | Press Return | No sources, chips or cards | 20 s |
| 39 | Error | Type `QA error` | The words stand in the field | 2 s |
| 40 | Error | Press Return | A failure row and no half card | 45 s |
| 41 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 3 s |
| 42 | Offline | Hover a source | Its title and address show | 3 s |
| 43 | Offline | Set up BROWSER-ONLINE | Sources open again | 10 s |
| 44 | Refresh | Reload | Sources and cards are the same | 15 s |

### Pass

Every card said where its facts came from and every link said it leaves the page.

### Fail

Take a screenshot of the card, and write the step number, the model and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Delete the chats and the project made for step 22.
