# Decks, study sets, design briefs and templates

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Decks and charts, quizzes and flashcards, design briefs and saved templates. The document editor and comments are in `chat/artifact-editing.md`. Opening the panel, versions and publishing are in `chat/artifacts-panel.md`.

## Covers

- `dialog:web/presentation-workspace`
- `menu:web/deck`
- `panel:web/chart-data-editor`
- `panel:web/slide-view`
- `dialog:web/rendered-pages`
- `panel:web/study-document`
- `panel:web/quiz-view`
- `panel:web/flashcards-view`
- `panel:web/study-set-editors`
- `dialog:web/design-brief`
- `dialog:web/library-dialogs`

## Flow ARTIFACT-EDIT-03: Edit and present a deck with a chart

Covers: `dialog:web/presentation-workspace`, `menu:web/deck`, `panel:web/chart-data-editor`, `panel:web/slide-view`, `dialog:web/rendered-pages`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Set up MAKE-DECK.
- Anchors: the slide in the panel; the row of small slides under it; "Edit slide", "Theme", "Insert", "Slide" and "Ask about slide" above it; the arrow-head button "Present" at the top right of that row.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the slide and the small slides under it | Slide 1 "Test slides" (read aloud "Slide 1 of 3"), three small slides, and the left arrow ("Previous slide") greyed out | 5 s |
| 2 | Click the right arrow ("Next slide") | Slide 2 "Second slide" | 3 s |
| 3 | Click the third small slide (read aloud "Slide 3: Third slide") | Slide 3 "Third slide" and the right arrow greyed out | 3 s |
| 4 | Click the left arrow ("Previous slide") | Slide 2 again | 3 s |
| 5 | Click "Theme" | A list "Themes" with "Paper" ticked, "Graphite", "Midnight", "Editorial", "Forest", "Terminal", and "New brand" under "Your brands" | 3 s |
| 6 | Choose "Midnight" | The slides turn dark and the panel's counter reads "v2/2" | 5 s |
| 7 | Click "Insert" | "Image", "Table", "Chart", "Diagram" under "Insert" and "Rectangle", "Rounded rectangle", "Oval", "Diamond", "Line", "Arrow" under "Shapes" | 3 s |
| 8 | Choose "Table" | The slide gets a table with the columns "Item", "Detail", "Owner" | 5 s |
| 9 | Click "Insert" | The list opens again | 3 s |
| 10 | Choose "Diagram" | A flow diagram with "Start", "Decision", "Do it", "Rethink" is added | 8 s |
| 11 | Click "Insert" | The list opens again | 3 s |
| 12 | Choose "Image" | A file window | 5 s |
| 13 | Choose `picture.png` from `agi-qa-files` | A toast "Image placed on the slide" and the picture on the slide | 15 s |
| 14 | Click "Insert" | The list opens again | 3 s |
| 15 | Choose "Rectangle" | A rectangle on the slide, the buttons "Shape", "Cancel" and "Done", and below "Rectangle label", "Drag or use arrow keys to move" and "Remove shape"; the slide arrows are greyed out | 5 s |
| 16 | Click "Remove shape" | The rectangle and its bar are gone | 3 s |
| 17 | Click "Cancel" | The slide is as before the rectangle | 3 s |
| 18 | Click "Insert" | The list opens again | 3 s |
| 19 | Choose "Chart" | A small chart on the slide and a button "Edit chart data" under it | 5 s |
| 20 | Click "Edit chart data" | A box "Chart data" with "Chart type" ("Bar", "Line", "Pie"), "Title", cells, a bin on each row ("Remove row" and its number), "Add row", "Remove chart", "Cancel" and "Apply" | 3 s |
| 21 | Click "Add row" | A new empty row; its cells are read aloud as the column name, "row" and the number | 3 s |
| 22 | Click the bin on that row | The row is gone | 3 s |
| 23 | Click in "Title" | The cursor blinks there | 2 s |
| 24 | Press Command A | The title is selected | 2 s |
| 25 | Type `QA chart` | The box holds "QA chart" | 3 s |
| 26 | Click "Apply" | The box closes and the chart shows "QA chart" | 5 s |
| 27 | Click "Edit chart data" | The box "Chart data" again | 3 s |
| 28 | Click "Cancel" | The box closes and nothing changes | 3 s |
| 29 | Click "Edit slide" | The slide's text can be typed in; "Shape", "Cancel" and "Done" show | 3 s |
| 30 | Click at the end of the text | The cursor blinks there | 2 s |
| 31 | Type ` QA slide` | The words stand on the slide | 3 s |
| 32 | Click "Done" | The slide shows the words | 5 s |
| 33 | Click "Slide" | "New slide after this", "Duplicate slide", "Move earlier", "Move later", "Delete slide" | 3 s |
| 34 | Choose "New slide after this" | One more small slide, and the new one is shown | 5 s |
| 35 | Click "Slide" | The list opens again | 3 s |
| 36 | Choose "Duplicate slide" | One more small slide, a copy of the one shown | 5 s |
| 37 | Click "Slide" | The list opens again | 3 s |
| 38 | Choose "Move earlier" | The slide moves one place to the left | 5 s |
| 39 | Click "Slide" | The list opens again | 3 s |
| 40 | Choose "Move later" | It is back in its place | 5 s |
| 41 | Click "Slide" | The list opens again | 3 s |
| 42 | Choose "Delete slide" | One slide fewer and a toast "Slide deleted. Restore the previous version to bring it back." | 5 s |
| 43 | Click "Ask about slide" | A field "What should change on slide" with the slide number and "?", "Rewrite slide" and a greyed-out send button ("Send the change request") | 3 s |
| 44 | Type `QA echo ok` | The words stand in the field and the send button can be pressed | 3 s |
| 45 | Click "Send the change request" | The field closes and the request appears in the chat | 10 s |
| 46 | Click the small speech-bubble button (read aloud "Comment on slide" and the number) | The "Comments" part opens with a card for that slide and "Add a comment" | 5 s |
| 47 | Click the x ("Close comments") | The part closes | 3 s |
| 48 | Click "Present" | The slide fills the screen (read aloud "Presenting Test slides") with an x ("Stop presenting") | 3 s |
| 49 | Press Right arrow | The next slide; on the last slide nothing changes | 2 s |
| 50 | Press Left arrow | The slide before | 2 s |
| 51 | Click the x ("Stop presenting") | The panel is back | 3 s |
| 52 | Click "Source" | The text of the deck | 3 s |
| 53 | Click the three-dot button | The list holds "Edit source" | 2 s |
| 54 | Click "Edit source" | The text can be typed in | 3 s |
| 55 | Click at the end of the last line | The cursor blinks there | 2 s |
| 56 | Press Return | A new line | 2 s |
| 57 | Paste `![QA](https://example.com/a.png)` | The line stands at the end | 3 s |
| 58 | Click "Save" | A new version | 5 s |
| 59 | Click "Preview" | The deck again | 3 s |
| 60 | Click the last small slide | It shows "Image from example.com" and "Load image": no picture is fetched by itself | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 61 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 62 | Loading | Click "Theme" | The list opens at once | 3 s |
| 63 | Loading | Choose "Paper" | The slides turn light at once; saving happens afterwards, with no spinner | 3 s |
| 64 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 65 | Repeated press | Click "Slide" | The list opens | 3 s |
| 66 | Repeated press | Rapid-click "New slide after this" | The list closes at the first press: exactly one slide is added | 5 s |
| 67 | Session ends while idle | Set up SESSION-REVOKED | The panel still shows the deck | 30 s |
| 68 | Session ends while idle | Click "Theme" | The list opens | 3 s |
| 69 | Session ends while idle | Choose "Midnight" | The slides turn dark at once; within 40 s "Couldn’t save, retrying" under the header, or the page moves to sign-in | 40 s |
| 70 | Session ends while idle | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 71 | Session ends mid-action | Click the chat with the deck in the sidebar | The chat and the deck's card | 15 s |
| 72 | Session ends mid-action | Click the card "Test slides" | The deck in the panel | 3 s |
| 73 | Session ends mid-action | Click "Edit slide" | The slide's text can be typed in | 3 s |
| 74 | Session ends mid-action | Type `HALF` | The word stands on the slide | 3 s |
| 75 | Session ends mid-action | Set up SESSION-END | The first tab moves to the sign-in page or says the session ended | 30 s |
| 76 | Session ends mid-action | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 77 | Session ends mid-action | Click the chat with the deck in the sidebar | The chat and the deck's card | 15 s |
| 78 | Session ends mid-action | Click the card "Test slides" | "HALF" is on no slide: a slide edit is kept only after "Done" | 5 s |
| 79 | Input limits | Click "Ask about slide" | The field opens | 3 s |
| 80 | Input limits | Type `   ` | "Send the change request" stays greyed out | 3 s |
| 81 | Input limits | Press Escape | The field closes | 3 s |
| 82 | Input limits | Click "Edit slide" | The slide's text can be typed in | 3 s |
| 83 | Input limits | Type `<b>😀 سلام` | The characters stand as typed | 3 s |
| 84 | Input limits | Click "Done" | The slide shows them as typed, nothing bold | 5 s |
| 85 | Empty | Click "Slide" | The list opens | 3 s |
| 86 | Empty | Choose "Delete slide" | One slide fewer | 5 s |
| 87 | Empty | Click "Slide" | The list opens | 3 s |
| 88 | Empty | Choose "Delete slide" | One small slide is left | 5 s |
| 89 | Empty | Click "Slide" | "Delete slide", "Move earlier" and "Move later" are greyed out | 3 s |
| 90 | Empty | Press Escape | The list closes | 2 s |
| 91 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 92 | Error | Click "Insert" | The list opens | 3 s |
| 93 | Error | Choose "Table" | The table shows at once, then "Couldn’t save, retrying" under the header | 20 s |
| 94 | Error | Set up GATE-NORMAL | The line goes by itself at the next try | 150 s |
| 95 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 96 | Offline | Click "Present" | Presenting works without a connection | 5 s |
| 97 | Offline | Click the x ("Stop presenting") | The panel is back | 3 s |
| 98 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" | 5 s |
| 99 | Refresh | Wait 40 s | The panel is unchanged | 45 s |
| 100 | Refresh | Reload | The panel opens by itself with the deck as you last saved it | 30 s |

### Pass

Every slide action changed exactly the asked thing and the deck presented and came back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the slide number and the count.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here.

## Flow ARTIFACT-EDIT-04: Take a quiz, turn flashcards and edit them

Covers: `panel:web/study-document`, `panel:web/quiz-view`, `panel:web/flashcards-view`, `panel:web/study-set-editors`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: A new chat. Send `QA study`; the panel opens by itself.
- Anchors: the quiz "Test quiz" with "Question 1 of 2"; under it "Edit quiz" and "Print"; lower, the cards "Test cards" with "Card 1 of 2".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the first question | "Two plus two?", "Three", "Four", "Show a hint (0/1)" and a greyed-out "Check answer" | 5 s |
| 2 | Click "Show a hint (0/1)" | "Count your fingers" shows and the hint button is gone (a question with two hints would offer "Show another hint") | 2 s |
| 3 | Click "Three" | It is chosen and "Check answer" can be pressed | 2 s |
| 4 | Click "Check answer" | "Not quite. The answer is Four.", "Two and two make four.", the right and the wrong choice marked, both greyed out | 3 s |
| 5 | Click "Next question" | "What colour is a clear sky?" with a box "Your answer" that says "Type your answer" | 3 s |
| 6 | Click in "Type your answer" | The cursor blinks in it | 2 s |
| 7 | Type `bleu` | The box holds "bleu" | 3 s |
| 8 | Click "Check answer" | "Not quite. The answer is blue." and "Ask whether my wording also counts" | 3 s |
| 9 | Click "See results" | "You scored 0 of 2", both questions listed, "Retake" and "Explain what I missed" | 3 s |
| 10 | Click "Explain what I missed" | A message goes to the chat and is answered | 15 s |
| 11 | Click "Retake" | "Question 1 of 2" with nothing chosen | 3 s |
| 12 | Click "Four" | It is chosen | 2 s |
| 13 | Click "Check answer" | "Correct." | 3 s |
| 14 | Click "Next question" | The second question | 3 s |
| 15 | Type `Blue` in "Type your answer" | The box holds "Blue" | 3 s |
| 16 | Click "Check answer" | "Correct.": capital letters do not matter | 3 s |
| 17 | Click "See results" | "You scored 2 of 2" and "What should I study next?" | 3 s |
| 18 | Click the card "cat" (read aloud "Show the back") | It turns from "Front" to "Back" and shows "a pet", is read aloud "Show the front", and "Still learning" and "Got it" appear | 3 s |
| 19 | Click "Got it" | Card 2, "oak", with "1 known" | 2 s |
| 20 | Click the card | "a tree" | 2 s |
| 21 | Click "Still learning" | The card shows "oak" again and a button "Review 1 still learning" | 2 s |
| 22 | Click "Review 1 still learning" | "Card 1 of 1", "oak" | 2 s |
| 23 | Click the shuffle button ("Shuffle cards") | "Card 1 of 2"; the order may differ from before, by chance | 2 s |
| 24 | Click the right arrow ("Next card") | "Card 2 of 2" and the right arrow greyed out | 2 s |
| 25 | Click the left arrow ("Previous card") | "Card 1 of 2" and the left arrow greyed out | 2 s |
| 26 | Click "Edit quiz" | "Quiz title", for each question "Question", "Options, with the correct one selected" or "Correct answer", "Explanation"; "Add option", "Multiple choice", "Short answer", "Cancel" and "Save" | 3 s |
| 27 | Click "Add option" | A third box "Option 3" with "Remove option 3" | 2 s |
| 28 | Click the round button before it ("Option 3 is correct") | Option 3 is the chosen one | 2 s |
| 29 | Click its x ("Remove option 3") | It is gone, the first option is chosen, and both x buttons are greyed out | 3 s |
| 30 | Click "Short answer" at the bottom | An empty third question, the line "Every question needs its text, filled-in options and a correct answer before it can be saved. A quiz holds up to 100 questions and each text up to 2000 characters." and "Save" greyed out | 3 s |
| 31 | Click the x of that question (read aloud "Remove question 3") | The line goes and "Save" can be pressed | 3 s |
| 32 | Click in "Quiz title" | The cursor blinks there | 2 s |
| 33 | Press Command A | The title is selected | 2 s |
| 34 | Type `QA quiz two` | The box holds it | 3 s |
| 35 | Click "Save" | The quiz shows "QA quiz two" and starts again at question 1; the correct option is now "Three", as chosen when the third option was removed | 5 s |
| 36 | Click "Edit cards" | "Set title", "Card 1 front", "Card 1 back", "Card 2 front", "Card 2 back", "Add card", "Cancel", "Save" | 3 s |
| 37 | Click "Add card" | An empty card 3, "Save" greyed out, and "Every card needs both sides before it can be saved. A set holds up to 300 cards and each text up to 2000 characters." | 3 s |
| 38 | Click its x (read aloud "Remove card 3") | The line goes | 3 s |
| 39 | Click "Cancel" | The cards are as before | 3 s |
| 40 | Click "Print" under the quiz | The browser's print window with the questions | 10 s |
| 41 | Press Escape | The print window closes | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 42 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 43 | Loading | Reload | The chat returns and the panel opens by itself; never a half quiz | 40 s |
| 44 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 45 | Repeated press | Click "Four" | It is chosen | 3 s |
| 46 | Repeated press | Rapid-click "Check answer" | The first press checks and the result stays on screen; the second press does nothing. "Next question" answers half a second later | 3 s |
| 47 | Session ends while idle | Set up SESSION-REVOKED | The panel still shows the quiz | 30 s |
| 48 | Session ends while idle | Type `blue` in "Type your answer" | The box holds it | 3 s |
| 49 | Session ends while idle | Click "Check answer" | "Correct.": answers are judged on this computer | 3 s |
| 50 | Session ends while idle | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 51 | Session ends mid-action | Click the chat with the study set in the sidebar | The chat and its card | 15 s |
| 52 | Session ends mid-action | Click the card "Test study set" | The quiz in the panel | 3 s |
| 53 | Session ends mid-action | Click "Edit quiz" | The editor | 3 s |
| 54 | Session ends mid-action | Type `x` in "Quiz title" | The letter stands there | 3 s |
| 55 | Session ends mid-action | Set up SESSION-END | The first tab moves to the sign-in page or says the session ended | 30 s |
| 56 | Session ends mid-action | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 57 | Session ends mid-action | Click the chat with the study set in the sidebar | The chat and its card | 15 s |
| 58 | Session ends mid-action | Click the card "Test study set" | The quiz shows, not the editor, and the typed "x" is gone | 5 s |
| 59 | Input limits | Click "Edit cards" | The editor | 3 s |
| 60 | Input limits | Click in "Card 1 front" | The cursor blinks there | 2 s |
| 61 | Input limits | Press Command A | The word is selected | 2 s |
| 62 | Input limits | Press Space | "Save" is greyed out | 3 s |
| 63 | Input limits | Press Command A | The space is selected | 2 s |
| 64 | Input limits | Type `<b>😀 سلام` | The box holds those characters | 3 s |
| 65 | Input limits | Run `head -c 2001 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 3 s |
| 66 | Input limits | Click in "Card 1 back" | The cursor blinks there | 2 s |
| 67 | Input limits | Press Command A | The words are selected | 2 s |
| 68 | Input limits | Press Command V | The box holds 2000 letters, not 2001 | 3 s |
| 69 | Input limits | Click "Save" | The first card shows the characters as typed, nothing bold | 5 s |
| 70 | Empty | Click "Source" | The text of the document | 3 s |
| 71 | Empty | Click the three-dot button | The list holds "Edit source" | 2 s |
| 72 | Empty | Click "Edit source" | The text can be typed in | 3 s |
| 73 | Empty | Click just before the closing "```" line of the quiz | The cursor blinks there | 3 s |
| 74 | Empty | Type `oops` | The word stands in the quiz block | 3 s |
| 75 | Empty | Click "Save" | A new version | 5 s |
| 76 | Empty | Click "Preview" | "This quiz could not be read." in place of the quiz; the cards still show | 5 s |
| 77 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 78 | Error | Click "Edit cards" | The editor | 3 s |
| 79 | Error | Type `x` in "Card 2 front" | The letter stands there | 3 s |
| 80 | Error | Click "Save" | The change shows at once, then "Couldn’t save, retrying" under the header | 20 s |
| 81 | Error | Set up GATE-NORMAL | The line goes by itself at the next try | 150 s |
| 82 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 83 | Offline | Click a card | It turns | 3 s |
| 84 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" | 5 s |
| 85 | Refresh | Wait 40 s | The panel is unchanged | 45 s |
| 86 | Refresh | Reload | The panel opens with the study set as you last saved it, at question 1 and card 1 with "0 known": progress in a quiz is never kept | 30 s |

### Pass

Right and wrong answers were judged and every editor limit held.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the question or card number.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here.

## Flow ARTIFACT-EDIT-05: Design briefs, saved templates and brands

Covers: `dialog:web/design-brief`, `dialog:web/library-dialogs`, `menu:web/deck`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Set up MAKE-DOC. No saved template or brand. PREVIEW-FRAME of chat/artifacts-panel.md is running.
- Anchors: the three-dot button of the panel with "Save as template" and "New from template"; the chat at the left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the three-dot button | The list holds "Save as template" | 2 s |
| 2 | Click "Save as template" | A dialog "Save as template", "Start new documents from this one.", "Template name" holding "Test document", "Cancel" and "Save template" | 3 s |
| 3 | Press Command A | The name is selected, with the cursor in "Template name" (click it first if not) | 2 s |
| 4 | Type `QA template` | The box holds "QA template" | 3 s |
| 5 | Click "Save template" | A toast "Saved as a template. Find it under New from template." and the dialog closes | 10 s |
| 6 | Click the three-dot button | The list holds "New from template" under "All artifacts" | 2 s |
| 7 | Click "New from template" | "Documents", "Presentations", "Your templates" with "QA template", "Templates and brands", and "Design from a brief" under "Designs" | 5 s |
| 8 | Choose "QA template" | A new document with the same text and a second tab in the panel | 10 s |
| 9 | Click the three-dot button | The list opens | 2 s |
| 10 | Click "New from template" | The menu again | 3 s |
| 11 | Choose "Templates and brands" | A dialog "Templates and brands", "What you saved to start new work from.", with "Document templates" and "QA template" | 10 s |
| 12 | Click the bin beside it (read aloud "Delete QA template") | A dialog "Delete QA template?": "It is removed from your saved templates and brands for good. Documents and decks already made from it keep their content.", with "Delete" and "Cancel" | 3 s |
| 13 | Click "Delete" | "Nothing saved yet. Use Save as template on a document or deck, or New brand in a deck’s Theme menu." | 10 s |
| 14 | Press Escape | The dialog closes | 3 s |
| 15 | Set up MAKE-DECK | The deck "Test slides" in the panel | 30 s |
| 16 | Click "Theme" | The list ends with "New brand" | 3 s |
| 17 | Choose "New brand" | A dialog "New brand" with "Brand name", colour boxes "background", "text", "accent", "Heading font", "Body font", "Voice" (grey words "Warm and direct, short sentences, no jargon"), "Cancel" and a greyed-out "Save brand" | 5 s |
| 18 | Type `QA brand` in "Brand name" | The words stand in the field | 2 s |
| 19 | Press Return | "Save brand" can be pressed | 3 s |
| 20 | Type `short and kind` in "Voice" | The box holds it | 3 s |
| 21 | Click "Save brand" | A toast "Saved the QA brand brand", and the deck takes the brand's look | 10 s |
| 22 | Click "Theme" | "QA brand" is listed and ticked under "Your brands" | 3 s |
| 23 | Press Escape | The list closes | 2 s |
| 24 | Set up MAKE-DOC | A new document "Test document" in the panel | 30 s |
| 25 | Click the three-dot button | The list holds "Apply brand voice: QA brand" | 5 s |
| 26 | Choose "Apply brand voice: QA brand" | A request goes into the chat | 15 s |
| 27 | Click the three-dot button | The list opens | 2 s |
| 28 | Click "New from template" | The menu | 3 s |
| 29 | Choose "Design from a brief" | A dialog "Design from a brief", "The brief is kept with the design, so later changes can be checked against it.", "What you are designing", "Goal", "Audience", "Style" with "Minimal", "Bold", "Playful", "Corporate", "Editorial", "Technical", a box for style notes, "Content to include", "Layout", "Cancel" and a greyed-out "Create design" | 5 s |
| 30 | Type `QA goal` in "What should this design achieve?" | The words stand in the field | 2 s |
| 31 | Press Return | "Create design" can be pressed: only the goal is needed | 3 s |
| 32 | Type `QA audience` in "Who will see it?" | The box holds it | 3 s |
| 33 | Click "Minimal" | "Minimal" is marked and the box "Style notes" reads "Minimal" | 2 s |
| 34 | Type `, calm` in "Or describe it: colours, references, mood" | The box reads "Minimal, calm" | 3 s |
| 35 | Type `one title` in "Headlines, sections, copy, data" | The box holds it | 3 s |
| 36 | Type `one column` in "Single column, hero then three sections, mobile first" | The box holds it | 3 s |
| 37 | Click "Create design" | The dialog closes and the request is in the chat | 15 s |
| 38 | Set up MAKE-PAGE of chat/artifacts-panel.md | The frame "Test page" in a new chat | 20 s |
| 39 | Click "Open in panel" | The page in the panel | 5 s |
| 40 | Click "Source" | The text of the page | 3 s |
| 41 | Click the three-dot button | The list holds "Edit source" | 2 s |
| 42 | Click "Edit source" | The text can be typed in | 3 s |
| 43 | Click just before "</body>" | The cursor blinks there | 3 s |
| 44 | Paste `<!-- brief: {"format":"Landing page","goal":"QA goal"} -->` | The line stands there | 3 s |
| 45 | Click "Save" | A new version | 5 s |
| 46 | Click the three-dot button | The list holds "Design brief" | 2 s |
| 47 | Click "Design brief" | A dialog "Design brief" filled with "Landing page" and "QA goal", with "Update design" | 3 s |
| 48 | Click "Update design" | The request is in the chat | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 49 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 50 | Loading | Click the three-dot button | The list opens | 2 s |
| 51 | Loading | Click "New from template" | The menu opens; saved items arrive a few seconds later | 30 s |
| 52 | Loading | Choose "Templates and brands" | The dialog lists "QA brand". If it first says "Nothing saved yet." while loading, write it as a defect | 30 s |
| 53 | Loading | Press Escape | The dialog closes | 3 s |
| 54 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 55 | Repeated press | Click the three-dot button | The list holds "Save as template" | 2 s |
| 56 | Repeated press | Click "Save as template" | The dialog | 3 s |
| 57 | Repeated press | Rapid-click "Save template" | The button greys at the first press: one template is saved | 15 s |
| 58 | Session ends while idle | Click the three-dot button | The list holds "Save as template" | 2 s |
| 59 | Session ends while idle | Click "Save as template" | The dialog | 3 s |
| 60 | Session ends while idle | Set up SESSION-REVOKED | The dialog is still open | 30 s |
| 61 | Session ends while idle | Wait 90 s | The session's short pass has run out; the page may move to sign-in by itself | 100 s |
| 62 | Session ends while idle | Click "Save template" | A red toast, or the sign-in page; never "Saved as a template." | 20 s |
| 63 | Session ends while idle | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 64 | Session ends mid-action | Set up MAKE-DECK | The deck in the panel | 30 s |
| 65 | Session ends mid-action | Click "Theme" | The list | 3 s |
| 66 | Session ends mid-action | Choose "New brand" | The dialog | 3 s |
| 67 | Session ends mid-action | Type `QA mid` in "Brand name" | The box holds it | 3 s |
| 68 | Session ends mid-action | Set up SESSION-END | The first tab moves to the sign-in page or says the session ended | 30 s |
| 69 | Session ends mid-action | Set up SIGN-IN premium | The app is on screen again, and no brand "QA mid" was saved | 30 s |
| 70 | Input limits | Set up MAKE-DECK | The deck in the panel | 30 s |
| 71 | Input limits | Click "Theme" | The list | 3 s |
| 72 | Input limits | Choose "New brand" | The dialog | 3 s |
| 73 | Input limits | Run `head -c 2001 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 3 s |
| 74 | Input limits | Click in "Brand name" | The cursor blinks there | 2 s |
| 75 | Input limits | Press Command V | The box holds 120 letters | 3 s |
| 76 | Input limits | Click in "Voice" | The cursor blinks there | 2 s |
| 77 | Input limits | Press Command V | The box holds 2000 letters | 3 s |
| 78 | Input limits | Click the colour box "text" | The computer's colour picker | 5 s |
| 79 | Input limits | Choose a colour close to the background colour | A line "The text colour is too faint on this background" with a ratio, "so decks use a readable one instead." | 5 s |
| 80 | Input limits | Click "Cancel" | The dialog closes and nothing is saved | 3 s |
| 81 | Empty | Click the three-dot button | The list opens | 2 s |
| 82 | Empty | Click "New from template" | The menu | 3 s |
| 83 | Empty | Choose "Templates and brands" | A dialog with what was saved | 10 s |
| 84 | Empty | Click the bin beside "QA brand" | A dialog "Delete QA brand?" with "Delete" | 3 s |
| 85 | Empty | Click "Delete" | "Nothing saved yet. Use Save as template on a document or deck, or New brand in a deck’s Theme menu." | 10 s |
| 86 | Empty | Press Escape | The dialog closes | 3 s |
| 87 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 88 | Error | Click the three-dot button | The list opens | 2 s |
| 89 | Error | Click "New from template" | The menu | 3 s |
| 90 | Error | Choose "Templates and brands" | "Your templates could not be loaded." | 20 s |
| 91 | Error | Press Escape | The dialog closes; opening it again is the way to retry | 3 s |
| 92 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 93 | Offline | Click "Theme" | The list | 3 s |
| 94 | Offline | Choose "New brand" | The dialog | 3 s |
| 95 | Offline | Type `QA off` in "Brand name" | The box holds it | 3 s |
| 96 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 97 | Offline | Click "Save brand" | A red toast "You appear to be offline. Check your connection." and the dialog stays | 20 s |
| 98 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" | 5 s |
| 99 | Offline | Click "Save brand" | A toast "Saved the QA off brand" | 20 s |
| 100 | Refresh | Reload | The chat returns and the panel opens by itself | 30 s |
| 101 | Refresh | Click "Theme" | "QA off" is under "Your brands": saved items are kept on the server | 15 s |

### Pass

A template and a brand could be saved, used and deleted once each, and no dialog saved a thing that was not asked.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the dialog title and what the list held.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete every QA item in "Templates and brands", then delete the chats made here.

## Flow ARTIFACT-EDIT-06: Needs more than this Mac

Covers: `dialog:web/rendered-pages`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800.
- State: Needs a PDF, Word or slide file made by running code, which the test stack cannot do.
- Anchors: the panel at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look for a made file that shows as pages, with "Zoom out", "Zoom in", "Zoom: Fit", "Fit", "125%", "150%", "200%" and "This page could not be loaded." | BLOCKED: no code sandbox runs on the test stack | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 2 | Loading | Not applicable: the one step of this flow cannot start on this Mac, so there is nothing to act on. | - | - |
| 3 | Repeated press | Not applicable: the one step of this flow cannot start on this Mac, so there is nothing to act on. | - | - |
| 4 | Session ends while idle | Not applicable: the one step of this flow cannot start on this Mac, so there is nothing to act on. | - | - |
| 5 | Session ends mid-action | Not applicable: the one step of this flow cannot start on this Mac, so there is nothing to act on. | - | - |
| 6 | Input limits | Not applicable: the one step of this flow cannot start on this Mac, so there is nothing to act on. | - | - |
| 7 | Empty | Not applicable: the one step of this flow cannot start on this Mac, so there is nothing to act on. | - | - |
| 8 | Error | Not applicable: the one step of this flow cannot start on this Mac, so there is nothing to act on. | - | - |
| 9 | Offline | Not applicable: the one step of this flow cannot start on this Mac, so there is nothing to act on. | - | - |
| 10 | Refresh | Not applicable: the one step of this flow cannot start on this Mac, so there is nothing to act on. | - | - |

### Pass

The pages were run where code execution exists, or written as BLOCKED with what is missing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Nothing was made. Close the panel or window you opened.
