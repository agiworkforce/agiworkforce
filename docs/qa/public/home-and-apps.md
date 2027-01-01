# Home and the app pages

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The home page, the pages for each app and the get started and customers pages: what each shows first and every part you can press. Header, footer and cookie bar are in `public/header-footer-and-consent.md`.

## Covers

- `web:/`, `web:/web`, `web:/agi-code`, `web:/agi-work`, `web:/apps`
- `web:/chrome-extension`, `web:/desktop`, `web:/mobile`, `web:/mobile/legal`, `web:/get-started`
- `panel:web/live-window`, `panel:web/model-index`, `panel:web/surface-stage`, `panel:web/route-bench`, `panel:web/home-story`
- `panel:web/home-sections`, `panel:web/home-plans`, `panel:web/home-boxes`, `panel:web/browser-tabs`, `panel:web/web-sections`
- `panel:web/chrome-sections`, `panel:web/chrome-window`, `panel:web/shot-shelf`, `panel:web/desktop-sections`, `panel:web/mac-desk`
- `panel:web/phone-tour`, `panel:web/first-message`, `panel:web/list-sections`, `panel:web/name-wall`, `panel:web/app-board`

## Flow PUBLIC-APPS-01: Open every page and see its first screen

Covers: `web:/`, `web:/web`, `web:/agi-code`, `web:/agi-work`, `web:/apps`, `web:/chrome-extension`, `web:/desktop`, `web:/mobile`, `web:/mobile/legal`, `web:/get-started`

First run: to confirm

### Preconditions and visual anchors

- Start: A new private window (account `none`), 1280 by 800, cookie bar answered with "Necessary only", gate on Normal.
- State: Nobody is signed in.
- Anchors: Every page has the header with "Try chat" at the top right. Read the large heading and what is under it before scrolling.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/` | Heading "Stop switching AI apps" and "Your models, chats and projects in one place", "Try it free", "See plans", a working picture of the chat below | 15 s |
| 2 | Open `http://localhost:3000/web` | "Multi-model AI chat in your browser", "Try it free", "See plans", a browser window with tabs "Chat", "Artifacts", "Projects", "Deep research", "Agents", "Memory" | 15 s |
| 3 | Open `http://localhost:3000/agi-code` | "One coding agent for your terminal and your editor" and a strip of one run, step by step | 15 s |
| 4 | Open `http://localhost:3000/agi-work` | "Give a chat a goal and let it do the steps", "Try chat", "See which plans include it"; lower the links "tool permissions page", "the coding agent", "deep research" | 15 s |
| 5 | Open `http://localhost:3000/apps` | "Apps are packs you install into AGI", "Sign in to install apps", "Create an account", "How plugins work", text that may link "the plugins page", a catalogue below | 15 s |
| 6 | Open `http://localhost:3000/chrome-extension` | "AGI for Chrome", "Where your data goes" and an example Chrome window with a side panel | 15 s |
| 7 | Open `http://localhost:3000/desktop` | "Your AI workspace in a Mac app", "Check installer availability", "Use Chat", "Discuss Enterprise access", an example Mac desktop | 15 s |
| 8 | Open `http://localhost:3000/mobile` | "An AI app that can run on the phone itself", a phone picture, and the words that it is not on the App Store or Google Play yet | 15 s |
| 9 | Open `http://localhost:3000/mobile/legal` | "Privacy policy and terms of service.", buttons "Privacy policy" and "Terms of service"; links "/privacy", "/terms", "/dpa", "/security", "/mobile", "terms", "section 05 of the terms", "section 17 of the terms", "agiworkforce.com/legal/eu-representative" and "contact@agiworkforce.com" | 15 s |
| 10 | Open `http://localhost:3000/get-started` | "Get started in three steps", "Try chat", "Check availability", a box "Write your first message", a "CLI reference" link further down | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 12 | Loading | Open `http://localhost:3000/` | Heading and text come first; pictures fill without pushing the heading | 60 s |
| 13 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 14 | Repeated press | Reload | One page, scrolled to the top, nothing doubled | 15 s |
| 15 | Session ends while idle | Look | These pages need no account, so no session can end here: they opened in a private window | 2 s |
| 16 | Session ends mid-action | Look | Nothing on these first screens keeps typed work | 2 s |
| 17 | Input limits | Look | No field on the first screens except "Write your first message"; its limits are in PUBLIC-APPS-04 | 2 s |
| 18 | Empty | Look | No page shows an empty box or a heading with nothing under it | 3 s |
| 19 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 20 | Error | Open `http://localhost:3000/web` | The page loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 21 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 23 | Offline | Open `http://localhost:3000/mobile` | The browser's own page saying there is no internet | 10 s |
| 24 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 25 | Refresh | Reload | The page loads fully | 15 s |

### Pass

Each address shows its own heading and first screen as written, signed out.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-APPS-02: Try the working parts of the home page

Covers: `web:/`, `panel:web/live-window`, `panel:web/model-index`, `panel:web/surface-stage`, `panel:web/route-bench`, `panel:web/home-story`, `panel:web/home-sections`, `panel:web/home-plans`, `panel:web/home-boxes`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/` in a private window, 1280 by 800, cookie bar answered.
- State: Mac "Reduce motion" is off.
- Anchors: Near the top a picture of the app with a model name button under its message box and an arrow button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Wait 8 s | The model name in the picture changes by itself a few times and then stops | 10 s |
| 2 | Click the model name button in the picture | A list "Model" opens or closes: "Let the app choose" with "Auto", then groups of models | 3 s |
| 3 | Click a model that is not "Auto" | Its name and maker show with "Context", "Per 1M tokens" and "Included in" | 3 s |
| 4 | Click the arrow button ("Show the example answer") | A question about the EU AI Act and an example answer show, with "Sent on Auto. In the web app, each answer names the model that wrote it, except in Research." | 3 s |
| 5 | Click "Ask again" | The empty chat and the model list return | 3 s |
| 6 | Scroll to "What you can do with it" | A window stays while the text moves: chat, research, projects, artifacts, multi-step tasks, memory, each with an "About …" link | 8 s |
| 7 | Scroll to "Pick a model yourself or let Auto pick one for each request" | A running line of model names with facts under it: maker, "Context window", "Per 1M tokens in, out", "Reads …" | 5 s |
| 8 | Click another model name in the line | The facts change to that model | 2 s |
| 9 | Scroll to the row of app names "Browser", "Terminal", "VS Code", "Chrome", "Desktop", "Phone" | "Browser" is chosen and its window and facts show | 5 s |
| 10 | Click "Terminal" | A terminal window, "A coding agent for your terminal.", "macOS · Linux · Windows", "Available now", link "AGI CLI" | 3 s |
| 11 | Press Right arrow | "VS Code" is chosen | 2 s |
| 12 | Press End | "Phone" is chosen, marked "Coming soon" | 2 s |
| 13 | Press Home | "Browser" is chosen again | 2 s |
| 14 | Scroll to the three choices "Cloud", "Your own key", "Local" | "Cloud" is chosen with its terminal picture, "Get started" | 5 s |
| 15 | Click "Your own key" | The line says "You pay the provider directly. Keys stay on your own machine." with "Use your own key" | 3 s |
| 16 | Click "Local" | "On your own computer, offline, with no account." with "Run a local model" | 3 s |
| 17 | Scroll to "You decide what it may do without asking" | Four boxes "AGI Code.", "Integrations.", "MCP server directory.", "API." | 5 s |
| 18 | Look | The boxes draw example screens: a terminal line starting ">" (&gt;) "Add a fallback for an empty name", "Tool Approval", "Allow write_file to modify:", "example.ts", "(+2 / -1 lines)", "- return `Hello, $name`;", "+ const trimmed = name.trim();", "+ return trimmed ? `Hello, $trimmed` : ’Hello’;", "[ y Yes ]", "[ n No ] [ s Allow Session ] [ a Always allow ]", "Default", "main", "Shift+Tab: mode", "Search servers"; they are pictures and do nothing | 3 s |
| 19 | Scroll to "Plans" | Plan cards with a price "/ month" each, then "Compare every plan", "See what teams get", "Work out API costs" | 5 s |
| 20 | Scroll to "Latest releases" | Three dated releases and "All release notes" | 5 s |
| 21 | Click "All release notes" | The release notes page | 8 s |
| 22 | Go back | The home page | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 24 | Loading | Reload | Text comes first; the picture's controls work once drawn | 60 s |
| 25 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Repeated press | Rapid-click the arrow button ("Show the example answer") | The example answer shows once | 3 s |
| 27 | Session ends while idle | Look | The picture needs no account and sends nothing | 2 s |
| 28 | Session ends mid-action | Look | Nothing typed can be lost: the picture's message box takes no words | 2 s |
| 29 | Input limits | Look | No field on the page takes text | 2 s |
| 30 | Empty | Look | The model list and the app row are never empty | 2 s |
| 31 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 32 | Error | Reload | The home page loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 33 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 34 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 35 | Offline | Click "Desktop" | The app row still switches | 3 s |
| 36 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 37 | Refresh | Reload | Every picture is back at its start: "Browser", "Cloud" and no answer | 15 s |

### Pass

Each picture answers its own controls, never claims a named model wrote the example, and nothing is sent.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-APPS-03: Try the parts of the web and Chrome pages

Covers: `panel:web/browser-tabs`, `panel:web/web-sections`, `panel:web/chrome-sections`, `panel:web/chrome-window`, `panel:web/shot-shelf`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/web` in a private window, 1280 by 800, cookie bar answered, light theme, gate on Normal.
- State: Drawn windows that send nothing.
- Anchors: A drawn browser window with the tabs "Chat", "Artifacts", "Projects", "Deep research", "Agents", "Memory", a plus, and an address line "agiworkforce.com/chat".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Try it free" and "See plans" above the window; the "Chat" tab is chosen | 15 s |
| 2 | Click the tab "Artifacts" | The picture shows an artifact open beside a chat | 3 s |
| 3 | Click the tab "Projects" | The address reads "agiworkforce.com/chat/projects" and the picture shows a project | 3 s |
| 4 | Click the tab "Deep research" | A research picture; the address reads "agiworkforce.com/chat" | 3 s |
| 5 | Click the tab "Agents" | An agent picture | 3 s |
| 6 | Click the tab "Memory" | A memory picture | 3 s |
| 7 | Press Right | "Chat" is chosen: the arrows go round | 2 s |
| 8 | Press Left | "Memory" is chosen | 2 s |
| 9 | Click the plus after the tabs | The sign-in page or the chat opens. Write which | 10 s |
| 10 | Go back | The web page | 10 s |
| 11 | Scroll to "Everything a chat opens into." | Then "From a request to a page you can share", "Ask, approve the plan, read the report", "Open it in a tab, or take it with you.", "See pricing" and the link "One AI subscription or separate apps in 2027?" | 8 s |
| 12 | Open `http://localhost:3000/chrome-extension` | A drawn Chrome with a travel page, "Stays in Lisbon", and four photographs; the side panel opens by itself when the window is in view | 15 s |
| 13 | Click "Summarize" in the drawn panel | Lines "Casa do Rio,", "Jardim House,", "Alfama Terrace,", "Loft Belém," | 3 s |
| 14 | Click the pencil in the drawn panel ("Start a new chat") | "What do you need from this page?" with "Summarize", "Find the facts", "Explain" and "Translate" | 3 s |
| 15 | Click the cross in the drawn panel ("Close the panel") | The panel closes | 2 s |
| 16 | Click the toolbar button ("AGI Extension, side panel") | The panel opens again | 2 s |
| 17 | Click the toolbar button ("AGI Extension, side panel") | The panel closes | 2 s |
| 18 | Click the toolbar button ("AGI Extension, side panel") | It opens with the four actions still there | 2 s |
| 19 | Scroll to the screens of the extension | Names "Summaries", "Questions", "Computer use", "Tasks", "Site controls" above one row of large screens, "Summaries" marked | 5 s |
| 20 | Click "Questions" | The row slides to the second screen and the name is marked | 3 s |
| 21 | Click "Computer use" | The third screen, with a form and "Start task" in the picture | 3 s |
| 22 | Click "Tasks" | The fourth screen | 3 s |
| 23 | Click "Site controls" | The fifth screen | 3 s |
| 24 | Click "Summaries" | The first screen | 3 s |
| 25 | Look | Below: "Get started in Chrome", "Why Chrome says it can read every website", "The browser asks. Cloud answers.", "Where your data goes" with "/agent-permissions" | 8 s |
| 26 | Click the moon button ("Switch to dark mode") | Page and drawn windows stay readable | 3 s |
| 27 | Set up PHONE-WIDTH | The drawn windows shrink to 390 wide; the tabs and names scroll sideways inside their rows, the page does not | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 29 | Loading | Open `http://localhost:3000/web` | Headings first, pictures later, and the text does not jump | 60 s |
| 30 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Repeated press | Rapid-click the tab "Artifacts" | One picture, the Artifacts one | 3 s |
| 32 | Session ends while idle | Look | No account is used | 2 s |
| 33 | Session ends mid-action | Look | Nothing pressed is stored | 2 s |
| 34 | Input limits | Look | These two pages have no text field | 2 s |
| 35 | Empty | Look | No drawn window is blank under any tab | 2 s |
| 36 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 37 | Error | Click the tab "Projects" | The picture changes without the server | 5 s |
| 38 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 39 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 40 | Offline | Click the tab "Memory" | The picture changes offline, or its image is missing if it had not loaded. Write which | 5 s |
| 41 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 42 | Refresh | Reload | The "Chat" tab is chosen again | 15 s |

### Pass

Every tab, question and screen name shows its own picture or words.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window.

## Flow PUBLIC-APPS-04: Write a first message, build a command and name your company

Covers: `web:/get-started`, `panel:web/first-message`, `panel:web/list-sections`, `panel:web/name-wall`, `panel:web/app-board`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/get-started` in a private window, 1280 by 800, cookie bar answered.
- State: Never press "Tell us" twice: it opens the Mac's mail app. Send nothing.
- Anchors: The box "Write your first message" with "Send in AGI Chat" and three example lines under it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Compare two phone plans for a family of four" | The words are in the box and the cursor is there | 2 s |
| 2 | Press Shift Return | A new line in the box; nothing is sent | 2 s |
| 3 | Press Return | The sign-in page or the chat, with an address that holds "starterPrompt". Write which; in the chat your words are in the message box, not sent | 10 s |
| 4 | Go back | The get started page | 10 s |
| 5 | Open `http://localhost:3000/agi-code` | The agent page | 15 s |
| 6 | Scroll to "Where should the model run?" | A command line "agi --provider ollama" with "Copy", and three questions with choices | 5 s |
| 7 | Click "With my own key" | The command says "agi --provider anthropic" | 2 s |
| 8 | Click "Plan only" | "--permission-mode plan" is added | 2 s |
| 9 | Click "Its own git worktree" | "--worktree" is added | 2 s |
| 10 | Click the command line | "Copied" with a tick, then "Copy" again after about two seconds | 3 s |
| 11 | Look | Under it "How Local mode works", "How provider keys work", "Get started"; further down "See the CLI", "See the VS Code extension" and boxes with "agi review --base main", "An empty name returns a greeting that ends in a comma.", "No test covers an empty or blank name.", "The result is built twice in one request.", "agi sandbox pnpm test", "on this computer", "to your provider" | 8 s |
| 12 | Open `http://localhost:3000/customers` | "Only written permission puts a name on this page." and a wall of empty places | 15 s |
| 13 | Type `QA Company` in the field "Your company" | The words stand in the field | 2 s |
| 14 | Press Return | The name shows in one place on the wall | 3 s |
| 15 | Look | A button "Tell us" beside the field and a note that only you see the name; do not press it unless mail is set aside | 2 s |
| 16 | Open `http://localhost:3000/download#apps` | A list of apps with "Available now" or "Coming soon", one open with its picture | 15 s |
| 17 | Click another app's row | It opens, the other closes and the picture changes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 19 | Loading | Open `http://localhost:3000/get-started` | The box arrives with its examples; typing works once shown | 60 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Repeated press | Type `QA short` | The words are in the box | 2 s |
| 22 | Repeated press | Rapid-click "Send in AGI Chat" | One new page, not several; one Back returns | 10 s |
| 23 | Session ends while idle | Open `http://localhost:3000/get-started` | The page works signed out | 10 s |
| 24 | Session ends mid-action | Type `Kept words` | The words are in the box; they travel in the address only when sent | 2 s |
| 25 | Input limits | Clear the box | Empty box with the grey words | 2 s |
| 26 | Input limits | Press Return | Nothing is sent; the browser asks to fill the field | 2 s |
| 27 | Input limits | Paste `<b>7 😀 سلام` | The characters stand as typed | 2 s |
| 28 | Input limits | Run `head -c 3000 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready | 3 s |
| 29 | Input limits | Switch to the browser | The box is still there | 2 s |
| 30 | Input limits | Press Command V | The box holds no more than 2,000 characters | 3 s |
| 31 | Input limits | Open `http://localhost:3000/customers` | The wall is shown | 10 s |
| 32 | Input limits | Type `QA Company with a very long name that goes past forty` in "Your company" | The field stops at 40 characters | 3 s |
| 33 | Empty | Clear the field "Your company" | No name on the wall | 2 s |
| 34 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 35 | Error | Open `http://localhost:3000/get-started` | The page loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 36 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 37 | Offline | Reload | The page is back | 15 s |
| 38 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 39 | Offline | Press Return in the message box | With words in it the browser's offline page shows | 10 s |
| 40 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 41 | Refresh | Reload | Typed words may be gone or kept by the browser. Write which; nothing was sent | 15 s |

### Pass

The first message travels to sign-in or the chat unsent, the command follows the three choices, and the company name stays in the page.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-APPS-05: Try the parts of the desktop and mobile pages

Covers: `panel:web/desktop-sections`, `panel:web/mac-desk`, `panel:web/phone-tour`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/desktop` in a private window, 1280 by 800, cookie bar answered, light theme, gate on Normal.
- State: Drawn Mac and phone; nothing is installed and nothing is sent unless a row says so.
- Anchors: A drawn Mac desktop with a menu bar, and under it "Open Quick Ask".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the icon in the drawn menu bar ("AGI Desktop menu") | "Open AGI Desktop", "New Chat", "Quick Ask", "Screenshot to Chat", "Window to Chat", "Dictation", "Check for Updates…", "Quit AGI Desktop", several with keys | 15 s |
| 2 | Click "New Chat" | The menu closes and the drawn window shows a new chat with a greeting | 3 s |
| 3 | Click the icon in the drawn menu bar ("AGI Desktop menu") | The menu opens again | 2 s |
| 4 | Click "Open AGI Desktop" | The drawn window shows the chat thread again | 3 s |
| 5 | Click "Open Quick Ask" | A small box "Ask a question" with the grey words "Ask AGI", a send arrow, the cursor in it; the button reads "Close Quick Ask" | 3 s |
| 6 | Press Escape | The box closes | 2 s |
| 7 | Press Option Shift Space | The box opens again, unless macOS keeps these keys. Write which | 3 s |
| 8 | Press Option Shift Space | The box closes | 3 s |
| 9 | Click "Open Quick Ask" | The box opens with the cursor in it | 2 s |
| 10 | Press Return | With no words the browser asks for the field to be filled in | 3 s |
| 11 | Type `QA from the desk` | The words are in the box | 3 s |
| 12 | Press Return | The chat for visitors opens with "QA from the desk" in its message box and nothing sent | 15 s |
| 13 | Go back | The desktop page | 10 s |
| 14 | Scroll to "What the window adds." | Then "Your account and your machine stay separate." and "Specifications" | 8 s |
| 15 | Open `http://localhost:3000/mobile` | A drawn phone, "The planned app runs on the phone." and three rows, the first open | 15 s |
| 16 | Click the dot read aloud "Cloud" under the phone | The phone shows its Cloud side | 3 s |
| 17 | Click the dot read aloud "Local" | The Local side again | 3 s |
| 18 | Click "Your data stays on the phone" | That row opens, the first closes, and the phone asks "Send files to AGI Cloud?" with "Cancel" and "Upload & Send" under the picture | 3 s |
| 19 | Click "Cancel" | The phone is back on Local and the first row is open | 3 s |
| 20 | Click "Your data stays on the phone" | The question again | 3 s |
| 21 | Click "Upload & Send" | The phone shows Cloud; nothing is uploaded | 3 s |
| 22 | Click "A complete workspace on the phone" | That row opens and the phone shows its side list | 3 s |
| 23 | Click "Chat that runs on the phone" | The first row and the Local screen | 3 s |
| 24 | Click "Open the menu on the phone" | The side list opens and the button reads "Close the menu on the phone" | 3 s |
| 25 | Click "Close the menu on the phone" | The list closes | 2 s |
| 26 | Look | Below: "Two modes with a hard line between them.", "The planned feature set on your phone." | 5 s |
| 27 | Click the moon button ("Switch to dark mode") | Page and drawings stay readable | 3 s |
| 28 | Set up PHONE-WIDTH | The drawn phone and rows fit 390 wide with no sideways scrolling | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 30 | Loading | Open `http://localhost:3000/desktop` | Headings first, pictures later, and the text does not jump | 60 s |
| 31 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 32 | Repeated press | Rapid-click "Open Quick Ask" | One box, open or closed, with the button's words matching | 3 s |
| 33 | Session ends while idle | Look | No account is used | 2 s |
| 34 | Session ends mid-action | Look | Words typed in the drawn box stay in the page only | 2 s |
| 35 | Input limits | Click "Open Quick Ask" | The box opens with the cursor in it | 2 s |
| 36 | Input limits | Paste `<b>😀 سلام` | The characters stand as text; the box takes at most 2,000 characters | 3 s |
| 37 | Empty | Clear the box | "Ask AGI" in grey again | 2 s |
| 38 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 39 | Error | Click "Open Quick Ask" | The box opens without the server | 5 s |
| 40 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 42 | Offline | Click "Close Quick Ask" | The box closes, offline too | 5 s |
| 43 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 44 | Refresh | Reload | The box is closed and the first drawn window shows | 15 s |

### Pass

Every drawn control does what its row says and only Return in Quick Ask leaves the page.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window.
