# The leading chat apps on a phone, December 2026

Status: Historical
Owner: UX researcher role
Last updated: 2026-12-27

Read on 2026-12-27 from store pictures, help pages, release notes, demo films and press. The pictures
themselves are not kept in the repository; a name such as `store/ios-chatgpt-03.jpg` says what kind of
picture a sentence rests on. It is the newest record of the frame of these apps, and it is input for
[the native phone apps](../specs/native-mobile-apps/README.md).

Words used here: SEEN = I looked at the picture. READ = I read the page. REPORTED = press or a search summary only.
No app was run and nobody signed in. "pt" are points of an iPhone 402 wide, "dp" of an Android phone 412 wide, unless said otherwise.

An older record is still valid for many screens: `docs/research/mobile-layout-2026-11-12/` (569 pictures from the founder's own
iPhone, measured, updated 2026-12-04). It has the settings pages, plan pages, sheets and Perplexity. But **it is older than the new
ChatGPT and Claude designs**, which began to reach accounts on 2026-11-19 and 11-20. Use this report for the frame.
Both designs are still being handed out step by step; ChatGPT's only to Plus, Pro and Business. Free accounts keep the older ChatGPT design
(READ help page 2026-12-23; engadget.com 2026-12-05: no date for Free). So a person who knows ChatGPT today may know either one.

## 1. What changed in the last five weeks

Three of the big apps now have a row of places at the bottom, under the message box:

| App     | Date                                                    | What                                                                                            | Source                                                                                                           |
| ------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| ChatGPT | 2026-11-19 (Pro test), 2026-12-02 (Plus, Pro, Business) | Home, the assistant ("dot"), More; tools can be pinned to the bar. iPhone and Android, not iPad | READ help.openai.com 6825453 and 20001723 (page updated 2026-12-23)                                              |
| Claude  | 2026-11-20 iPhone, 2026-11-23 Android                   | Chat, Projects, Code, Artifacts                                                                 | READ claude.com/changelog/claude-for-ios-design-refresh; 9to5google.com 2026-11-23; designcompass.org 2026-11-23 |
| Copilot | shown in the store pictures of 2026-12-18               | Chat, Cowork, Search, More, and a round New chat button beside the bar                          | SEEN `store/ios-copilot-01.jpg`, `-08.jpg`                                                                       |

Gemini went another way: it kept the side list, moved New chat to a blue button at its bottom right (2026-12-09), made the message box
lower "throughout the app" and added one endless conversation, "Agent" (2026-12-14, READ 9to5google.com 2026-12-09, 12-14, 12-16).
Grok, Kimi and Meta AI still have the menu button and no bar (SEEN, store pictures of 2026-12-18 to 12-26).

Second change of the same weeks: the choice between "Chat" and "Work" disappears. ChatGPT joined them on 2026-12-14 (READ release
notes). Claude did it for accounts with the new experience (READ support.claude.com 15520349). Google says it will follow "over time"
(READ 9to5google.com 2026-12-14). This is what the founder already decided for AGI.

## 2. App by app

### ChatGPT (iPhone 1.2026.342, 2026-12-17; Android updated 2026-12-21)

- **First row.** Home: menu left, voice right, nothing in the middle. More: menu left, settings right (SEEN `press/oai-help-1.png`, `-2.png`).
  In a chat the older design shows menu, then New chat and three dots in one capsule (SEEN `store/ios-chatgpt-03.jpg`). In the new design New chat
  moved into the three-dot menu; other ways are tapping Home twice and swiping up (REPORTED tomsguide.fr, canaltech.com.br, pcquest.com, December).
- **List.** The menu opens a side list with recent chats, newest first, and search that includes archived chats. Projects moved to More (READ 20001723).
- **Start page.** "Good morning", a grey second line, a hairline, three suggestions with small coloured pictures. No cards.
- **Message box.** One row: plus, centred "Ask anything", microphone. Voice left the box and sits top right. Tapping expands the box; the model name then
  stands beside the plus and opens a slider (READ 20001723 and release note 2026-12-14).
- **Voice.** Stays inside the chat; the box shrinks and mute and close stand beside it. Plus menu in voice: Camera, Photos, Files, Plugins, Share screen
  (SEEN `press/m-voicevideo-02.webp`, 9to5mac.com 2026-12-18). Camera and screen for paid plans since 2026-12-18.
- **Permission.** A card names the app and the action. Buttons can be Deny, Allow once, Allow low-risk actions, Always allow (READ help.openai.com 20001495).
  In voice, approval is only by tapping the screen, never by speaking (READ 20001274).
- **Tasks.** Activity: a plain list with title, two grey lines, a small picture; inside a task a vertical line of done steps with times (SEEN `press/m-newmob-02.webp`).
- **System.** Live voice on the Lock Screen and in the Dynamic Island (2026-08-31), Apple Watch (12-17), Reminders, Contacts, Home and Alarms (12-17), Health Connect on Android (11-19).

### Claude (iPhone 1.261223.19, 2026-12-24; Android updated 2026-12-26)

- **First row.** Home: menu left, private chat right. In a chat: menu, title at the left beside it, then New chat and three dots as two joined buttons
  (SEEN `press/claude-and-m3-4.png`). The iPhone store pictures also show a ring with the number 23 before New chat; I found no page that explains it.
  The Google Play pictures of Claude still show the older cream look with serif answers; do not measure from those.
- **Bar.** Four icons without words. Tap, slide along it, or hold: holding a place opens a small list of its last four items plus "New project" or
  "New session" just above the thumb (SEEN `video/f/dc3-1.jpg`). It stays in an open chat when the box is at rest (Android picture) and is gone while photos are being chosen; with the keyboard open I did not see it.
  Their first drafts used Apple's own bar; they made their own because it left more attention to the message box (READ ithinkdiff.com 2026-11-21, quoting the designer).
- **List.** Now mostly history, with search at its bottom. A row can be held to move it into a section (READ support 18694317).
- **Start page.** The mark, "Afternoon, <name>", nothing else.
- **Message box.** One row at rest: plus, "Ask anything", microphone, black voice button. In use: two rows, and the model name with a small effort mark stands beside the plus (SEEN `video/f/dc4-1.jpg`).
- **Plus menu.** A small menu grows out of the plus and covers it: Camera, Photos, Files, Project, a gap, Connectors, Skills, More. No full-width sheet, no descriptions (SEEN `press/claude-dc-detail.jpg`).
  Photos open under the box, which stays visible.
- **Model and effort.** A sheet "Model": a wheel of names; the chosen row shows five small marks and the word "Medium" for effort; one grey line below says what the model is for
  (SEEN `press/claude-and-m3-2.png`). Holding the model name in the box goes straight to effort (READ ithinkdiff.com).
- **Answer.** No box around the answer; own words in a pale blue bubble; six small grey icons below; one grey line "Claude is AI and can make mistakes".
- **Files.** A made file is a wide card with a picture of it; opening it lays a sheet over the chat with close left, share and three dots right (SEEN `store/ios-claude-05.jpg`, `-06.jpg`).
- **Code.** One list: Devices, Pinned, Recent sessions; each row two lines ("Waiting for you", repository, added and removed lines) and one state mark at the right (SEEN `store/ios-claude-08.jpg`).
- **System.** Widgets that a person describes in chat (12-14), on Lock Screen, Control Center and Action button (12-21), Apple Watch (12-01), CarPlay. The new look needs iOS 26 or later. On the folding iPhone the bar stands upright at the right edge (SEEN `video/f/dc5-1.jpg`).

### Gemini (iPhone 1.2026.5070000, 2026-12-22; Android updated 2026-12-21)

- **First row.** Menu, "Gemini Flash" with a chevron (the model), New chat and three dots in a capsule. Agent page: menu, moving mark in the middle, account and three dots; no model choice.
- **List.** Covers the whole screen. Library, Images, Scheduled, Daily brief, More, then Notebooks and All; settings bottom left, blue "Chat" bottom right (SEEN `press/g5-sidechat-03.jpg`).
- **Message box.** One row: plus, "Ask Gemini", microphone, voice. With a tool chosen: a removable label above the text ("Videos" with a cross).
- **Voice.** Same pill as the message box; typing works while it listens. Buttons: plus, camera, microphone, close (READ 9to5google.com 2026-12-12).
- **Permission.** The question is the thing itself: the finished mail with one button "Send", the calendar entry with "Add to Calendar" (SEEN `video/f/gagent2.jpg`).
- **Agent chat.** Swipe to reply, hold for a menu (Reply, Copy, Share, Select, Listen, Report); several messages can be sent without waiting.
- **Settings.** One page since October, in groups with grey headings outside dark boxes (SEEN `press/gemini-and-Gemini-app-settings-redesign-1.jpg`).

### Google Antigravity on the phone (new 2026-12-21), the closest thing to our Code

- List by state: Pinned, Unread, Running, Idle; each row two lines. Search is a round button at the bottom beside the box.
- **Its permission card is almost exactly the founder's rule**: small grey line "Grant access", the question "Run webhook integration suite?", the command in a grey box,
  then **Deny** (grey) and **Allow** (blue), each with a small arrow for more; it stands directly above the message box, which stays usable ("Steer or ask") (SEEN `press/g5-antigrav-05.jpg`).
- Tools are one grey line: "Used Read file, Edit file, and 1 more" with a chevron. Changes page: "2 files changed +32 -8", then file cards with red and green lines (SEEN `-06.jpg`).
- A push message comes only when the work is blocked or finished (READ 9to5google.com 2026-12-21).

### Grok (iPhone 1.4.79, 2026-12-22; Android updated 2026-12-26)

- Menu, "Ask / Build" (Android: "Ask, Imagine, Build" with a line below) in the middle, New chat right. Box always two rows: plus, mode ("Auto", "Expert") with chevron, and a white button with the word "Speak" (SEEN `store/ios-grok-02.jpg`, `store/android-grok-02.png`).
- Grok Bot, a separate app: Allow once and Deny; drafts are saved per chat; Live Activity on the Lock Screen with buttons to cancel or send (READ docs.x.ai/grok-bot/mobile). Its designers dropped both "three moving dots" and a running text of the current step: the moving mark shows that it works, details on request (READ x.ai/news/designing-grok-bot).

### Copilot (2.120, 2026-12-18; the old separate Copilot app is no longer in Google Play)

- Menu, "Auto" with chevron in the middle, shield and three dots. The model menu lists Auto, Quick response, Thinks deeper, then GPT and Claude, each with one grey line (SEEN `store/ios-copilot-04.jpg`).
- The only one with **words under the icons**. New chat is a round button at the bottom right, in thumb reach.
- Working: "Working on it" with a chevron, then grey lines per step. Sending a mail: a sheet with the whole mail, Cancel and Send (SEEN `-05.jpg`).

### Kimi (iPhone 3.2.4, 2026-12-18; Android updated 2026-12-24) and Meta AI (304.0.0, 2026-12-19)

- Kimi: menu, "Kimi K3.1 Pro", New chat and sound. Tools are quiet rows in light boxes ("Read, Screenshot.mov") with a chevron; a long task shows one pill at the top, "Task progress 6/6" (SEEN `store/ios-kimi-04.jpg`).
- Meta AI: menu, title at the left, New chat and three dots. "Show thinking" as one grey line; box two rows with "Thinking" as a button (SEEN `store/ios-metaai-03.jpg`, `-06.jpg`).

### Perplexity (26.50.1, 2026-12-23) and Manus (26.20.15, 2026-12-20)

- Perplexity's store pictures are old (they show data from 2024 and 2025), so its present look is **not** proven by them. The founder's pictures of 2026-11-12 and 12-04 are the best record: avatar left, name in the middle, two round buttons right, two-row box with "Model", list as a full page with search at the bottom.
  Sources: small round logos with "Sources" under the title, a sheet with one row per source (SEEN `store/android-perplexity-02.png`, `-03.png`; old).
- Manus's pictures show almost no own screens: a two-row box with plus, connectors, computer, voice, microphone, send, and a remote-control screen with five named buttons (SEEN `store/ios-manus-01.jpg`, `-07.jpg`). First row, list and settings: not seen.

## 3. Measures

Pixels read with a script and a script. Drawn pictures of the makers are good to about 1 pt, the Claude iPhone numbers come from a photograph (about 2 pt).

| Part                          | ChatGPT new (iPhone) | ChatGPT older (iPhone)    | Claude new (iPhone, photo) | Claude new (Android)        | Gemini Agent (Android)     | Gemini (iPhone)           |
| ----------------------------- | -------------------- | ------------------------- | -------------------------- | --------------------------- | -------------------------- | ------------------------- |
| Header button                 | 44 to 46 round       | 44 (Nov. measure)         | 45 round                   | 45 round; pair 93 x 45      | 48.5 round; pair 92 x 48.5 | 44 round; pair 88 wide    |
| Its side margin               | 15                   | 20 (Nov.)                 | 16                         | 16                          | 15                         | 16                        |
| Message box at rest           | 372 x 46, margin 15  | about 332 x 48, margin 35 | 368 x 54, margin 15        | 380 x 58, margin 16         | 332 x 56, margin 40        | 371 x 80, margin 16       |
| Box top to screen bottom      | **129**              | **82**                    | **136**                    | **153**                     | **89**                     | **120**                   |
| Chosen place in the bar       | 66 x 41              | none                      | no fill at rest            | 68 x 41                     | none                       | none                      |
| Bar icon, distance            | 21 to 23, 86         | none                      | 20, 79                     | 22, 83                      | none                       | none                      |
| Own message, one line         | not shown            | 47.7 high                 | not shown                  | 47.8 high, 20 from the edge | 35 high, 16 from the edge  | not shown                 |
| Text left edge, line distance | not shown            | 23, 24.3                  | not shown                  | 20, 24                      | not shown                  | 24, 23                    |
| Icons under an answer         | not shown            | 14 to 16, 31 apart        | not shown                  | 15, 36 apart                | not shown                  | 17 to 21, 44 apart (Nov.) |

More: ChatGPT suggestions 47.7 apart, text at 65; More tiles 172 x 117, gap 17, radius about 28. Claude plus menu 273 wide, rows 47 apart, icon 24, text at 79, extra gap 12 between groups.
Claude Code rows 72 apart, headings grey, 24.5 from the edge. Gemini list rows 48 apart, icon 18, text at 64; its "Chat" button 92 x 48, 20 from the right, 52 from the bottom.
Gemini settings rows 54, boxes 16 from the edge. Copilot (iPhone): box 54 high, 12 to the bar, bar about 61 high with words, box top to screen bottom 153.
Antigravity card: 380 wide, 180 high, text about 11 inside, Deny and Allow about 30 high, 9 above the message box.
Reading text is 16 to 17 with 23 to 24 between lines in all of them. All own-message bubbles are filled, except Grok's outline.

**The bar costs about 45 to 70 pt of the chat.** (ChatGPT new against old: 129 to 82. Claude: 136 now, about 86 in November.) That is two to three lines of an answer, always.

## 4. What they agree on

1. Menu at the top left, a two-line or three-line mark in a round 44 to 48 button, 15 to 16 from the edge. All seven whose current screens I saw (ChatGPT, Claude, Gemini, Grok, Copilot, Kimi, Meta AI).
2. At the right of an open chat: New chat and three dots, joined in one capsule (older ChatGPT, Claude, Gemini, Meta AI). Kimi joins New chat and sound.
3. The message box floats, rounded, one row at rest: plus left, microphone, then voice as the only filled button. The words are "Ask ...". Grok, Meta AI and Manus use two rows.
4. Model and effort are out of sight at rest, or one word. They appear beside the plus (Claude, ChatGPT) or as the title of the page (Gemini, Copilot, Kimi).
5. The person's message is in a filled bubble at the right; the answer has no box and uses the full width. Exception: Gemini's Agent, which looks like a messenger.
6. Thinking and tools are one closed grey line with a chevron. Details open on request.
7. Side content on a phone is a sheet over the chat with a round close button at the left, never a second column.
8. The start page is nearly empty: a greeting and at most three suggestions, no cards.
9. Permission shows the thing itself (mail, command) and a main button in the strong colour.
10. Voice lives inside the chat, in the place of the message box, with text next to it.
11. Holding is used more and more: hold a place for its recent items, hold a message for its menu, hold the model for effort.

## 5. Where they differ

- **Bottom bar or side list.** With bar: ChatGPT, Claude, Copilot. Without: Gemini, Grok, Kimi, Meta AI. Only Copilot writes words under the icons. Apple's rules ask for words and advise against a "More" place
  (READ developer.apple.com, Human Interface Guidelines, Tab bars): ChatGPT breaks both, Claude the first. Claude's own coding documentation has to explain "if the tabs show only icons, Code is the square ..." (READ code.claude.com/docs/en/mobile).
- **New chat.** Top right (Claude, Gemini, Grok, Kimi, Meta AI), bottom right (Copilot, and Gemini's list), hidden in a menu (new ChatGPT).
- **Title.** Claude (Android) and Meta AI show the chat's name; Gemini, Copilot and Kimi show the model; ChatGPT shows nothing.
- **Plus menu.** Small menu growing from the plus (Claude, ChatGPT voice); full sheet with tiles (Gemini in November). The new ones are smaller.
- **iPhone and Android.** Claude uses the shapes of each system: on Android a grey head and a white page with round corners, joined buttons, and the back gesture shown while it happens. ChatGPT is nearly the same on both.
- **Number of answers to a permission question.** Two (Antigravity with small arrows, Grok Bot, Copilot), one button on the thing itself (Gemini), up to four (ChatGPT).

## 6. What people praise and complain about

Reviews: 443 different ChatGPT reviews (2026-12-17 to 12-25) and 447 Claude reviews (2026-11-24 to 12-25), App Store US, UK and Canada; only about 25 in each speak about the design, so these are voices, not percentages.
Copilot 400 (201 of them with one star), Gemini 300, Grok 300, Perplexity 250. Apple refused part of the pages, so the sets are not complete.

- **Missing New chat button** in the new ChatGPT is the main complaint ("so annoying to have to tap twice to start a new chat"). OpenAI's product lead explained three other ways on 2026-12-07 and hinted that it may return (REPORTED tomsguide.fr, pcquest.com, analyticsinsight.net, canaltech.com.br).
- **Projects further away and mixed into the history**, project colours gone, the model jumps back by itself, no way back to the old design (same sources). A blind user: every change of the model on its own is a burden (App Store 2026-12-23).
- **Slow, warm phone**: an iPhone developer sees "sub 60, even 30fps" in the new ChatGPT animations (App Store 2026-12-25).
- **Claude's bar**: "the new layout is worse, the bar along the bottom sucks, the app is slower" (2026-12-10). "I really liked the feature where you could pull down in the left tab to trigger search", now gone (12-05). "Where are you now hiding non-pinned projects?!" (12-12).
  "Taking a picture pulls up a tiny little screen ... more functional and less toy-like" (12-09). "Unable to access the model picker" (11-28). The serif font for answers was called unreadable (12-03); fonts can now be chosen.
- **Copilot**: mixing the work and private apps, small text without a setting, lost chats (October to December). One praise: "a temporary chat button at the bottom is enough for me to give it five stars" (10-04).
- **Praise**: pinning one's own tools to the bar (REPORTED TechRadar, December). Claude's look on Android fits the system better than before; its back gesture lacks the preview of the previous page (READ 9to5Google 11-23). Gemini's Chat button at the bottom is "nice for reachability" and shows more history (READ 9to5Google 12-09). Widgets made by describing them (App Store 12-25).
- **Voice**: being interrupted, a rushed voice and push-to-talk that lets go are the usual complaints (Perplexity 12-10, 12-12; Claude 11-26).

## 7. System features the leaders use

- iPhone: Live Activity and Dynamic Island for voice (ChatGPT, Grok Bot), widgets, Lock Screen, Control Center and Action button (Claude), Shortcuts and Siri phrases (Claude), Apple Watch (ChatGPT, Claude, Grok Bot, Muse), CarPlay (Claude, ChatGPT), upright bar on the folding iPhone (Claude).
- Android: home widget (Claude: chat, camera, dictation), Health Connect (ChatGPT), being the phone's assistant (Gemini, Perplexity: from `docs/research/leader-mobile-ecosystem-valuations-2026-10-25.md`, not read again), share sheet (Grok Bot).
- What the systems demand (READ developer.android.com, Android 16): content up to the edges of the screen with no way out, the back preview on by default, and no fixed orientation on large screens.
- Not found: Live Activity for a running Claude or Gemini task; Android's progress notification in any of these apps; proof that Siri "Extensions" for other assistants are live in iOS 27; any feature that needs iOS 27 itself.

## 8. What I would take for AGI (a judgement, not a decision)

1. Keep the menu button and the list as the way to chats; people know it and all seven have it. Search and New chat at the bottom of the list, in reach of the thumb.
2. **Never hide New chat.** Keep it at the top right of an open chat. This is the clearest lesson of December.
3. A bottom bar is defensible (three leaders) but not settled: it costs 45 to 70 pt and has made people angry. If we take it: at most four fixed places, a word under each icon, no "More", gone while typing. If not: Gemini, Grok, Kimi and Meta AI show that a list alone still reads as current. Draw both for the founder.
4. Message box one row at rest, 46 to 58 high, 15 to 16 from the edge; two rows in use, with the model word beside the plus. The plus opens a small solid menu, not a full sheet.
5. Permission question like Antigravity's: action as a question, the command or change, Deny and Allow, right above the message box, which stays usable.
6. Thinking and tools as one grey line. No moving dots.
7. Do not take: see-through glass bars and glowing voice boxes (ChatGPT, Copilot, Gemini), coloured tile pages (ChatGPT More), emoji in greetings, icons without words. They break the founder's rules or Apple's advice.
8. Contradiction to note: the founder's rule says no leader uses the word "risk". On the permission card itself that is nearly true, but ChatGPT's settings and one of its buttons do say "low-risk", and its settings say "Elevated risk" (SEEN `press/oai-perm-01.png`, web). The rule stands as a rule; the reason given for it is not fully correct.

## 9. What I could not see

- ChatGPT's new design inside an open chat, its side list, its plus menu, its model slider, its settings and its Android version: only described in words, no picture found. OpenAI's help page (2026-12-23) still describes choosing Chat or Work in the model menu, while the release note of 2026-12-14 says they are one.
- Claude's new settings, side list and Projects page; a permission question in Claude's phone app. Reports about approving on the phone contradict each other (search summary only).
- Current screens of Perplexity and Manus on a phone; sources and thinking in ChatGPT, Claude and Gemini on a phone.
- The new light themes of Gemini outside of Live, and dark themes of the new ChatGPT and Claude.
- Plan and payment pages were not looked at again; the pictures of November and early December are the record.
- androidauthority.com, macobserver.com, androidheadlines.com and perplexity.ai refused the request; I did not go around that.
- Nothing about movement, vibration or speed could be tried; what is said about them comes from films, articles and reviews.

## Sources

App Store records read 2026-12-27 through itunes.apple.com/lookup (versions and dates above); Google Play pages read 2026-12-27.
OpenAI: help.openai.com/en/articles/6825453, 20001723, 20001274, 20001495, 11487775; learn.chatgpt.com/docs/mobile.md.
Anthropic: claude.com/changelog (claude-for-ios-design-refresh, home-screen-widgets-from-claude, claude-comes-to-apple-watch, cards-come-to-iphone-and-android, request-work-in-voice-mode); support.claude.com 18694317, 15520349, 11101966, 10263469, 10302511, 10534883; code.claude.com/docs/en/mobile.md.
Google: gemini.google/release-notes. xAI: docs.x.ai/grok-bot/mobile.md, x.ai/news/designing-grok-bot. Apple: developer.apple.com/design/human-interface-guidelines/tab-bars. Android: developer.android.com/about/versions/16/behavior-changes-16.
Press: 9to5google.com 2026-10-23, 11-23, 12-09, 12-12, 12-14, 12-16, 12-21; 9to5mac.com 2026-12-02, 12-14, 12-17, 12-18; engadget.com 2026-12-05; techradar.com (December); ithinkdiff.com 2026-11-21, 12-02; designcompass.org 2026-11-23; iphoneincanada.ca 2026-12-24; tomsguide.fr, pcquest.com, analyticsinsight.net, canaltech.com.br (December).
