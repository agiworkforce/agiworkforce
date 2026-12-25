# Models, providers, compare, your own key and local models

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The pages about models and where they run, and the API cost calculator. Choosing a model in a chat is in `chat/models-and-effort.md`.

## Covers

- `web:/ai-models`, `web:/providers`, `web:/byok`, `web:/local`, `web:/compare`
- `web:/model-licenses`, `panel:web/provider-roster`, `panel:web/code-deck`, `panel:web/compare-matrix`, `panel:web/fit-balance`
- `web:/ai-models/cost-calculator`, `panel:web/cost-calculator`, `panel:web/model-table`

## Flow PUBLIC-MODELS-01: Open the model and route pages

Covers: `web:/ai-models`, `web:/providers`, `web:/byok`, `web:/local`, `web:/compare`, `web:/model-licenses`, `panel:web/provider-roster`, `panel:web/code-deck`, `panel:web/compare-matrix`, `panel:web/fit-balance`

First run: to confirm

### Preconditions and visual anchors

- Start: A new private window, 1280 by 800, cookie bar answered with "Necessary only", gate on Normal.
- State: Nobody is signed in.
- Anchors: One large heading under the header on each page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/ai-models` | "The AI models you can use", "Try it free", "Compare plans", tables grouped by plan with links "the plan table", "model licenses page", "LLM API cost calculator", "how to use your own key", "how local models work" | 20 s |
| 2 | Open `http://localhost:3000/providers` | "AI providers you can bring a key for", with "How your own key works", "How Local mode works", "How a Local session moves" | 20 s |
| 3 | Look | A list of providers marked "Your key", "Gateway" or "Local runtime", each with "Billing", "Default model" or "Lists its own models", and "Key"; code tabs "Rust" and "TypeScript", "CLI", links "Read the provider-key guide", "Check surface availability" | 5 s |
| 4 | Click the tab "TypeScript" | The code changes to the TypeScript example | 3 s |
| 5 | Click a command line under a provider | "Copied", then "Copy" again | 3 s |
| 6 | Click a provider's link for its models ("Every model under " and its name) | The models page or a list of its models. Write which | 8 s |
| 7 | Open `http://localhost:3000/byok` | "Use your own AI API key", "provider-key guide", "FAQ", "provider catalog" | 20 s |
| 8 | Open `http://localhost:3000/local` | "Run AI on your own computer", "See Desktop", "How your own key works" | 20 s |
| 9 | Open `http://localhost:3000/compare` | "Compare AI apps on models, price and control", "See our plans", "See the models", "tell us", "Read when one AI subscription replaces separate apps" | 20 s |
| 10 | Scroll to "The full comparison" | A table with a row of round choices starting "Every app" | 5 s |
| 11 | Click the second choice in that row | The table shows that app against AGI only | 3 s |
| 12 | Click "Every app" | All apps are back | 3 s |
| 13 | Scroll to the two lists of tick boxes | "Tick what is true for you." | 5 s |
| 14 | Click the first box of the first list | "You ticked 1 of " and a number for one and "0 of " for the other | 3 s |
| 15 | Click it again | "Tick what is true for you." | 3 s |
| 16 | Open `http://localhost:3000/model-licenses` | "Model licences.", links "/subprocessors", "/copyright", "/changelog", "Copyright", "Subprocessors", "Terms" | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Open `http://localhost:3000/ai-models` | Heading first, then the tables; never an empty table | 60 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Repeated press | Open `http://localhost:3000/compare` | The page | 20 s |
| 21 | Repeated press | Rapid-click the first tick box | The count matches whether the box ends ticked | 3 s |
| 22 | Session ends while idle | Look | These pages need no account | 2 s |
| 23 | Session ends mid-action | Look | Ticks are not saved; nothing can be lost on the server | 2 s |
| 24 | Input limits | Look | There is no text field on these pages | 2 s |
| 25 | Empty | Look | No table group is empty | 3 s |
| 26 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 27 | Error | Open `http://localhost:3000/providers` | The page loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 28 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 30 | Offline | Open `http://localhost:3000/local` | The browser's own page saying there is no internet | 10 s |
| 31 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 32 | Refresh | Reload | The page is back with no box ticked | 15 s |

### Pass

Every page shows its heading and links, and the comparison and ticks follow the presses.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-MODELS-02: Work out a monthly API cost and measure models

Covers: `web:/ai-models/cost-calculator`, `panel:web/cost-calculator`, `panel:web/model-table`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/ai-models/cost-calculator` in a private window, cookie bar answered.
- State: Nothing else.
- Anchors: Heading "LLM API cost calculator"; buttons "Daily chat", "Coding agent", "Document summaries"; four fields; a table "Model" and "Cost per month".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Daily chat" is pressed; "Input tokens per request" 3,000, "Output tokens per request" 600, "Requests per month" 600, "Input served from cache, percent" 0; the page links "AI models page", "use your own key in the command line", "monthly plan" | 10 s |
| 2 | Click "Coding agent" | The fields read 60,000, 1,500, 3,000 and 80, and the rows reorder by price | 3 s |
| 3 | Click "Document summaries" | 20,000, 800, 1,000 and 0 | 3 s |
| 4 | Click "Requests per month" | Its number is selected | 2 s |
| 5 | Type `0` | Every model costs $0.00 and no example button is pressed | 3 s |
| 6 | Press Command A | The number is selected | 1 s |
| 7 | Type `1000000000` | Costs grow and the page stays in shape | 3 s |
| 8 | Press Tab | The field is rewritten as "100,000,000", the most it counts, and the costs stay as they were | 2 s |
| 9 | Click "Input tokens per request" | Its number is selected | 2 s |
| 10 | Type `100000000` | Rows say "Prompt is too long for this model" or "No model here takes a prompt that long." | 3 s |
| 11 | Press Tab | The field is rewritten as "2,000,000", the most it counts | 2 s |
| 12 | Click "Daily chat" | The first numbers are back | 3 s |
| 13 | Open `http://localhost:3000/ai-models` | The models page | 20 s |
| 14 | Scroll to the first model table | Columns "Model", "Context window", "Reads", "Input per 1M tokens", "Output per 1M tokens" and "Choose a model to measure the others against its price." | 5 s |
| 15 | Click the first model's name | Other prices also show as a multiple of that model, and "Clear" appears | 3 s |
| 16 | Click "Clear" | The multiples go | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Open `http://localhost:3000/ai-models/cost-calculator` | The fields and table arrive together; typing works once shown | 60 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Repeated press | Rapid-click "Coding agent" | The same numbers once; no flicker after | 3 s |
| 21 | Session ends while idle | Look | The calculator needs no account | 2 s |
| 22 | Session ends mid-action | Click "Requests per month" | The number is selected; it is kept only in the page | 2 s |
| 23 | Input limits | Type `abc` | The field shows the letters and the costs count it as zero | 3 s |
| 24 | Input limits | Press Tab | Leaving the field writes "0" into it | 2 s |
| 25 | Input limits | Click "Requests per month" | The number is selected | 2 s |
| 26 | Input limits | Type `-5` | Counted as zero; no minus cost | 3 s |
| 27 | Input limits | Press Tab | Leaving the field writes "0" into it, which is what was counted | 2 s |
| 28 | Input limits | Click "Requests per month" | The number is selected | 2 s |
| 29 | Input limits | Type `1,200` | Read as 1200 | 3 s |
| 30 | Input limits | Press Tab | Leaving the field writes "1,200" into it | 2 s |
| 31 | Input limits | Click "Input served from cache, percent" | The number is selected | 2 s |
| 32 | Input limits | Type `250` | Costs are those of 100 percent; no negative cost | 3 s |
| 33 | Input limits | Press Tab | Leaving the field writes "100" into it | 2 s |
| 34 | Empty | Click "Input tokens per request" | Its number is selected | 2 s |
| 35 | Empty | Press Delete | The empty field counts as zero; no "NaN" anywhere | 3 s |
| 36 | Empty | Press Tab | Leaving the field writes "0" into it | 2 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 38 | Error | Click "Daily chat" | The sum is made in the page and still works | 3 s |
| 39 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 40 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 41 | Offline | Click "Coding agent" | Works offline | 3 s |
| 42 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 43 | Refresh | Reload | "Daily chat" numbers are back | 15 s |

### Pass

The three examples set their numbers, any typed value gives a plain amount or a plain refusal, and measuring can be cleared.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.
