# Models: the catalogue page, comparing answers, response style and special states

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The Models page, comparing two or three answers, the response style menu, the full list inside the model picker, free models and the notices about a model. Choosing a model, effort and Fast mode in the message box is in `chat/composer-new-chat.md`.

## Covers

- `web:/models`
- `web:/models/compare`
- `dialog:web/model-catalogue-browser`
- `panel:web/model-card`
- `panel:web/compare-answers-page`
- `menu:web/style`
- `panel:web/model-catalogue`
- `panel:web/free-quota-model-section`
- `dialog:web/named-provider-notice`
- `panel:web/unavailable-model-notice`
- `dialog:web/local-byok-handoff`

## Flow CHAT-MODELS-01: Look through the Models page

Covers: `web:/models`, `dialog:web/model-catalogue-browser`, `panel:web/model-card`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/models`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no favourite models.
- Anchors: the title "Models" with a line "… models from … developers on Premium."; a box "Auto" with "Try Auto"; "Search models"; rows of small buttons; cards in columns.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Search models" | The cursor is in it | 3 s |
| 2 | Type `zzzz` | "No models match these filters." and "0 of" the total "models" | 2 s |
| 3 | Clear the field | All cards are back | 2 s |
| 4 | Click the second button after "All developers" | It is lit, only that developer's cards show and the count line drops | 2 s |
| 5 | Click "All developers" (its number in brackets) | All cards | 2 s |
| 6 | Click "Audio in" | It is lit and only cards with "Audio in" show | 2 s |
| 7 | Click "Audio in" again | All cards | 2 s |
| 8 | Click "Needs an upgrade" | Only cards that the plan lacks, with "Upgrade to use" | 3 s |
| 9 | Click "In your plan" | No card says "Upgrade to use" | 3 s |
| 10 | Click "Any access" | All cards | 3 s |
| 11 | Click the star on the first card ("Add … to favourites") | The star is coloured | 3 s |
| 12 | Click "Favourites" | Only that card | 2 s |
| 13 | Click its star ("Remove … from favourites") | "No models match these filters." | 3 s |
| 14 | Click "Recent" | The models you used lately, or "No models match these filters." | 2 s |
| 15 | Click "All" | All cards | 2 s |
| 16 | Click the scales button on a card that has "Try model" ("Compare" and its name) | A bar at the bottom: "1 of 3 selected to compare", "Compare" and "Compare answers" greyed out, "Clear" | 3 s |
| 17 | Hover "Compare answers" | "Pick two models your plan includes to compare answers." | 3 s |
| 18 | Click the scales button on a second such card | "2 of 3 selected to compare"; "Compare" and "Compare answers" are dark | 3 s |
| 19 | Click the scales button on a third | "3 of 3 selected to compare"; every other scales button is greyed out | 3 s |
| 20 | Click the tick button on one chosen card ("Remove … from the comparison") | "2 of 3 selected to compare" | 2 s |
| 21 | Click "Compare" | A dialog "Compare models", "Context, capabilities and plan access.", with a table of the two | 3 s |
| 22 | Press Escape | The dialog closes; the two stay chosen | 2 s |
| 23 | Click "Compare answers" | The page "Compare answers" with those two models chosen | 10 s |
| 24 | Go back | The Models page | 10 s |
| 25 | Click "Try model" on a card | A new chat with that model's name in the message box | 10 s |
| 26 | Go back | The Models page | 10 s |
| 27 | Click "Try Auto" | A new chat with "Auto" | 10 s |

A card may say "Coming soon", "Temporarily unavailable" or "Free during event"; "Try model" is greyed out on the first two. "Upgrade to use" on a card leads to that plan's upgrade page.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow"; the browser keeps the model list for 45 seconds, so wait a minute before the next step | 60 s |
| 29 | Loading | Open `http://localhost:3000/models` | While it loads: a ring with "Loading models…" and no count of models anywhere. Then the cards with their counts | 60 s |
| 30 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Repeated press | Reload | The cards, no star coloured | 15 s |
| 32 | Repeated press | Rapid-click the first card's star | After five presses the star is coloured; no toast | 10 s |
| 33 | Refresh | Reload | The star is still coloured; filters, search and comparison are at their start | 15 s |
| 34 | Input limits | Click "Search models" | The cursor is in it | 3 s |
| 35 | Input limits | Type `<b>😀 سلام` | The characters show as typed and "No models match these filters." | 3 s |
| 36 | Empty | Clear the field | All cards | 2 s |
| 37 | Empty | Click the coloured star | It is grey | 3 s |
| 38 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors"; the browser keeps the model list for 45 seconds, so wait a minute before the next step | 60 s |
| 39 | Error | Reload | "The model list could not be loaded." with "Try again" | 30 s |
| 40 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Error | Click "Try again" | The cards | 15 s |
| 42 | Offline | Set up BROWSER-OFFLINE | A box "Offline" | 3 s |
| 43 | Offline | Click the first card's star | A toast "Your favourite models could not be saved. Try again." and the star ends grey; the colour may change back too fast to see | 15 s |
| 44 | Offline | Set up BROWSER-ONLINE | The box is gone | 10 s |
| 45 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the cards | 10 s |
| 46 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 47 | Session ends while idle | Click the first card's star | The star turns grey again with "Your favourite models could not be saved. Try again.", or a sign-in page. Write which | 15 s |
| 48 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 49 | Session ends mid-action | Open `http://localhost:3000/models` | The cards | 15 s |
| 50 | Session ends mid-action | Click the scales button on a card | "1 of 3 selected to compare" | 3 s |
| 51 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 52 | Session ends mid-action | Click "Try model" on a card | The sign-in page, never a chat | 15 s |

### Pass

Each filter changed only which cards show, the favourite was kept or the failure said, and "Try" opened a chat with the chosen model.

### Fail

Take a screenshot with the filters in view, and write the step number, the card's name and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and remove the favourites.
2. In a new chat choose "Auto".

## Flow CHAT-MODELS-02: Compare answers side by side

Covers: `web:/models/compare`, `panel:web/compare-answers-page`

First run: confirmed 2026-12-26 (Mac, Chromium, test model)

### Preconditions and visual anchors

- Start: `http://localhost:3000/models/compare`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: Terminal 1 is visible. Pick only models of OpenAI, Anthropic or Google: the test model does not stand in for every maker.
- Anchors: a link "Models"; the title "Compare answers" with "Send one prompt to two or three models and read their answers side by side."; two model lists ("Model 1", "Model 2"); "Add a model"; a box "Prompt" with "Ask every model the same thing".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | Two different models are chosen and the send arrow is greyed out | 15 s |
| 2 | Click "Model 1" | A list of models grouped by maker; the model of "Model 2" is greyed out | 3 s |
| 3 | Choose an OpenAI model | It shows in "Model 1" | 3 s |
| 4 | Click "Model 2" | The list | 3 s |
| 5 | Choose an Anthropic model | It shows in "Model 2" | 3 s |
| 6 | Click "Add a model" | A third list; "Add a model" is gone; each list has an x ("Remove … from the comparison") | 3 s |
| 7 | Click the x of the third | Two lists again, without x | 2 s |
| 8 | Click "Prompt" | The cursor is in it | 2 s |
| 9 | Type `QA short` | The arrow is dark | 1 s |
| 10 | Press Return | The box empties; your words stand above two boxes, each with a model's name | 5 s |
| 11 | Wait | Each box holds "Short answer from the test model." and "First words in … s · Finished in … s"; Terminal 1 printed two numbered lines | 20 s |
| 12 | Click the copy button of one ("Copy the answer from …") | A toast "Answer copied"; the button shows a tick ("Copied the answer from …") for two seconds | 3 s |
| 13 | Click "Chat with" and the name under one | A new chat with that model chosen | 10 s |
| 14 | Go back | "Compare answers" with no answers | 15 s |
| 15 | Click "Models", top left | The Models page | 10 s |

Under the form: "Each answer counts as a message on your plan. Not saved to chats; memory stays off." A plan that runs fewer answers at once adds a sentence that the rest start as each one finishes. A box may say "Answered by" another model, "This model returned an empty answer." or "Stopped". With fewer than two models in the plan the page shows "Comparing needs two models your plan includes, and yours includes fewer right now." with "See plans"; no seeded plan is in that state.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow"; the browser keeps the model list for 45 seconds, so wait a minute before the next step | 60 s |
| 17 | Loading | Open `http://localhost:3000/models/compare` | A ring with "Loading models…", then the form | 60 s |
| 18 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 19 | Repeated press | Click "Prompt" | The cursor is in it | 2 s |
| 20 | Repeated press | Type `QA wait` | The arrow is dark | 2 s |
| 21 | Repeated press | Double-click the arrow | The second press lands on the square: each box says "Stopped" and "Stopped before this model answered." | 5 s |
| 22 | Input limits | Type one space | The arrow stays greyed out | 2 s |
| 23 | Input limits | Press Return | Nothing is sent | 2 s |
| 24 | Input limits | Clear the field | The grey words are back | 2 s |
| 25 | Input limits | Run `head -c 5000 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 3 s |
| 26 | Input limits | Press Command V in "Prompt" | The box grows to about ten lines and then scrolls inside | 3 s |
| 27 | Input limits | Clear the field | It is empty | 2 s |
| 28 | Empty | Reload | The form with no answers below it | 15 s |
| 29 | Error | Click "Prompt" | The cursor is in it | 2 s |
| 30 | Error | Type `QA error` | The arrow is dark | 2 s |
| 31 | Error | Press Return | A red line with a warning sign in each box; write its words. The other controls still work | 60 s |
| 32 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors"; the browser keeps the model list for 45 seconds, so wait a minute before the next step | 60 s |
| 33 | Error | Reload | "The model list could not be loaded." with "Try again" | 30 s |
| 34 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Error | Click "Try again" | The form | 15 s |
| 36 | Offline | Set up BROWSER-OFFLINE | A box "Offline" | 3 s |
| 37 | Offline | Click "Prompt" | The cursor is in it | 2 s |
| 38 | Offline | Type `QA short` | The arrow is dark | 2 s |
| 39 | Offline | Press Return | "You appear to be offline. Check your connection." in each box, under your words | 15 s |
| 40 | Offline | Set up BROWSER-ONLINE | The box "Offline" is gone | 10 s |
| 41 | Refresh | Reload | An empty form; nothing is sent again and Terminal 1 prints no new line | 15 s |
| 42 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the form | 10 s |
| 43 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 44 | Session ends while idle | Click "Prompt" | The cursor is in it, unless the page already asked you to sign in. Write which | 3 s |
| 45 | Session ends while idle | Type `QA short` | The words stand in the field | 2 s |
| 46 | Session ends while idle | Press Return | An error line in each box or a sign-in page, never an answer. Write which | 20 s |
| 47 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 48 | Session ends mid-action | Open `http://localhost:3000/models/compare` | The form | 15 s |
| 49 | Session ends mid-action | Click "Prompt" | The cursor is in it | 2 s |
| 50 | Session ends mid-action | Type `QA long` | The arrow is dark | 2 s |
| 51 | Session ends mid-action | Press Return | Lines appear in each box | 15 s |
| 52 | Session ends mid-action | Set up SESSION-END | Leaving the tab does not stop the answers; they end or a sign-in page comes. Write which | 60 s |
| 53 | Session ends mid-action | Set up SIGN-IN premium | An empty form or the sidebar's account: a comparison is not saved | 20 s |

### Pass

One press made one answer per chosen model, each box said what happened to it, and nothing was saved to chats.

### Fail

Take a screenshot of all boxes, and write the step number, the models and the numbered lines of Terminal 1.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete the chat of step 13 if one was made, and run `pnpm dev:accounts reset premium`.

## Flow CHAT-MODELS-03: Set the response style and length

Covers: `menu:web/style`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: no custom style; style "Default", length "Default".
- Anchors: the plus ("Add attachments and tools"), whose menu is read aloud "More composer options", then "More", then "Style".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the plus ("Add attachments and tools") | The menu of the message box ("More composer options") | 2 s |
| 2 | Click "More" | "Style" among the lines | 2 s |
| 3 | Click "Style" | "Response style": "Default" ("Standard response style"), "Concise", "Explanatory", "Learning", "Formal", each with a line; "Response length": "Brief", "Default", "Thorough"; "Custom styles"; "Create Custom Style" | 3 s |
| 4 | Click "Concise" | The menu closes, and a chip "Style: Concise" stands under the message box | 2 s |
| 5 | Click the plus | The menu | 2 s |
| 6 | Click "More" | "Style: Concise" in the menu | 2 s |
| 7 | Click "Style" | "Concise" is lit with a dot | 3 s |
| 8 | Click "Thorough" | It is lit and the menu stays | 2 s |
| 9 | Hover "Brief" | "Shortest answer that works" | 3 s |
| 10 | Click "Create Custom Style" | "New Custom Style" with "Name" (grey "Style name"), "Writing sample" (grey "Paste a writing sample and we'll match its tone..."), "Style instruction" (grey "Style instruction (e.g. 'Write like a pirate')"), "Save" greyed out, "Cancel" | 3 s |
| 11 | Click "Name" | The cursor is in it | 2 s |
| 12 | Type `Pirate` | "Save" stays greyed out | 2 s |
| 13 | Click "Style instruction" | The cursor is in it | 2 s |
| 14 | Type `Write like a pirate` | "Save" is dark | 2 s |
| 15 | Click "Save" | The menu closes | 3 s |
| 16 | Click the plus | The menu | 2 s |
| 17 | Click "More" | "Style: Pirate" in the menu | 2 s |
| 18 | Click "Style" | "Pirate" under "Custom styles", lit, with a pencil ("Edit Pirate") and a bin ("Delete Pirate") | 3 s |
| 19 | Click the pencil | "Edit Custom Style" with the fields filled and "Save changes" | 3 s |
| 20 | Clear the field "Name" | "Save changes" is greyed out | 2 s |
| 21 | Type `Sailor` | "Save changes" is dark | 2 s |
| 22 | Click "Save changes" | The menu closes | 3 s |
| 23 | Click the plus | The menu | 2 s |
| 24 | Click "More" | "Style: Sailor" in the menu | 2 s |
| 25 | Click "Style" | The row reads "Sailor" | 3 s |
| 26 | Click the bin ("Delete Sailor") | "Delete "Sailor"?", "This custom style, its instruction and writing sample are removed from your account on every device. It cannot be recovered.", "Delete style" | 3 s |
| 27 | Click "Delete style" | "Sailor" is gone; reopened, the menu has "Default" chosen | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 28 | Loading | Press Escape | The menu is closed | 2 s |
| 29 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 30 | Loading | Reload | The page, after a while | 60 s |
| 31 | Loading | Click the plus | The menu at once | 3 s |
| 32 | Loading | Click "More" | "Style" in the menu | 3 s |
| 33 | Loading | Click "Style" | The five styles at once | 3 s |
| 34 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 35 | Repeated press | Click "Create Custom Style" | The form | 3 s |
| 36 | Input limits | Click "Name" | The cursor is in it | 2 s |
| 37 | Input limits | Type one space | "Save" stays greyed out | 2 s |
| 38 | Input limits | Type `<b>😀 سلام` | The words stand in the field | 2 s |
| 39 | Input limits | Click "Writing sample" | The cursor is in it | 2 s |
| 40 | Input limits | Type `This is how I write short notes.` | "Style instruction" fills itself with "Match the tone, vocabulary, and sentence structure of my writing sample." and "Save" is dark | 3 s |
| 41 | Repeated press | Rapid-click "Save" | The menu closes; one new style | 5 s |
| 42 | Refresh | Reload | The page | 15 s |
| 43 | Refresh | Click the plus | The menu | 2 s |
| 44 | Refresh | Click "More" | "Style: " and the chosen name in the menu | 2 s |
| 45 | Refresh | Click "Style" | One row with the name of step 38, shown as typed inside the menu's width, and "Thorough" still lit | 3 s |
| 46 | Offline | Set up BROWSER-OFFLINE | A box "Offline" | 3 s |
| 47 | Offline | Click "Formal" | The menu closes; no message: the choice is kept on this computer | 3 s |
| 48 | Offline | Set up BROWSER-ONLINE | The box is gone | 10 s |
| 49 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 50 | Error | Click the plus | The menu | 2 s |
| 51 | Error | Click "More" | "Style: Formal" in the menu | 2 s |
| 52 | Error | Click "Style" | "Formal" is lit; the custom style is listed | 3 s |
| 53 | Error | Click its bin | The question of step 26 | 3 s |
| 54 | Empty | Click "Delete style" | "Custom styles" holds only "Create Custom Style"; no message about the server | 5 s |
| 55 | Session ends while idle | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 56 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the page | 10 s |
| 57 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 58 | Session ends while idle | Click the plus | The menu, unless the page already asked you to sign in. Write which | 3 s |
| 59 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 60 | Session ends mid-action | Click the plus | The menu | 2 s |
| 61 | Session ends mid-action | Click "More" | "Style" in the menu | 2 s |
| 62 | Session ends mid-action | Click "Style" | The styles | 3 s |
| 63 | Session ends mid-action | Click "Create Custom Style" | The form | 3 s |
| 64 | Session ends mid-action | Click "Name" | The cursor is in it | 2 s |
| 65 | Session ends mid-action | Type `Half` | The word stands in the field | 2 s |
| 66 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 67 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account; no style "Half" was made | 20 s |

### Pass

The chosen style and length stayed after closing and reload, and a custom style could be made, changed and deleted after a question.

### Fail

Take a screenshot with the menu open, and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Delete custom styles, choose "Default" style and "Default" length, and run `pnpm dev:accounts reset premium`.

## Flow CHAT-MODELS-04: The full list of models

Covers: `panel:web/model-catalogue`

First run: confirmed 2026-12-26 (Mac, Chromium, test model)

### Preconditions and visual anchors

- Start: a new chat at `http://localhost:3000/chat`, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: model "Auto", no favourites.
- Anchors: "Auto" bottom right in the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Shift K | A list "Models" with a search field, "Filters", "Auto" and a line "All models" with a count at the bottom | 3 s |
| 2 | Click "All models" | A wider list: a back arrow ("Back to the short list"), "Search models", a column "Favourites", "Recent" and makers | 5 s |
| 3 | Click a maker in the column | Its models; tags such as "New", "Higher usage", "Router", "Beta", "Coming soon", "Temporarily unavailable" or "Free" may show | 3 s |
| 4 | Click "Vision" | It is lit; only models that see pictures. The other buttons are "Reasoning", "Tools", "Search", "Code execution", "Image out", "Video out", "Audio in", "Audio out" and "Open weight" | 3 s |
| 5 | Click "Vision" again | All of that maker's models | 3 s |
| 6 | Click the star of a model ("Add … to favourites") | The star is coloured and "Favourites" counts 1 | 3 s |
| 7 | Click "Favourites" | Only that model | 3 s |
| 8 | Click its star ("Remove … from favourites") | "No models match" | 3 s |
| 9 | Click the maker again | Its models | 3 s |
| 10 | Click the question mark of a model ("About …") | A card with "Family", "Typical message", "Credits per 1M tokens", "Context ceiling", "Output ceiling", "Released" (some may be absent), "Capabilities" and "Back to the model list" | 3 s |
| 11 | Click "Back to the model list" | The list | 2 s |
| 12 | Press Escape | The short list "Models" | 3 s |
| 13 | Click the x at the top right ("Close model picker") | The list closes; "Auto" is still chosen | 3 s |

A model that cannot be used is greyed out and a press does nothing; resting on it says "Coming soon", "Temporarily unavailable" or "Not available in this app". One your plan lacks is read as its name, "- Upgrade to use, " and the plan; a press opens the upgrade offer. Tags can stand side by side, such as "Higher usage New Router" or "Free Coming soon Beta". "Free for a limited time" and "Free during event" show only during an offer.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow"; the browser keeps the model list for 45 seconds, so wait a minute before the next step | 60 s |
| 15 | Loading | Press Command Shift K | The short list | 5 s |
| 16 | Loading | Click "All models" | "Loading models…", then the models | 30 s |
| 17 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Rapid-click one star | After five presses it is coloured; no toast | 10 s |
| 19 | Refresh | Reload | No list is open and "Auto" is chosen | 15 s |
| 20 | Refresh | Press Command Shift K | The short list | 5 s |
| 21 | Refresh | Click "All models" | The full list; "Favourites" still counts 1 | 10 s |
| 22 | Input limits | Click "Search models" | The cursor is in it | 3 s |
| 23 | Input limits | Type `<b>😀 سلام` | "No models match"; the text stays text | 3 s |
| 24 | Empty | Clear the field | The maker's models again | 3 s |
| 25 | Offline | Set up BROWSER-OFFLINE | A box "Offline" | 3 s |
| 26 | Offline | Click the coloured star | "Your favourite models could not be saved. Try again." and the star stays coloured; the change back may be too fast to see | 15 s |
| 27 | Offline | Set up BROWSER-ONLINE | The box is gone | 10 s |
| 28 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the list | 10 s |
| 29 | Session ends while idle | Wait | Sessions are checked again about once a minute | 90 s |
| 30 | Session ends while idle | Click a model | The list closes with that model, unless the page asks you to sign in. Write which | 10 s |
| 31 | Session ends mid-action | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 32 | Session ends mid-action | Press Command Shift K | The short list | 5 s |
| 33 | Session ends mid-action | Click "All models" | The full list | 10 s |
| 34 | Session ends mid-action | Set up SESSION-END | The first tab is in front again | 20 s |
| 35 | Session ends mid-action | Click the coloured star | It returns with the "could not be saved" message, or a sign-in page. Write which | 15 s |
| 36 | Error | Set up SIGN-IN premium | The account button shows the account | 20 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors"; the browser keeps the model list for 45 seconds, so wait a minute before the next step | 60 s |
| 38 | Error | Press Command Shift K | The short list | 5 s |
| 39 | Error | Click "All models" | "The model list could not be loaded." with "Try again" | 20 s |
| 40 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 41 | Error | Click "Try again" | The models | 15 s |

### Pass

The full list said why each model cannot be used, favourites were kept or the failure said, and the list could be loaded again.

### Fail

Take a screenshot with the list open, and write the step number, the model and what you saw word for word.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, choose "Auto", remove favourites, and reset `premium`.

## Flow CHAT-MODELS-05: Needs more than this Mac

Covers: `panel:web/free-quota-model-section`, `dialog:web/named-provider-notice`, `panel:web/unavailable-model-notice`, `dialog:web/local-byok-handoff`

First run: to confirm

### Preconditions and visual anchors

- Start: each step is BLOCKED on the local stack for the reason in its "See".
- Anchors: the model list and the message box.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Shift K | A line "Free models" that opens. On this stack the free list cannot be checked, so "Retry loading free models" shows. BLOCKED for "Search free models", the list "Free model category" and "More free models": they need a free-offer provider key | 5 s |
| 2 | Look at a first send with a free model | A dialog "Use …" a maker "for free models?" with "Agree and continue" and "Not now", or "Use Auto instead". BLOCKED: as step 1 | 10 s |
| 3 | Open a chat that used a model since retired | A line that the model "which this chat used, has been retired." with "Use" its successor and an x ("Dismiss model notice"). BLOCKED: needs such a chat | 10 s |
| 4 | Look at a send from a chat of a device model to your key | A dialog with "Include" ticks, "Cancel", "Create Your key fork" ("Creating fork..."), or "Attach these files" ("Attaching..."). BLOCKED: needs AGI Desktop. On the web the confirm would answer that your own key is not available and nothing was sent | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Press Command Shift K | "Checking free models…" while a slow answer is awaited | 10 s |
| 6 | Repeated press | Rapid-click "Agree and continue" | One send; the buttons grey out while it saves. BLOCKED | 10 s |
| 7 | Session ends while idle | Set up SESSION-REVOKED | BLOCKED as above | 10 s |
| 8 | Session ends mid-action | Set up SESSION-END | BLOCKED as above | 20 s |
| 9 | Input limits | Look | These panels have no free text to enter | 2 s |
| 10 | Empty | Look | The line "Free models" shows here because the list cannot be checked; a checked list with no offer shows no line | 3 s |
| 11 | Error | Set up GATE-FAILING | "Retry loading free models" in the model list. A choice that cannot be saved says "Your choice could not be saved, so nothing was sent. Try again.": BLOCKED | 5 s |
| 12 | Offline | Set up GATE-OFFLINE | BLOCKED as step 1 | 5 s |
| 13 | Refresh | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |

### Pass

Each step was BLOCKED with its reason, or was seen where the missing part exists; no words left for another maker or your key without a dialog you agreed to.

### Fail

Take a screenshot and write the step number and what you saw word for word.

### Reset

1. Set up GATE-NORMAL.
