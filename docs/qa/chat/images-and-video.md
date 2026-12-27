# Images and video

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Make a picture in a chat, change it, look at it large, and what stands there while a video is made. The test model makes every picture as a blue square with a darker frame, free of charge. No video can be made on the test stack.

## Covers

- `dialog:web/image-generation-card`
- `panel:web/media-generation-placeholder`
- `dialog:web/image-lightbox`
- `web:/chat/images`

## Flow IMAGE-01: Make a picture and use the buttons on its card

Covers: `dialog:web/image-generation-card`, `panel:web/media-generation-placeholder`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium` (Set up SIGN-IN premium), window 1280 by 800, gate on Normal.
- State: A new chat. The model picker offers a picture model; if "Create image" is missing, write BLOCKED for the whole file.
- Anchors: the plus at the bottom left of the message box; in its menu "Create image"; after sending, a card under your message.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up MAKE-IMAGE `QA blue square` | "Creating your image" or "Generating with" and a model name, a running time in seconds, a line "Sending your request", "Waiting for the image model" or "Saving your image", and a frame of dots; the arrow button is now a square ("Stop generation"). Then a blue square | 60 s |
| 2 | Look | Under the picture "Generated with" and a model name, "Copy" and a three-dot button ("More actions"); on the picture "New version" (tip "Revise this image") and a share button ("Share image"), shown on hover | 5 s |
| 3 | Click "Copy" (read aloud "Copy image") | The button reads "Copied" for two seconds. ("Copy failed", read aloud "Copying the image failed", means the browser refused the clipboard: write FAIL) | 3 s |
| 4 | Click the three dots ("More actions") | A list with "Made with" and the model, "Download", "Share" and "New version". No "Save to Library": that is offered in a temporary chat only | 3 s |
| 5 | Choose "Download" | A picture file in Downloads | 15 s |
| 6 | Click "Share image" | A box "Share image" with "Copy link", "Download" and an x ("Close"), and "Preview of" the picture | 5 s |
| 7 | Click "Copy link" | The button reads "Copied"; if it fails it reads "Copy failed" ("Copying the link failed") | 5 s |
| 8 | Click "Download" in the box | A picture file in Downloads | 15 s |
| 9 | Click the x ("Close") | The box closes | 3 s |
| 10 | Click the three dots ("More actions") | The list opens | 3 s |
| 11 | Choose "Share" | The box "Share image" again | 3 s |
| 12 | Click the x ("Close") | The box closes | 3 s |
| 13 | Click "New version" on the picture | A panel "Revise this image" opens at the right; nothing is made yet | 5 s |
| 14 | Type `make it green` in the box at the bottom | The words stand in the box | 3 s |
| 15 | Press Return | The panel reads "Generating a new version of this image" to a screen reader and shows a waiting square, then a new picture | 60 s |
| 16 | Click the x ("Close") | The panel closes and the card shows "2 / 2" with two arrows | 5 s |
| 17 | Click the left arrow ("Previous version") | "1 / 2", the first picture, the left arrow greyed out | 3 s |
| 18 | Click the right arrow ("Next version") | "2 / 2", the second picture, the right arrow greyed out | 3 s |
| 19 | Look for "Image failed to load" with "Retry", and for "Image generation stopped before a result was received." with "Try again", "Try again shortly" or "Try again in" and seconds | Not shown while all is well; the Loading and Error rows bring up the second | 3 s |
| 20 | Click the button for a temporary chat at the top of an empty chat, after "New chat" at the top of the sidebar | A temporary chat | 5 s |
| 21 | Set up MAKE-IMAGE `QA keep` in this chat | A blue square | 60 s |
| 22 | Click the three dots ("More actions") | The list now holds "Save to Library" | 3 s |
| 23 | Choose "Save to Library" | A toast "Saved to your Library. It stays after this chat is gone." | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 25 | Loading | Reload | A ring where the picture will be ("Loading image"), then the picture; no broken-picture icon | 40 s |
| 26 | Loading | Set up MAKE-IMAGE `QA slow` | The waiting words and the square stay the whole time, past a minute too, then the picture. After about six minutes without one: "This image is still being made. It will appear in your Library when it is ready. Use Try again to show it here." with "Try again" | 120 s |
| 27 | Loading | Set up MAKE-IMAGE `QA stop` | The waiting words and the square button | 30 s |
| 28 | Loading | Click the square ("Stop generation") while it works. A video has its own "Stop generating" button, which then reads "Stopping…"; under the video it says "Cancelled. You are not charged and the video will not be delivered. The provider had already started it, so its seconds still count toward your monthly video limit." (Enterprise has no monthly limit, so it reads only "Cancelled. You are not charged and the video will not be delivered."), or "Cancelled before the video was started. You are not charged and no video seconds were used." | "Image generation stopped before a result was received." with "Try again" | 30 s |
| 29 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Repeated press | Type `QA once` in a new chat in picture mode | The typed words stand in the field | 5 s |
| 31 | Repeated press | Rapid-click "Send message" | The first press sends and the button becomes the square, so a later press stops it: one request, and either one picture or "Image generation stopped before a result was received.". Never two pictures | 60 s |
| 32 | Repeated press | Click "New version" on a picture | The panel "Revise this image" opens | 5 s |
| 33 | Repeated press | Type `QA once` | The words stand in the box | 3 s |
| 34 | Repeated press | Rapid-click the send arrow (read aloud "Apply this change to the image" or "Generate a new version with this change") | One new version: the box and the arrow are greyed out after the first press | 60 s |
| 35 | Repeated press | Click the x ("Close") | The panel closes | 3 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 37 | Session ends while idle | Click "New version" | The panel opens from what the page holds | 5 s |
| 38 | Session ends while idle | Type `QA idle` | The words stand in the box | 3 s |
| 39 | Session ends while idle | Press Return | A red line in the panel or the sign-in page; no picture is made | 20 s |
| 40 | Session ends while idle | Set up SIGN-IN premium | The chat with the pictures as before | 30 s |
| 41 | Session ends mid-action | Set up MAKE-IMAGE `QA mid` | The progress words of the picture are on screen | 5 s |
| 42 | Session ends mid-action | Set up SESSION-END | The sign-in page or words that the session ended | 60 s |
| 43 | Session ends mid-action | Set up SIGN-IN premium | The app is on screen; the chat of that picture holds "QA mid" once, with its picture or with "Try again" | 30 s |
| 44 | Input limits | Press Return in picture mode with an empty box | Nothing is sent | 3 s |
| 45 | Input limits | Type `<b>😀 سلام` in picture mode | The typed words stand in the field | 5 s |
| 46 | Input limits | Press Return | A blue square under your words, which show as typed | 60 s |
| 47 | Empty | Look at the message box of a new chat in picture mode | No card and no placeholder; nothing made yet | 5 s |
| 48 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 49 | Error | Set up MAKE-IMAGE `QA fail` | Words that the picture could not be made, naming the server's answer, with "Try again" or "Retry" under the message | 30 s |
| 50 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 51 | Error | Click "Try again" | A blue square, once | 60 s |
| 52 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 53 | Offline | Set up MAKE-IMAGE `QA unreachable` | Within about half a minute, words that the picture could not be made, with "Try again". If the picture itself lost its connection: "The connection was lost, so this image may not have started. Check your Library before you try again." | 60 s |
| 54 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 55 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 56 | Offline | Click the three dots, then nothing else | The list opens without a connection | 5 s |
| 57 | Offline | Choose "Download" | A red toast "You appear to be offline. Check your connection.", or a file the browser still held | 15 s |
| 58 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 59 | Offline | Click the three dots | The list opens | 3 s |
| 60 | Offline | Choose "Download" | A file in Downloads | 15 s |
| 61 | Refresh | Reload | Every picture and its versions are still there | 30 s |

### Pass

Each press made or saved one picture, the card's buttons did what they said, and stopping or failing was said in words.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the toast and the Terminal 1 lines.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here, the downloaded files and, in Library, the saved picture.

## Flow IMAGE-02: Change a picture that was made

Covers: `dialog:web/image-generation-card`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Set up MAKE-IMAGE `QA blue square`.
- Anchors: the card under your message; the button "Revise this image" on it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "New version" on the picture (tip "Revise this image") | A panel "Revise this image" with the picture, a box "Describe a change to this image..." (or "Describe a change to generate a new version..." when the model cannot edit) and an x ("Close") | 5 s |
| 2 | Look at the line under the picture | With an editing model "Describing a change edits the image above. Select an area to focus the change on part of it, or pick a new shape to extend it.", otherwise "Describing a change generates a new image from the updated description. The image above is not modified." | 3 s |
| 3 | Click the button "Aspect ratio" at the top (it shows the shape, or "Aspect") | A list of shapes with the current one marked; the button's tip is "Generate this image with a different aspect ratio" | 3 s |
| 4 | Press Escape | The list closes | 3 s |
| 5 | Look at "Variation" | Its tip says "A new take on the image above" or "This image model cannot revise an existing image", and it matches what the button allows | 3 s |
| 6 | Click "Variation", only if it is not greyed out | "Generating a new version of this image", then a new picture. Greyed out: its tip says "This image model cannot revise an existing image"; write BLOCKED | 60 s |
| 7 | Click "Select area" when it can be pressed | You can paint on the picture; the line reads "Paint over the part to change, then describe the change." and more; "Clear selection" and "Cancel selection" are there; "Add mask" is greyed with "Cancel the area selection to attach a mask instead" | 5 s |
| 8 | Drag a short line across the middle of the picture | The painted mark is shown | 3 s |
| 9 | Click "Clear selection" | The mark is gone | 3 s |
| 10 | Click "Cancel selection" | Painting ends | 3 s |
| 11 | Click "Add mask" | A file window | 5 s |
| 12 | Choose `picture.png` from `agi-qa-files` | The hidden "Mask image" field takes it: the button reads "Replace mask", "Remove mask" shows with the name, and "Select area" is greyed out with the tip "Remove the attached mask to paint an area instead" | 5 s |
| 13 | Click "Remove mask" | The button reads "Add mask" again | 3 s |
| 14 | Type `make it green` | The typed words stand in the field | 5 s |
| 15 | Click the send arrow (read aloud "Apply this change to the image" or "Generate a new version with this change") | The box greys out, "Generating a new version of this image" is announced, then the new picture stands in the panel | 60 s |
| 16 | Click "Share" | The panel closes and the box "Share image" opens | 5 s |
| 17 | Click "Download" in the box | A file in Downloads | 15 s |
| 18 | Click the x ("Close") | The box closes and the card shows the newest version | 3 s |
| 19 | Click "New version" | The panel opens again | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Type `QA slow edit` | The typed words stand in the field | 5 s |
| 22 | Loading | Press Return | "Generating a new version of this image"; the box and the arrow are greyed out until it is done | 120 s |
| 23 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Repeated press | Type `QA once` | The typed words stand in the field | 5 s |
| 25 | Repeated press | Rapid-click the send arrow | One new version | 60 s |
| 26 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 27 | Session ends while idle | Type `QA idle` | The typed words stand in the field | 5 s |
| 28 | Session ends while idle | Press Return | A red line in the panel, or the sign-in page; no new version | 20 s |
| 29 | Session ends while idle | Set up SIGN-IN premium | The app is on screen | 30 s |
| 30 | Session ends mid-action | Type `QA half` in the change box | The typed words stand in the field | 5 s |
| 31 | Session ends mid-action | Set up SESSION-END | The sign-in page | 30 s |
| 32 | Session ends mid-action | Set up SIGN-IN premium | The chat and card without a new version; "QA half" is gone, because the panel does not keep unsent words | 30 s |
| 33 | Input limits | Clear the change box | The send arrow is greyed out | 3 s |
| 34 | Input limits | Type `<b>😀 سلام` | The typed words stand in the field | 5 s |
| 35 | Input limits | Press Shift Return | A new line, nothing sent; the characters stand as typed | 3 s |
| 36 | Empty | Open the part without choosing anything | No mask name and no painted mark | 5 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 38 | Error | Type `QA broke` | The typed words stand in the field | 5 s |
| 39 | Error | Press Return | A red line "The network gate answered instead of the server." in the panel; the typed words stay | 30 s |
| 40 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Error | Press Return | One new version | 60 s |
| 42 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 43 | Offline | Type `QA off` | The typed words stand in the field | 5 s |
| 44 | Offline | Press Return | A red line "You appear to be offline. Check your connection."; the typed words stay | 20 s |
| 45 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" | 5 s |
| 46 | Offline | Press Return | One new version | 60 s |
| 47 | Refresh | Reload | The card holds the newest version with its count; the panel is closed | 30 s |

### Pass

Changes made new versions only, painting and masks could be cancelled, and failures kept the typed words.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write which buttons were greyed out and their tips.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here.

## Flow IMAGE-03: Look at pictures large

Covers: `dialog:web/image-lightbox`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Set up MAKE-IMAGE `QA one`. `picture.png` is in `agi-qa-files`.
- Anchors: the picture on the card; after clicking it, a dark view over the page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the picture ("Open image") | A large view ("Image preview") with a zoom-out button, "100%", zoom in, reset, "Edit" (read aloud "Edit image"), a download arrow and an x. No counter and no side arrows: a made picture is shown alone | 5 s |
| 2 | Click "Zoom in" | "125%" and a larger picture | 2 s |
| 3 | Click "Zoom in" seven more times | "300%" and "Zoom in" greyed out | 10 s |
| 4 | Click "Zoom out" ten times | "50%" and "Zoom out" greyed out | 15 s |
| 5 | Click "Reset zoom" | The counter between the zoom buttons reads "100%" | 2 s |
| 6 | Press + | The counter between the zoom buttons reads "125%" | 2 s |
| 7 | Press - | The counter between the zoom buttons reads "100%" | 2 s |
| 8 | Click "Download image" | A file in Downloads | 15 s |
| 9 | Click "Edit image" | The view closes and the panel "Revise this image" opens | 5 s |
| 10 | Click the x ("Close") | The panel closes | 3 s |
| 11 | Click the picture | The large view is open | 5 s |
| 12 | Click the dark area beside the picture | The view closes | 3 s |
| 13 | Click the picture | The large view is open | 5 s |
| 14 | Click "Close preview" | The view closes | 3 s |
| 15 | Click the picture | The large view "Image preview" is open | 5 s |
| 16 | Press Escape | The view closes | 3 s |
| 17 | Click "New chat", top of the sidebar | An empty chat | 5 s |
| 18 | Click the plus ("Add attachments and tools") | The menu | 3 s |
| 19 | Click the line that adds a file | A file window | 5 s |
| 20 | Choose `picture.png` from `agi-qa-files` | A card "picture.png" over the message box | 20 s |
| 21 | Click the plus again | The menu | 3 s |
| 22 | Click the line that adds a file | A file window | 5 s |
| 23 | Choose `picture.png` from `agi-qa-files` once more | A second card | 20 s |
| 24 | Type `QA files` | The words stand in the message box | 3 s |
| 25 | Press Return | Your message with two pictures and the answer | 20 s |
| 26 | Click the first picture in your message | The large view with "1 of 2", "Previous image" and "Next image", and no "Edit" | 5 s |
| 27 | Click the right arrow ("Next image") | "2 of 2" | 3 s |
| 28 | Click the right arrow ("Next image") | "1 of 2": it goes round | 3 s |
| 29 | Press Left arrow | "2 of 2" | 3 s |
| 30 | Click the x ("Close preview") | The view closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 32 | Loading | Reload | The page comes back with the chat in the sidebar | 30 s |
| 33 | Loading | Click the picture | The picture appears, with a ring first if it is not loaded | 40 s |
| 34 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Repeated press | Rapid-click the picture | One large view, not several; one press on the x closes it | 5 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 37 | Session ends while idle | Click the picture | The large view opens with the picture the page already holds | 10 s |
| 38 | Session ends while idle | Set up SIGN-IN premium | The chat again | 30 s |
| 39 | Session ends mid-action | Click the picture | The large view "Image preview" is open | 5 s |
| 40 | Session ends mid-action | Set up SESSION-END | The sign-in page, not a picture left over a signed-out page | 30 s |
| 41 | Session ends mid-action | Set up SIGN-IN premium | The chat; the view is closed | 30 s |
| 42 | Input limits | Not applicable: the large view has no field to type in. | - | - |
| 43 | Empty | Look at a card with one picture | The card as made | 5 s |
| 44 | Empty | Click its picture | No side arrows and no counter | 5 s |
| 45 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 46 | Error | Click "Download image" in the view | A file is saved or the browser says the download failed: this button shows no message of its own | 20 s |
| 47 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 48 | Error | Click "Download image" | A file is saved in Downloads | 20 s |
| 49 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 50 | Offline | Click "Zoom in" | The zoom works without a connection | 3 s |
| 51 | Offline | Set up BROWSER-ONLINE | Nothing changes on screen | 3 s |
| 52 | Refresh | Reload | The view is closed; the pictures are on the cards | 30 s |

### Pass

The large view zoomed within its limits, went through two attached pictures and closed by the x, the dark area and Escape.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the zoom step.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here and the downloaded files.

## Flow IMAGE-04: The Images page and video

Covers: `web:/chat/images`, `panel:web/media-generation-placeholder`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/images`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: At least one picture made before (Set up MAKE-IMAGE).
- Anchors: the Library page with the tab "Images" selected.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/chat/images` | The address becomes "/chat/library?tab=images" and your pictures are listed | 15 s |
| 2 | Click "New chat" at the top of the sidebar | An empty chat with the message box | 15 s |
| 3 | Click the plus | The menu, with "More" | 5 s |
| 4 | Click "More" | A second list with "Create video" | 5 s |
| 5 | Click "Create video" | The box goes into video mode; write the words shown | 5 s |
| 6 | Type `QA video` | The typed words stand in the field | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 7 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 8 | Loading | Open `http://localhost:3000/chat/images` | A ring or grey shapes, then the pictures | 30 s |
| 9 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 10 | Repeated press | Rapid-click "Images" tab | The list shows once, no doubled pictures | 5 s |
| 11 | Session ends while idle | Set up SESSION-REVOKED | The session is ended for this browser | 30 s |
| 12 | Session ends while idle | Reload | The sign-in page | 20 s |
| 13 | Session ends while idle | Set up SIGN-IN premium | The Images tab again | 30 s |
| 14 | Session ends mid-action | Type `QA video` | The typed words stand in the field | 5 s |
| 15 | Session ends mid-action | Press Return | The words leave the box and appear in the chat | 5 s |
| 16 | Session ends mid-action | Set up SESSION-END | The sign-in page; no video is left running on screen | 30 s |
| 17 | Session ends mid-action | Set up SIGN-IN premium | The chat with the request once | 30 s |
| 18 | Input limits | Not applicable: the Images tab is a list; its search box is checked in library/library-and-files.md. | - | - |
| 19 | Empty | Set up SIGN-IN new | You are signed in and the app is on screen | 30 s |
| 20 | Empty | Open `http://localhost:3000/chat/images` | "Your library is empty" and "Files you upload and files your work produces collect here, with your projects." | 20 s |
| 21 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 22 | Error | Reload | An error with a way to try again | 20 s |
| 23 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Error | Reload | The pictures | 20 s |
| 25 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 26 | Offline | Reload | Chrome's offline page: the page is loaded from the server | 10 s |
| 27 | Offline | Set up BROWSER-ONLINE | Chrome shows "No throttling" in the Network tab | 5 s |
| 28 | Offline | Reload | The pictures | 20 s |
| 29 | Refresh | Reload | The same tab is selected | 15 s |

### Pass

The old Images address leads to the Library's Images tab, and video is honestly marked BLOCKED or explains why it cannot run.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write the address shown.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chats made here.

## Flow IMAGE-05: Needs more than this Mac

Covers: `web:/chat/images`, `panel:web/media-generation-placeholder`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, the message box in video mode with `QA video` typed.
- State: Needs a video model, which the test stack has not.
- Anchors: the message box in video mode.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Return | BLOCKED: no video model runs on the test stack. When a video is made the screen says "Creating your video" and "Video progress"; write whatever it says instead | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 2 | Loading | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 3 | Repeated press | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 4 | Session ends while idle | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 5 | Session ends mid-action | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 6 | Input limits | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 7 | Empty | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 8 | Error | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 9 | Offline | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 10 | Refresh | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |

### Pass

Every line above was either run where the missing service exists, or written as BLOCKED with what is missing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Nothing was made. Close the panel or window you opened.
