# Developer console

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Projects, the request playground, prompts and their test cases, request logs, webhooks and rate limits for a signed-in developer. API keys themselves are in `settings/account-and-deletion.md`.

## Covers

- `panel:web/developer-console-page`, `dialog:web/projects-panel`, `panel:web/request-playground`, `panel:web/request-logs-panel`, `panel:web/prompts-panel`
- `panel:web/prompt-evaluations`, `dialog:web/webhooks-panel`

## Flow PUBLIC-CONSOLE-01: Make a project and try a request

Covers: `panel:web/developer-console-page`, `dialog:web/projects-panel`, `panel:web/request-playground`, `panel:web/request-logs-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/developers`, signed in as `premium` (Set up SIGN-IN premium), 1280 by 800, gate on Normal.
- State: No project called "QA project". The test model is running.
- Anchors: Cards "Projects", "Try a request", "Prompts and evaluations", "Request logs", "Webhooks", "Rate limits"; links "API docs", "Migration guides", "Webhooks", "Deprecations", "Models", "Usage", "OpenAPI bundle" with "Every endpoint and the credential it takes".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/developers` | "Keys, limits and a place to try requests against the OpenAI-compatible gateway." | 20 s |
| 2 | Click "New project" | A dialog "New project" with "Name" (grey "Production") and "Monthly limit in credits" (grey "No limit") with the help "Once the project has used this many bought or given credits in a calendar month, its keys are refused until the month ends. Usage your plan covers does not count. Leave it empty for no limit.", "Cancel", "Create project" | 3 s |
| 3 | Type `QA project` in "Name" | The name is in the field | 2 s |
| 4 | Click "Create project" | The dialog closes and "QA project" is listed with its key count and usage | 10 s |
| 5 | Click "Edit" on "QA project" | A dialog "Edit QA project" with "Save" | 3 s |
| 6 | Type `5` in "Monthly limit in credits" | The number is there | 2 s |
| 7 | Click "Save" | The row shows the limit | 10 s |
| 8 | Click "Refresh projects" | The list loads again and is the same | 10 s |
| 9 | Scroll to "Try a request" | "Model" reads "auto", fields "System message" (grey "Optional instructions for the model"), "User message", "max_tokens" and "temperature" (grey "Model default"), "Tools" | 3 s |
| 10 | Type `QA short` in "User message" | The words are in the field | 2 s |
| 11 | Click "Send request" | "Sending", then an answer "Short answer from the test model." and its details | 30 s |
| 12 | Click "Show code" | Example code appears, the button says "Hide code" | 3 s |
| 13 | Click "Copy" in the code | "Copied"; "Copy failed" is a FAIL | 3 s |
| 14 | Click "Hide code" | The code goes | 2 s |
| 15 | Scroll to "Request logs" | "No API requests yet. Requests made with your API keys show up here." or rows of earlier key requests. A request from "Try a request" may not be listed. Write which | 5 s |
| 16 | Click a request row if there is one | Its "Timeline" with steps and facts, a time in "ms" and, for long lists, "Show older" | 3 s |
| 17 | Click "Archive" on "QA project" | A question that says an archived project cannot be restored, with "Archive project" | 3 s |
| 18 | Click "Archive project" | "QA project" leaves the list or shows as archived | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 20 | Loading | Reload | "Loading key count" and "Loading usage" or placeholder shapes, never a wrong zero | 60 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 22 | Repeated press | Click "New project" | The dialog opens | 3 s |
| 23 | Repeated press | Type `QA twice` in "Name" | The field is filled | 2 s |
| 24 | Repeated press | Rapid-click "Create project" | One "QA twice" in the list and one request on the gate's page | 15 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | The page still looks signed in | 5 s |
| 26 | Session ends while idle | Click "New project" | The dialog or the sign-in page. Write which | 5 s |
| 27 | Session ends while idle | Set up SIGN-IN premium | The developer console again | 30 s |
| 28 | Session ends mid-action | Type `Half typed` in "User message" | The words are in the field | 2 s |
| 29 | Session ends mid-action | Set up SESSION-REVOKED | The words are still on screen | 5 s |
| 30 | Session ends mid-action | Click "Send request" | A sentence that the request could not be sent, or the sign-in page; never an answer | 20 s |
| 31 | Session ends mid-action | Set up SIGN-IN premium | The console again; write whether "Half typed" is still there | 30 s |
| 32 | Input limits | Click "New project" | The dialog | 3 s |
| 33 | Input limits | Click "Create project" | With an empty name nothing is made | 3 s |
| 34 | Input limits | Type `<b>😀 سلام` in "Name" | The characters stand as typed | 2 s |
| 35 | Input limits | Type `-3` in "Monthly limit in credits" | "Enter a whole number of credits, or leave it empty for no limit." | 3 s |
| 36 | Input limits | Click "Cancel" | Nothing is added | 3 s |
| 37 | Input limits | Type `[1` in "Tools" | After "Send request": "Tools are not valid JSON." | 3 s |
| 38 | Input limits | Click "Send request" | The refusal shows and nothing is sent | 5 s |
| 39 | Empty | Clear "Tools" | Empty, the grey words back | 2 s |
| 40 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 41 | Error | Reload | "Projects could not be loaded." or "Key counts could not be loaded." or "Usage could not be loaded." with "Retry", "Retry key counts" or "Retry usage" | 20 s |
| 42 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 43 | Error | Click "Retry" | The list comes back; "Try again" in the logs card works the same way | 15 s |
| 44 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 45 | Offline | Click "Send request" | "The request could not be sent. Try again." or a like sentence; the words stay | 10 s |
| 46 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 47 | Refresh | Reload | Projects are kept, the playground fields are empty. If the workspace is not ready: "Reload this page to confirm the current workspace before managing projects." with "Retry loading workspace" | 30 s |

### Pass

A project is made, limited and archived, one request is answered by the test model, and failures say what failed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, archive "QA twice" and any other QA project.
2. Run `pnpm dev:accounts reset premium`.

## Flow PUBLIC-CONSOLE-02: Keep a prompt with test cases, and a webhook

Covers: `panel:web/prompts-panel`, `panel:web/prompt-evaluations`, `dialog:web/webhooks-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/developers`, signed in as `premium`, gate on Normal.
- State: No prompt "QA prompt" and no webhook. Do not send a test event to a real address.
- Anchors: Cards "Prompts and evaluations" and "Webhooks" with "No prompts yet. Name one above to start." and "No endpoints yet. Add one to receive events without polling."

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `QA prompt` in "New prompt" | The name is in the field (grey "Support reply classifier" before) | 2 s |
| 2 | Press Return | "QA prompt" is chosen in "Prompt" as "QA prompt · v1 · 0 cases", with "System prompt", "User message template" reading "{{input}}", "Model" "auto", "max_tokens" and "temperature" ("Model default"), "What changed (optional)", "Version 1" under "Versions" and "Save as version 2" greyed | 10 s |
| 3 | Clear "User message template" | The field is empty, "Save as version 2" stays greyed and the line reads "Write {{variable}} where a test case should fill in a value." | 3 s |
| 4 | Type `QA echo {{word}}` in "User message template" | "Variables: word. Each test case fills them in." | 3 s |
| 5 | Click "Save as version 2" | A ring, then "Version 2" is listed under "Versions" with "Compare with latest" on version 1 | 10 s |
| 6 | Type `b` at the end of "User message template" | The words change | 2 s |
| 7 | Click "Save as version 3" | "Version 3" is listed | 10 s |
| 8 | Click "Compare with latest" on version 1 | Changes from version 1 to 3 under "System prompt", "Template" and "Model and parameters"; an unchanged part says "No change", new lines start with "+" and old ones with "-" | 5 s |
| 9 | Click "Load" on version 1 ("Load version 1 into the editor") | The template reads "{{input}}" again, "What changed (optional)" reads "Rolled back to version 1" and "Save as version 4" is usable | 5 s |
| 10 | Scroll to "Test cases" | "Test cases · 0 of 500", "Import CSV", "Run all cases" greyed, and a form with "word", "Expected output (optional)", a "Check" list with "Output contains the expected text", "Output matches the expected text exactly", "No automatic check, grade by hand", and "Add case" | 5 s |
| 11 | Type `red` in the field for "word" | The field is filled | 2 s |
| 12 | Click "Add case" | The case is listed and the count reads "Test cases · 1 of 500" | 8 s |
| 13 | Click "Run all cases" | "Running 1 of 1", then results headed "Version 3 · 1 of 1 cases" with "0 passed", the case marked "Not checked" because no expected text was given, and under "Earlier runs" a line naming the version with "0 passed · 0 failed" | 40 s |
| 14 | Click the list "Grade" on the result | Grades to choose; the choice shows as "· grade " and it | 5 s |
| 15 | Click "Import CSV" | A file window; cancel it | 5 s |
| 16 | Click the delete control of the case ("Delete case " and its number) | A question "Delete this test case?" saying it cannot be recovered, with "Delete case" | 5 s |
| 17 | Click "Delete case" in the question | The case goes and the count reads "Test cases · 0 of 500" | 8 s |
| 18 | Click "Delete prompt" | "Delete QA prompt?" saying versions, cases and runs cannot be recovered | 5 s |
| 19 | Click "Delete prompt" in the question | The prompt is gone | 10 s |
| 20 | Scroll to "Webhooks" | "Events are sent to your HTTPS endpoint as they happen" | 3 s |
| 21 | Click "Add endpoint" | Dialog "Add an endpoint" with "Endpoint URL" (grey "https://example.com/webhooks/agi"), "Description" (grey "Optional"), event boxes none ticked, "Cancel", and "Add endpoint" greyed | 5 s |
| 22 | Type `https://example.com/webhooks/qa` in "Endpoint URL" | The field is filled | 2 s |
| 23 | Click the first event box | It is ticked and "Add endpoint" is usable | 3 s |
| 24 | Click "Add endpoint" in the dialog | "Copy the signing secret now", that it is shown once, with "Copy secret" and "I have stored it" | 10 s |
| 25 | Click "Copy secret" | "Copied", or "Copy failed" when the browser refused | 3 s |
| 26 | Click "I have stored it" | The endpoint is listed as "On" | 5 s |
| 27 | Click "Turn off" | It reads "Off, events are not sent" | 8 s |
| 28 | Click "Turn on" | "On" again | 8 s |
| 29 | Click "Deliveries" | "Nothing has been sent to this endpoint yet. Send a test event to try it." and "Hide deliveries" | 8 s |
| 30 | Look | BLOCKED: "Send test event" would call an address on the internet. With a test receiver of your own: "A test event is on its way.", rows "Delivered", "Failed", "Queued" or "Retrying after " a number "attempts", and "Resend" | 30 s |
| 31 | Click "Hide deliveries" | The list closes | 3 s |
| 32 | Click "Edit" on the endpoint | A dialog "Edit example.com" | 5 s |
| 33 | Click "Cancel" | Nothing changes | 3 s |
| 34 | Click "Remove" | "Remove example.com?" saying its secret and delivery log are deleted, "Remove endpoint" | 5 s |
| 35 | Click "Remove endpoint" | The list is empty again | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 36 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 37 | Loading | Reload | Placeholders, then the cards; never "No prompts yet" before the answer | 60 s |
| 38 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 39 | Repeated press | Type `QA twice` in "New prompt" | The field is filled | 2 s |
| 40 | Repeated press | Rapid-click "Create" | One "QA twice" in the list | 10 s |
| 41 | Session ends while idle | Set up SESSION-REVOKED | The page still shows | 5 s |
| 42 | Session ends while idle | Click "Refresh webhook state" | The sign-in page or an error sentence | 10 s |
| 43 | Session ends mid-action | Set up SIGN-IN premium | Signed in again; write whether the typed prompt text stayed | 30 s |
| 44 | Input limits | Type `<b>😀 سلام` in "New prompt" | The characters stand as typed | 2 s |
| 45 | Input limits | Click "Add endpoint" | The dialog opens empty | 5 s |
| 46 | Input limits | Type `http://example.com` in "Endpoint URL" | The address is in the field | 3 s |
| 47 | Input limits | Click the first event box | It is ticked, and "Add endpoint" in the dialog stays greyed: only https is taken | 3 s |
| 48 | Input limits | Press Escape | The dialog closes and nothing is added | 2 s |
| 49 | Input limits | Clear "New prompt" | The field is empty and "Create" is greyed | 2 s |
| 50 | Input limits | Type `   ` in "New prompt" | Spaces alone keep "Create" greyed; a name takes at most 120 characters | 3 s |
| 51 | Empty | Look | With everything deleted both cards show their "No ... yet" sentences | 5 s |
| 52 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 53 | Error | Reload | "Prompts could not be loaded." with "Try again"; "Webhook endpoints could not be loaded." with "Retry" | 20 s |
| 54 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 55 | Error | Click "Try again" | The prompts load | 15 s |
| 56 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 57 | Offline | Click "Refresh webhook state" | "Webhook endpoints could not be loaded." | 10 s |
| 58 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 59 | Refresh | Reload | Saved prompts and endpoints are there, unsaved words are not. If the workspace is not ready: "Reload this page to confirm the current workspace before managing webhooks." | 30 s |
| 60 | Refresh | Set up PHONE-WIDTH | At 390 wide the two cards stack, fields fit and nothing scrolls sideways; set the window back to 1280 | 5 s |

### Pass

Versions compare and load, the test run counts passes, and the endpoint is added, turned off and on, and removed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, delete "QA twice" and any endpoint.
2. Run `pnpm dev:accounts reset premium`.
