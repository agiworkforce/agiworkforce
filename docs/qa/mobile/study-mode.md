# Phone: study mode

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Study and learn in AGI Mobile: start a topic, the line in the chat, leaving it and turning it back on. The other modes of the plus sheet are in `chat-composer.md`; study sets as documents are in `artifacts-and-files.md`.

## Covers

- `mobile:/study`
- `panel:mobile/study-screen`
- `panel:mobile/study-mode-banner`

## Set up for this file

These add to the shared steps of the README, which holds PHONE-SIGN-IN, PHONE-KILL, PHONE-BACKGROUND, PHONE-OFFLINE and PHONE-FILES. Every flow starts with the app already on the simulator or emulator.

- **PHONE-LOG-OUT.** Tap the menu button at the top left, tap "Settings", scroll to the end, tap "Log out", then "Log out" in the question.
- **PHONE-LINK path.** Opens one screen of the app. iPhone: Run `xcrun simctl openurl booted "agiworkforce:///path"`. Android: Run `adb shell am start -a android.intent.action.VIEW -d "agiworkforce:///path"`. Put the path named in the step.
- GATE steps cut only the traffic to the test server. They do not tell the phone that it is offline.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.

## Flow MOBILE-TASKS-03: Study a topic, leave study mode and come back

Covers: `mobile:/study`, `panel:mobile/study-screen`, `panel:mobile/study-mode-banner`

First run: to confirm

### Preconditions and visual anchors

- Start: A new chat signed in as `lane-mobile`, Cloud mode, phone upright.
- State: Gate on Normal.
- Anchors: the plus ("Add to chat") by the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Tap the plus ("Add to chat") | The sheet "Add to Chat" with "Study and learn" | 5 s |
| 2 | Tap "Study and learn" | A screen "Study and learn" with a back arrow ("Go back"), "Topic", a field, "HOW" and "Your level" | 8 s |
| 3 | Look | The field shows "e.g. Photosynthesis, or Spanish past tense". Three choices: "Learn it" ("Work through the subject from the start, one idea at a time."), "Practise it" ("Answer questions on it and get told where the answer went wrong."), "Revise it" ("Go back over what you covered before and find the gaps."). Levels "New to it", "Some background", "Know it well". "Start studying" is faded | 5 s |
| 4 | Tap the field ("What do you want to study?") | The keyboard opens | 3 s |
| 5 | Type `Photosynthesis` | "Start studying" is no longer faded | 3 s |
| 6 | Tap "Practise it" | It is marked and "Learn it" is not | 3 s |
| 7 | Tap "Start studying" | A ring on the button, then a chat with a line "Studying: Photosynthesis · Practise it" and "Leave study mode" | 20 s |
| 8 | Tap "Leave study mode" | The line says "Study mode is off. This chat and its messages stay." with "Turn back on" | 10 s |
| 9 | Tap "Turn back on" (read as "Turn study mode back on") | "Studying: Photosynthesis · Practise it" again | 10 s |
| 10 | Tap the plus | The sheet | 5 s |
| 11 | Tap "Study and learn" | The screen with an empty field, "Learn it" and "New to it" marked, and under "Recent" a row "Photosynthesis" with "Practise it" | 10 s |
| 12 | Tap the row (read as "Open Practise it: Photosynthesis") | The same chat with its messages | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 10 s |
| 14 | Loading | Set up PHONE-RESTART | The app opens | 20 s |
| 15 | Loading | Set up PHONE-LINK study | A turning ring ("Loading recent study sessions") under the button, then "Recent" | 40 s |
| 16 | Loading | Type `Volcanoes` in "What do you want to study?" | The words are in the field | 3 s |
| 17 | Loading | Tap "Start studying" | A ring in place of the words until the chat opens | 60 s |
| 18 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 19 | Repeated press | Set up PHONE-LINK study | The Study screen | 10 s |
| 20 | Repeated press | Type `Rivers` in the field | The words are in the field | 3 s |
| 21 | Repeated press | Rapid-tap "Start studying" | A ring after the first press; one chat opens | 20 s |
| 22 | Repeated press | Tap the menu button | One chat "Learn it: Rivers", not two | 8 s |
| 23 | Repeated press | Tap the chat "Learn it: Rivers" | "Studying: Rivers · Learn it" | 8 s |
| 24 | Repeated press | Rapid-tap "Leave study mode" | The button fades and the line changes: an odd number of presses that counted leaves "Study mode is off. This chat and its messages stay.", and nothing flickers back by itself | 10 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 26 | Session ends while idle | Wait 90 seconds | "Log in or sign up" | 100 s |
| 27 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 28 | Session ends mid-action | Set up PHONE-LINK study | The Study screen | 10 s |
| 29 | Session ends mid-action | Type `Half a topic` in the field | The words are in the field | 3 s |
| 30 | Session ends mid-action | Set up SESSION-REVOKED | The second browser has logged the account out everywhere | 60 s |
| 31 | Session ends mid-action | Wait 90 seconds | "Log in or sign up" | 100 s |
| 32 | Session ends mid-action | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 33 | Session ends mid-action | Set up PHONE-LINK study | The field is empty; the typed topic is not kept | 10 s |
| 34 | Input limits | Type three spaces | "Start studying" stays faded | 3 s |
| 35 | Input limits | Type `😀 <b>x</b> مرحبا` after the spaces | The characters stand as typed and the button is no longer faded | 3 s |
| 36 | Input limits | Clear the field | The field is empty | 3 s |
| 37 | Input limits | Paste 201 characters into the field | The field holds 200 | 20 s |
| 38 | Input limits | Tap "Start studying" | A chat whose study line shows the topic cut after two lines | 20 s |
| 39 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 40 | Empty | Set up PHONE-SIGN-IN free | The chat screen | 90 s |
| 41 | Empty | Set up PHONE-LINK study | The form with no "Recent" part and no error | 15 s |
| 42 | Empty | Set up PHONE-LOG-OUT | Settings without the account rows | 20 s |
| 43 | Empty | Set up PHONE-SIGN-IN lane-mobile | The chat screen | 90 s |
| 44 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 10 s |
| 45 | Error | Set up PHONE-LINK study | "Your recent study sessions could not be loaded." with "Try again" ("Retry loading recent study sessions") | 30 s |
| 46 | Error | Type `Clouds` in the field | The words are in the field | 3 s |
| 47 | Error | Tap "Start studying" | A ring, then a red "The study session could not be started." under the button; "Clouds" stays in the field | 30 s |
| 48 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 49 | Error | Tap "Try again" | "Recent" loads | 15 s |
| 50 | Error | Tap "Start studying" | The study chat opens with "Studying: Clouds · Learn it" | 20 s |
| 51 | Error | Tap the menu button | One chat "Learn it: Clouds": the failed try left no second, empty chat | 10 s |
| 52 | Offline | Tap the chat "Learn it: Clouds" | The study line is shown | 10 s |
| 53 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 10 s |
| 54 | Offline | Tap "Leave study mode" | A red "Could not reach the server. Check your connection and try again." under the study line, which still says "Studying: Clouds" | 30 s |
| 55 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 56 | Offline | Tap "Leave study mode" | "Study mode is off. This chat and its messages stay." | 10 s |
| 57 | Refresh | Set up PHONE-RESTART | The app opens | 15 s |
| 58 | Refresh | Tap the menu button | The side menu with the study chat in the list | 5 s |
| 59 | Refresh | Tap the chat "Learn it: Clouds" | "Study mode is off. This chat and its messages stay." with "Turn back on", as before the restart | 10 s |
| 60 | Refresh | Tap "Turn back on" | "Studying: Clouds · Learn it" | 10 s |
| 61 | Refresh | Tap "Leave study mode" | The words that study mode is off | 10 s |
| 62 | Refresh | Set up PHONE-LINK study | Its row reads "Clouds" with "Learn it · ended" | 15 s |
| 63 | Refresh | Set up PHONE-LINK settings | The settings screen | 10 s |
| 64 | Refresh | Tap "Local" | "Local" is marked | 5 s |
| 65 | Refresh | Set up PHONE-LINK study | "Study runs in AGI Cloud" with "Switch to Cloud mode to start a study session." and "Switch to Cloud mode" | 10 s |
| 66 | Refresh | Tap "Switch to Cloud mode" | The study form with "Recent" | 10 s |

### Pass

One press made one study chat, leaving study mode kept every message, and no failure lost the typed topic.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone and system version and how long you waited. Write the topic, the way of studying and the words of the study line.

### Reset

1. Set up GATE-NORMAL and set the mode back to "Cloud".
2. Delete the study chats from the side menu and run `pnpm dev:accounts reset lane-mobile`.
