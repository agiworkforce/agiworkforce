# AGI Code: settings for appearance, themes, fonts and keyboard shortcuts

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The Settings pages "Appearance" and "Keybindings": the colour scheme, themes and their editor, the interface and text settings, and the keys of every command. "Sidebar thread rows" on the same page is in `agi-code/settings-general-and-threads.md`.

## Covers

- `agi-code:/settings/appearance`
- `agi-code:/settings/keybindings`
- `dialog:agi-code/theme-editor-panel`
- `dialog:agi-code/theme-import`
- `dialog:agi-code/theme-search-section`
- `dialog:agi-code/theme-settings`
- `menu:agi-code/font-family-picker`
- `menu:agi-code/keybindings-settings`
- `menu:agi-code/theme-color-picker`
- `panel:agi-code/appearance-settings-panel`
- `panel:agi-code/panel-animations-preview`
- `panel:agi-code/theme-css-editor`
- `panel:agi-code/theme-preview-circles`
- `panel:agi-code/typography-settings`

## Set up for this file

The Mac is in Light. Themes, fonts and the look are kept in this browser. Keyboard shortcuts are kept by the server.

- **AGI-APPEARANCE.** Click the gear (Settings) at the bottom left, then "Appearance" in the list.

## Flow CODE-SAPP-01: Choose the colour scheme, a theme and the look of the interface

Covers: `agi-code:/settings/appearance`, `dialog:agi-code/theme-settings`, `panel:agi-code/theme-preview-circles`, `panel:agi-code/appearance-settings-panel`, `panel:agi-code/panel-animations-preview`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800, then "Appearance" in the list.
- State: The scheme is "System" and the theme is "AGI Code". AGI-SECOND is done.
- Anchors: "Color scheme" with three pictures "System", "Light" and "Dark", and "Themes" with "Create theme" and "Add theme".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-APPEARANCE | "Color scheme" and "Themes" with "AGI Code", "Grove", "Ocean", "Ember" and "Iris". "AGI Code" is marked | 10 s |
| 2 | Click "Light" | The app is light and the picture "Light" is marked (its name is "Use light mode") | 3 s |
| 3 | Hover the left circle of "Ocean" | "Use Ocean for light mode" | 3 s |
| 4 | Click "Dark" | The app turns dark at once ("Use dark mode") | 3 s |
| 5 | Click "System" | The app is light again, as the Mac is ("Follow the system appearance") | 3 s |
| 6 | Click the left circle of "Ocean" | The light side is "Ocean": the circle is marked and its name ends ", currently active" | 3 s |
| 7 | Click the right circle of "Ocean" | The dark side is "Ocean" too; the app stays light | 3 s |
| 8 | Click the card name "Grove" | The app takes the colours of "Grove". The card's name is "Use Grove theme, currently active" | 3 s |
| 9 | Click the copy icon on "Grove" ("Duplicate theme") | The theme editor opens with the name "Grove copy" | 5 s |
| 10 | Click "Close the theme editor" | The editor closes and no card "Grove copy" shows | 5 s |
| 11 | Click the card name "AGI Code" | The app is blue again | 3 s |
| 12 | Drag the "Contrast" slider to the right end | It reads 200% and borders are stronger | 3 s |
| 13 | Click the reset arrow ("Reset contrast to default") | It reads 100% | 3 s |
| 14 | Drag the "Glass opacity" slider to the left end | It reads 40% | 3 s |
| 15 | Click "Reset glass opacity to default" | The slider is back in its first place and the arrow is gone | 3 s |
| 16 | Click the switch "Use the same right panel width in every thread" | The switch changes and a reset arrow shows | 2 s |
| 17 | Click the list "Chat width" | "Comfortable (default)", "Wide" and "Full" | 3 s |
| 18 | Choose "Full" | The list reads "Full"; after closing Settings the message box is as wide as the window allows | 3 s |
| 19 | Click the list "HTML preview width" | "Match chat (default)" first, then wider choices | 3 s |
| 20 | Press Escape | The list closes and Settings stays open | 3 s |
| 21 | Click the list "Effort display" | "Word (default)" and "Bars" | 3 s |
| 22 | Press Escape | The list closes | 3 s |
| 23 | Click the switch "Render math" | The switch changes, on the row that starts "Typeset LaTeX math" | 2 s |
| 24 | Click "Advanced" under the last row of "Interface" | The rows "Panel animation duration" and "Keep composer context visible in active threads" | 3 s |
| 25 | Drag the "Panel animation duration" slider to the right end | It reads 400 and a small preview beside it moves | 3 s |
| 26 | Click "Replay panel animation preview" | The preview moves once more | 3 s |
| 27 | Drag that slider to the left end | It reads 0 | 3 s |
| 28 | Click the switch "Keep composer context visible in active threads" | The switch changes | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 30 | Loading | Reload | The start screen with the logo, already in your colours, with no flash of another theme | 10 s |
| 31 | Loading | Set up AGI-RESUME | The Appearance page | 30 s |
| 32 | Repeated press | Rapid-click "Dark" | The app is dark and stays dark | 3 s |
| 33 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows Appearance; no pairing page | 30 s |
| 34 | Session ends while idle | Click "Light" | The app turns light and no error shows: the choice lives in this browser | 10 s |
| 35 | Session ends mid-action | Reload | The page "Pair with this environment", in the colours you chose | 20 s |
| 36 | Session ends mid-action | Set up AGI-SIGNIN | The app opens in light | 30 s |
| 37 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 38 | Input limits | Click "Appearance" | The page | 5 s |
| 39 | Input limits | Click the "Contrast" slider | The slider has the focus | 3 s |
| 40 | Input limits | Press Home | It reads 50% | 3 s |
| 41 | Input limits | Press End | It reads 200% | 3 s |
| 42 | Empty | Look at "Themes" with no theme of your own | Only the built-in cards; none has a remove button | 3 s |
| 43 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 44 | Error | Click the card name "Ocean" | The colours change and no error shows | 5 s |
| 45 | Offline | Click the card name "AGI Code" | The colours change back | 5 s |
| 46 | Offline | Set up AGI-RESUME | Nothing on screen changes | 30 s |
| 47 | Refresh | Reload | Scheme, theme and sliders are as you left them | 20 s |

### Pass

Every choice showed on screen at once and was still there after a reload.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the theme, the scheme and the control.

### Reset

1. Click "System", then the card name "AGI Code".
2. Click each reset arrow that shows.

## Flow CODE-SAPP-02: Make a theme, change its colours and remove it

Covers: `dialog:agi-code/theme-editor-panel`, `menu:agi-code/theme-color-picker`, `panel:agi-code/theme-css-editor`, `dialog:agi-code/theme-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800, then "Appearance" in the list.
- State: No theme of your own exists and the app is light. AGI-SECOND is done.
- Anchors: "Create theme" at the top right of "Themes".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-APPEARANCE | The Appearance page | 10 s |
| 2 | Click "Create theme" | An editor "Create theme" with "Theme name" (grey words "e.g. Rosewood"), "Appearance" ("Theme appearance") with "Light" chosen and "Dark", and "Colors" with "Two colors, rest derived". The button "Create theme" at its bottom is greyed out | 5 s |
| 3 | Type `QA Theme` into "Theme name" | The words stand in the field and the bottom button can be clicked | 2 s |
| 4 | Click the colour circle "Choose Background color" | A colour box with "Background hue", "Background picker hex value" and "Background picker RGB value" | 5 s |
| 5 | Clear "Background picker hex value" | The field is empty and the colour stays | 2 s |
| 6 | Type `#123456` | The app takes a dark blue background while you look | 5 s |
| 7 | Press Escape | The colour box closes and the editor stays; "Background hex value" reads #123456 | 3 s |
| 8 | Click "Choose Accent color" | Its colour box | 3 s |
| 9 | Press Escape | The box closes | 3 s |
| 10 | Click the switch "Use advanced theme colors" | "Filter colors" and the groups "Foundation", "Brand & content", "Search", "Context" and "Status" | 5 s |
| 11 | Scroll down through the colour list | "Surface", "Raised surface", "Overlay", "Text", "Muted text", "Border", "Input", "Subtle surface", "Highlight surface", "Action", "Message surface", "Code surface", "Search matches", "Current match", "Sidebar background", "Sidebar controls", "Sidebar selection", "Terminal background", "Error", "Warning" | 5 s |
| 12 | Type `zzz` into "Filter colors" | "No matches." | 3 s |
| 13 | Clear "Filter colors" | The full list | 3 s |
| 14 | Click "Show Error usage" beside "Error" | The places that use it light up, and the button reads "Hide Error usage" | 3 s |
| 15 | Click "Inspect app colors" | "Select an element · Esc to cancel", and the button reads "Cancel inspecting app colors" | 3 s |
| 16 | Press Escape | Inspecting stops | 3 s |
| 17 | Click "Minimize the theme editor" | The editor becomes a small bar | 3 s |
| 18 | Click "Expand the theme editor" | It is large again, with your name and colours | 3 s |
| 19 | Click "Custom CSS" | A box for CSS under "Saved with this theme and included when you export it. Web and desktop only. Rules that load remote files are ignored." | 3 s |
| 20 | Click in the CSS box | Under it "Tab indents. Shift+Tab unindents. Press Escape, then Tab to leave." | 3 s |
| 21 | Type `body{}` | The button "Clear CSS" shows | 3 s |
| 22 | Click "Clear CSS" | The box is empty | 3 s |
| 23 | Click "Create theme" at the bottom of the editor | The editor closes; the card "QA Theme" shows in "Themes" and is the active one | 10 s |
| 24 | Click "Edit QA Theme" on the card | The editor titled "Edit theme" with "Save changes" and "Cancel" | 5 s |
| 25 | Click "Cancel" | The editor closes | 3 s |
| 26 | Click "Export QA Theme" | Chrome saves a file ending in ".json" to Downloads | 10 s |
| 27 | Click "Remove QA Theme" | A box "Remove “QA Theme”?" with "You can bring it back anytime by importing its JSON file.", "Cancel" and "Remove theme" | 5 s |
| 28 | Click "Remove theme" | The card is gone | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 30 | Loading | Click "Create theme" | The editor opens at once: it needs no server | 10 s |
| 31 | Loading | Set up AGI-RESUME | The editor is still open | 30 s |
| 32 | Repeated press | Type `QA Rapid` into "Theme name" | The words stand in the field | 2 s |
| 33 | Repeated press | Rapid-click "Create theme" at the bottom | One card "QA Rapid" | 10 s |
| 34 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows Appearance with "QA Rapid" | 30 s |
| 35 | Session ends while idle | Click "Remove QA Rapid" | The box "Remove “QA Rapid”?" | 10 s |
| 36 | Session ends mid-action | Click "Cancel" | The card stays | 3 s |
| 37 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 38 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 39 | Input limits | Click "Appearance" | "QA Rapid" is still there once | 5 s |
| 40 | Input limits | Click "Create theme" | The editor; its bottom button is greyed out while the name is empty | 3 s |
| 41 | Input limits | Type `QA Rapid` into "Theme name" | "Dark" is chosen by itself and the bottom button reads "Add dark palette" | 3 s |
| 42 | Input limits | Click "Light" | "Light" stays unchosen; hovering it says "“QA Rapid” already has a light palette." | 3 s |
| 43 | Input limits | Clear "Theme name" | The field is empty and the button is greyed out | 3 s |
| 44 | Input limits | Type `<b> 😀 سلام` | The characters stand in the field as text | 3 s |
| 45 | Input limits | Clear "Accent hex value" | The field is empty with a red edge | 3 s |
| 46 | Input limits | Type `zz` | A red edge; the app's colours do not change | 3 s |
| 47 | Input limits | Click "Cancel" | The editor closes and nothing is saved | 3 s |
| 48 | Empty | Click "Remove QA Rapid" | The box "Remove “QA Rapid”?" | 3 s |
| 49 | Empty | Click "Remove theme" | Only the built-in cards | 5 s |
| 50 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 51 | Error | Click "Create theme" | The editor still opens | 10 s |
| 52 | Offline | Click "Close the theme editor" | It closes | 3 s |
| 53 | Offline | Set up AGI-RESUME | Nothing on screen changes | 30 s |
| 54 | Refresh | Reload | No theme of your own, and the theme that was active before you removed one | 20 s |

### Pass

A theme was made once, its colours changed the app, and removing it asked first.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the colour and the value you typed.

### Reset

1. Remove "QA Theme" and "QA Rapid" if a card is left.
2. Click the card name "AGI Code".

## Flow CODE-SAPP-03: Add a theme from a file or pasted text

Covers: `dialog:agi-code/theme-import`, `dialog:agi-code/theme-search-section`, `dialog:agi-code/theme-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800, then "Appearance" in the list.
- State: In Terminal run `printf '{"version":1,"name":"QA File","appearance":"light","colors":{"background":"#ffffee"}}' > ~/agi-qa-files/qa-theme.json`. AGI-SECOND is done.
- Anchors: "Add theme" beside "Create theme".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-APPEARANCE | The Appearance page | 10 s |
| 2 | Click "Add theme" | A box "Add a theme" with "Theme file" over "Drop AGI Code or VS Code .json files", "Choose files", "or import a file", "Theme JSON" with grey words like { "version": 1, "name": "Rosewood", "appearance": "light", "colors": { ... } }, "Cancel" and a greyed-out "Add theme" | 5 s |
| 3 | Scroll up to "Search community themes" | "Find open-source themes from Open VSX.", a box "Search themes..." ("Search Open VSX themes"), "Popular" and a sort list reading "Most downloaded" | 10 s |
| 4 | Click the sort list | "Most downloaded", "Best rated", "Newest" and "Most relevant" | 3 s |
| 5 | Press Escape | The list closes and the box stays | 3 s |
| 6 | Look at the first result | A name, a short description and a button "Install". Do not press it | 10 s |
| 7 | Click "Choose files" | The file window of the Mac | 5 s |
| 8 | Choose `~/agi-qa-files/qa-theme.json` | "Reading…" for an instant, then "qa-theme.json" shows under "Theme file" and the file's text is in "Theme JSON" | 5 s |
| 9 | Click "Add theme" at the bottom of the box | The box closes, a toast "QA File added" with "It’s now your light theme.", and the card "QA File" | 10 s |
| 10 | Click "Add theme" at the top of "Themes" | The box, empty | 3 s |
| 11 | Paste the text of qa-theme.json into "Theme JSON" | The words stand in the field | 3 s |
| 12 | Click "Add theme" at the bottom | "Already installed" with "Update existing", "Keep both", "Back" and "Cancel" | 5 s |
| 13 | Click "Keep both" | The box closes and a second card with another name shows | 10 s |
| 14 | Click the remove button of the second card | "Remove “" and the card's name "”?" | 5 s |
| 15 | Click "Remove theme" | That card is gone | 5 s |
| 16 | Click "Remove QA File" | "Remove “QA File”?" | 5 s |
| 17 | Click "Remove theme" | The card is gone | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 19 | Loading | Click "Add theme" | The box opens; the theme search is not part of the server and still loads | 30 s |
| 20 | Loading | Set up AGI-RESUME | The box is still open | 30 s |
| 21 | Repeated press | Paste the text of qa-theme.json into "Theme JSON" | The words stand in the field | 3 s |
| 22 | Repeated press | Rapid-click "Add theme" at the bottom | The box closes and exactly one card "QA File" shows | 10 s |
| 23 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows Appearance with "QA File" | 30 s |
| 24 | Session ends while idle | Click "Add theme" | The box opens: adding a theme needs no sign-in | 10 s |
| 25 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 26 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 27 | Input limits | Click "Appearance" | The card "QA File" is there once | 5 s |
| 28 | Input limits | Click "Add theme" | The box; its bottom button is greyed out | 3 s |
| 29 | Input limits | Type `not json` into "Theme JSON" | The button can be clicked | 2 s |
| 30 | Input limits | Click "Add theme" at the bottom | A red sentence under the box that says what is wrong; the box stays open with your text | 5 s |
| 31 | Input limits | Clear "Theme JSON" | The sentence goes and the button is greyed out | 3 s |
| 32 | Input limits | Type `<b> 😀 سلام` | The characters stand in the field as text | 3 s |
| 33 | Input limits | Click "Add theme" at the bottom | A red sentence; nothing is added | 5 s |
| 34 | Input limits | Click "Cancel" | The box closes | 3 s |
| 35 | Empty | Click "Add theme" at the top | The box, empty again | 3 s |
| 36 | Error | Set up BROWSER-OFFLINE | Chrome says it is offline | 5 s |
| 37 | Error | Clear "Search themes..." | The box is empty | 3 s |
| 38 | Offline | Type `dracula` | "Open VSX search failed." | 30 s |
| 39 | Offline | Set up BROWSER-ONLINE | Chrome is online again | 5 s |
| 40 | Offline | Click "Cancel" | The box closes | 3 s |
| 41 | Refresh | Reload | One card "QA File" | 20 s |

### Pass

A theme file was added once, a second copy asked what to do, and a bad file was refused in words.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the refusal word for word.

### Reset

1. Click "Remove QA File", then "Remove theme".
2. Delete `~/agi-qa-files/qa-theme.json`.

## Flow CODE-SAPP-04: Change the fonts and text sizes

Covers: `panel:agi-code/typography-settings`, `menu:agi-code/font-family-picker`, `panel:agi-code/appearance-settings-panel`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800, then "Appearance" in the list.
- State: Every text setting has its first value. A thread with an answer to `QA code` is open. Chrome has not yet been asked about fonts. AGI-SECOND is done.
- Anchors: "Typography" lower on the Appearance page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Set up AGI-APPEARANCE | The Appearance page | 10 s |
| 2 | Scroll down to "Typography" | The rows "Interface font", "Prompt font" and "Monospace font", each with a font field and a size list, then "Word wrap" and "Advanced" | 5 s |
| 3 | Click the field "Interface font family" | Chrome asks to use the fonts on this computer | 10 s |
| 4 | Click "Allow" in Chrome's box | A list with "Search fonts…" and the fonts of the Mac | 10 s |
| 5 | Type `zzzz` into "Search fonts…" | "No fonts found." | 3 s |
| 6 | Press Escape | The list closes and Settings stays open | 3 s |
| 7 | Click "Interface font family" | The fonts | 5 s |
| 8 | Choose a font that looks unlike the current one | The words of the app change to it | 5 s |
| 9 | Click the reset arrow ("Reset interface font to default") | The first font is back | 3 s |
| 10 | Click the list "Interface font size" | "12 px" to "20 px" | 3 s |
| 11 | Choose "20 px" | The app's text is larger and the list reads "20 px" | 5 s |
| 12 | Click the list "Prompt font size" | "12 px" to "20 px" | 3 s |
| 13 | Choose "18 px" | The text in the message box is larger | 5 s |
| 14 | Click "Advanced" under "Word wrap" | The switches "Separate fonts" and "Font smoothing" | 3 s |
| 15 | Click the switch "Separate fonts" | "Monospace font" is replaced by "Code font" and "Terminal font", each with its own size list | 5 s |
| 16 | Click the list "Code font size" | "10 px" to "18 px" | 3 s |
| 17 | Choose "18 px" | Code blocks have larger text | 5 s |
| 18 | Click the list "Terminal font size" | "8 px" to "20 px" | 3 s |
| 19 | Choose "14 px" | The list reads "14 px" | 5 s |
| 20 | Click the switch "Font smoothing" | The switch changes, under "Use thinner grayscale text smoothing instead of the macOS default." | 3 s |
| 21 | Click the switch "Wrap code, diffs, and file previews by default" | The switch changes; long code lines wrap when it is on and scroll when it is off | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 23 | Loading | Reload | The start screen with the logo | 10 s |
| 24 | Loading | Set up AGI-RESUME | The page with your sizes, with no jump after a moment | 30 s |
| 25 | Repeated press | Click "Advanced" under "Word wrap" | "Separate fonts" shows, on | 3 s |
| 26 | Repeated press | Rapid-click the switch "Separate fonts" | Five presses from on leave it off | 3 s |
| 27 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows the page; no pairing page | 30 s |
| 28 | Session ends while idle | Click the switch "Font smoothing" | The switch moves and no error shows | 10 s |
| 29 | Session ends mid-action | Click the list "Interface font size" | The list of sizes | 3 s |
| 30 | Session ends mid-action | Choose "12 px" | The text is smaller: the size is kept in this browser | 5 s |
| 31 | Session ends mid-action | Set up AGI-SIGNIN | The app opens with small text | 30 s |
| 32 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 33 | Input limits | Click "Appearance" | "Interface font size" reads "12 px" | 5 s |
| 34 | Input limits | Click "Interface font family" | The font list | 5 s |
| 35 | Input limits | Type 300 letters `a` into "Search fonts…" | The box scrolls inside itself and "No fonts found." shows | 5 s |
| 36 | Input limits | Clear "Search fonts…" | The fonts are back | 3 s |
| 37 | Empty | Type `<b> 😀 سلام` | "No fonts found." with the characters as text | 3 s |
| 38 | Empty | Press Escape | The list closes | 3 s |
| 39 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 40 | Error | Click the switch "Wrap code, diffs, and file previews by default" | It moves and no error shows | 5 s |
| 41 | Offline | Set up AGI-RESUME | Nothing on screen changes | 30 s |
| 42 | Refresh | Reload | Fonts, sizes and switches are as you left them | 20 s |

### Pass

Each size list stopped at its limits and text changed where its row said it would.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the size chosen and the size shown.

### Reset

1. Click each reset arrow under "Typography" and on "Word wrap".
2. Click "Advanced" and turn "Separate fonts" off.

## Flow CODE-SAPP-05: Change a keyboard shortcut and put it back

Covers: `agi-code:/settings/keybindings`, `menu:agi-code/keybindings-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: Click the gear (Settings) at the bottom left, window 1280 by 800.
- State: No shortcut was changed. AGI-SECOND is done.
- Anchors: the row "Keybindings" in the Settings list.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the gear (Settings) | The Settings window on "General" | 5 s |
| 2 | Click "Keybindings" | "Search keybindings", "Add keybinding", a button "Open keybindings.json", a warning sign whose words are "The browser may claim some shortcuts first. The desktop app receives them all.", then the commands with their keys | 10 s |
| 3 | Type `usage` into "Search keybindings" | Only the usage commands | 3 s |
| 4 | Click the keys of "Usage: Open" ("Edit shortcut for") | The field says "Press shortcut" | 3 s |
| 5 | Press ⌘ + Shift + Y | The keys show in the field with a button "Save" | 3 s |
| 6 | Click "Save" | "Saving", then the row shows ⌘ ⇧ Y | 10 s |
| 7 | Press Escape | The Settings window closes, or the search box clears first | 3 s |
| 8 | Press ⌘ + Shift + Y | The "Usage" page opens | 10 s |
| 9 | Click "Back" at the bottom of the sidebar | The thread | 5 s |
| 10 | Click the gear (Settings) | The Settings window on "General" | 5 s |
| 11 | Click "Keybindings" | "Usage: Open" shows ⌘ ⇧ Y | 10 s |
| 12 | Click "Actions for Usage: Open" at the end of that row | "Reset to default" and "Remove" | 3 s |
| 13 | Choose "Reset to default" | The keys read ⌘ U | 5 s |
| 14 | Click "Actions for Usage: Open" | Only "Unassign" | 3 s |
| 15 | Press Escape | The menu closes | 3 s |
| 16 | Click "Add keybinding" | A row "New keybinding" with "Command", a key field "Unassigned" (its name is "Keybinding for new keybinding"; a saved row's is "Keybinding for" and the command), a greyed-out "Save" and "Cancel" | 3 s |
| 17 | Click "Command" | A list of commands with a search | 3 s |
| 18 | Type `zzzz` | "No results found." | 3 s |
| 19 | Clear the search field | The commands | 3 s |
| 20 | Choose the first command | The button reads its name | 3 s |
| 21 | Click "Cancel new keybinding" | The row goes | 3 s |
| 22 | Click the "When" text of the first row | A field "When expression" with the grey word "Always", and "Condition", "Group" and "Negate" controls | 3 s |
| 23 | Press Escape | It closes and nothing changes | 3 s |
| 24 | Click "Open keybindings.json" | The file opens in an editor of the Mac; with none found, a toast "Unable to open keybindings file". Write which | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 26 | Loading | Reload | The start screen with the logo, never a list of shortcuts that are not yours | 20 s |
| 27 | Loading | Set up AGI-RESUME | Grey shapes at most for a moment, then the commands | 30 s |
| 28 | Repeated press | Click the keys of "Usage: Open" | "Press shortcut" | 3 s |
| 29 | Repeated press | Press ⌘ + Shift + Y | "Save" is ready | 5 s |
| 30 | Repeated press | Rapid-click "Save" | One row "Usage: Open" with ⌘ ⇧ Y, no second one | 10 s |
| 31 | Session ends while idle | Set up AGI-SIGNOUT | The first tab still shows Keybindings; no pairing page | 30 s |
| 32 | Session ends while idle | Look at "Usage: Open" | The list shows the standard keys, ⌘ U, not yours, under "Connect an environment to change keybindings.". "Add keybinding" is greyed out | 10 s |
| 33 | Session ends mid-action | Click the keys of "Usage: Open" | Nothing happens | 5 s |
| 34 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 35 | Input limits | Click the gear (Settings) | The Settings window | 5 s |
| 36 | Input limits | Click "Keybindings" | "Usage: Open" shows ⌘ ⇧ Y again | 10 s |
| 37 | Input limits | Click the keys of "Usage: Open" | "Press shortcut" | 3 s |
| 38 | Input limits | Press ⌘ + K | A warning "Conflicts with " and a command name, with "The most recent matching binding wins when both conditions can apply." | 5 s |
| 39 | Input limits | Press Escape | The row is back to ⌘ ⇧ Y and Settings stays open | 3 s |
| 40 | Input limits | Click the "When" text of "Usage: Open" | "When expression" | 3 s |
| 41 | Input limits | Clear "When expression" | The field is empty | 3 s |
| 42 | Input limits | Type `qaUnknown` | "Unknown condition: qaUnknown" | 5 s |
| 43 | Input limits | Press Escape | The expression list closes | 3 s |
| 44 | Empty | Type `<b> 😀 سلام` into "Search keybindings" | "No keybindings match your search." with the characters as text in the box | 3 s |
| 45 | Empty | Clear "Search keybindings" | Every command | 3 s |
| 46 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 47 | Error | Click "Actions for Usage: Open" within 10 seconds | "Reset to default" and "Remove" | 3 s |
| 48 | Error | Choose "Reset to default" | Within a minute a toast "Unable to save keybinding", and the page says "Connect an environment to change keybindings." | 60 s |
| 49 | Offline | Set up AGI-RESUME | The list is usable again | 30 s |
| 50 | Offline | Look at "Usage: Open" | Write the keys: the frozen server may still take the reset when it wakes | 10 s |
| 51 | Refresh | Reload | The same keys as before the reload | 30 s |

### Pass

A shortcut was changed, used, warned about a clash and put back.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the command and both key sets.

### Reset

1. If "Usage: Open" does not read ⌘ U, choose "Reset to default" in its menu.

## Needs more than this Mac

These words cannot be produced here without a download from the internet or a second set-up. When one shows, write where.

- "Merge into “" and a theme name "”" on the editor's button: when an edited theme is renamed to another theme of yours that lacks that side. "Add light palette": the same as "Add dark palette" when the Mac is in Dark.
- On a theme card with several variants: "Choose light variant, 3 options, currently", "Choose dark variant, 3 options, currently", "Use light variant, currently", "Use dark variant, currently", "Use Name, Variant variant" and "Use Name, Variant variant, currently active". Variants come only with a collection added from Open VSX, which needs a download from the internet.
- "Use Name for light mode", "Use Name for light mode, currently active", "Use Name for dark mode", "Use Name for dark mode, currently active": the names of a card's two circles.
- "Remove themes from", "Remove selected" and "Remove selected (2)": removing an added collection.
- "Install Name", "Installing Name" and "Installing...", and for an installed one "Update", "Updating Name", "Updating..." and the box button "Update theme": installing from Open VSX.
