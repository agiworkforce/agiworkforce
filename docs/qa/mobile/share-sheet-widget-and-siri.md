# Phone: share sheet, widget, app shortcuts, Siri

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What arrives from another app's share sheet, the page "Quick Access", the home screen widget, the app shortcuts and the Siri actions of AGI Mobile. The camera and voice pages themselves are in `images-video-camera-and-scan.md` and `voice.md`. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/share-preview`
- `panel:mobile/share-preview-index`
- `share-sheet:mobile/ios`
- `share-sheet:mobile/android`
- `mobile:/widget-setup`
- `widget:mobile/quick-actions`
- `home-screen-shortcut:mobile/new-chat`
- `home-screen-shortcut:mobile/voice`
- `home-screen-shortcut:mobile/camera`
- `siri-shortcut:mobile/open-agi-workforce`
- `panel:mobile/ask-from-siri-setting`
- `siri-shortcut:mobile/start-chat`
- `siri-shortcut:mobile/ask-agi`
- `siri-shortcut:mobile/summarize`
- `siri-shortcut:mobile/analyze-image`
- `siri-shortcut:mobile/transcribe`
- `siri-shortcut:mobile/translate`
- `siri-shortcut:mobile/scan`
- `siri-shortcut:mobile/set-reminder`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-HOME.** Go to the home screen: iPhone, swipe up from the bottom edge; Android, tap the home button. Stay there.
- **PHONE-SETTINGS.** Do PHONE-LINK settings. It opens the Settings page from every screen.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted "agiworkforce:///name"`. Android emulator: Run `adb shell "am start -a android.intent.action.VIEW -d 'agiworkforce:///name'"`.
- **PHONE-INTENT name.** The same command with `agiworkforce://intent/name` as the address. Widgets, shortcuts and Siri use it.

## Flow MOBILE-OUTSIDE-01: Review what another app shared before it is sent

Covers: `mobile:/share-preview`, `panel:mobile/share-preview-index`, `share-sheet:mobile/ios`, `share-sheet:mobile/android`

First run: to confirm

### Preconditions and visual anchors

- Start: The phone's browser showing `http://localhost:3000`, AGI Mobile signed in as `lane-mobile` in Cloud mode, gate on Normal.
- State: AGI Mobile is installed with its share sheet entry.
- Anchors: the phone's Share button; the page "Shared Content" with an x at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap Share in the phone's browser | The share sheet lists "AGI Mobile" | 10 s |
| 2 | Tap "AGI Mobile" | iPhone: a sheet "Share with AGI" with "Review this content here, then save it.", the link, "Cancel" and "Save for AGI Review". Android: "Shared Content" of AGI Mobile opens at once | 10 s |
| 3 | Tap "Cancel" (iPhone only) | The sheet closes and nothing was saved | 3 s |
| 4 | Tap Share in the phone's browser (iPhone only) | The share sheet with "AGI Mobile" | 10 s |
| 5 | Tap "AGI Mobile" (iPhone only) | The sheet "Share with AGI" with the link | 10 s |
| 6 | Tap "Save for AGI Review" (iPhone only) | The sheet closes and the browser is in front | 10 s |
| 7 | Open AGI Mobile | "Shared Content" with the link, "Summarize this page", "Ask about this page", "Review the shared content above before sending to your AI chat.", "Dismiss" and "Send to Chat" | 10 s |
| 8 | Tap the x ("Dismiss share preview") | The chat you had before; no new chat is in the list | 5 s |
| 9 | Set up PHONE-INTENT share?text=http%3A%2F%2Flocalhost%3A3000%2Fhelp | "Shared Content" with `http://localhost:3000/help` | 10 s |
| 10 | Tap "Ask about this page" | A chat with the link in the message box; nothing is sent until you press the arrow | 5 s |
| 11 | Clear the message box | The box is empty | 3 s |
| 12 | Set up PHONE-INTENT share?text=http%3A%2F%2Flocalhost%3A3000%2Fhelp | "Shared Content" with the link | 10 s |
| 13 | Tap "Summarize this page" | A new chat with your message "Summarize this page." and the link, then an answer that begins "Test model answer to:" | 30 s |
| 14 | Set up PHONE-INTENT share?text=QA%20short | "Shared Content" with "QA short"; no "Summarize this page", because this is no link | 10 s |
| 15 | Tap "Dismiss" | The page before; nothing was sent | 5 s |
| 16 | Set up PHONE-INTENT share?text=QA%20short | "Shared Content" with "QA short" | 10 s |
| 17 | Tap "Send to Chat" | A new chat with "QA short" and "Short answer from the test model." | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 19 | Loading | Set up PHONE-INTENT share?text=QA%20slow | "Shared Content" with "QA slow" at once | 10 s |
| 20 | Loading | Tap "Send to Chat" | "Opening chat…" for a moment, then the chat with "QA slow" and its answer some seconds later | 40 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 22 | Repeated press | Set up PHONE-INTENT share?text=QA%20once | "Shared Content" with "QA once" | 10 s |
| 23 | Repeated press | Rapid-tap "Send to Chat" | One chat with one message "QA once"; Terminal 1 prints one numbered line for it | 30 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 25 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 26 | Session ends mid-action | Set up PHONE-INTENT share?text=QA%20held | "Shared Content" with "QA held" | 10 s |
| 27 | Session ends mid-action | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue."; the preview is gone and nothing was sent | 120 s |
| 28 | Input limits | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode, and no chat "QA held" in the list | 90 s |
| 29 | Input limits | Set up PHONE-INTENT share?text=%3Cb%3E7%3C%2Fb%3E%20%F0%9F%98%80 | The preview shows `<b>7</b> 😀`, the tag as text and nothing bold | 10 s |
| 30 | Input limits | Tap "Dismiss" | The page before | 5 s |
| 31 | Empty | Set up PHONE-LINK share-preview | "Shared Content" with no text; "Send to Chat" is faded | 10 s |
| 32 | Empty | Tap "Dismiss" | The page before | 5 s |
| 33 | Error | Set up PHONE-INTENT share?text=QA%20error | "Shared Content" with "QA error" | 10 s |
| 34 | Error | Tap "Send to Chat" | A chat with "QA error" and a row that says no answer came, with a way to try again; the words are not lost | 45 s |
| 35 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 36 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 37 | Offline | Set up PHONE-INTENT share?text=QA%20offline | "Shared Content" with "QA offline" | 10 s |
| 38 | Offline | Tap "Send to Chat" | A chat with "QA offline" and a row that says it could not be answered or waits for the connection. If the preview stays, it says "Your message was not accepted." or offers "Check chat"; write its words | 40 s |
| 39 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 40 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 41 | Refresh | Set up PHONE-INTENT share?text=QA%20kept | "Shared Content" with "QA kept" | 10 s |
| 42 | Refresh | Set up PHONE-RESTART | A chat page without the preview: a link opened this way is not kept, and nothing was sent | 40 s |

### Pass

Nothing went to a chat until a button was pressed, one press sent it once, and dismissing sent nothing.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write which app you shared from.

### Reset

1. Set up GATE-NORMAL. Delete the test chats from the chat list.

## Flow MOBILE-OUTSIDE-02: Use Quick Access, the widget, the shortcuts and the Siri switch

Covers: `mobile:/widget-setup`, `widget:mobile/quick-actions`, `home-screen-shortcut:mobile/new-chat`, `home-screen-shortcut:mobile/voice`, `home-screen-shortcut:mobile/camera`, `siri-shortcut:mobile/open-agi-workforce`, `panel:mobile/ask-from-siri-setting`

First run: to confirm

### Preconditions and visual anchors

- Start: "Quick Access" (Settings, "General", "Quick Access"), signed in as `lane-mobile` in Cloud mode.
- State: No AGI widget on the home screen.
- Anchors: the title "Quick Access"; "Reach AGI Mobile from anywhere".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 2 | Tap "General" | "General" with "Quick Access" | 3 s |
| 3 | Tap "Quick Access" | "Quick Access" with "Reach AGI Mobile from anywhere". iPhone: "Siri & Shortcuts" with eight actions from "Start Chat" to "Set Reminder", "Share Sheet" and "Home Screen Widget". Android: "Share From Any App", "Act On Selected Text", "Home Screen Widget" and "App Shortcuts". Both end with "Links Open In The App" | 10 s |
| 4 | Set up PHONE-HOME | The home screen | 5 s |
| 5 | Long-press an empty spot of the home screen | The phone offers to add widgets | 5 s |
| 6 | Choose the widget "AGI Mobile", in its wide size | iPhone and Android: three buttons "New chat", "Camera" and "Voice" | 20 s |
| 7 | Tap "New chat" on the widget | AGI Mobile opens on the chat page with the message box | 15 s |
| 8 | Set up PHONE-HOME | The home screen | 5 s |
| 9 | Tap "Camera" on the widget | The camera page of AGI Mobile with the round button ("Take photo"). The first time "Allow camera access to capture images for visual questions." shows instead; a simulator has no picture | 15 s |
| 10 | Set up PHONE-HOME | The home screen | 5 s |
| 11 | Tap "Voice" on the widget | iPhone: the voice page of AGI Mobile with an x ("Close voice companion"). Android without its own speech recognition: the chat page, where dictation starts in the message box. The phone may ask for the microphone first | 15 s |
| 12 | Set up PHONE-HOME | The home screen | 5 s |
| 13 | Choose the widget "AGI Mobile" in its small size (iPhone only) | A square with "New chat" and "AGI Mobile" | 20 s |
| 14 | Tap the small widget (iPhone only) | AGI Mobile on the chat page | 15 s |
| 15 | Set up PHONE-HOME | The home screen | 5 s |
| 16 | Long-press the AGI icon (Android only) | "Start a new chat", "Start voice mode" and "Ask about a photo", or the short words "New chat", "Voice" and "Camera" | 5 s |
| 17 | Tap "Start a new chat" (Android only) | AGI Mobile on the chat page | 15 s |
| 18 | Set up PHONE-HOME | The home screen | 5 s |
| 19 | Long-press the AGI icon (Android only) | The three shortcuts | 5 s |
| 20 | Tap "Start voice mode" (Android only) | The voice page, or the chat page with dictation, the same as the widget's "Voice" | 15 s |
| 21 | Set up PHONE-HOME | The home screen | 5 s |
| 22 | Long-press the AGI icon (Android only) | The three shortcuts | 5 s |
| 23 | Tap "Ask about a photo" (Android only) | The camera page | 15 s |
| 24 | Set up PHONE-INTENT chat | The chat page, where the Siri action "Open AGI Mobile" also leads | 15 s |
| 25 | Set up PHONE-LINK settings/account-security (iPhone only) | At the top a switch "Ask from Siri", off, with "Ask AGI through Siri and hear the answer, saved as a chat." | 10 s |
| 26 | Tap the switch "Ask from Siri" (iPhone only) | The switch is on; if it is not, "Ask from Siri was not turned on" says why. Write the reason | 20 s |
| 27 | Tap the switch "Ask from Siri" (iPhone only) | The switch is off, with no message | 20 s |
| 28 | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 29 | Tap "Local" | "Profile" is the first row | 3 s |
| 30 | Set up PHONE-LINK settings/account-security (iPhone only) | The switch is faded with "Needs AGI Cloud. Switch to Cloud mode to turn it on." | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 32 | Loading | Set up PHONE-INTENT camera, with the app closed | The app starts and then shows the camera page, never an empty page | 40 s |
| 33 | Repeated press | Set up PHONE-HOME | The home screen | 5 s |
| 34 | Repeated press | Rapid-tap "New chat" on the widget | The chat page | 15 s |
| 35 | Repeated press | Look at the chat list | No new empty chat was made by the presses | 5 s |
| 36 | Session ends while idle | Not applicable: the Quick Access page, the widget and the shortcuts only open pages; what a signed-out person sees there is the sign-in flow of another file. | - | - |
| 37 | Session ends mid-action | Not applicable: a widget or shortcut press only opens a page and holds nothing unsaved that an ended session could lose. | - | - |
| 38 | Input limits | Set up PHONE-INTENT nonsense | AGI Mobile comes to the front on the page it had, with no message | 10 s |
| 39 | Empty | Not applicable: the Quick Access page is fixed text and the widget has fixed buttons. | - | - |
| 40 | Error | Not applicable: the Quick Access page is built into the app and asks no server, so a failing server cannot break it. | - | - |
| 41 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 42 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 43 | Offline | Set up PHONE-INTENT chat | The chat page with the message box | 15 s |
| 44 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 45 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 46 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 47 | Refresh | Set up PHONE-HOME | The widget is still there with its buttons | 5 s |

### Pass

The page matched the phone's kind, every button and shortcut opened its own place, and the Siri switch said honestly whether it was on.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the phone and system version.

### Reset

1. Set up GATE-NORMAL. Remove the widget, turn "Ask from Siri" off, leave the mode on "Cloud".

## Flow MOBILE-OUTSIDE-03: Needs more than this Mac

Covers: `siri-shortcut:mobile/start-chat`, `siri-shortcut:mobile/ask-agi`, `siri-shortcut:mobile/summarize`, `siri-shortcut:mobile/analyze-image`, `siri-shortcut:mobile/transcribe`, `siri-shortcut:mobile/translate`, `siri-shortcut:mobile/scan`, `siri-shortcut:mobile/set-reminder`

First run: to confirm

### Preconditions and visual anchors

- Start: A real iPhone with Siri, a signed build of AGI Mobile and an https test server, signed in as `lane-mobile`, with "Ask from Siri" on.
- State: On the simulator try the Shortcuts app; write BLOCKED when it does not list the action.
- Anchors: the Shortcuts app with an "AGI Mobile" section.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open Shortcuts | Under "AGI Mobile": "Start Chat with AGI", "Ask AGI Mobile", "Summarize with AGI", "Analyze Image with AGI", "Transcribe with AGI", "Translate with AGI", "Scan with AGI", "Set Reminder via AGI" | 15 s |
| 2 | Say "Hey Siri, start chat with AGI Mobile" | AGI Mobile opens on the chat page | 15 s |
| 3 | Say "Hey Siri, ask AGI Mobile" | Siri asks "What do you want to ask?" | 15 s |
| 4 | Say `QA short` | Siri says "Short answer from the test model." and the question is a chat in the list | 60 s |
| 5 | Tap "Summarize with AGI" in Shortcuts, with a text | "Shared Content" with "Summarize this:" and the text; nothing is sent | 15 s |
| 6 | Tap "Analyze Image with AGI" with a picture | The camera page with that picture | 15 s |
| 7 | Tap "Transcribe with AGI" with a sound file | The voice page for that file | 15 s |
| 8 | Tap "Translate with AGI" with a text and `Spanish` | The translator with both filled in | 15 s |
| 9 | Tap "Scan with AGI" | The document scanner | 15 s |
| 10 | Tap "Set Reminder via AGI" with `QA reminder` | A page to check the reminder "QA reminder"; the Reminders app does not have it yet | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Tap "Scan with AGI" with AGI Mobile closed | The app starts and then shows the document scanner | 40 s |
| 12 | Repeated press | Rapid-tap "Start Chat with AGI" | The chat page, and no new empty chat in the list | 15 s |
| 13 | Session ends while idle | Set up SESSION-REVOKED, then ask Siri | Siri says that it cannot answer; no answer of an account is read | 120 s |
| 14 | Session ends mid-action | Set up SESSION-REVOKED while Siri is answering | The answer ends or an error is spoken; write which. No other account's words are read | 120 s |
| 15 | Input limits | Say a question of one long minute | An answer or a plain message that it could not | 120 s |
| 16 | Empty | Tap "Summarize with AGI" with no text | Shortcuts asks for the text and AGI Mobile does not open | 15 s |
| 17 | Error | Say "Hey Siri, ask AGI Mobile" with the gate on Server errors | After the question a spoken sentence that AGI could not answer | 90 s |
| 18 | Offline | Say "Hey Siri, ask AGI Mobile" in aeroplane mode | A spoken sentence, not silence | 90 s |
| 19 | Refresh | Set up PHONE-RESTART | The chat made through Siri is in the chat list | 40 s |

### Pass

Every Siri action opened its own place or spoke an answer, and none sent shared words without a press.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write what Siri said.

### Reset

1. Delete the chats and the reminder, and turn "Ask from Siri" off.
