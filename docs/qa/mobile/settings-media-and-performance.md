# Phone settings: image model, performance, cloud file sizes

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Media page with the image model, the Performance page, and the card "Cloud files" on the Storage page. The rest of Storage is in `settings-privacy-and-data.md`; the Settings list is in `settings-general-and-look.md`. The network gate steps cut only the traffic to the test server.

## Covers

- `mobile:/settings/media`
- `dialog:mobile/media-index`
- `mobile:/settings/performance`
- `panel:mobile/storage-breakdown-card`

## Set up for this file

These add to the shared steps of the README.

- **PHONE-SETTINGS.** Do PHONE-LINK settings. It opens the Settings page from every screen.
- **PHONE-RESTART.** Do PHONE-KILL, then tap the AGI icon.
- **PHONE-LINK name.** iPhone simulator: Run `xcrun simctl openurl booted agiworkforce:///name`. Android emulator: Run `adb shell am start -a android.intent.action.VIEW -d agiworkforce:///name`.

## Flow MOBILE-SETMEDIA-01: Choose the image model on the Media page

Covers: `mobile:/settings/media`, `dialog:mobile/media-index`

First run: to confirm

### Preconditions and visual anchors

- Start: AGI Mobile signed in as `lane-mobile` in Cloud mode. The only way in is the search: Settings, field "Search settings".
- State: "Image generation model" on the Media page is on its default.
- Anchors: the field "Search settings"; on the Media page a row "Image generation model" with a picture icon and a line about images under it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SETTINGS | "Settings" with "Cloud" marked | 5 s |
| 2 | Tap the field "Search settings" | The keyboard comes up | 3 s |
| 3 | Type `media` | One result, "Media" with "Customize" under it | 3 s |
| 4 | Tap "Media" | The page "Media" with "Image generation model", a model's name at the right, and "Used when you create an image. The chat composer shows the same choice." | 5 s |
| 5 | Tap "Image generation model" | A sheet "Image generation model" with "Default" first, ticked, with a model's name under it, then the models with their maker under each, and "Cancel" | 3 s |
| 6 | Tap the last model of the list | The sheet closes and the row shows that model's name | 3 s |
| 7 | Tap "Image generation model" | The tick is on the last model and no longer on "Default" | 3 s |
| 8 | Tap "Cancel" | The sheet closes and the name is unchanged | 3 s |
| 9 | Tap "Image generation model" | The sheet is open | 3 s |
| 10 | Tap the dimmed area above the sheet ("Dismiss image models") | The sheet closes and nothing changed | 3 s |
| 11 | Tap "Image generation model" | The sheet is open | 3 s |
| 12 | Tap "Default" | The sheet closes and the row shows the default model again | 3 s |
| 13 | Tap the back arrow ("Go back") | "Settings" with `media` still in the search field | 3 s |
| 14 | Tap the x ("Clear settings search") | The setting rows and "Local" and "Cloud" are back | 3 s |
| 15 | Tap "Local" | "Profile" is the first row | 3 s |
| 16 | Set up PHONE-LINK settings/media | The page "Media" with "Image generation model" reading "Switch to AGI Cloud", and "Images are created in AGI Cloud." under it | 5 s |
| 17 | Tap "Image generation model" | The value changes to a model's name; the app is in Cloud mode | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 19 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 20 | Loading | Set up PHONE-LINK settings/media | The model's name at once: the plan was kept on the phone, so nothing waits for the server | 5 s |
| 21 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 22 | Repeated press | Rapid-tap "Image generation model" | One sheet "Image generation model" | 3 s |
| 23 | Repeated press | Tap "Cancel" | No sheet is left behind | 3 s |
| 24 | Session ends while idle | Set up SESSION-REVOKED | "Log in or sign up" with "Your session ended. Sign in again to continue." | 120 s |
| 25 | Session ends while idle | Set up PHONE-LINK settings/media | "Image generation model" reads "Sign in" | 5 s |
| 26 | Session ends while idle | Tap "Image generation model" | "Log in or sign up" | 5 s |
| 27 | Session ends while idle | Set up PHONE-SIGN-IN lane-mobile | A chat in Cloud mode | 90 s |
| 28 | Session ends mid-action | Not applicable: the sheet saves the moment a model is tapped and holds no typed work, so a session that ends can lose nothing from it. | - | - |
| 29 | Input limits | Not applicable: the sheet offers only fixed model rows and has no field to type in. | - | - |
| 30 | Empty | Set up PHONE-SIGN-IN free | A chat of the account `free`, whose plan is read afresh | 90 s |
| 31 | Empty | Set up PHONE-LINK settings/media | The page "Media". When the plan cannot make images the row reads "Not available" and a tap does nothing; otherwise it reads a model's name. Write which | 10 s |
| 32 | Empty | Set up PHONE-SIGN-IN lane-mobile | A chat of `lane-mobile` | 90 s |
| 33 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 34 | Error | Set up PHONE-LINK settings/media | The page with the same model's name as before and no message | 10 s |
| 35 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 36 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 37 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 38 | Offline | Tap "Image generation model" | The sheet opens with the models | 3 s |
| 39 | Offline | Tap the last model of the list | The sheet closes and the row shows that model's name | 3 s |
| 40 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 41 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 42 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 30 s |
| 43 | Refresh | Set up PHONE-LINK settings/media | The row shows the last model of the list, the choice from before the restart | 10 s |

### Pass

The row always showed the model that is ticked in its sheet, closing the sheet changed nothing, and in Local mode the page offered Cloud instead of a choice.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the plan of the account.

### Reset

1. Set up GATE-NORMAL. In the sheet tap "Default". Leave the mode on "Cloud".

## Flow MOBILE-SETMEDIA-02: Check this phone on the Performance page

Covers: `mobile:/settings/performance`

First run: to confirm

### Preconditions and visual anchors

- Start: Settings, "General", then "Performance", in Local mode. No sign-in is needed.
- State: No on-device model has been downloaded, and the phone has no model of its own (an iPhone without Apple Intelligence, an Android phone without AICore, or a simulator). On another phone write what "Active Model" says.
- Anchors: the title "Performance" with a coloured dot and a word at the top right; a card "Device Tier"; a card "Active Model"; a button "Run Benchmark".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 2 | Tap "Local" | "Profile" is the first row | 3 s |
| 3 | Tap "General" | The page "General" | 3 s |
| 4 | Scroll to "Performance" | "Performance" is the last row, under "Models" | 3 s |
| 5 | Tap "Performance" | The page "Performance"; at the top right a dot with "Normal" on a simulator ("Fair", "Warm" or "Hot" on a phone that is warm) | 5 s |
| 6 | Look | A card "Device Tier" with "Tier 3" and "llama.rn, universal fallback, CPU-only inference" ("Tier 1" or "Tier 2" on a stronger phone), then "RAM", "OS Version", "Thermal" and "Capabilities", each with a value | 10 s |
| 7 | Scroll to "Active Model" | The default on-device model's name and size, "Not loaded; an installed model loads on use", a button "Load", and "avg tok/s", "avg TTFT", "mem peak" each with "--" | 3 s |
| 8 | Tap "Load" (read aloud "Load model now") | "Working…", then "Failed to load: Try again, or choose a smaller model.", because nothing was downloaded; the button "Load" can be tapped again | 30 s |
| 9 | Scroll to "Benchmark This Device" | "Times a standard prompt on the selected on-device model and saves the result." and "Run Benchmark" | 3 s |
| 10 | Tap "Run Benchmark" | "Benchmarking…" for a moment, then "Choose an available on-device model in Models before running a benchmark. Download it first if needed." | 30 s |
| 11 | Scroll to "Inference settings" | Above it the card "Thermal State" with "All systems nominal"; under it "Show performance chip in chat" ("Shows tok/s under on-device replies"), switched on | 3 s |
| 12 | Tap the switch "Show performance chip in chat" | The switch is off | 2 s |
| 13 | Tap the back arrow ("Go back") | "General" | 3 s |
| 14 | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 15 | Tap "Cloud" | "Account" is the first row (sign in first when the app asks) | 5 s |
| 16 | Set up PHONE-LINK settings/performance | With a Cloud model chosen the card "Active Model" says "No local model selected. Download one to see stats." and "Run Benchmark" is faded | 10 s |
| 17 | Tap "Run Benchmark" | Nothing happens | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up PHONE-RESTART | AGI Mobile starts again | 30 s |
| 19 | Loading | Set up PHONE-LINK settings/performance | A small ring in "Device Tier" until the phone is read, then the values; the cards below show their text from the first moment | 10 s |
| 20 | Repeated press | Set up PHONE-SETTINGS | "Settings" | 5 s |
| 21 | Repeated press | Tap "Local" | "Profile" is the first row | 3 s |
| 22 | Repeated press | Set up PHONE-LINK settings/performance | "Active Model" shows the default model's name again | 10 s |
| 23 | Repeated press | Scroll to "Benchmark This Device" | The button is on screen | 3 s |
| 24 | Repeated press | Rapid-tap "Run Benchmark" | One "Benchmarking…" and one message "Choose an available on-device model in Models before running a benchmark. Download it first if needed." | 30 s |
| 25 | Session ends while idle | Not applicable: the page is about this phone and shows no account data, so an ended session changes nothing on it. | - | - |
| 26 | Session ends mid-action | Not applicable: a benchmark runs on the phone without the account, so an ended session cannot stop it or lose its result. | - | - |
| 27 | Input limits | Not applicable: the page has one switch and two buttons and no field to type in. | - | - |
| 28 | Empty | Scroll to "Active Model" | No charts and no line "Last benchmark result", because no benchmark has run | 3 s |
| 29 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 30 | Error | Set up PHONE-LINK settings/permissions | The page "Permissions" | 5 s |
| 31 | Error | Set up PHONE-LINK settings/performance | The same tier and memory as before and no message | 10 s |
| 32 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 33 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 34 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 35 | Offline | Set up PHONE-LINK settings/permissions | The page "Permissions" | 5 s |
| 36 | Offline | Set up PHONE-LINK settings/performance | The same tier and memory as before and no message | 10 s |
| 37 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 38 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 39 | Refresh | Scroll to "Inference settings" | "Show performance chip in chat" is off, as you left it | 3 s |
| 40 | Refresh | Tap the switch "Show performance chip in chat" | The switch is on | 2 s |
| 41 | Refresh | Tap the switch "Show performance chip in chat" | The switch is off | 2 s |
| 42 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 30 s |
| 43 | Refresh | Set up PHONE-LINK settings/performance | The page "Performance" | 10 s |
| 44 | Refresh | Scroll to "Inference settings" | The switch is still off | 3 s |

### Pass

The page showed this phone's tier, memory, system version and heat, a press without a model said what to do, and the switch kept its place after a restart.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the tier and the model on the page.

### Reset

1. Set up GATE-NORMAL. Turn "Show performance chip in chat" on. In Settings tap "Cloud".

## Flow MOBILE-SETMEDIA-03: Needs more than this Mac

Covers: `mobile:/settings/performance`, `panel:mobile/storage-breakdown-card`

First run: to confirm

### Preconditions and visual anchors

- Start: A real iPhone or Android phone with a downloaded on-device model, signed in as `lane-mobile` in Cloud mode. For the cloud file sizes the test server needs a file store.
- State: At least one picture and one document saved in Cloud. Without a file store, or on a simulator, write the steps BLOCKED with the reason.
- Anchors: on "Performance" the card "Active Model" with a "Load" button; on "Storage" a card "Cloud files".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up PHONE-LINK settings/performance | "Performance" with the model's name, its size and "Not loaded; an installed model loads on use" | 10 s |
| 2 | Tap "Load" (read aloud "Load model now") | "Working…", then "Loaded in memory" and the button "Unload local models" | 60 s |
| 3 | Tap "Unload local models" (read aloud "Unload local models from memory") | "Working…", then "Not loaded; an installed model loads on use" | 30 s |
| 4 | Tap "Run Benchmark" | "Benchmarking…", then "Last benchmark result" with today's date and "tok/s", "TTFT" and "thermal"; under "Active Model" "Rolling average over last" and a number, and lower the cards "Tok/s, Last 7 Days" and "First-Token Latency, Last 7 Days" | 120 s |
| 5 | Set up PHONE-LINK settings/storage | The page "Storage" | 10 s |
| 6 | Look | Below "On this device" a card "Cloud files" with "Documents" and "Images", each with a size. The card is not there until the sizes are read | 15 s |
| 7 | Tap "Documents" | The Library with only documents | 5 s |
| 8 | Tap the back arrow ("Go back") | "Storage" | 3 s |
| 9 | Tap "Images" | The Library with only pictures | 5 s |
| 10 | Tap the back arrow ("Go back") | "Storage" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 5 s |
| 12 | Loading | Set up PHONE-LINK settings/storage | The page without "Cloud files" for about 5 seconds, then the card appears between "On this device" and "Download over cellular" and pushes the cards below it down | 40 s |
| 13 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 14 | Repeated press | Set up PHONE-LINK settings/performance | "Active Model" with the button "Load" | 10 s |
| 15 | Repeated press | Rapid-tap "Load" (BLOCKED without a model) | "Working…" once, ending in "Loaded in memory" | 60 s |
| 16 | Session ends while idle | Not applicable: loading and testing a model happens on the phone alone, and the storage card is checked for a lost session in flow MOBILE-STORAGE-01 of `settings-storage-and-shared-links.md`. | - | - |
| 17 | Session ends mid-action | Not applicable: a model load or a benchmark does not use the account, so an ended session cannot cut it in half. | - | - |
| 18 | Input limits | Not applicable: neither card has a field to type in. | - | - |
| 19 | Empty | Set up PHONE-LINK settings/storage with an account that has no cloud files | "Documents" and "Images" both read "0 B" | 15 s |
| 20 | Error | Tap "Documents" | The Library with only documents | 5 s |
| 21 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 22 | Error | Tap the back arrow ("Go back") | "Storage"; in "Cloud files" both sizes read "Unavailable", with "Try again" under them | 30 s |
| 23 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 24 | Error | Tap "Try again" (read aloud "Try reading cloud files again") | "Measuring…" twice, then both sizes; "Try again" is gone | 15 s |
| 25 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 5 s |
| 26 | Error | Set up PHONE-RESTART | AGI Mobile starts again | 40 s |
| 27 | Error | Set up PHONE-LINK settings/storage | On a first read that fails the card "Cloud files" is not shown at all | 30 s |
| 28 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 29 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 5 s |
| 30 | Offline | Set up PHONE-OFFLINE (BLOCKED for an agent on the iPhone simulator; go on without it) | A bar at the top of every page: "You're offline. Local chats still work on this device." | 20 s |
| 31 | Offline | Set up PHONE-LINK settings/performance | The page with the button "Load" | 10 s |
| 32 | Offline | Tap "Load" | "Working…", then "Loaded in memory": the model is on the phone | 60 s |
| 33 | Offline | Set up PHONE-ONLINE | The bar at the top is gone | 20 s |
| 34 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 5 s |
| 35 | Refresh | Set up PHONE-RESTART | AGI Mobile starts again | 30 s |
| 36 | Refresh | Set up PHONE-LINK settings/performance | "Last benchmark result" with its date is still there and the model reads "Not loaded; an installed model loads on use" | 10 s |

### Pass

The model loaded and unloaded when asked, a benchmark left a dated result, and the cloud file sizes opened the matching part of the Library.

### Fail

Take a screenshot of the whole phone screen, and write the step number, what you saw word for word, the account, the phone model and how long you waited. Write the phone's model and free memory.

### Reset

1. Set up GATE-NORMAL. Tap "Unload local models" if a model is loaded.
