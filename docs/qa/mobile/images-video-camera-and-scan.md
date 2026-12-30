# Phone: images, video, camera, scan and translate

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Making and changing pictures, video, the camera, text scanning and translation on AGI Mobile. A simulator camera shows only the layout, so capture steps are for a real phone. The test model makes a blue square with a darker frame for every picture request, whatever the words. Video is BLOCKED. Translation runs on the phone, not on the server.

## Covers

- `mobile:/images`
- `panel:mobile/images-screen`
- `panel:mobile/image-gen-progress`
- `panel:mobile/generated-image`
- `dialog:mobile/image-full-screen`
- `sheet:mobile/image-change`
- `dialog:mobile/image-area-editor`
- `mobile:/camera`
- `panel:mobile/camera-access-page`
- `mobile:/scan`
- `mobile:/translate`
- `panel:mobile/video-gen-progress`
- `panel:mobile/generated-video`
- `dialog:mobile/video-player`

## Set up for this file

These add to the shared steps of the README. Every flow starts with the app already on the simulator or emulator.

- **PHONE-STACK.** Run "Start the stack" from the README, then start AGI Mobile as the README's table says. On the Android emulator also Run `adb reverse tcp:3000 tcp:3000`, so that the phone reaches the network gate.
- **PHONE-SIGN-IN name.** Open AGI Mobile. When a chat shows, tap the menu button at the top left, then "Settings", and use the row that signs in to AGI Cloud. On the screen "Log in or sign up", tap "Email address", type the account's address and tap "Continue". If "Enter your password" shows, tap "Use an email code instead". Type `424242`. If asked, finish "Your age" with `30` and agree to the Terms.
- **PHONE-KILL.** iPhone: swipe up from the bottom edge and pause, then swipe the AGI card up off the screen. Android: tap the square overview button, then swipe the AGI card away.
- **PHONE-BACKGROUND.** iPhone: swipe up from the bottom edge. Android: tap the home button. Tap the AGI icon to return.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.
- If "Share with AI providers?" shows after a first send, tap "Allow".
- GATE steps cut only the traffic to the test server. They work for the phone too, after `adb reverse` on Android.
- When a session is ended from outside, AGI Mobile moves to "Log in or sign up" by itself. After you sign in again it shows the start chat, not the screen you were on.

## Flow MOBILE-IMAGES-01: Make, view, change and delete a picture

Covers: `mobile:/images`, `panel:mobile/images-screen`, `panel:mobile/image-gen-progress`, `panel:mobile/generated-image`, `dialog:mobile/image-full-screen`, `sheet:mobile/image-change`, `dialog:mobile/image-area-editor`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode.
- State: Gate on Normal.
- Anchors: the screen titled "Images", an image-stack mark at the top right ("Your images"), "Create an image" in the middle, and a box "Describe an image" at the bottom with a paperclip and an arrow. There are no tabs.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK images | "Images" with "Create an image", "Describe it below. It opens in a new chat and is saved in Library." and the box "Describe an image" | 10 s |
| 2 | Tap the paperclip ("Attach photos") | The phone's photo picker | 8 s |
| 3 | Swipe the photo picker down | The "Images" screen with nothing added | 5 s |
| 4 | Tap "Describe an image" | The keyboard comes up | 3 s |
| 5 | Type `a blue square` | The words are in the box and the arrow is no longer greyed out | 5 s |
| 6 | Tap the arrow ("Create image") | A ring in place of the arrow, then a new chat with your words and a card for the picture | 8 s |
| 7 | Look | A blue square with a darker frame, read aloud with your words or "Generated image" | 30 s |
| 8 | Long-press the picture | A menu "Save to Photos", "Copy image", "Share image" and "Cancel" | 5 s |
| 9 | Tap "Copy image" | The menu closes. No message shows | 5 s |
| 10 | Tap the picture | A full screen with a row of marks at the top, ending in an x ("Close"), and the words you typed under the picture | 5 s |
| 11 | Pinch the picture outward | The picture is larger | 3 s |
| 12 | Pinch the picture inward | The picture fits the screen again | 3 s |
| 13 | Tap the copy mark ("Copy image") | A tick replaces it for a moment, read aloud "Image copied" | 5 s |
| 14 | Tap the download arrow ("Save image to Photos") | A tick replaces it ("Image saved to Photos"); on the first time the phone first asks for access to photos, which you allow | 10 s |
| 15 | Tap the share mark ("Share image") | The share sheet with the picture | 8 s |
| 16 | Swipe the share sheet down | The full screen | 5 s |
| 17 | Tap the pencil ("Change this image") | A sheet "Change this image" with the box "Describe the change", "Change", ("Change the image"), "Make a variation", "Another shape" with rows read as "Make it" and the shape, and an x ("Cancel change") | 5 s |
| 18 | Type `darker` in "Describe the change" | "Change" is no longer greyed out | 5 s |
| 19 | Tap "Change" | The sheets close and a new picture is made under your new request | 30 s |
| 20 | Look | The new picture has two arrows with "Previous version" and "Next version" | 30 s |
| 21 | Tap the left arrow ("Previous version") | The first picture, and the right arrow can be tapped | 5 s |
| 22 | Tap the right arrow ("Next version") | The newer picture | 3 s |
| 23 | Tap the picture | The full screen | 5 s |
| 24 | Tap the brush ("Edit an area of this image") | A screen with the picture, x ("Cancel edit"), "Undo", "Redo", "Clear selection", a "Brush size" slider and "Describe the change" | 5 s |
| 25 | Swipe across part of the picture | A painted mark stays on the picture and "Undo" is no longer greyed out | 5 s |
| 26 | Type `red` in "Describe the change" | The button "Edit the selected area" is no longer greyed out | 5 s |
| 27 | Tap the send button ("Edit the selected area") | The screen closes and another picture is made | 30 s |
| 28 | Tap the newest picture | The full screen | 5 s |
| 29 | Tap the bin ("Delete image") | "Delete this image?" with "Deleting this image deletes the chat it was made in, with all of its messages.", "Cancel" and "Delete" | 5 s |
| 30 | Tap "Cancel" | The full screen with the picture | 3 s |
| 31 | Tap the bin | "Delete this image?" again | 3 s |
| 32 | Tap "Delete" | The full screen closes and the chat is no longer in the drawer's list | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Loading | Set up PHONE-LINK images | "Images" | 10 s |
| 34 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 35 | Loading | Type `a slow square` in "Describe an image" | The words are in the box | 5 s |
| 36 | Loading | Tap the arrow ("Create image") | A card "Generating Image…" with "Stop generating" ("Stop generating this image") until the picture arrives | 8 s |
| 37 | Loading | Look | The blue square, with no jump of the chat | 60 s |
| 38 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 39 | Repeated press | Set up PHONE-LINK images | "Images" | 10 s |
| 40 | Repeated press | Type `one square only` in "Describe an image" | The words are in the box | 5 s |
| 41 | Repeated press | Rapid-tap the arrow ("Create image") | One new chat, one picture, and one "picture" line in Terminal 1 | 40 s |
| 42 | Session ends while idle | Set up PHONE-LINK images | "Images" | 10 s |
| 43 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 44 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown | 90 s |
| 45 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 46 | Session ends mid-action | Set up PHONE-LINK images | "Images" | 10 s |
| 47 | Session ends mid-action | Type `half typed picture` in "Describe an image" | The words are in the box | 5 s |
| 48 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 49 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown | 90 s |
| 50 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 51 | Session ends mid-action | Set up PHONE-LINK images | "Images" with an empty box: the typed words are gone | 10 s |
| 52 | Input limits | Look at the arrow with the box empty | The arrow is greyed out | 3 s |
| 53 | Input limits | Type three spaces in "Describe an image" | The arrow stays greyed out | 3 s |
| 54 | Input limits | Paste 4000 characters and `😀 مرحبا <b>x</b>` into the box | The text is all there as typed; the box grows only to a few lines and scrolls | 10 s |
| 55 | Input limits | Tap the arrow ("Create image") | A new chat with the text as typed and one blue square | 40 s |
| 56 | Empty | Set up PHONE-LINK images | "Create an image" is shown even when pictures were made before; they are behind "Your images" | 10 s |
| 57 | Empty | Tap the image-stack mark ("Your images") | "Library" with the "Images" filter chosen | 8 s |
| 58 | Error | Set up PHONE-LINK images | "Images" | 10 s |
| 59 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 60 | Error | Type `failing square` in "Describe an image" | The words are in the box | 5 s |
| 61 | Error | Tap the arrow ("Create image") | A chat with a card "Image Generation Failed", a line of error words and "Retry" (a server that asks to wait shows "Retry in" and a time) | 30 s |
| 62 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 63 | Error | Tap "Retry" | One blue square replaces the failed card | 40 s |
| 64 | Offline | Set up PHONE-LINK images | "Images" | 10 s |
| 65 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 66 | Offline | Type `offline square` in "Describe an image" | The words are in the box | 5 s |
| 67 | Offline | Tap the arrow ("Create image") | A chat with a card "Image Generation Failed" and "Retry"; no picture | 60 s |
| 68 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 69 | Offline | Tap "Retry" | One blue square | 40 s |
| 70 | Refresh | Set up PHONE-LINK images | "Images" | 10 s |
| 71 | Refresh | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 72 | Refresh | Type `interrupted square` in "Describe an image" | The words are in the box | 5 s |
| 73 | Refresh | Tap the arrow ("Create image") | A card "Generating Image…" | 8 s |
| 74 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 75 | Refresh | Tap the AGI icon | AGI Mobile opens | 20 s |
| 76 | Refresh | Tap the chat "interrupted square" in the drawer | "Generating Image…" for a moment, then one blue square: the server went on while the app was closed. If the app closed before the server got the request, a failed card with "This image was not started. Retry to generate it." and "Retry" instead | 60 s |
| 77 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |

### Pass

One request makes one picture, also when the app was closed or the phone was locked while it was made; "Retry" on a picture the server already made shows that picture and does not make a second one. Every action works on that picture, and delete asks first.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the card's words.

### Reset

1. Delete the picture chats, the Library pictures and the saved photo from the phone's photos.

## Flow MOBILE-IMAGES-02: Take a photo and scan text (real phone)

Covers: `mobile:/camera`, `mobile:/scan`, `panel:mobile/camera-access-page`

First run: to confirm

### Preconditions and visual anchors

- Start: A real iPhone or Android phone with AGI Mobile just opened and signed in as `lane-mobile`, no chat opened. A sheet of paper with the words `code VELA-74`. On a phone PHONE-LINK is a link you type in the phone's browser.
- State: Camera access has not been answered yet. The plus menu's "Camera" opens the phone's own camera, not these screens.
- Anchors: "Camera access required" with "Allow Access", "Open Settings" and "Cancel".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK camera | "Camera access required", "Allow camera access to capture images for visual questions.", "Allow Access" and "Open Settings" ("Open device settings") | 8 s |
| 2 | Tap "Allow Access" | The phone asks for the camera | 8 s |
| 3 | Tap the phone's allow button | A live picture with "Frame the image", a round shutter, and buttons at the top. "Starting camera" or, after some seconds, "Preparing camera" can show first | 15 s |
| 4 | Tap the flash mark ("Turn flash on") | The mark changes to the flash-on look | 3 s |
| 5 | Tap the flash mark ("Turn flash off") | The mark changes back | 3 s |
| 6 | Tap the torch mark ("Turn torch on") | The phone's lamp lights | 5 s |
| 7 | Tap the torch mark ("Turn torch off") | The lamp goes out | 3 s |
| 8 | Tap the turn mark ("Switch to front camera") | The front camera's view, and the torch mark is gone | 5 s |
| 9 | Tap the turn mark ("Switch to rear camera") | The back camera's view and the torch mark | 5 s |
| 10 | Tap the shutter ("Take photo") | The photo, "Retake photo", the box "Ask about this image..." ("Image prompt") and a send button | 8 s |
| 11 | Tap "Retake photo" | The live picture again | 5 s |
| 12 | Tap the shutter | The photo | 8 s |
| 13 | Type `what is written` in "Ask about this image..." | The words are in the box | 5 s |
| 14 | Tap the send button ("Send to AI") | A ring, then a new chat with the photo, "what is written" and an answer | 30 s |
| 15 | Set up PHONE-LINK scan | "Scan Text" with "Point at text to scan"; "Starting camera..." can show first and "Camera is still starting" after some seconds | 10 s |
| 16 | Tap the shutter ("Capture and scan") with the camera on the paper | "Extracting text…", then the photo with a badge such as "1 text block", "Copy text" ("Copy extracted text"), the box ("Prompt for AI") holding "Summarize this:" and `code VELA-74` | 15 s |
| 17 | Tap "Copy text" | The button reads "Copied" for about 2 seconds | 3 s |
| 18 | Clear the box | The grey words "Ask about this text…" | 5 s |
| 19 | Type `what is the code` in the box | The words are in the box | 5 s |
| 20 | Tap the send button ("Send to AI") | A new chat with the photo, "what is the code" and an answer | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up PHONE-LINK camera | The live picture | 15 s |
| 22 | Loading | Tap the shutter | The shutter cannot be tapped again while the photo is taken, then the photo | 8 s |
| 23 | Repeated press | Rapid-tap "Retake photo" | The live picture, once | 5 s |
| 24 | Repeated press | Rapid-tap the shutter | One photo | 8 s |
| 25 | Repeated press | Rapid-tap the send button | One message with one photo | 30 s |
| 26 | Session ends while idle | Set up PHONE-LINK camera | The live picture | 15 s |
| 27 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 28 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown | 90 s |
| 29 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 30 | Session ends mid-action | Set up PHONE-LINK scan | "Scan Text" | 10 s |
| 31 | Session ends mid-action | Tap the shutter with the camera on the paper | The text in the box | 15 s |
| 32 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 33 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the photo and text are gone | 90 s |
| 34 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 35 | Input limits | Set up PHONE-LINK camera | The live picture | 15 s |
| 36 | Input limits | Tap the shutter | The photo | 8 s |
| 37 | Input limits | Type 510 characters into "Ask about this image..." | The box holds exactly 500 | 10 s |
| 38 | Input limits | Clear the box | The grey words are back | 5 s |
| 39 | Input limits | Tap the send button | The message "What do you see in this image?" is sent with the photo | 30 s |
| 40 | Input limits | Set up PHONE-LINK scan | "Scan Text" | 10 s |
| 41 | Input limits | Tap the shutter with the camera on the paper | The text in the box | 15 s |
| 42 | Input limits | Clear the box | The grey words "Ask about this text…" | 5 s |
| 43 | Input limits | Paste 2100 characters `a` into the box | The box holds exactly 2000 | 10 s |
| 44 | Input limits | Clear the box | The box is empty | 5 s |
| 45 | Input limits | Tap the send button | "No text to send" with "AGI could not extract text from this image. Retake the scan or type the text you want to use." | 5 s |
| 46 | Empty | Tap "OK" | The scan screen | 3 s |
| 47 | Empty | Tap "Retake" (the turning arrow) | The live picture | 5 s |
| 48 | Empty | Tap the shutter facing a blank wall | A badge "No text detected", no "Copy text", and "What does this image say?" in the box | 15 s |
| 49 | Error | Set up PHONE-BACKGROUND on the viewfinder | The live picture starts again, not a black screen | 10 s |
| 50 | Error | Look at the phone's settings for AGI and turn its camera off | The camera switch is off | 30 s |
| 51 | Error | Set up PHONE-LINK camera | "Camera access required" with "Open Settings" | 30 s |
| 52 | Error | Tap "Open Settings" | The phone's settings page for AGI | 10 s |
| 53 | Offline | Tap the phone's camera switch on | Camera access is allowed again | 10 s |
| 54 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 55 | Offline | Set up PHONE-LINK scan | "Scan Text" | 10 s |
| 56 | Offline | Tap the shutter with the camera on the paper | The text is read with no connection | 15 s |
| 57 | Offline | Tap the send button | A chat "Scan" with the photo and an answer area that reports a failure with a way to try again | 60 s |
| 58 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 59 | Refresh | Set up PHONE-LINK camera | The live picture | 15 s |
| 60 | Refresh | Tap the shutter | The photo | 8 s |
| 61 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 62 | Refresh | Set up PHONE-LINK camera | The live picture; the unsent photo is gone | 15 s |

### Pass

Permission is asked once and can be fixed in settings, one tap takes one photo or one scan, and sending works once.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the phone model and the camera words.

### Reset

1. Delete the photo and scan chats. Allow the camera again if you turned it off.

## Flow MOBILE-IMAGES-03: Translate text

Covers: `mobile:/translate`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile`.
- State: A phone that can translate by itself, or one with a local model downloaded. Without both, write every step that needs a result BLOCKED. The network gate does not matter here.
- Anchors: "Translate" at the top with a back arrow, two language buttons ("English" and "Hindi" at first) with a swap button between, a box "Enter text to translate...", and the button "Translate".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK translate | "Translate" with "English", "Hindi" and the box "Enter text to translate..." ("Source text input"); "Translate" is greyed out | 10 s |
| 2 | Tap "Hindi" (read aloud "Select language: Hindi") | A sheet "Target Language" with ten languages, a tick on "Hindi" and an x ("Close language picker") | 5 s |
| 3 | Tap "French" | The sheet closes and the right button reads "French" | 3 s |
| 4 | Tap "English" | A sheet "Source Language" | 5 s |
| 5 | Tap the x | The sheet closes and nothing changed | 3 s |
| 6 | Type `good morning` in the box | The words, an x ("Clear text") and "Translate" no longer greyed out | 3 s |
| 7 | Tap "Translate" | A card headed "French" with the translation and a copy mark | 40 s |
| 8 | Tap the copy mark ("Copy translation") | The text is copied; no message shows | 5 s |
| 9 | Tap the swap button ("Swap languages") | The two language names change places | 3 s |
| 10 | Tap the x ("Clear text") | The box and the result card are empty or gone and "Translate" is greyed out | 3 s |
| 11 | Tap the back arrow ("Go back") | The screen before | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up PHONE-LINK translate | "Translate" | 10 s |
| 13 | Loading | Type `this is a longer sentence to translate` | The words are in the box | 5 s |
| 14 | Loading | Tap "Translate" | A ring until the first words of the translation | 60 s |
| 15 | Repeated press | Rapid-tap "Translate" | One result; the button cannot be tapped while it works | 40 s |
| 16 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 17 | Session ends while idle | Wait 90 s | "Log in or sign up" is shown | 90 s |
| 18 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 19 | Session ends mid-action | Set up PHONE-LINK translate | "Translate" | 10 s |
| 20 | Session ends mid-action | Type `half a sentence` in the box | The words are in the box | 5 s |
| 21 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out of all devices | 30 s |
| 22 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown and the typed words are gone with the screen | 90 s |
| 23 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The start chat | 90 s |
| 24 | Input limits | Set up PHONE-LINK translate | "Translate" with "Translate" greyed out | 10 s |
| 25 | Input limits | Type three spaces | "Translate" stays greyed out | 3 s |
| 26 | Input limits | Paste `😀 مرحبا <b>x</b>` into the box | The text is shown as typed | 5 s |
| 27 | Input limits | Tap "Translate" | A result, with the tags treated as text | 30 s |
| 28 | Empty | Tap the x ("Clear text") | No result card under the button | 3 s |
| 29 | Error | Type `no model here` on a phone with no translation and no local model | The words are in the box | 5 s |
| 30 | Error | Tap "Translate" | "Translation could not finish on this device. Check your local model and try again." and the typed words kept | 30 s |
| 31 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 32 | Offline | Tap "Translate" | The same result or words as with the connection on: nothing is sent to the server | 40 s |
| 33 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 34 | Refresh | Set up PHONE-KILL | AGI Mobile is gone from the list of open apps | 30 s |
| 35 | Refresh | Set up PHONE-LINK translate | An empty box with "English" and "Hindi" | 10 s |

### Pass

One tap makes one translation of the typed text, and the text is never lost by an error.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write both languages and the text.

### Reset

1. Nothing is saved by this screen.

## Flow MOBILE-IMAGES-04: Needs more than this Mac

Covers: `panel:mobile/video-gen-progress`, `panel:mobile/generated-video`, `dialog:mobile/video-player`, `mobile:/translate`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` on an account whose plan makes video, with a live video provider.
- State: With the test model, write every video step BLOCKED with "no live video provider".
- Anchors: a video card with "Stop generating", then a video with "Play".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the plus ("Add to chat") | The sheet with "Create video" | 3 s |
| 2 | Tap "Create video" | The message box is in video mode | 5 s |
| 3 | Type `a short clip` in the box | The words are in the box | 5 s |
| 4 | Tap the arrow ("Send message") | A card with "Queued with the provider…" or "Generating video…", your words and "Stop generating" ("Stop generating this video") | 30 s |
| 5 | Wait 5 minutes | A video with "Play" (read aloud "Play generated video:" and your words, or "Play generated video") | 300 s |
| 6 | Tap "Play" | "Loading", then a player with "Save video", "Report this video" and "Close video" at the top | 30 s |
| 7 | Tap "Save video" | The share sheet with the video file | 30 s |
| 8 | Swipe the share sheet down | The player | 5 s |
| 9 | Tap "Report this video" | A sheet "Report this video" | 5 s |
| 10 | Tap "Cancel" | The player; nothing was sent | 5 s |
| 11 | Tap "Close video" | The chat | 3 s |
| 12 | Look at a report mark under a translation made by a local model | "Report this translation"; a translation made by the phone itself has none | 5 s |
| 13 | Look at a picture that cannot be fetched | "Retry" ("Retry loading this image") on its place | 20 s |
| 14 | Look at the full screen of a picture made by the assistant | A flag ("Report this image") among the marks | 5 s |
| 15 | Long-press a picture in a temporary chat | The menu also has "Save to Library" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Tap "Stop generating" on a running video card | "Stopping…", then "Video generation stopped" | 30 s |
| 17 | Repeated press | Rapid-tap "Play" | One player | 30 s |
| 18 | Session ends while idle | Set up SESSION-REVOKED with a finished video on screen | The second browser has logged the account out of all devices | 30 s |
| 19 | Session ends mid-action | Wait 90 s | "Log in or sign up" is shown; the video is gone from the screen | 90 s |
| 20 | Input limits | Look at the arrow with the video box empty | The round button is the voice button, not an arrow | 3 s |
| 21 | Empty | Look at a new chat with no video made | No video card | 3 s |
| 22 | Error | Tap "Play" on a video that cannot be fetched | "Video could not play. Retry" and the button "Retry" | 30 s |
| 23 | Offline | Tap "Save video" with the connection off | "Could not save the video" with "Check your connection and try again." | 30 s |
| 24 | Refresh | Set up PHONE-KILL during a video job | AGI Mobile is gone from the list of open apps | 30 s |
| 25 | Refresh | Look at the chat of the video job after you reopen it | The card returns and ends with a video or a failure with "Retry" | 300 s |

### Pass

A video job runs once, can be stopped, plays, saves and reports. A job that takes longer than 5 minutes keeps its "Generating video…" card and the video appears by itself, within about 30 s of being ready, while the chat stays open.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the card's words.

### Reset

1. Delete the video chat made here.
