# Developer pages, documentation and API reference

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The pages for developers, the documentation with its search and contents, and their working examples. The signed-in developer console is in `public/developer-console.md`.

## Covers

- `web:/docs`, `panel:web/docs-site-page`, `panel:web/docs-article-body`, `panel:web/docs-sidebar`, `dialog:web/docs-navigation`
- `panel:web/docs-toc`, `panel:web/docs-site-search`, `panel:web/copy-page-button`, `panel:web/article-feedback`, `panel:web/code-panel`
- `panel:web/docs-contents`, `web:/api-docs`, `web:/cli`, `web:/developers`, `web:/vscode-extension`
- `panel:web/endpoint-index`, `panel:web/cli-install-command`, `panel:web/parts`, `panel:web/run-strip`, `panel:web/start-command`
- `panel:web/approval-session`, `panel:web/help-desk`, `panel:web/diff-review`, `panel:web/context-chips`, `panel:web/slash-stage`
- `panel:web/key-desk`, `panel:web/local-machine`, `panel:web/boundary`

## Flow PUBLIC-DOCS-01: Read the documentation

Covers: `web:/docs`, `panel:web/docs-site-page`, `panel:web/docs-article-body`, `panel:web/docs-sidebar`, `dialog:web/docs-navigation`, `panel:web/docs-toc`, `panel:web/docs-site-search`, `panel:web/copy-page-button`, `panel:web/article-feedback`, `panel:web/code-panel`, `panel:web/docs-contents`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/docs` in a private window, 1280 by 800, cookie bar answered with "Necessary only", gate on Normal.
- State: Nobody is signed in.
- Anchors: Heading "Documentation"; a list of pages at the left with "Search documentation"; the links "Account or billing problem? Go to the help center", "Search the help center for it", "llms.txt" and "llms-full.txt".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Search documentation" | A window titled "Search documentation" (read aloud "Search the documentation") with the field "Search guides and the API reference" | 5 s |
| 2 | Type `api` | Matching pages are listed | 5 s |
| 3 | Press Return | The first match opens and the window closes | 8 s |
| 4 | Press Escape | The window closes if it is still open | 2 s |
| 5 | Press Command K | The window "Search documentation" opens, not the site's own search; on Windows the keys are Control K | 3 s |
| 6 | Press Command K | The window stays open with the cursor in its field; the keys do not close it here | 2 s |
| 7 | Press Escape | The window closes | 2 s |
| 8 | Click the first guide in the left list | The page opens with "On this page" at the right and "Previous" or "Next" at the end | 10 s |
| 9 | Click "Hide" beside "On this page" | The list folds and the button says "Show" | 3 s |
| 10 | Click "Show" | The list is back | 3 s |
| 11 | Click a line in "On this page" | The page scrolls to that heading | 3 s |
| 12 | Click "Copy page as Markdown" or "Copy page" | "Copying…" may flash, then "Copied" or "Page copied"; "Copy failed" is a FAIL | 8 s |
| 13 | Click "View as Markdown" | The page's plain text opens | 8 s |
| 14 | Go back | The guide | 8 s |
| 15 | Click the copy button of the first code block ("Copy") | "Copied", then "Copy" again | 3 s |
| 16 | Open `http://localhost:3000/help` | The Help center | 10 s |
| 17 | Click the first article of the first collection | The article with "Copy page", a contents list and "Was this article helpful?" | 10 s |
| 18 | Click "Yes" | "Thanks for the feedback." and a box "Additional feedback (optional)"; "Yes" and "No" are greyed | 8 s |
| 19 | Type `QA comment` in "Additional feedback (optional)" | "Submit" becomes usable | 2 s |
| 20 | Click "Submit" | "Thanks, your feedback was sent." and the box goes | 8 s |
| 21 | Resize the window to 390 by 844 | The page list folds into a button "Browse documentation" | 3 s |
| 22 | Click "Browse documentation" | The list of pages opens over the page | 3 s |
| 23 | Press Escape | It closes | 2 s |
| 24 | Resize the window to 1280 by 800 | The list is at the left again | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 26 | Loading | Open `http://localhost:3000/docs` | Heading and list arrive; no error for slowness | 60 s |
| 27 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Repeated press | Open `http://localhost:3000/help` | The Help center | 10 s |
| 29 | Repeated press | Click the second article of the first collection | The article | 10 s |
| 30 | Repeated press | Rapid-click "No" | One vote; the gate counts one request | 8 s |
| 31 | Session ends while idle | Look | The documentation needs no account | 2 s |
| 32 | Session ends mid-action | Type `Half a comment` in "Additional feedback (optional)" | The words are in the box; a reload loses them | 2 s |
| 33 | Input limits | Clear the box | "Submit" is greyed | 2 s |
| 34 | Input limits | Type `   ` | Spaces alone keep "Submit" greyed | 2 s |
| 35 | Input limits | Paste `<b>😀 سلام` | The characters stand as typed | 2 s |
| 36 | Empty | Click "Search" in the header of the docs home | The window "Search documentation" opens, the same one Command K opens here; the site's own search stays shut | 5 s |
| 37 | Empty | Type `zzqxv` | Words that nothing matches, never an empty box without words | 5 s |
| 38 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 39 | Error | Open `http://localhost:3000/help` | The page loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 40 | Error | Set up GATE-FAIL-ONCE | The gate is set to fail once | 2 s |
| 41 | Error | Click the first article of the first collection | The article opens as usual, with "Was this article helpful?" | 15 s |
| 42 | Error | Click "Yes" | "Could not send your feedback. Try again." and both buttons stay usable | 8 s |
| 43 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 44 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 45 | Offline | Click "Yes" on an article not yet voted | "Could not send your feedback. Try again." | 8 s |
| 46 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 47 | Refresh | Reload | The article shows again with "Yes" and "No" usable | 10 s |

### Pass

Search, contents, copy and Markdown work, and a vote is sent once with its thanks.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-DEV-01: Open the developer pages and find an endpoint

Covers: `web:/api-docs`, `web:/cli`, `web:/developers`, `web:/vscode-extension`, `panel:web/endpoint-index`, `panel:web/cli-install-command`, `panel:web/parts`, `panel:web/run-strip`, `panel:web/start-command`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/api-docs` in a private window, cookie bar answered.
- State: The local stack has no published CLI release.
- Anchors: Heading "One OpenAI-compatible API for many models".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | A base address line with "Copy", links "OpenAPI bundle", "Authentication and scopes", "developer console" and "Discuss Enterprise access" | 10 s |
| 2 | Click the base address line | "Copied", then "Copy" again | 3 s |
| 3 | Scroll to "Find an endpoint" | A field "A path, a word or a credential" over a list of endpoints | 3 s |
| 4 | Type `chat` | Only endpoints with that word stay | 3 s |
| 5 | Type `zzz` | "Nothing in the bundle matches. Try a shorter part of the path." | 3 s |
| 6 | Clear the field | All endpoints are back | 3 s |
| 7 | Open `http://localhost:3000/cli` | "An AI coding agent", "Check availability", "Explore Code" | 20 s |
| 8 | Look | "No signed release is published yet, so there is no install command to run. It appears here as soon as the first one is."; if the check itself failed, "We could not check the CLI release channel." with "Check again". Write which | 8 s |
| 9 | Open `http://localhost:3000/vscode-extension` | "An AI coding agent inside VS Code", "Explore Code", "Read the guide", "See the CLI" | 20 s |
| 10 | Open `http://localhost:3000/developers` | The developers page or the console's sign-in. Write which | 15 s |
| 11 | Open `http://localhost:3000/agi-code` | The agent page with a strip of numbered steps of one run | 15 s |
| 12 | Click another step of the strip | The strip moves to that step and shows its own picture and sentence | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 14 | Loading | Open `http://localhost:3000/cli` | A turning ring ("Checking for a signed CLI release") where the command goes, before an answer | 60 s |
| 15 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 16 | Repeated press | Open `http://localhost:3000/api-docs` | The page | 15 s |
| 17 | Repeated press | Rapid-click the base address line | "Copied" once, then "Copy" | 4 s |
| 18 | Session ends while idle | Look | These pages need no account | 2 s |
| 19 | Session ends mid-action | Look | They hold no typed work | 2 s |
| 20 | Input limits | Type `<b>😀` in "A path, a word or a credential" | The text stands as typed; "Nothing in the bundle matches. Try a shorter part of the path." | 3 s |
| 21 | Empty | Clear the field | The full list | 2 s |
| 22 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 23 | Error | Type `models` in "A path, a word or a credential" | The filter still works: the list is in the page | 3 s |
| 24 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 25 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 26 | Offline | Clear the field | The list is back | 2 s |
| 27 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 28 | Refresh | Reload | The field is empty | 10 s |

### Pass

Each page shows its heading and links, the endpoint filter narrows and restores, and nothing claims a release that is not there.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-DEV-02: Work the terminal examples on the CLI and AGI Code pages

Covers: `panel:web/approval-session`, `panel:web/help-desk`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/cli` in a private window, 1280 by 800, cookie bar answered with "Necessary only", light theme, gate on Normal.
- State: Drawn examples only; they run no command.
- Anchors: A dark drawn terminal with "Tool Approval", "Allow edit_file to modify:" and six answers in square brackets.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "[ y Yes ]", "[ n No ]", "[ s Allow Session ]", "[ a Always allow ]", "[ d Deny All ]", "[ t Allow All ]", the line "Run it this once. Tab adds a note for the agent.", "1 awaiting input" and "Ask again" not usable | 20 s |
| 2 | Hover "[ n No ]" | The line under the answers reads "Skip this call; the agent carries on. Tab adds a note saying what to do instead." | 2 s |
| 3 | Hover "[ s Allow Session ]" | "Allow it without asking again until this session ends." | 2 s |
| 4 | Hover "[ a Always allow ]" | "Save a permanent rule: it runs without asking, now and in later sessions." | 2 s |
| 5 | Hover "[ d Deny All ]" | "Refuse this and everything else the agent asks this turn." | 2 s |
| 6 | Hover "[ t Allow All ]" | "Allow this and the rest of this turn's requests, except high-risk ones." | 2 s |
| 7 | Click "[ y Yes ]" | "Updated src/greet.ts with 2 additions and 1 removal", "An empty name now gets a plain Hello.", "0 awaiting input" and "Ask again" usable | 3 s |
| 8 | Click "Ask again" | The question is back with "[ y Yes ]" marked | 3 s |
| 9 | Press Right | The mark moves to "[ n No ]" | 2 s |
| 10 | Press Return | "I left src/greet.ts as it was." | 3 s |
| 11 | Click "Ask again" | The question is back | 3 s |
| 12 | Press Escape | The same as No: "I left src/greet.ts as it was." | 3 s |
| 13 | Click "Ask again" | The question is back | 3 s |
| 14 | Press s | The change is made: "An empty name now gets a plain Hello." | 3 s |
| 15 | Click "Ask again" | The question is back | 3 s |
| 16 | Press a | The change is made | 3 s |
| 17 | Click "Ask again" | The question is back | 3 s |
| 18 | Press d | The file is left as it was | 3 s |
| 19 | Click "Ask again" | The question is back | 3 s |
| 20 | Press t | The change is made | 3 s |
| 21 | Scroll to "Read the help before you install." | A list of commands at the left, the first "exec" picked, and a help window with "Type a command to read its help" holding "agi exec -h", "Run" and "Usage:" | 5 s |
| 22 | Click "review" in the command list | The field reads "agi review -h" and the help begins "Non-interactive code review" | 3 s |
| 23 | Press Down | The next command, "apply", is picked and its help shows | 3 s |
| 24 | Clear "Type a command to read its help" | The field is empty | 2 s |
| 25 | Type `agi login` | The words are in the field | 3 s |
| 26 | Click "Run" | The list picks "login" and the help "Sign in to your AGI account, or store a provider API key" shows | 3 s |
| 27 | Click each other command in the list once | Each shows its own "Usage:" line and ends "Every command also takes -C, --repo <PATH>, --plain, --screen-reader, -h, --help" | 60 s |
| 28 | Open `http://localhost:3000/agi-code` | A strip "Reads", "Edits", "Tests in a sandbox", "Shows the diff", "Picks up in VS Code", the first picked with "It opens the files the task needs before it proposes anything." | 20 s |
| 29 | Click "Edits" | The strip moves to "Each edit prints what changed, line by line, as it lands." | 3 s |
| 30 | Click "Tests in a sandbox" | "Commands run inside an OS sandbox, with network access denied by default." | 3 s |
| 31 | Click "Shows the diff" | "You read the whole change before you commit it." | 3 s |
| 32 | Click "Picks up in VS Code" | The last frame, in an editor | 3 s |
| 33 | Scroll to "Where should the model run?" | A command line "agi --provider ollama" with "Copy" above three questions, the first answer of each picked | 5 s |
| 34 | Click "With my own key" | The line reads "agi --provider anthropic" | 2 s |
| 35 | Click "In the cloud" | The line reads "agi" | 2 s |
| 36 | Click "Plan only" | "agi --permission-mode plan" | 2 s |
| 37 | Click "Edit and run what is safe" | "agi --permission-mode auto" | 2 s |
| 38 | Click "Ask me first" | The line reads just "agi" | 2 s |
| 39 | Click "Its own git worktree" | "agi --worktree" | 2 s |
| 40 | Click "This folder" | The line reads just "agi" | 2 s |
| 41 | Click "On this computer" | "agi --provider ollama" | 2 s |
| 42 | Click the command line | "Copied", then "Copy" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 43 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 44 | Loading | Reload | Words first; the examples answer once the page has finished | 60 s |
| 45 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 46 | Repeated press | Rapid-click "With my own key" | One choice picked and one "--provider anthropic" in the line | 3 s |
| 47 | Session ends while idle | Look | The examples need no account | 2 s |
| 48 | Session ends mid-action | Look | Answers and typed commands stay in the page only | 2 s |
| 49 | Input limits | Open `http://localhost:3000/cli` | The page with the terminal examples | 20 s |
| 50 | Input limits | Clear "Type a command to read its help" | The field is empty | 3 s |
| 51 | Input limits | Click "Run" | "This page only prints help, and only for the commands in the list." | 3 s |
| 52 | Input limits | Type `agi dance` | The red line goes while you type | 3 s |
| 53 | Input limits | Click "Run" | The same sentence, and no help is shown | 3 s |
| 54 | Input limits | Paste `<b>😀 سلام` | The characters stand as text in the field | 2 s |
| 55 | Empty | Click "exec" in the command list | The help returns; with a command picked the window is never empty | 3 s |
| 56 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 57 | Error | Reload | The page loads; near the install command it says "We could not check the CLI release channel." with "Check again", and the examples still work | 20 s |
| 58 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 59 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 60 | Offline | Click "In the cloud" | The command line still changes | 3 s |
| 61 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 62 | Refresh | Reload | The terminal asks its question again and "exec" is picked | 15 s |

### Pass

Every answer, command and step shows the words on its row.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-DEV-03: Work the editor examples on the VS Code page

Covers: `panel:web/diff-review`, `panel:web/context-chips`, `panel:web/slash-stage`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/vscode-extension` in a private window, 1280 by 800, cookie bar answered, light theme, gate on Normal.
- State: Drawn examples of the editor; they change no file.
- Anchors: A drawn editor, a row of commands "/explain", "/fix", "/refactor", "/tests", "/docs", "/model", and a change with "2 of 2 to review".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to the row "/explain" | "/fix" is picked and the line under the window reads "/fix Find and fix bugs or issues in the selected code." | 20 s |
| 2 | Click "/explain" | "Explain the selected code or current file." and the drawn editor changes | 3 s |
| 3 | Click "/refactor" | "Suggest refactoring improvements, each change explained." | 3 s |
| 4 | Click "/tests" | "Generate unit tests for the selected code." | 3 s |
| 5 | Click "/docs" | "Generate documentation comments for the selected code." | 3 s |
| 6 | Click "/model" | "Switch the active model." and a list of models over the editor | 3 s |
| 7 | Click "/fix" | The first scene again | 3 s |
| 8 | Scroll to "to review" | "greet.ts", "2 of 2 to review"; "Accept", "Reject" and "+2 −1, show change" above the first old line, "Accept", "Reject" and "+1 −1, show change" above the second; "Accept all 2" and "Reject all 2" beside the first; below, "greet.ts, proposed change" with the new lines, a check mark ("Accept Diff") and a cross ("Reject Diff"); "Restore Discarded Changes" greyed | 5 s |
| 9 | Click "+1 −1, show change" | The part below shows the new line of the second change | 3 s |
| 10 | Click the check mark ("Accept Diff") | The second change becomes the new line, "1 of 2 to review", "Accept all 2" and "Reject all 2" are gone, and the part below shows the first change | 3 s |
| 11 | Click the cross beside it ("Reject Diff") | The first change stays the old line, "Nothing left to review", the part below is gone, and "Restore Discarded Changes" is usable | 3 s |
| 12 | Click "Restore Discarded Changes" | The rejected change is open again, "1 of 2 to review"; the accepted one stays accepted | 3 s |
| 13 | Click "Accept" above it | The first change becomes the new lines and "Nothing left to review" | 3 s |
| 14 | Reload | "2 of 2 to review" again | 15 s |
| 15 | Click "Accept all 2" | Both changes show the new lines and "Nothing left to review" | 3 s |
| 16 | Reload | "2 of 2 to review" again | 15 s |
| 17 | Click "Reject all 2" | Both changes show the old lines and "Nothing left to review" | 3 s |
| 18 | Scroll to "Why does this return a trailing comma?" | Chips "greet.ts", "Lines 1 to 3", "1 problem" and "Attach again" greyed | 5 s |
| 19 | Click the cross on "greet.ts" ("Remove greet.ts") | That chip goes and "Attach again" is usable | 2 s |
| 20 | Click the cross on "Lines 1 to 3" | That chip goes | 2 s |
| 21 | Click the cross on "1 problem" | "Only your words" stands where the chips were | 2 s |
| 22 | Click "Attach again" | The three chips are back | 2 s |
| 23 | Click the moon button ("Switch to dark mode") | The page turns dark; the drawn editor stays readable | 3 s |
| 24 | Set up PHONE-WIDTH | At 390 wide the commands scroll or wrap and the page does not scroll sideways | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 26 | Loading | Reload | Words first; the examples answer once the page has finished | 60 s |
| 27 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Repeated press | Rapid-click "Reload" in the browser's toolbar | One page, both changes open | 30 s |
| 29 | Session ends while idle | Look | The examples need no account | 2 s |
| 30 | Session ends mid-action | Look | Nothing pressed here is stored | 2 s |
| 31 | Input limits | Look | These examples have no text field | 2 s |
| 32 | Empty | Click the cross on "greet.ts" | The chip goes | 2 s |
| 33 | Empty | Click the cross on "Lines 1 to 3" | The chip goes | 2 s |
| 34 | Empty | Click the cross on "1 problem" | "Only your words", not an empty row | 2 s |
| 35 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 36 | Error | Reload | The page loads as usual: the examples ask the server for nothing | 20 s |
| 37 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 38 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 39 | Offline | Click "/tests" | The scene changes offline too | 3 s |
| 40 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 41 | Refresh | Reload | "/fix" is picked, both changes are open and the three chips are there | 15 s |

### Pass

Each command, change button and chip does what its row says.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window.

## Flow PUBLIC-DEV-04: Work the key and local model examples

Covers: `panel:web/key-desk`, `panel:web/local-machine`, `panel:web/boundary`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/byok` in a private window, 1280 by 800, cookie bar answered, light theme, gate on Normal.
- State: Drawn examples only; no key is asked for and none must be typed.
- Anchors: "Whose key do you have?" with a set of providers, a drawn terminal and two command lines.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Anthropic" is picked; the terminal shows "agi login anthropic" and "ANTHROPIC_API_KEY", with "Your request goes" straight to Anthropic, "Anthropic bills" you, directly, and "We add" no charge | 20 s |
| 2 | Click the second provider, OpenAI | "agi login openai", "OPENAI_API_KEY", "straight to" and "bills" name OpenAI | 3 s |
| 3 | Click each other provider in turn | The variable reads, in this order: GOOGLE_API_KEY, XAI_API_KEY, DEEPSEEK_API_KEY, MINIMAX_API_KEY, PERPLEXITY_API_KEY, QWEN_API_KEY, MOONSHOT_API_KEY, ZHIPU_API_KEY, OLLAMA_API_KEY, OPENROUTER_API_KEY, NVIDIA_API_KEY, and the login line and both names follow | 60 s |
| 4 | Click the line that starts "agi login" | "Copied", then "Copy" | 3 s |
| 5 | Click the line that starts "export" | "Copied", then "Copy" | 3 s |
| 6 | Open `http://localhost:3000/local` | "Your computer" with a "Network" switch at "On", a drawn terminal and "Sent to a provider: nothing. Turn the network off and the session carries on." | 20 s |
| 7 | Click the "Network" switch | "Off", the terminal gets one more question and answer, and "The network is off and the session carried on." | 3 s |
| 8 | Click the "Network" switch | "On" and the added lines go | 3 s |
| 9 | Scroll to "Your model’s name" | "Runtime" with "Ollama" picked and "LM Studio", a field with "As the runtime lists it", and command lines "ollama pull <model>", "agi models scan", "agi --provider ollama --model <model>" | 5 s |
| 10 | Click the field "Your model’s name" | The cursor is in the field | 2 s |
| 11 | Type `qa model:1b` | The field reads "qamodel:1b" (spaces are dropped) and the commands and the terminal use that name | 3 s |
| 12 | Click "LM Studio" | "Load a model in LM Studio and start its local server." replaces the pull command, and the start line reads "agi --provider lmstudio --model qamodel:1b" | 3 s |
| 13 | Click "Ollama" | The pull command is back with the name | 3 s |
| 14 | Click the line "agi models scan" | "Copied", then "Copy" | 3 s |
| 15 | Scroll to "Try to switch a Local session to" | "Your key" is picked; the terminal shows "/privacy-mode your-key", "Privacy mode was not changed." and "Run /continue-with-your-key" | 5 s |
| 16 | Click "Managed Cloud" | "/privacy-mode managed", "Local -> Managed Cloud requires an explicit reviewable handoff." and "Run /continue-with-cloud" | 3 s |
| 17 | Click "Your key" | The first refusal again | 3 s |
| 18 | Click the moon button ("Switch to dark mode") | The page turns dark and every line stays readable | 3 s |
| 19 | Set up PHONE-WIDTH | At 390 wide the providers wrap, long command lines stay inside their boxes and the page does not scroll sideways | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Reload | Words first; the examples answer once the page has finished | 60 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Rapid-click "Managed Cloud" | One refusal, not several stacked | 3 s |
| 24 | Session ends while idle | Look | The examples need no account | 2 s |
| 25 | Session ends mid-action | Look | A typed model name stays in the page only | 2 s |
| 26 | Input limits | Clear "Your model’s name" | The commands show "<model>" again | 3 s |
| 27 | Input limits | Paste `<b>😀سلام` | The characters stand as text in the commands | 3 s |
| 28 | Input limits | Clear "Your model’s name" | The grey words are back | 2 s |
| 29 | Input limits | Type `   ` | The field stays empty, because spaces are dropped | 2 s |
| 30 | Empty | Look | With no name typed every command shows "<model>", never a gap | 2 s |
| 31 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 32 | Error | Reload | The page loads as usual: the examples ask the server for nothing | 20 s |
| 33 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 34 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 35 | Offline | Click "Managed Cloud" | The refusal changes offline too | 3 s |
| 36 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 37 | Refresh | Reload | "Ollama" and "Your key" are picked, the field is empty and the switch is "On" | 15 s |

### Pass

Each provider, runtime, name and switch changes the lines as written and no key is ever asked for.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window.
