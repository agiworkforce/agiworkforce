# AGI Code: right panel, files, changes and terminal

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The panel at the right with files, viewers and the changes of the project, and the terminal at the bottom. Steps with Command T or Command W are BLOCKED in Chrome, which keeps those keys.

## Covers

- `dialog:agi-code/file-preview`
- `menu:agi-code/diff-panel`
- `menu:agi-code/file-breadcrumbs`
- `menu:agi-code/project-file-picker`
- `menu:agi-code/right-panel-tabs`
- `panel:agi-code/attachment-file-preview`
- `panel:agi-code/audio-preview`
- `panel:agi-code/binary-viewer`
- `panel:agi-code/diff-comment-annotation`
- `panel:agi-code/diff-file-path-copy-button`
- `panel:agi-code/diff-file-status`
- `panel:agi-code/diff-file-tree`
- `panel:agi-code/document-pages`
- `panel:agi-code/epub-narration`
- `panel:agi-code/epub-viewer`
- `panel:agi-code/file-browser-panel`
- `panel:agi-code/file-preview-panel`
- `panel:agi-code/file-selection-toolbar`
- `panel:agi-code/file-surface-chrome`
- `panel:agi-code/media-video-player`
- `panel:agi-code/notebook-preview`
- `panel:agi-code/office-viewer`
- `panel:agi-code/open-media-link`
- `panel:agi-code/pdf-viewer`
- `panel:agi-code/presentation`
- `panel:agi-code/preview-image-content`
- `panel:agi-code/rendered-markdown-find`
- `panel:agi-code/word-document`
- `sheet:agi-code/spreadsheet`
- `sheet:agi-code/thread-terminal`
- `shortcut:agi-code/diff-toggle`
- `shortcut:agi-code/right-panel-close`
- `shortcut:agi-code/right-panel-new`
- `shortcut:agi-code/right-panel-toggle`
- `shortcut:agi-code/right-panel-toggle-maximized`
- `shortcut:agi-code/terminal-close`
- `shortcut:agi-code/terminal-new`
- `shortcut:agi-code/terminal-next`
- `shortcut:agi-code/terminal-previous`
- `shortcut:agi-code/terminal-split`
- `shortcut:agi-code/terminal-split-vertical`
- `shortcut:agi-code/terminal-toggle`

## Set up for this file

- Do AGI-SECOND before step 1 of every flow.
- Not yet read in code, so their words come from labels: the add menu of the right panel, the file tree menu, the path menus, the diff comment box and the terminal right-click menu. Where a word differs but the control works, the step is PASS; write the words you saw.

## Flow CODE-FILE-01: Browse, read, edit and attach project files

Covers: `menu:agi-code/project-file-picker`, `menu:agi-code/file-breadcrumbs`, `panel:agi-code/file-browser-panel`, `panel:agi-code/file-preview-panel`, `panel:agi-code/file-selection-toolbar`, `panel:agi-code/rendered-markdown-find`, `panel:agi-code/file-surface-chrome`, `panel:agi-code/diff-file-path-copy-button`, `menu:agi-code/right-panel-tabs`, `shortcut:agi-code/right-panel-toggle`, `shortcut:agi-code/right-panel-toggle-maximized`, `shortcut:agi-code/right-panel-new`, `shortcut:agi-code/right-panel-close`

First run: to confirm

First run: seen in part, 2026-12-25. A picture shows the right panel with a tab "Changes", a plus, and buttons for full screen, bottom panel and right panel at the top right.

### Preconditions and visual anchors

- Start: a thread in "code". Run `printf '# Title\n\nSome **bold** text.\n' > ~/agi-qa-files/code/notes.md` and `mkdir -p ~/agi-qa-files/code/sub && echo one > ~/agi-qa-files/code/sub/a.txt`.
- State: the right panel is closed.
- Anchors: at the top right three buttons; the last one opens the right panel.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command Option B | The right panel opens ("Workspace panel") with "Open a surface" or its tabs | 5 s |
| 2 | Click the plus ("Add panel surface") | "Browser", "Terminal", "Files", "Changes", "Pull request", "Linked items", "Device", "Subagents", "Side chat" (some greyed out) | 3 s |
| 3 | Click "Files" | A tab "Files" with "Search files", "Refresh workspace files", the list with "hello.txt", "notes.md", "sub" | 10 s |
| 4 | Click "Expand all folders" | "sub" opens and shows "a.txt"; the button reads "Collapse all folders" | 2 s |
| 5 | Click "Collapse all folders" | "sub" closes | 3 s |
| 6 | Type `zzzz` in "Search files" | "No matching files." | 3 s |
| 7 | Clear "Search files" | The field is empty | 2 s |
| 8 | Click "notes.md" | A preview with "Title" in large letters and "bold" bold | 5 s |
| 9 | Press Command F | A bar "Find in file" with "Previous match", "Next match" and "Close find" | 2 s |
| 10 | Type `text` | The word "text" is marked in the preview | 3 s |
| 11 | Click "Close find" | The bar and the mark are gone | 5 s |
| 12 | Click "Hide file explorer" | The file list hides; the button reads "Show file explorer" | 2 s |
| 13 | Click "Show file explorer" | The list is back | 3 s |
| 14 | Click "Copy contents" | "Copied" | 3 s |
| 15 | Click "Download a copy" | A copy of "notes.md" is downloaded; the file in the project does not change | 10 s |
| 16 | Click "Enable word wrap" | It reads "Disable word wrap" | 3 s |
| 17 | Drag over words in the preview | A small bar over the selection with "Quote selection in composer" and "Comment on selection" | 3 s |
| 18 | Click "Quote selection in composer" | A quoted chip in the message box | 3 s |
| 19 | Right-click "hello.txt" in the list | "Open in new tab", "Open preview", "Download", "Copy file", "Copy path", "Copy mention", "Add to chat" | 3 s |
| 20 | Click "Add to chat" | A chip "hello.txt" in the box | 3 s |
| 21 | Click the folder name in the path above the preview | A menu with "Back to " a folder and "Browse " a folder | 5 s |
| 22 | Click the path's copy button | "Copy file path" then "Copied" | 3 s |
| 23 | Click "hello.txt" in the list | Its text in an editor | 5 s |
| 24 | Click at the end of the first line | The cursor is there | 2 s |
| 25 | Type `x` | The x stands in the editor | 2 s |
| 26 | Run `cat ~/agi-qa-files/code/hello.txt` | It shows the x: an edit saves itself after half a second, with no Save button | 10 s |
| 27 | Set up AGI-PAUSE | Within 30 seconds the terminal of the server has stopped answering | 40 s |
| 28 | Type `y` in the editor | The y stands in the editor | 2 s |
| 29 | Run `echo other >> ~/agi-qa-files/code/hello.txt` | Terminal is ready for the next command | 10 s |
| 30 | Set up AGI-RESUME | A line "The file changed on disk while you were editing. Saving replaces that change." with "Save" and "Load the file and drop my changes" | 60 s |
| 31 | Click "Load the file and drop my changes" | The editor shows the text on disk, with "other" and without the y | 5 s |
| 32 | Press Command P | "File picker" | 5 s |
| 33 | Choose "hello.txt" | The file opens | 5 s |
| 34 | Press Command Option E twice | The panel fills the window and returns | 3 s |
| 35 | Right-click a panel tab | "Keep open", "Rename", "Open in main view", "Copy path", "Duplicate", "Close", "Close others", "Close to the right", "Close all", "Close selected tabs" | 3 s |
| 36 | Press Command T, then Command W | BLOCKED in Chrome, which keeps both keys | 3 s |
| 37 | Click "Close " and the tab's name (the x) | The tab closes; "Scroll tabs left" and "Scroll tabs right" appear with many tabs | 3 s |
| 38 | Look for "Mute " and "Device tab name" | BLOCKED: no tab with sound and no device | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 39 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 40 | Loading | Click "Refresh workspace files" | "Refreshing…" or the list stays; no file that is not there | 10 s |
| 41 | Loading | Set up AGI-RESUME | The list is back | 30 s |
| 42 | Repeated press | Rapid-click "Copy contents" | "Copied", with no error | 5 s |
| 43 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 44 | Session ends while idle | Click a file | No text of that file shows | 30 s |
| 45 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 46 | Session ends mid-action | Open hello.txt | The text of hello.txt in the editor | 30 s |
| 47 | Session ends mid-action | Type `lost?` | The words stand in the field | 2 s |
| 48 | Session ends mid-action | Set up AGI-SIGNOUT | The bar reads "This browser was signed out"; `cat` of the file does not show "lost?" | 30 s |
| 49 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 50 | Input limits | Run `mkfile 2m ~/agi-qa-files/code/big.txt` | Terminal is ready for the next command | 30 s |
| 51 | Input limits | Open it | The file opens and can be scrolled, or says it is too large with "Load anyway". Not settled by code: `mkfile` writes empty bytes, so write which viewer shows | 30 s |
| 52 | Input limits | Run `touch ~/agi-qa-files/code/'<b> 😀 سلام.txt'` | Terminal is ready for the next command | 10 s |
| 53 | Input limits | Click "Refresh workspace files" | The name is listed as typed | 10 s |
| 54 | Empty | Type `zzzz` in "Search files" | "No matching files." | 3 s |
| 55 | Empty | Clear "Search files" | The list is back | 3 s |
| 56 | Error | Run `chmod 000 ~/agi-qa-files/code/sub/a.txt` | Terminal is ready for the next command | 10 s |
| 57 | Error | Open it | A failure in the pane with "Try again". Not settled by code: write the words | 10 s |
| 58 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 59 | Offline | Click a file | The bar reads "is reconnecting" and no text of a file not opened before shows. Write the words in the pane | 15 s |
| 60 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 61 | Offline | Run `chmod 644 ~/agi-qa-files/code/sub/a.txt` | Terminal is ready for the next command | 60 s |
| 62 | Offline | Click "a.txt" in the list | The text "one", after "Try again" if the old failure still shows | 60 s |
| 63 | Refresh | Reload | The panel and the open file are back | 20 s |

### Pass

Files listed, previewed, found, edited and attached as said, and an outside change was never overwritten without the warning.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the file's name and `cat` of it.

### Reset

1. Run `git -C ~/agi-qa-files/code checkout -- . && rm -rf ~/agi-qa-files/code/sub ~/agi-qa-files/code/notes.md ~/agi-qa-files/code/big.txt` and move the oddly named file to the Trash. Close the panel.

## Flow CODE-FILE-02: View other kinds of file

Covers: `dialog:agi-code/file-preview`, `panel:agi-code/attachment-file-preview`, `panel:agi-code/audio-preview`, `panel:agi-code/media-video-player`, `panel:agi-code/open-media-link`, `panel:agi-code/preview-image-content`, `panel:agi-code/pdf-viewer`, `panel:agi-code/epub-viewer`, `panel:agi-code/epub-narration`, `panel:agi-code/notebook-preview`, `panel:agi-code/binary-viewer`, `panel:agi-code/word-document`, `panel:agi-code/presentation`, `sheet:agi-code/spreadsheet`, `panel:agi-code/document-pages`, `panel:agi-code/office-viewer`

First run: to confirm

### Preconditions and visual anchors

- Start: the "Files" tab open in "code". Make files: Run `cd ~/agi-qa-files/code && cupsfilter ../notes.txt > a.pdf; textutil -convert docx -output a.docx ../notes.txt; cp ../picture.png p.png; cp ../items.csv i.csv; zip -j a.zip ../notes.txt; printf '{"cells":[{"cell_type":"markdown","metadata":{},"source":["Hi"]}],"metadata":{},"nbformat":4,"nbformat_minor":5}' > n.ipynb; say -o v.wav --data-format=LEI16@22050 hello`.
- State: the files are listed.
- Anchors: the file list; a preview area at its right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Refresh workspace files" | "p.png" is in the file list | 2 s |
| 2 | Click "p.png" | The picture with "Zoom out", "Zoom in", "Fit image", "Actual image size", "Zoom " and a percent | 10 s |
| 3 | Click "Actual image size" | The picture is shown at its own size | 2 s |
| 4 | Click "Fit image" | It changes size | 3 s |
| 5 | Click "a.pdf" | Pages with "Previous page", "Next page", "Zoom out", "Fit width", "Zoom in", "Find in PDF" and "Page 1" | 15 s |
| 6 | Click "Find in PDF" | A search field over the pages | 2 s |
| 7 | Type `VELA` | The words stand in the field | 2 s |
| 8 | Click "Next matching page" | The word is marked on its page | 5 s |
| 9 | Click "Close find" | The bar is gone | 5 s |
| 10 | Click "a.docx" | The words "The code word is VELA-74." with "Increase reading size", "Decrease reading size", "Reset reading size" | 15 s |
| 11 | Click "i.csv" | A table with "item" and "count" | 10 s |
| 12 | Click "Show source" | The two lines of the file as text | 5 s |
| 13 | Click "Show table" | The table again | 5 s |
| 14 | Click "a.zip" | "Archive contents" with "notes.txt" | 10 s |
| 15 | Click "notes.txt" | The words "The code word is VELA-74." with "Back to archive" | 10 s |
| 16 | Click "n.ipynb" | A notebook with "Hi" and "Saved outputs only. Code is never executed." | 10 s |
| 17 | Click "v.wav" | An audio player "Audio preview" with "Play recording" | 10 s |
| 18 | Click "Play recording" | The word "hello" is heard and the button reads "Pause recording" | 5 s |
| 19 | Type `QA echo [hello.txt](hello.txt)` | The words stand in the box | 2 s |
| 20 | Press Return | A link "hello.txt" in the answer | 30 s |
| 21 | Click the link "hello.txt" | A dialog headed "hello.txt" with the file and "Open in panel" | 10 s |
| 22 | Click "Open in panel" | The dialog closes and the file is a tab in the right panel | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 24 | Loading | Click "a.pdf" in a fresh tab | "Loading file" or nothing but the empty pane. Not settled by code: write which | 10 s |
| 25 | Loading | Set up AGI-RESUME | The pages | 30 s |
| 26 | Repeated press | Rapid-click "Next page" | The page number rises with each press and stops at the last page, where "Next page" is greyed | 5 s |
| 27 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 28 | Session ends while idle | Click "p.png" | Not settled by code (a picture opened before may still be in the browser): write whether it shows or reads "Unable to load image." | 30 s |
| 29 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 30 | Session ends mid-action | Open "a.zip" | "Archive contents" with "notes.txt" | 30 s |
| 31 | Session ends mid-action | Set up AGI-SIGNOUT | Nothing new opens | 30 s |
| 32 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 33 | Input limits | Click "Zoom in" ten times | The percent rises with each press and never passes 800% | 5 s |
| 34 | Input limits | Run `printf 'not a pdf' > ~/agi-qa-files/code/bad.pdf` | Terminal is ready for the next command | 10 s |
| 35 | Input limits | Click "bad.pdf" in the list | A failure over the pages with "Try again". Not settled by code: write the words ("Unable to open PDF." when the reader names none) | 10 s |
| 36 | Empty | Run `touch ~/agi-qa-files/code/e.csv` | Terminal is ready for the next command | 10 s |
| 37 | Empty | Click "e.csv" in the list | An empty view with no error page. Not settled by code: write what shows | 10 s |
| 38 | Error | Click "bad.pdf" in the list | The same failure | 10 s |
| 39 | Error | Click "Try again" | The same refusal | 10 s |
| 40 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 41 | Offline | Click "a.docx" | The bar reads "is reconnecting". Not settled by code: write what the pane says | 20 s |
| 42 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 43 | Offline | Click "a.docx" in the list | "The code word is VELA-74." | 60 s |
| 44 | Refresh | Reload | The same tab and file | 20 s |

### Pass

Each file opened in its viewer or said in words that it could not, and nothing changed on disk.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the file name and size.

### Reset

1. Run `cd ~/agi-qa-files/code && rm -f a.pdf a.docx p.png i.csv a.zip n.ipynb v.wav bad.pdf e.csv`.

## Flow CODE-FILE-03: Read the changes of the project and comment on them

Covers: `menu:agi-code/diff-panel`, `panel:agi-code/diff-comment-annotation`, `panel:agi-code/diff-file-tree`, `panel:agi-code/diff-file-status`, `shortcut:agi-code/diff-toggle`

First run: to confirm

First run: seen in part, 2026-12-25. A picture shows "Changes", "vs", "default branch", the totals "+1 -0", buttons for refresh, expand, the two layouts, wrap, whitespace and file tree, and a file row "src/backoff.ts".

### Preconditions and visual anchors

- Start: a thread in "code". Run `echo two >> ~/agi-qa-files/code/hello.txt && echo new > ~/agi-qa-files/code/n.txt`.
- State: two changed files.
- Anchors: the details card line "Changes" with "+" and "-" numbers.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command D | The "Changes" panel with both files closed and the totals ("Loading changes..." first) | 10 s |
| 2 | Click a file row | Its lines show, the added line marked | 5 s |
| 3 | Click "Expand all files" | Every file is open; the button reads "Collapse all files" | 2 s |
| 4 | Click "Collapse all files" | Every file is closed | 5 s |
| 5 | Click "Changes" above the list | A list with "Changes", "Uncommitted" and "Commits"; after an agent turn also "Latest turn" and "Turn" | 5 s |
| 6 | Choose "Uncommitted" | The two changed files ("Loading uncommitted changes..." first) | 10 s |
| 7 | Click the scope button above the list | The list of scopes | 2 s |
| 8 | Choose "Changes" | "vs" and "default branch" above the list | 5 s |
| 9 | Click "default branch" | A field "Search refs..." under "Branch" | 5 s |
| 10 | Press Escape | The list closes | 2 s |
| 11 | Click "Refresh diff" | "Refreshing diff…" then the same list | 10 s |
| 12 | Click "Split diff view" | The lines show in two columns | 3 s |
| 13 | Click "Stacked diff view" | The lines show in one column | 3 s |
| 14 | Click "Enable line wrapping" | Long lines wrap; the button's words are "Disable line wrapping" | 3 s |
| 15 | Click "Hide whitespace changes" | The button's words are "Show whitespace changes" | 3 s |
| 16 | Click "Show file tree" | A tree at the side with "Collapse all folders" and "Expand all folders" | 3 s |
| 17 | Click the plus beside a changed line (or drag over lines) | A box "Comment on lines " with "Add a comment…", "Cancel", "Comment" | 5 s |
| 18 | Type `check this` | The words stand in the field | 2 s |
| 19 | Click "Comment" | A comment chip in the message box, "Delete comment" on it | 5 s |
| 20 | Click "Delete comment" | It is gone | 3 s |
| 21 | Look for "Hide test files" | Not shown: no test file changed | 3 s |
| 22 | Press Command D | The panel closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 24 | Loading | Press Command D | "Loading changes..." stays; never "+0 -0" as a fact | 10 s |
| 25 | Loading | Set up AGI-RESUME | The files | 30 s |
| 26 | Repeated press | Type a comment | The words stand in the field | 2 s |
| 27 | Repeated press | Rapid-click "Comment" | One comment | 5 s |
| 28 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 29 | Session ends while idle | Click "Refresh diff" | The bar reads "This browser was signed out" and the list does not change | 30 s |
| 30 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 31 | Session ends mid-action | Open a comment with `half` | The comment box opens | 30 s |
| 32 | Session ends mid-action | Set up AGI-SIGNOUT | No comment is added | 30 s |
| 33 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 34 | Input limits | Press Command D | The "Changes" panel | 10 s |
| 35 | Input limits | Click the plus beside a changed line | The comment box | 5 s |
| 36 | Input limits | Type `<b> 😀 سلام` | The characters stand in the box | 2 s |
| 37 | Input limits | Click "Comment" | The comment shows the characters as text | 5 s |
| 38 | Empty | Run `git -C ~/agi-qa-files/code stash -u` and refresh | "No net changes in this selection." | 10 s |
| 39 | Error | Run `git -C ~/agi-qa-files/code stash pop`, `touch ~/agi-qa-files/code/.git/index.lock` | Terminal is ready for the next command | 20 s |
| 40 | Error | Click "Refresh diff" | The two changed files still show | 20 s |
| 41 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 42 | Offline | Click "Refresh diff" | A failure in words or the offline banner | 15 s |
| 43 | Offline | Set up AGI-AGAIN | The bar goes by itself and the page works again | 60 s |
| 44 | Offline | Run `rm ~/agi-qa-files/code/.git/index.lock` | The list loads | 60 s |
| 45 | Refresh | Reload | The same scope and layout | 20 s |

### Pass

The panel showed exactly what `git status` shows, and a comment went to the message box and nowhere else.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add `git -C ~/agi-qa-files/code status --short`.

### Reset

1. Run `rm -f ~/agi-qa-files/code/.git/index.lock && git -C ~/agi-qa-files/code checkout -- . && rm -f ~/agi-qa-files/code/n.txt`.

## Flow CODE-FILE-04: Use the terminal

Covers: `sheet:agi-code/thread-terminal`, `shortcut:agi-code/terminal-toggle`, `shortcut:agi-code/terminal-new`, `shortcut:agi-code/terminal-close`, `shortcut:agi-code/terminal-split`, `shortcut:agi-code/terminal-split-vertical`, `shortcut:agi-code/terminal-next`, `shortcut:agi-code/terminal-previous`

First run: to confirm

First run: seen in part, 2026-12-25. Pictures show the terminal at the bottom with buttons for split, new, close and hide, and a list "Single" "Terminal 1".

### Preconditions and visual anchors

- Start: a thread in "code".
- State: no terminal open.
- Anchors: the second of the three buttons at the top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Command J | A terminal at the bottom in the project folder | 10 s |
| 2 | Type `pwd` | The words stand in the field | 2 s |
| 3 | Press Return | A line that ends in `agi-qa-files/code` | 5 s |
| 4 | Click the split button ("Split Terminal Horizontally") | Two terminals side by side, a list "Terminal 1" and another | 10 s |
| 5 | Click the other split button ("Split Terminal Vertically") | A third, stacked | 10 s |
| 6 | Press Command D with the cursor in a terminal | A fourth terminal in the group | 10 s |
| 7 | Press Command Shift D with the cursor in a terminal | No fifth terminal; the split buttons read "max 4 per group" | 5 s |
| 8 | Click the plus ("New Terminal") | A new terminal group | 10 s |
| 9 | Press Command Shift ] | The next terminal has the cursor | 5 s |
| 10 | Press Command Shift [ | The one before has the cursor | 5 s |
| 11 | Press Command N in the terminal | BLOCKED in Chrome (a new window); in an app a new terminal | 3 s |
| 12 | Right-click words you selected with the mouse | "Add to chat", "Copy", "Paste", "Select all" | 3 s |
| 13 | Click "Copy" | The menu closes | 2 s |
| 14 | Click "Paste" | The words appear at the prompt and are not run | 5 s |
| 15 | Click "Add to chat" after selecting words | A chip with those lines in the message box | 5 s |
| 16 | Run `seq 1 500` in it | Terminal is ready for the next command | 10 s |
| 17 | Scroll up | "Jump to latest" shows | 10 s |
| 18 | Click "Jump to latest" | The end is in view and the button is gone | 5 s |
| 19 | Press Command F | A field "Find in terminal" | 3 s |
| 20 | Click the bin ("Close Terminal") | A question "Close terminal" with its name, "This stops the running process and clears its history." and "Confirm" | 5 s |
| 21 | Click "Confirm" | That terminal is gone | 5 s |
| 22 | Press Command W with the cursor in a terminal | BLOCKED in Chrome | 3 s |
| 23 | Click the x ("Hide Terminal") | The panel closes; Command J brings it back with its output | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 24 | Loading | Set up AGI-PAUSE | Within 30 seconds a bar above the message box reads "is reconnecting" after the machine name, with "Retry now" | 40 s |
| 25 | Loading | Press Command J | A terminal area with no prompt | 10 s |
| 26 | Loading | Set up AGI-RESUME | The prompt appears | 30 s |
| 27 | Repeated press | Press Command J five times fast | Open, with one terminal | 5 s |
| 28 | Session ends while idle | Set up AGI-SIGNOUT | A bar above the message box reads "This browser was signed out" and "Pair it again to go on. What you typed stays here.", with "Pair again" and no "Reconnect". The page stays | 30 s |
| 29 | Session ends while idle | Type `echo no > /tmp/agi-qa-no` then Return | `ls /tmp/agi-qa-no` finds nothing | 30 s |
| 30 | Session ends mid-action | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 31 | Session ends mid-action | Type `echo half` without Return | The words stand in the field | 2 s |
| 32 | Session ends mid-action | Set up AGI-SIGNOUT | The command does not run | 30 s |
| 33 | Input limits | Set up AGI-SIGNIN | The app opens at its first page, with no bar above the message box | 30 s |
| 34 | Input limits | Paste 2,000 letters `a` | The words stand in the field | 2 s |
| 35 | Input limits | Press Control C | The line wraps and is cancelled | 10 s |
| 36 | Input limits | Run `echo '<b> 😀 سلام'` | Printed as text | 5 s |
| 37 | Empty | Close every terminal with "Close Terminal" and "Confirm" | The terminal area closes | 30 s |
| 38 | Error | Run `false; echo $?` | The line says 1 and nothing else | 5 s |
| 39 | Offline | Set up AGI-STOP | Within 30 seconds a bar above the message box reads "is reconnecting", with "Retry now" | 40 s |
| 40 | Offline | Type `ls` then Return | No output appears and the bar reads "is reconnecting" | 15 s |
| 41 | Offline | Set up AGI-AGAIN | The prompt takes a new command | 60 s |
| 42 | Refresh | Reload | Terminals and their output are back while the server ran on | 20 s |

### Pass

Commands ran only when Return was pressed, in the project folder, and each close and hide did one thing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Add the last lines of the terminal.

### Reset

1. Close every terminal and run `rm -f /tmp/agi-qa-no`.

## Needs more than this Mac

These cannot be produced here. When one shows, write where.

- A sound tab or a device: "Mute tab", "Unmute tab", "Mute ", "Unmute ", "Device tab name". An HTML file: "Open file in preview browser".
- Other files: "Play video", "Play ", "Retry video", "Retrying…", "Previous slide", "Next slide", "Previous chapter", "Next chapter", "Read aloud", "Pause narration", "Video preview", "Audio preview", "Previous rows", "Next rows", "… columns", "Pause recording", "Unavailable", "Recording playback position", "Discard recording", "Audio unavailable. Open the file or retry playback.", "Retry ".
- A very large change or test files: "Partial diff preview", "This file is too large to show in full. Counts include all changes.", "Retry loading diff", "Hide test files", "Show test files".
- Other words: "Retry loading folder", "Refresh failed. Retry", "Parent folder", "Latest turn", "Open commit " and a code, "All repositories", "Remote", "No matching refs.", "Use remote version of " a name, "Diff layout", "Copy preview", "Preparing file…", "Remove from draft".
- Also " Click to retry." after the reason of a failed file search, and "Preview " with the name of an attached sound or picture.
