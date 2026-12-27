# The working examples on the feature and use case pages

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Every control of the drawn examples on the feature and use case pages: each choice, field and button has its own row. The examples run in the page and send nothing; the real features are tested in the signed-in files. That every page opens is in public/features-and-use-cases.md.

## Covers

- `panel:web/kit`, `panel:web/start-deck`, `panel:web/slash-deck`, `panel:web/boxes`, `panel:web/artifacts`, `panel:web/version-desk`, `panel:web/source-split`, `panel:web/deep-research`, `panel:web/research-run`, `panel:web/image-bench`, `panel:web/reel`, `panel:web/voice-desk`, `dialog:web/memory-list`, `panel:web/project-desk`, `panel:web/tool-desk`, `panel:web/agent-file`, `panel:web/use-case-rail`, `panel:web/frame-features-error`

## Flow PUBLIC-EXAMPLES-01: Work the examples for starting, slash commands and artifacts

Covers: `panel:web/kit`, `panel:web/start-deck`, `panel:web/slash-deck`, `panel:web/boxes`, `panel:web/artifacts`, `panel:web/version-desk`, `panel:web/source-split`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/features` in a private window, 1280 by 800, cookie bar answered with "Necessary only", light theme, gate on Normal.
- State: Nobody is signed in. These are drawn examples; only a send button leaves the page.
- Anchors: Under the page's first buttons a box "Your first message" with an arrow button ("Send in a chat") and the round choices "What to start with".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "What to start with" | Five choices "Ask", "Research", "Make a page", "Make an image", "Run a task"; "Ask" is picked and the box reads "Compare the EU AI Act duties for providers versus deployers." | 10 s |
| 2 | Click "Research" | The box reads "What is the official guidance on staff password length? Cite the sources." | 2 s |
| 3 | Click "Make a page" | The box reads "Make a launch checklist page I can share with the team." | 2 s |
| 4 | Click "Make an image" | The box reads "/image A paper boat on a calm lake, flat digital illustration, clean shapes" | 2 s |
| 5 | Click "Run a task" | The box reads "Compare three planning tools for a small team in a one-page report." | 2 s |
| 6 | Open `http://localhost:3000/features/ai-chat` | "What you can do in a chat" with the buttons "Open AGI Chat" and "See Desktop" | 20 s |
| 7 | Scroll to "Typing a slash opens the command menu." | "Slash commands" with four choices; "/search" is picked, "Search the web." is lit and "Your message" reads "/search latest AI news" | 5 s |
| 8 | Click "/think" | "Extended reasoning." and "/think solve this problem step by step" in the box | 2 s |
| 9 | Click "/image" | "Generate an image. Listed when an image model is available to you." and "/image a futuristic city at dusk" in the box | 2 s |
| 10 | Click "/code" | "Run code in a sandbox. Listed when the selected model supports code execution." and "/code chart the first 20 prime numbers" in the box | 2 s |
| 11 | Click the arrow-up button ("Send in a chat") | The chat for visitors opens with "/code chart the first 20 prime numbers" in the message box and nothing sent | 15 s |
| 12 | Go back | The features page of the chat, with the slash example | 10 s |
| 13 | Open `http://localhost:3000/features/artifacts` | "Artifacts open your work beside the chat" with "Browse the gallery" and "How a reply becomes one" | 20 s |
| 14 | Scroll to "Preview or inspect the source." | One sheet showing "Launch checklist" as a page on the left part and numbered source lines on the right, split by a handle | 5 s |
| 15 | Drag the split's handle to the far left | The handle stops short of the edge and nearly all of the sheet is source | 3 s |
| 16 | Drag the split's handle to the far right | The handle stops short of the edge and nearly all of the sheet is the page | 3 s |
| 17 | Press Left | The handle moves one small step to the left | 2 s |
| 18 | Scroll to "Versions are keyed to the content." | Three sheets named "v" and a number, "v1/3", "v2/3" and "v3/3", "v3" raised, and five rules "New content", "Same content", "Browse", "Restore", "Edit"; "Next" and "Restore" are greyed | 5 s |
| 19 | Click "Send the same text" | "The text is the same, so no version was added." and still three sheets | 3 s |
| 20 | Click "Change the text" | A fourth sheet, raised, and "Added v4" | 5 s |
| 21 | Click "Previous" | The third sheet comes to the front, "Next" is usable and the "Added v4" words go | 3 s |
| 22 | Click "Next" | The fourth sheet is in front and "Next" is greyed | 3 s |
| 23 | Click the sheet "v1" | The first sheet is in front, "Previous" is greyed and "Restore" is usable | 3 s |
| 24 | Click "Restore" | A fifth sheet with the two lines of "v1" and "Added v5" | 5 s |
| 25 | Click "Change the text" | A sixth sheet and "Added v6"; "Change the text" and "Restore" are greyed, "Send the same text" stays usable | 5 s |
| 26 | Scroll to "Copy, download or publish from the panel." | Five rows; "Copy" is open and reads "Puts the version on the clipboard" with its sentence, the rows "Download", "Download all", "Publish" and "Local and Your key" are closed | 5 s |
| 27 | Click "Download" | "The artifact as a standalone file" opens and "Copy" closes | 3 s |
| 28 | Click "Download all" | "Every artifact in the chat, zipped" opens and "Download" closes | 3 s |
| 29 | Click "Publish" | "A shareable page under its own link" opens, the only open row | 3 s |
| 30 | Click "Local and Your key" | "Cloud publication is refused" opens, the only open row | 3 s |
| 31 | Scroll to "Ask for something you can open." | "What to make" holding "Make a launch checklist page I can share with the team." and the link "Open a chat" | 5 s |
| 32 | Click the moon button ("Switch to dark mode") | The page, the version sheets and the rows turn dark and every word stays readable | 3 s |
| 33 | Set up PHONE-WIDTH | One column; sheets and rows fit 390 wide, the version sheets scroll sideways inside their strip and the page does not | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 34 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 35 | Loading | Reload | Heading and words arrive first; the choices answer once the page has finished | 60 s |
| 36 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 37 | Repeated press | Rapid-click "Send the same text" | Still the three starting sheets and one line saying the text is the same | 3 s |
| 38 | Repeated press | Rapid-click "Change the text" | The sheets stop at six, numbered "v1" to "v6", none twice | 8 s |
| 39 | Session ends while idle | Look | The examples need no account: all of this ran signed out | 2 s |
| 40 | Session ends mid-action | Look | Nothing typed or pressed in an example is stored, so a session that ends changes nothing | 2 s |
| 41 | Input limits | Open `http://localhost:3000/features/ai-chat` | The page with the slash example | 20 s |
| 42 | Input limits | Clear "Your message" | The box is empty | 3 s |
| 43 | Input limits | Click the arrow-up button ("Send in a chat") | The browser's own bubble asks for this field to be filled in and the page stays | 3 s |
| 44 | Input limits | Paste `<b>😀 سلام` | The characters stand as typed in the box | 3 s |
| 45 | Input limits | Click "/think" | The box holds the "/think" example again: what you typed is replaced without asking | 2 s |
| 46 | Input limits | Look | The box takes at most 2,000 characters; a longer paste is cut off there | 2 s |
| 47 | Empty | Look | No state of these examples is empty: one choice is always picked and at least three versions always show | 2 s |
| 48 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 49 | Error | Reload | The page loads as usual: the gate refuses only requests for data, and this page asks for none | 15 s |
| 50 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 51 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 52 | Offline | Click "/image" | The choice still changes the box | 3 s |
| 53 | Offline | Click the arrow-up button ("Send in a chat") | The browser's own page saying there is no internet | 10 s |
| 54 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 55 | Refresh | Open `http://localhost:3000/features/artifacts` | Three version sheets again, "Copy" open and the split near the middle | 20 s |

### Pass

Every choice changes what its row says, the version count follows the rules and nothing is sent without a press on a send button.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-EXAMPLES-02: Work the examples for research, pictures, video and voice

Covers: `panel:web/deep-research`, `panel:web/research-run`, `panel:web/image-bench`, `panel:web/reel`, `panel:web/voice-desk`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/features/deep-research` in a private window, 1280 by 800, cookie bar answered, light theme, gate on Normal.
- State: Drawn examples. No microphone is opened; if the browser asks for one, deny it and write FAIL.
- Anchors: A box "Research plan" with three numbered steps, "Add a step" and "Start research".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Your research question" holds "What is the official guidance on staff password length? Cite the sources." with an arrow button ("Send in a chat"); under it "Open chat" and "See plans" | 20 s |
| 2 | Scroll to "Research plan" | Three steps, each with a cross, the first "Find the current NIST guidance on password length." | 5 s |
| 3 | Clear the first step's text | The step is empty and keeps its number | 3 s |
| 4 | Type `Check two sources` | The step holds the words | 3 s |
| 5 | Click the cross beside the second step ("Remove step 2") | Two steps are left, numbered 1 and 2 | 3 s |
| 6 | Click the cross beside step 2 | One step is left and it has no cross | 3 s |
| 7 | Click "Add a step" | An empty step 2 appears and both steps have crosses | 3 s |
| 8 | Click "Start research" | "Searching", the steps cannot be changed, "Add a step" is greyed and "Cancel" replaces "Start research" | 2 s |
| 9 | Wait 5 s | Each step is ticked in turn, then "Research complete", "Edit the plan again", and the page scrolls to the report "Password length for staff accounts" | 5 s |
| 10 | Click the number "[1]" after the first finding | The page moves to the source; the number is read aloud "Source 1":, "NIST guidance on password length" | 3 s |
| 11 | Click the number "[2]" after the last finding | Source 2, "UK NCSC advice on memorable passwords" | 3 s |
| 12 | Click "Edit the plan again" | The three first steps are back and "Start research" is usable | 3 s |
| 13 | Click "Start research" | "Searching" | 2 s |
| 14 | Click "Cancel" | The plan is back at its three first steps, nothing ticked | 3 s |
| 15 | Open `http://localhost:3000/features/images` | "Create and edit images in a chat", "Open chat", "See plans" | 20 s |
| 16 | Scroll to "Change the result without starting over." | A drawn boat on a lake, "1 / 1" with both arrows greyed, and rows "Describe", "Select area", "Shape", "Variation", "Versions", "Keep" | 5 s |
| 17 | Click "“Add a few birds”" | Birds appear in the picture and the counter reads "2 / 2" | 3 s |
| 18 | Click "Redraw the sun" | The sun becomes a moon, or the moon a sun; "3 / 3" | 3 s |
| 19 | Click "Change the shape" | The picture turns wide; "4 / 4" | 3 s |
| 20 | Click "Make a variation" | The sky changes to dusk; "5 / 5" | 3 s |
| 21 | Click the left arrow ("Previous") | The picture before the dusk one; "4 / 5" | 3 s |
| 22 | Click the right arrow ("Next") | The dusk picture; "5 / 5" and "Next" greyed | 3 s |
| 23 | Scroll to "Your image prompt" | "Style" with "Photorealistic" picked and the box reading "/image A paper boat on a calm lake, photorealistic, natural light, sharp detail" | 5 s |
| 24 | Click each of the seven other styles in turn | The words after "calm lake," become: "Illustration" flat digital illustration, clean shapes; "Watercolor" soft watercolor painting on textured paper; "Oil painting" oil painting with visible brushstrokes; "3D render" polished 3D render, studio lighting; "Anime" anime style, cel shading; "Line art" black ink line art on a white background; "Pixel art" 16-bit pixel art | 20 s |
| 25 | Open `http://localhost:3000/features/video` | "Make a short video from a prompt"; the drawn player runs once by itself when in view, unless the Mac asks for less motion | 20 s |
| 26 | Wait 6 s | The run has ended on "Your video is ready." with a play button ("Play the example") | 8 s |
| 27 | Click the play button ("Play the example") | The run starts from the beginning and the button becomes "Pause the example" | 2 s |
| 28 | Click "Pause the example" | The run stops where it is | 2 s |
| 29 | Click the stage "Start" under the player | The prompt is shown being typed and the line under "Start" is lit | 3 s |
| 30 | Click the stage "Shape" | The whole prompt with its shape chips | 3 s |
| 31 | Click the stage "Estimate" | The prompt with its shape chips; no number of credits, because you choose the model. A chip "About" and a number of credits shows only while Automatic has a video model | 3 s |
| 32 | Click the stage "Wait" | "Creating your video" with a percentage | 3 s |
| 33 | Click the stage "Stop" | "Stop generating" is shown; it is a drawing and does nothing when pressed | 3 s |
| 34 | Click the stage "Watch" | "Your video is ready." | 3 s |
| 35 | Open `http://localhost:3000/features/voice` | "Talk to AI, or dictate a message", "Open chat", "See plans" | 20 s |
| 36 | Scroll to "A spoken conversation that stays in the chat." | A running example: the lines "What should I pack for three days in Lisbon?" and "Light layers, comfortable shoes and a jacket for the evenings.", a field "Type", a microphone ("Mute"), a cross ("End the voice session") and "An example. Your microphone stays off." | 5 s |
| 37 | Click the microphone button ("Mute") | "You are muted." and the button reads "Unmute" | 2 s |
| 38 | Click the microphone button ("Unmute") | "An example. Your microphone stays off." | 2 s |
| 39 | Click the field "Type" | The cursor is in the field | 2 s |
| 40 | Press Space | "You are muted."; no space is typed | 2 s |
| 41 | Type `QA hello` | The words are in the field | 3 s |
| 42 | Press Return | "QA hello" joins the lines under "You" and the field empties | 3 s |
| 43 | Click the plus button ("More voice controls") | A small list with "Captions" and "Pause call" | 2 s |
| 44 | Click "Captions" | The written lines are hidden | 2 s |
| 45 | Click "Captions" | The lines show again | 2 s |
| 46 | Click "Pause call" | "The call is closed and nothing is being used." and the line reads "Resume call" | 2 s |
| 47 | Click "Resume call" | The call runs again | 2 s |
| 48 | Click the cross ("End the voice session") | "The session has ended and the composer is back.", a box "Ask AGI" and a round button ("Start voice mode") | 2 s |
| 49 | Click the round button ("Start voice mode") | The call runs again, unmuted, captions on, your typed line gone | 3 s |
| 50 | Press Escape | With the cursor in the example, the session ends; if nothing happens click inside it first and write that you did | 3 s |
| 51 | Click the moon button ("Switch to dark mode") | The page and the voice bar turn dark and stay readable | 3 s |
| 52 | Set up PHONE-WIDTH | One column at 390 wide; the voice bar, the player and the rows fit without sideways scrolling | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 53 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 54 | Loading | Reload | Words first; the examples answer once the page has finished | 60 s |
| 55 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 56 | Repeated press | Open `http://localhost:3000/features/deep-research` | The plan with three steps | 20 s |
| 57 | Repeated press | Rapid-click "Add a step" | The plan stops at six steps and "Add a step" greys | 3 s |
| 58 | Repeated press | Double-click "Start research" | One run: the second press may land on "Cancel" and bring the plan back; no two runs at once | 8 s |
| 59 | Session ends while idle | Look | The examples need no account | 2 s |
| 60 | Session ends mid-action | Look | A plan, a picture or a voice line lives only in the page, so a session that ends loses nothing saved | 2 s |
| 61 | Input limits | Reload | Three steps again | 15 s |
| 62 | Input limits | Clear the first step's text | The step is empty | 3 s |
| 63 | Input limits | Paste `<b>😀 سلام` | The characters stand as text; a step takes at most 200 characters | 3 s |
| 64 | Input limits | Open `http://localhost:3000/features/voice` | The voice example is running | 20 s |
| 65 | Input limits | Type `   ` in "Type" | The spaces are in the field, or the first press mutes because the field was empty. Write which | 3 s |
| 66 | Input limits | Press Return | No empty line is added | 3 s |
| 67 | Input limits | Paste `<b>😀 سلام` | The characters stand as text; the field takes at most 160 characters | 3 s |
| 68 | Empty | Look | No example can be emptied: the plan keeps one step, the picture one version, the ended call its button | 2 s |
| 69 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 70 | Error | Click the cross ("End the voice session") | The session ends as before: the example asks the server for nothing | 3 s |
| 71 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 72 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 73 | Offline | Click the round button ("Start voice mode") | The call runs offline too | 3 s |
| 74 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 75 | Refresh | Reload | Every example is at its start: the call running, captions on, no typed lines | 15 s |

### Pass

Each example answers every control, asks for no permission and sends nothing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window.

## Flow PUBLIC-EXAMPLES-03: Work the examples for memory and projects

Covers: `dialog:web/memory-list`, `panel:web/project-desk`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/features/memory` in a private window, 1280 by 800, cookie bar answered, light theme, gate on Normal.
- State: A drawn list that saves nothing.
- Anchors: A field "Add a new fact", a button "Add", five facts, the words "5 saved memories", "Search memory" and "Forget everything".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Add a new fact" | "I prefer concise answers.", "My reports use British spelling.", "Our team plans in two-week sprints.", "I work in Pacific time." and "I use metric units." with "5 saved memories" | 20 s |
| 2 | Type `QA likes short answers` in "Add a new fact" | The words are in the field | 3 s |
| 3 | Click "Add" | The fact is at the top, the field is empty and "6 saved memories" | 3 s |
| 4 | Click the fact "QA likes short answers" | It becomes a field holding its words with "Save" | 3 s |
| 5 | Type ` please` | The words are added at the cursor | 2 s |
| 6 | Press Escape | The fact is back unchanged | 2 s |
| 7 | Click the fact "QA likes short answers" | The field again | 3 s |
| 8 | Type ` please` | The words are added | 2 s |
| 9 | Click "Save" | The fact shows the new words | 3 s |
| 10 | Click the bin beside that fact | The fact goes at once, without asking, and "5 saved memories" | 3 s |
| 11 | Type `metric` in "Search memory" | Only "I use metric units." is listed; the count still says 5 | 3 s |
| 12 | Type `zzz` | "No saved fact has that text." | 3 s |
| 13 | Clear "Search memory" | All five are back | 3 s |
| 14 | Click "Forget everything" | "Delete all 5 saved facts?" with "Delete" and "Cancel" | 2 s |
| 15 | Click "Cancel" | The five facts stay | 2 s |
| 16 | Click "Forget everything" | The same question | 2 s |
| 17 | Click "Delete" | "The list is empty.", "0 saved memories" and a button "Put the example back" | 3 s |
| 18 | Click "Put the example back" | The five facts again | 3 s |
| 19 | Open `http://localhost:3000/features/projects` | "Projects keep chats, files and instructions together" and "Open Projects in Chat" | 20 s |
| 20 | Scroll to "Start blank or choose a preset." | "Project presets" with "Blank", "Research", "Writing", "Engineering", "Meeting notes"; "Research" is picked and "Project name" reads "Research" | 5 s |
| 21 | Click "Blank" | All three fields are empty with the grey words "Name this project", "What is this project for?", "How the assistant should respond in this project" | 3 s |
| 22 | Click "Writing" | Name "Writing", description "Drafts, edits, and a consistent voice.", instructions filled | 3 s |
| 23 | Click "Engineering" | Name "Engineering", description "A codebase, its conventions, and its constraints." | 3 s |
| 24 | Click "Meeting notes" | Name "Meeting notes", description "Summaries, decisions, and follow-ups." | 3 s |
| 25 | Click "Research" | Description "Ongoing research with sources and notes." | 3 s |
| 26 | Click "Copy instructions" | "Copied" for under two seconds, then "Copy instructions" | 3 s |
| 27 | Scroll to "Ask the example project" | Three questions, the first picked, and layers "Header", "Instructions", "Files", "Threads", "Boundary" | 5 s |
| 28 | Click "What market size did we agree on?" | "market-report.pdf", "deck-v7.pdf", "Market size notes" are marked as taken; "speakers.csv", "Deck outline", "Speaker notes" are not | 3 s |
| 29 | Click "Draft the closing slide." | "deck-v7.pdf" and "Deck outline" are marked, the others not | 3 s |
| 30 | Click "Who speaks first?" | "deck-v7.pdf", "speakers.csv" and "Speaker notes" are marked, the others not | 3 s |
| 31 | Click the moon button ("Switch to dark mode") | The page and both examples turn dark and stay readable | 3 s |
| 32 | Set up PHONE-WIDTH | One column at 390 wide; choices wrap and no field runs off the side | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 34 | Loading | Open `http://localhost:3000/features/memory` | Heading first; the list answers once the page has finished | 60 s |
| 35 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 36 | Repeated press | Type `once` in "Add a new fact" | The word is in the field | 3 s |
| 37 | Repeated press | Rapid-click "Add" | "once" is added one time | 3 s |
| 38 | Session ends while idle | Look | No account is used | 2 s |
| 39 | Session ends mid-action | Look | Facts added here never leave the page, so a session that ends changes nothing | 2 s |
| 40 | Input limits | Click "Add" | With an empty field nothing is added | 3 s |
| 41 | Input limits | Type `   ` in "Add a new fact" | The field holds spaces | 2 s |
| 42 | Input limits | Press Return | Nothing is added | 2 s |
| 43 | Input limits | Clear the field | The field is empty | 2 s |
| 44 | Input limits | Paste `<b>😀 سلام` | The characters stand as text | 3 s |
| 45 | Input limits | Press Return | The fact shows the tag as text; a fact takes at most 20,000 characters | 3 s |
| 46 | Input limits | Click the fact "once" | It becomes a field | 3 s |
| 47 | Input limits | Clear that field | The field is empty | 2 s |
| 48 | Input limits | Click "Save" | The fact is deleted, as the page says an empty save does | 3 s |
| 49 | Empty | Click "Forget everything" | The question with the number of facts | 2 s |
| 50 | Empty | Click "Delete" | "The list is empty."; the search field and "Forget everything" are gone | 3 s |
| 51 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 52 | Error | Click "Put the example back" | The five facts return: the example needs no server | 3 s |
| 53 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 54 | Error | Open `http://localhost:3000/features/projects` | The example is there | 20 s |
| 55 | Error | Press Command Option J | Chrome's tools open with the Console, where a cursor waits | 5 s |
| 56 | Error | Type `navigator.clipboard.writeText = () => Promise.reject()` in the Console | The words are there. They make this page behave like a browser that refuses to copy; Chrome's own site settings cannot refuse it | 3 s |
| 57 | Error | Press Return | The line is taken, without red words | 2 s |
| 58 | Error | Click "Copy instructions" | The button says "Selected, copy it now" for about eight seconds, and the text of the project is marked, so that Command C copies it | 3 s |
| 59 | Error | Reload | The page copies again as usual | 15 s |
| 60 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 61 | Offline | Click the bin beside the first fact | It goes, offline too | 3 s |
| 62 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 63 | Refresh | Reload | The five starting facts are back and yours are gone | 15 s |

### Pass

The list adds, edits, deletes, searches and empties as written, and each preset and question changes what it says.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window.

## Flow PUBLIC-EXAMPLES-04: Work the examples for permissions, agents and use cases

Covers: `panel:web/tool-desk`, `panel:web/agent-file`, `panel:web/use-case-rail`, `panel:web/frame-features-error`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/features/tools` in a private window, 1280 by 800, cookie bar answered, light theme, gate on Normal.
- State: Drawn examples that run no tool.
- Anchors: "Account setting for tools" with three round choices and a list of built-in tools.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Decide what AI tools may do on their own"; "Run actions without asking" is picked, its line ends "This is the default.", and two counts "run on their own" and "ask first" | 20 s |
| 2 | Click "Ask before every action" | "Approve every action before it runs." and the counts change; write both numbers | 3 s |
| 3 | Click "Run read-only actions without asking" | "Reads and searches run on their own. Changes ask first." and the counts change | 3 s |
| 4 | Click "Run actions without asking" | The first counts are back | 3 s |
| 5 | Scroll to the card "Write a file?" | The path and the text to write, then "Deny", "Allow" and three dots ("More answers") | 5 s |
| 6 | Click "Allow" | "Allowed this once" and only "Ask again" | 2 s |
| 7 | Click "Ask again" | "Deny", "Allow" and the three dots are back | 2 s |
| 8 | Click the three dots, then "Allow in this chat" | "Allowed in this chat" | 2 s |
| 9 | Click "Ask again" | The answers are back | 2 s |
| 10 | Click "Deny" | "Denied" | 2 s |
| 11 | Scroll to the card "Send message?" | "Private data from this chat could be sent outside AGI. Check where it goes before you allow it." with "Deny", "Allow" and three dots that do not offer "Allow in this chat" | 5 s |
| 12 | Click "Allow" on that card | "Allowed this once" and "Ask again" | 2 s |
| 13 | Click "Ask again" on that card | The answers are back | 2 s |
| 14 | Click "Deny" on that card | "Denied" | 2 s |
| 15 | Scroll to "Send one through" | Five calls and the rules "Deny", "Always allow", "Ask", "Account default", "Unknown tools", "Escalation", "Local mode" | 5 s |
| 16 | Click "A web search" | "Runs" is written at the rule "Account default" | 3 s |
| 17 | Click "A connector tool nobody has classified" | "Asks you" at "Unknown tools" | 3 s |
| 18 | Click "A connector tool you set to Deny" | "Refused" at "Deny" | 3 s |
| 19 | Click "A connector tool saved as Always allow" | "Runs" at "Always allow" | 3 s |
| 20 | Click "The same tool, with an untrusted page in the chat" | "Asks you" at "Escalation" | 3 s |
| 21 | Open `http://localhost:3000/features/agents` | "Coding agents you define in a file" and a file ".agiworkforce/agents/reviewer.md" with "Name", "Tools it may use", "Permission mode" | 20 s |
| 22 | Look | "read_file" and "run_command" are ticked, "edit_file" and "write_file" are not, "plan" is picked | 3 s |
| 23 | Clear "Name" | The file path and the name line still say "reviewer" | 3 s |
| 24 | Type `QA Review!` | The path ends "qa-review.md" and the file says "name: qa-review"; the line below says "agi --agent qa-review" | 3 s |
| 25 | Click "edit_file" | It moves to the tools line and leaves the disallowed line | 3 s |
| 26 | Click "write_file" | It moves to the tools line too; the disallowed line is empty brackets | 3 s |
| 27 | Click "read_file" | It moves to the disallowed line | 3 s |
| 28 | Click "default" | The file says "permissionMode: default" | 2 s |
| 29 | Click "accept-edits" | "permissionMode: accept-edits" | 2 s |
| 30 | Click "plan" | "permissionMode: plan" | 2 s |
| 31 | Click "Copy file" | "Copied" for under two seconds | 3 s |
| 32 | Open `http://localhost:3000/use-cases` | "How teams use one AI workspace" | 20 s |
| 33 | Scroll to "Each page opens on the surface its team works in." | Four names "Startups", "Consulting", "IT service providers", "Sales teams", the first picked, and arrows with "Previous" greyed | 5 s |
| 34 | Click the right arrow ("Next") | The second window is in front and "Consulting" is picked | 3 s |
| 35 | Click "Sales teams" | The fourth window; "Next" is greyed | 3 s |
| 36 | Click the left arrow ("Previous") | The third window, "IT service providers" | 3 s |
| 37 | Click "Startups" | The first window; "Previous" is greyed | 3 s |
| 38 | Click the title under the first window | The startups page opens | 10 s |
| 39 | Click the command line "agi exec "what does this repository do?"" | "Copied", then "Copy" | 3 s |
| 40 | Open `http://localhost:3000/use-cases/it-providers` | A command line "agi exec --json-events "classify this ticket"" with "Copy" | 20 s |
| 41 | Open `http://localhost:3000/use-cases/sales-teams` | A box "Your account question" with words in it and an arrow button | 20 s |
| 42 | Open `http://localhost:3000/use-cases/consulting` | A box "Your first request" reading "Turn my interview notes into an executive summary with its sources." | 20 s |
| 43 | Click the arrow-up button ("Send in a chat") | The chat for visitors opens with those words in the message box and nothing sent | 15 s |
| 44 | Click the moon button ("Switch to dark mode") | The page turns dark and stays readable | 3 s |
| 45 | Set up PHONE-WIDTH | At 390 wide nothing is cut off at the side | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 46 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 47 | Loading | Open `http://localhost:3000/features/tools` | Heading first; the choices answer once the page has finished | 60 s |
| 48 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 49 | Repeated press | Rapid-click "Deny" on the "Write a file?" card | "Denied" once, and "Ask again" is not pressed by the same burst unless the pointer lands on it. Write what stands | 3 s |
| 50 | Session ends while idle | Look | No account is used | 2 s |
| 51 | Session ends mid-action | Look | An answer on a drawn card is kept only in the page | 2 s |
| 52 | Input limits | Open `http://localhost:3000/features/agents` | The starting file | 20 s |
| 53 | Input limits | Clear "Name" | The field is empty | 3 s |
| 54 | Input limits | Paste `<b>😀 سلام` | The path reads "b.md": only small letters, digits and dashes go into the name | 3 s |
| 55 | Input limits | Look | "Name" takes at most 32 characters | 2 s |
| 56 | Empty | Click "run_command" | With every box off the tools line is empty brackets and the file is still shown | 3 s |
| 57 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 58 | Error | Reload | The page loads as usual and the file is back at its start | 15 s |
| 59 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 60 | Error | Open `http://localhost:3000/features/agents` | The example is there | 20 s |
| 61 | Error | Press Command Option J | Chrome's tools open with the Console, where a cursor waits | 5 s |
| 62 | Error | Type `navigator.clipboard.writeText = () => Promise.reject()` in the Console | The words are there. They make this page behave like a browser that refuses to copy; Chrome's own site settings cannot refuse it | 3 s |
| 63 | Error | Press Return | The line is taken, without red words | 2 s |
| 64 | Error | Click "Copy file" | The button says "Selected, copy it now" for about eight seconds, and the whole file is marked, so that Command C copies it | 3 s |
| 65 | Error | Reload | The page copies again as usual | 15 s |
| 66 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 67 | Offline | Click "default" | The file changes offline too | 2 s |
| 68 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 69 | Refresh | Reload | "reviewer", "plan" and the two first ticks are back | 15 s |

### Pass

Every setting, call, tool box, mode and use case name gives the result on its row, and no page runs or sends anything by itself.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window.
