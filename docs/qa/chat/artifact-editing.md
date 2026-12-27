# Editing documents, slides, study sets and design briefs

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Changing a document in the panel: the editor, selected text and elements, comments and review of changes. Decks, charts, study sets, design briefs and templates are in `chat/artifact-editing-decks-and-study.md`. Opening the panel, versions and publishing are in `chat/artifacts-panel.md`.

## Covers

- `panel:web/document-formatting-toolbar`
- `menu:web/artifact-selection-toolbar`
- `panel:web/artifact-comments-panel`
- `panel:web/artifact-edit-request-layer`
- `panel:web/artifact-changes-review`
- `panel:web/artifact-runtime-error-notice`

## Set up for this file

- The preview frame described as PREVIEW-FRAME in `chat/artifacts-panel.md` must be running for the web page steps.

## Flow ARTIFACT-EDIT-01: Write in a document and ask for changes to selected words

Covers: `panel:web/document-formatting-toolbar`, `menu:web/artifact-selection-toolbar`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: Set up MAKE-DOC.
- Anchors: the document "Test document" in the panel; the pencil button "Edit" at the top; the three-dot button at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the pencil ("Edit", read aloud "Edit document") | A spinner "Opening the editor" may flash, then the cursor stands in the text, which has not moved and has no frame, and a bar of buttons (the group "Formatting") is at the bottom of the panel (on a touch screen above the text) with a box "Text style" that reads "Normal text" | 10 s |
| 2 | Click at the end of the line "Another point" | The cursor blinks there | 3 s |
| 3 | Press Return | A new point starts | 2 s |
| 4 | Press Return | The empty point becomes a plain line | 2 s |
| 5 | Type `alpha beta` | The words stand on the new line; resting the pointer on "Save" shows "Draft kept on this device" | 3 s |
| 6 | Press Shift Command Left arrow | "alpha beta" is selected and a small bar ("Selection actions") shows by it | 3 s |
| 7 | Click "Bold" | The words are bold | 2 s |
| 8 | Click "Italic" | The words are also slanted | 2 s |
| 9 | Click "Strikethrough" | A line goes through them | 2 s |
| 10 | Click "Inline code" | They stand in a fixed-width font, and bold, slant and line are gone | 2 s |
| 11 | Click "Undo" | Bold, slant and line are back | 2 s |
| 12 | Click "Redo" | The fixed-width font is back | 2 s |
| 13 | Click "Undo" | Bold, slant and line are back | 2 s |
| 14 | Click "Text style" | A list with "Normal text", "Heading 1" to "Heading 6" and "Code block" | 3 s |
| 15 | Choose "Heading 2" | The line is a heading | 3 s |
| 16 | Click "Text style" | The list opens again | 3 s |
| 17 | Choose "Normal text" | The line is plain | 3 s |
| 18 | Click "Bulleted list" | The line has a bullet | 3 s |
| 19 | Click "Numbered list" | The line has a number | 3 s |
| 20 | Click "Checklist" | The line has a box to tick | 3 s |
| 21 | Click "Checklist" | The line is plain | 3 s |
| 22 | Click "Quote" | The line is shown as a quote | 3 s |
| 23 | Click "Quote" | The line is plain | 3 s |
| 24 | Click "Code block" | The line is a code block | 3 s |
| 25 | Click "Code block" | The line is plain | 3 s |
| 26 | Click "Insert table" | A table of three rows and three columns appears and "Insert table" is greyed out while the cursor is in it | 3 s |
| 27 | Click "Undo" | The table is gone | 3 s |
| 28 | Double-click the word "alpha" | The word is selected | 3 s |
| 29 | Click "Link" | A box "Link address" with "Paste or type a link" and "Apply" | 3 s |
| 30 | Type `example.com` | The box holds "example.com" | 3 s |
| 31 | Click "Apply" | The box closes and "alpha" is a link (the app adds "https://") | 3 s |
| 32 | Click "Link" | The box holds "https://example.com/" and offers "Remove link" | 3 s |
| 33 | Click "Remove link" | The box closes and "alpha" is plain | 3 s |
| 34 | Double-click the word "beta" | The bar "Selection actions" shows "Edit with AI", "Improve" and "Comment" | 3 s |
| 35 | Click "Edit with AI" | A field "Describe the change..." with a send button ("Send the change request", greyed out while empty) and an x ("Cancel") | 3 s |
| 36 | Click the x ("Cancel") | The field and the bar are gone and nothing is selected | 3 s |
| 37 | Double-click the word "beta" | The bar is back | 3 s |
| 38 | Click "Improve" | A menu with "Rewrite", "Make shorter" and "Make longer" under "Edit", then "Change tone", "Adjust for" and "Translate to" | 3 s |
| 39 | Choose "Make shorter" | The document is saved as a new version first ("v2/2"), a message with the request goes into the chat and the test model answers "Test model answer to:" and the start of the request | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 40 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 41 | Loading | Reload | The chat returns with the card and the panel opens by itself; a spinner until then, never a half document | 30 s |
| 42 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 43 | Repeated press | Click "Edit" | The bar "Formatting" is shown | 10 s |
| 44 | Repeated press | Click at the end of the last point | The cursor blinks there | 3 s |
| 45 | Repeated press | Type ` rapid` | The word stands in the text | 3 s |
| 46 | Repeated press | Press Shift Option Left arrow | "rapid" is selected | 2 s |
| 47 | Repeated press | Rapid-click "Bold" | After five presses the word is bold, once; the text is not doubled | 3 s |
| 48 | Repeated press | Rapid-click "Save" | Exactly one version is added, and the editor closes | 5 s |
| 49 | Session ends while idle | Click "Edit" | The bar "Formatting" is shown | 10 s |
| 50 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the editor | 30 s |
| 51 | Session ends while idle | Click at the end of the last point | The cursor blinks there | 3 s |
| 52 | Session ends while idle | Type ` idle` | The word stands and resting the pointer on "Save" shows "Draft kept on this device": typing is kept in this browser and asks the server nothing | 3 s |
| 53 | Session ends while idle | Click "Save" | A new version at once; within 40 s "Couldn’t save, retrying" under the header, or the page moves to sign-in | 40 s |
| 54 | Session ends while idle | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 55 | Session ends mid-action | Click the chat of this flow in the sidebar | The chat and its card | 15 s |
| 56 | Session ends mid-action | Click the card "Test document" | The panel shows the document | 3 s |
| 57 | Session ends mid-action | Click "Edit" | The bar "Formatting" is shown | 10 s |
| 58 | Session ends mid-action | Click at the end of the last point | The cursor blinks there | 3 s |
| 59 | Session ends mid-action | Type ` HALF` | The word stands; resting the pointer on "Save" shows "Draft kept on this device" | 3 s |
| 60 | Session ends mid-action | Set up SECOND-TAB | The chat page opens in the second tab | 10 s |
| 61 | Session ends mid-action | Click the account button at the bottom of the sidebar | A list with "Log out" at its end | 3 s |
| 62 | Session ends mid-action | Click "Log out" | A question "Log out and lose unsaved changes?" that names "Test document" and says the changes cannot be brought back | 5 s |
| 63 | Session ends mid-action | Click "Cancel" | The question goes and you are still signed in | 3 s |
| 64 | Session ends mid-action | Click the account button at the bottom of the sidebar | A list with "Log out" at its end | 3 s |
| 65 | Session ends mid-action | Click "Log out" | The same question | 5 s |
| 66 | Session ends mid-action | Click "Log out anyway" | The second tab shows the sign-in page | 30 s |
| 67 | Session ends mid-action | Switch to the first tab | The first tab moves to the sign-in page, or says the session ended | 30 s |
| 68 | Session ends mid-action | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 69 | Session ends mid-action | Click the chat of this flow in the sidebar | The chat and its card | 15 s |
| 70 | Session ends mid-action | Click the card "Test document" | " HALF" is not in the document: you chose to lose it | 5 s |
| 71 | Input limits | Click "Edit" | The bar "Formatting" is shown | 10 s |
| 72 | Input limits | Double-click the word "words" | The word is selected | 3 s |
| 73 | Input limits | Click "Link" | The box "Link address" | 3 s |
| 74 | Input limits | Press Space | The box holds one space | 2 s |
| 75 | Input limits | Click "Apply" | The box closes and no link is made | 3 s |
| 76 | Input limits | Click "Link" | The box "Link address" | 3 s |
| 77 | Input limits | Type `javascript:alert(1)` | The box holds those characters | 3 s |
| 78 | Input limits | Click "Apply" | The box closes and no link is made | 3 s |
| 79 | Input limits | Click at the end of the last point | The cursor blinks there | 3 s |
| 80 | Input limits | Type ` <b>😀 سلام` | The characters stand as typed, nothing is bold | 3 s |
| 81 | Input limits | Press Command A | All the text is selected | 3 s |
| 82 | Input limits | Press Delete | The page is empty | 3 s |
| 83 | Input limits | Click "Undo" | The text is back | 3 s |
| 84 | Input limits | Click "Cancel" (tip "Discard changes") | The editor closes and the document is as last saved | 3 s |
| 85 | Empty | Click the three-dot button | The list holds "New from template" under "All artifacts" | 2 s |
| 86 | Empty | Click "New from template" | A menu with "Blank document" and other names under "Documents", "Presentations", and "Templates and brands" | 3 s |
| 87 | Empty | Choose "Blank document" | An empty document "Untitled document" with no error | 5 s |
| 88 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 89 | Error | Click "Edit" | The bar "Formatting" is shown | 10 s |
| 90 | Error | Type `y` | The letter stands; resting the pointer on "Save" shows "Draft kept on this device" | 3 s |
| 91 | Error | Click "Save" | A new version at once, then "Couldn’t save, retrying" under the header | 20 s |
| 92 | Error | Set up GATE-NORMAL | The line goes by itself at the next try | 150 s |
| 93 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 94 | Offline | Click "Edit" | The bar "Formatting" is shown | 10 s |
| 95 | Offline | Type `z` | The letter stands; resting the pointer on "Save" shows "Draft kept on this device" | 3 s |
| 96 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" | 5 s |
| 97 | Refresh | Reload | The chat returns, the panel opens on the Source view with "z" still there, and a toast "Restored your unsaved edits to this artifact" | 30 s |
| 98 | Refresh | Click "Cancel" (tip "Discard changes") | The text as last saved | 3 s |

### Pass

Every button did its one change, the selection bar offered its actions, and no saved text was lost.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write which button and what the line looked like.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here.

## Flow ARTIFACT-EDIT-02: Comment on a document or an element, and review a change

Covers: `panel:web/artifact-comments-panel`, `panel:web/artifact-edit-request-layer`, `panel:web/artifact-changes-review`, `panel:web/artifact-runtime-error-notice`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Set up MAKE-DOC.
- Anchors: the document in the panel; the three-dot button at the top right; "Comments" in its list; the chat at the left.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the three-dot button | A list that holds "Comments" | 2 s |
| 2 | Click "Comments" | A part "Comments" with "No comments yet. Select text and choose Comment to note a passage.", a field "Comment on the whole artifact", a button "Comment" (greyed out) and an x ("Close comments") | 10 s |
| 3 | Type `QA first` in the field | The words stand in the field | 3 s |
| 4 | Click "Comment" under it | A comment by "You" with a date, "Reply", "Resolve", "Ask AI to apply" and a bin button ("Delete comment") | 10 s |
| 5 | Click "Reply" | A field "Reply" with "Cancel" and "Reply" | 3 s |
| 6 | Type `QA reply` | The words stand in the field | 3 s |
| 7 | Press Command Return | "QA reply" stands under the comment | 10 s |
| 8 | Click "Resolve" | The comment is hidden and "Show resolved (1)" appears at the top | 10 s |
| 9 | Click "Show resolved (1)" | The comment shows faded with "Reopen"; the button reads "Hide resolved" | 3 s |
| 10 | Click "Reopen" | The comment is not faded and "Hide resolved" is gone | 10 s |
| 11 | Double-click the word "paragraph" in the document | The bar "Selection actions" | 3 s |
| 12 | Click "Comment" in the bar | A card with the quoted word "paragraph", a field "Add a comment", "Cancel" and "Comment" | 3 s |
| 13 | Type `QA passage` | The words stand in the field | 3 s |
| 14 | Press Command Return | A second comment with "paragraph" in quotes and "QA passage", and a button "Ask AI to apply all 2 open comments" | 10 s |
| 15 | Click the quoted word in that comment (tip "Show in the artifact") | The word is shown marked in the document | 3 s |
| 16 | Click "Ask AI to apply" on the first comment | A toast "Sent the comment to the assistant" and a message in the chat | 15 s |
| 17 | Click "Ask AI to apply all 2 open comments" | A toast "Sent 2 comments to the assistant" | 15 s |
| 18 | Click the bin button ("Delete comment") on the passage comment | A dialog "Delete this comment?" that says it is removed for good and cannot be recovered, with "Delete" and "Cancel" | 3 s |
| 19 | Click "Delete" | Only that comment is gone | 10 s |
| 20 | Click the x ("Close comments") | The part closes | 3 s |
| 21 | Click "Source" | The text of the document | 3 s |
| 22 | Click the three-dot button | The list holds "Edit source" | 2 s |
| 23 | Click "Edit source" | The text can be typed in | 3 s |
| 24 | Click at the end of the last line | The cursor blinks there | 3 s |
| 25 | Press Return | A new line | 2 s |
| 26 | Type `QA new line` | The words stand on the new line | 3 s |
| 27 | Click "Save" | A new version; the text is read only | 5 s |
| 28 | Click the three-dot button | The list holds "Review changes" | 2 s |
| 29 | Click "Review changes" | A line "Version 2 against version 1: 1 change, keeping 1", "Keep all", "Undo all", "Cancel", "Save my choices" (greyed out) and the new words with a small arrow button (read aloud "Undo change 1") | 15 s |
| 30 | Click that arrow button | The new words are struck through, the button reads aloud "Keep change 1", the line ends "keeping 0" and "Save my choices" can be pressed | 3 s |
| 31 | Click "Keep all" | The change is kept again and "Save my choices" is greyed out | 3 s |
| 32 | Click "Undo all" | "keeping 0" again | 3 s |
| 33 | Click "Cancel" | The review closes and nothing changed | 3 s |
| 34 | Click the three-dot button | The list holds "Review changes" | 2 s |
| 35 | Click "Review changes" | The review opens with "keeping 1" | 15 s |
| 36 | Click "Undo all" | "keeping 0" | 3 s |
| 37 | Click "Save my choices" | A toast "Saved your choices as a new version" and "QA new line" is gone | 10 s |
| 38 | Click "New chat", top of the sidebar | An empty chat | 5 s |
| 39 | Type `QA html` | The words stand in the message box | 3 s |
| 40 | Press Return | The frame "Test page" | 15 s |
| 41 | Click "Open in panel" | The page "Test page" in the panel | 5 s |
| 42 | Click the three-dot button | The list holds "Request edits" (it is there only with the preview frame of chat/artifacts-panel.md) | 2 s |
| 43 | Click "Request edits" | A pill "Select content and ask for changes" with "Cancel" at the bottom of the page | 3 s |
| 44 | Click the heading "Test page" inside the page | A field "Describe the change..." with "Send the change request" and "Comment on this element"; a picture would also show "Replace this image" | 5 s |
| 45 | Type `QA echo ok` | The words stand in the field | 3 s |
| 46 | Click the send button | The request appears in the chat and is answered | 15 s |
| 47 | Click "Source" | The text of the page | 3 s |
| 48 | Click the three-dot button | The list holds "Edit source" | 2 s |
| 49 | Click "Edit source" | The text can be typed in | 3 s |
| 50 | Click just before "</body>" | The cursor blinks there | 3 s |
| 51 | Paste `<script>qaBroken()</script>` | The line stands before "</body>" | 3 s |
| 52 | Click "Save" | A new version | 5 s |
| 53 | Click "Preview" | A yellow line "This page hit an error: " with words that name qaBroken, and "Fix" | 10 s |
| 54 | Click "Fix" | The yellow line goes and a message asking to fix it is in the chat | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 55 | Loading | Click the chat of the document in the sidebar | The chat and its card | 15 s |
| 56 | Loading | Click the card "Test document" | The panel shows the document | 3 s |
| 57 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 58 | Loading | Reload | The chat returns and the panel opens by itself | 40 s |
| 59 | Loading | Click the three-dot button | The list holds "Comments" | 3 s |
| 60 | Loading | Click "Comments" | A spinner "Loading comments", then the comments. If they cannot be read, words and "Try again" | 30 s |
| 61 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 62 | Repeated press | Type `QA once` in the field | The words stand in the field | 3 s |
| 63 | Repeated press | Rapid-click "Comment" under it | Exactly one "QA once" is added; the gate's page counts one request to add it | 10 s |
| 64 | Session ends while idle | Set up SESSION-REVOKED | The panel still shows the comments | 30 s |
| 65 | Session ends while idle | Wait 90 s | The session's short pass has run out; the page may move to sign-in by itself | 100 s |
| 66 | Session ends while idle | Type `QA idle` in the field | The words stand in the field | 3 s |
| 67 | Session ends while idle | Press Command Return | A red toast and the words stay, or the sign-in page. No "QA idle" comment is listed | 20 s |
| 68 | Session ends while idle | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 69 | Session ends mid-action | Click the chat of the document in the sidebar | The chat and its card | 15 s |
| 70 | Session ends mid-action | Click the card "Test document" | The panel shows the document | 3 s |
| 71 | Session ends mid-action | Click the three-dot button | The list holds "Comments" | 3 s |
| 72 | Session ends mid-action | Click "Comments" | The comments; "QA idle" is not among them | 15 s |
| 73 | Session ends mid-action | Type `QA mid` in the field | The words stand in the field | 3 s |
| 74 | Session ends mid-action | Set up SESSION-END | The first tab moves to the sign-in page or says the session ended | 30 s |
| 75 | Session ends mid-action | Set up SIGN-IN premium | The app is on screen again | 30 s |
| 76 | Input limits | Click the chat of the document in the sidebar | The chat and its card | 15 s |
| 77 | Input limits | Click the card "Test document" | The panel shows the document | 3 s |
| 78 | Input limits | Click the three-dot button | The list holds "Comments" | 3 s |
| 79 | Input limits | Click "Comments" | No "QA mid" comment: unsent words are not kept | 15 s |
| 80 | Input limits | Type `   ` in the field | The button "Comment" stays greyed out | 3 s |
| 81 | Input limits | Run `head -c 4001 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 5 s |
| 82 | Input limits | Click the field | The cursor blinks in the field | 3 s |
| 83 | Input limits | Press Command A | The spaces are selected | 2 s |
| 84 | Input limits | Press Command V | The field holds 4000 letters, not 4001 | 5 s |
| 85 | Input limits | Press Command A | All the letters are selected | 2 s |
| 86 | Input limits | Type `<b>😀 سلام` | The characters stand in the field | 3 s |
| 87 | Input limits | Press Command Return | The comment shows these characters as typed, nothing bold | 10 s |
| 88 | Empty | Click "New chat", top of the sidebar | An empty chat | 5 s |
| 89 | Empty | Type `QA document` | The words stand in the message box | 3 s |
| 90 | Empty | Press Return | The new document opens in the panel | 15 s |
| 91 | Empty | Click the three-dot button | The list holds "Comments" | 3 s |
| 92 | Empty | Click "Comments" | "No comments yet. Select text and choose Comment to note a passage." | 10 s |
| 93 | Error | Type `QA keep` in the field | The words stand in the field | 3 s |
| 94 | Error | Click "Comment" under it | The comment is listed | 10 s |
| 95 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 96 | Error | Click "Resolve" | A red toast "The network gate answered instead of the server." and the comment stays open | 20 s |
| 97 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 98 | Error | Click "Resolve" | The comment is hidden and "Show resolved (1)" shows | 10 s |
| 99 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 100 | Offline | Type `QA off` in the field | The words stand in the field | 3 s |
| 101 | Offline | Press Command Return | A red toast "You appear to be offline. Check your connection." and the words stay | 20 s |
| 102 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" | 5 s |
| 103 | Offline | Press Command Return | One "QA off" is added | 10 s |
| 104 | Refresh | Reload | The chat returns and the panel opens by itself with your last saved text of the document | 30 s |
| 105 | Refresh | Click the three-dot button | The list holds "Comments" | 3 s |
| 106 | Refresh | Click "Comments" | The comments are the same: they are kept on the server | 15 s |

### Pass

Each comment action changed only that comment, undone changes left the document as chosen, and a broken page said so and offered a fix.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the comment count before and after.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here.
