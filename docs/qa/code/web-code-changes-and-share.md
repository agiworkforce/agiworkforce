# AGI Code on the web: changes, pull request, terminal, sharing and security scan

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What a session produced: the changed files, commit and pull request, the file pane, sharing a session and the security scan. All of it needs a session with a cloud sandbox and a GitHub repository; without them only the refusals can be tested.

## Covers

- `menu:web/code-changes-panel`
- `panel:web/code-diff-file`
- `panel:web/code-change-chip`
- `menu:web/code-session-file-pane`
- `panel:web/code-tool-switcher`
- `dialog:web/code-share`
- `web:/code/shared/[token]`
- `panel:web/shared-code-session-page`
- `web:/code/[sessionId]/security`
- `panel:web/security-scan-page`

## Flow CODE-CHANGES-01: Review changes, commit and open a pull request

Covers: `menu:web/code-changes-panel`, `panel:web/code-diff-file`, `panel:web/code-change-chip`, `menu:web/code-session-file-pane`, `panel:web/code-tool-switcher`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/code`, in a session that changed a file, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: needs managed environments and a test repository on a test GitHub account. Never a real project. Without them every step is BLOCKED ("no sandbox").
- Anchors: "Changes" at the top of the session; the panel it opens at the right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Changes" | The panel "Changes" with "Loading changes", then the changed files with "Added", "Modified", "Deleted", "Renamed", "Untracked" or "Conflicted", or "No changes to show" | 30 s |
| 2 | Look | "Compared with HEAD" and a number, or "This branch has no commit to compare with yet." or "Detached HEAD". Each file says how many lines were added and removed, read aloud as "3 added, 1 removed" | 5 s |
| 3 | Click a file | Its difference opens; a very large one says "The diff is too large to show in full."; if git fails, "The file list is available. Git could not load the diff." | 10 s |
| 4 | Type `zzzz` in "Filter changed files" | "No changed files match this filter." | 3 s |
| 5 | Click "Widen the panel" | "Narrow the panel" is on screen | 2 s |
| 6 | Click "Narrow the panel" | The panel widens and returns | 3 s |
| 7 | Click "Changes settings" | "Show exit codes" among the choices | 3 s |
| 8 | Click "Refresh the changes" | The list loads again | 30 s |
| 9 | Click one file's box beside "Include in the commit:" to untick it | "Commits 1 of 2 changed files. The rest stay in the workspace.", with your numbers | 3 s |
| 10 | Click "Discard the changes to" on one file | "Discard these changes?" naming the file, with "The workspace goes back to the last committed version of this file, and a new file is deleted. This cannot be undone:" and "Discard changes" | 5 s |
| 11 | Click "Discard changes" | The file left the list | 30 s |
| 12 | Type `QA commit` in "Commit message" | "Commit and push" is active. Under it: "Push what you want to keep. Files you have not pushed are deleted after 24 hours without use." | 3 s |
| 13 | Click "Commit and push" | "Pushed to the repository." | 90 s |
| 14 | Click "Create pull request" | "Opening the pull request", then a link to it | 90 s |
| 15 | Click "Refresh the checks" | "Loading the checks", then "Checks passing", "Checks failing", "Checks running", "No checks reported" or "Check status is unavailable"; a finished one says "Merged", "Closed without merging", "Approved" or "Changes requested" | 60 s |
| 16 | Click "Continue in VS Code" | The browser asks to open VS Code. Cancel. Under it: "Opens it in VS Code and offers to check out its branch. Commit and push first." or "To continue in the terminal, run this in the same folder:" | 10 s |
| 17 | Click "Terminal" in the panel | The screen is ready for the next step | 2 s |
| 18 | Type `ls` in "Run a command" ("Command") | The words stand in the field | 2 s |
| 19 | Click "Run" | The command and its output are listed | 60 s |
| 20 | Click "Undo" on a change line in the transcript | "Undoing", then the change is undone, or "Could not undo" | 30 s |
| 21 | Click a file name in the transcript | A file pane with "Open file tree" or "Show file tree", "File actions", "Expand to full width" and "Close file pane" | 15 s |
| 22 | Click "Show file tree" | "Hide file tree" is on screen | 2 s |
| 23 | Click "Hide file tree" | The tree opens and closes | 5 s |
| 24 | Click "File actions" | "Download" and "Copy path" | 3 s |
| 25 | Choose "Copy path" | The path is copied | 3 s |
| 26 | Click "Expand to full width" | "Return to the transcript" is on screen | 2 s |
| 27 | Click "Return to the transcript" | Full width and back | 3 s |
| 28 | Click the tool switcher in the side panel | "Browser", "Files", "Terminal", "iOS Simulator" | 5 s |
| 29 | Click "Close file pane" | "Close the changes panel" is on screen | 2 s |
| 30 | Click "Close the changes panel" | Both closed | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 40 s |
| 32 | Loading | Click "Changes" | "Loading changes", never "No changes to show" first | 40 s |
| 33 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 34 | Repeated press | Rapid-click "Commit and push" with a message | One commit on the test repository | 90 s |
| 35 | Repeated press | Double-click "Create pull request" | One pull request | 90 s |
| 36 | Session ends while idle | Set up SESSION-REVOKED | The shared steps are done and this screen is in front again | 30 s |
| 37 | Session ends while idle | Click "Refresh the changes" | A sign-in page or a red message | 30 s |
| 38 | Session ends mid-action | Type `Half message` in "Commit message" | The words stand in the field | 2 s |
| 39 | Session ends mid-action | Set up SESSION-END | The shared steps are done and this screen is in front again | 30 s |
| 40 | Session ends mid-action | Click "Commit and push" | No commit; a sign-in page or message | 30 s |
| 41 | Input limits | Look at the panel with "Commit message" empty | "Commit and push" is inactive | 3 s |
| 42 | Input limits | Click every file's box to untick it | "Choose at least one file to commit." | 5 s |
| 43 | Input limits | Paste 2,100 letters into "Commit message" | It stops at 2,000 | 5 s |
| 44 | Input limits | Open "Changes" in a session without a repository | "This session has no repository, so there is nothing to push."; "Download what you want to keep. This session's files are deleted after 24 hours without use."; "Create pull request" explains "A pull request needs a repository and a working branch." or "A closed or archived session cannot open a pull request." | 15 s |
| 45 | Empty | Open "Changes" in a new session | "No changes to show" | 20 s |
| 46 | Error | Set up GATE-FAILING | The shared steps are done and this screen is in front again | 30 s |
| 47 | Error | Click "Refresh the changes" | A red message with "Try again" or "Dismiss" | 30 s |
| 48 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 30 s |
| 49 | Error | Click "Try again" | The list | 30 s |
| 50 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 30 s |
| 51 | Offline | Click "Commit and push" | A message; the commit text stays | 30 s |
| 52 | Offline | Set up BROWSER-ONLINE | The shared steps are done and this screen is in front again | 90 s |
| 53 | Offline | Click again | One commit | 90 s |
| 54 | Refresh | Reload | The session and its changes; nothing committed twice | 60 s |

### Pass

The panel showed what changed, discard asked first, and one press made one commit and one pull request.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the repository, branch and file.

### Reset

1. Delete the test branch and pull request on the test repository, delete the session, set up GATE-NORMAL.

## Flow CODE-SHARE-01: Share a session and read a shared one

Covers: `dialog:web/code-share`, `web:/code/shared/[token]`, `panel:web/shared-code-session-page`

First run: to confirm

### Preconditions and visual anchors

- Start: a session in Code, signed in as `team` (Set up SIGN-IN team), window 1280 by 800, gate on Normal.
- State: needs a session. Without one steps 1 to 12 are BLOCKED; steps 13 to 14 still run.
- Anchors: "Share" at the top right of the session.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Share" | "Share session" with "Who can open this session": "Private" ("Only you can open this session."), "Team" ("Members of your workspace can open it with the link.") and "Public" ("Anyone signed in to AGI can open it with the link."), a warning "It can contain private code and credentials. Check it before sharing.", "Done" | 5 s |
| 2 | Choose "Team" | "Saving who can open this session", then "Session link" with "Copy link", and "People who open the link see your name and the session as it is when they open it.", "Teammates also need GitHub access to the repository to open it." | 15 s |
| 3 | Click "Copy link" | "Link copied", or "Could not copy the link" | 3 s |
| 4 | Click "Done" | The dialog closes | 3 s |
| 5 | Set up SIGN-IN team-member in a second browser | The shared steps are done and this screen is in front again | 40 s |
| 6 | Open the link | "Opening the shared session", then the session with "Shared with your team", "You are viewing a shared session as it was when you opened it.", "Shared by", "Updated" and "Open AGI Code" | 40 s |
| 7 | Click "Open AGI Code" there | The Code page of the member | 30 s |
| 8 | Click "Share" back in the first browser | "Public" is on screen | 2 s |
| 9 | Choose "Public" | The link stays or changes; the reading page says "Shared by link" | 15 s |
| 10 | Choose "Private" | "Stop sharing this session?" with "Everyone who has the link loses access right away. Sharing it again makes a new link, and the old one stays closed." and "Stop sharing" | 5 s |
| 11 | Click "Stop sharing" | "Private" is selected | 15 s |
| 12 | Reload the link in the second browser | "This shared session is not available." | 30 s |
| 13 | Open `http://localhost:3000/code/shared/qa-nothing` | "This shared session is not available." | 20 s |
| 14 | Open the same address in a new private window | The sign-in page | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 40 s |
| 16 | Loading | Open a shared link | "Opening the shared session" | 40 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 18 | Repeated press | Rapid-click "Team" in "Share" | One link; the gate counts one change | 20 s |
| 19 | Session ends while idle | Set up SESSION-REVOKED | The shared steps are done and this screen is in front again | 30 s |
| 20 | Session ends while idle | Choose "Public" | A sign-in page or "Could not change who can open this session." | 30 s |
| 21 | Session ends mid-action | Set up SESSION-END with "Stop sharing this session?" open | The shared steps are done and this screen is in front again | 40 s |
| 22 | Session ends mid-action | Click "Stop sharing" | A sign-in page or the failure words; after signing in the link state is what the dialog shows | 40 s |
| 23 | Input limits | Look | The dialog has no field to type in | 3 s |
| 24 | Empty | Open a shared session in which nothing ran | "Nothing has run in this session yet." | 20 s |
| 25 | Error | Set up GATE-FAILING | The shared steps are done and this screen is in front again | 30 s |
| 26 | Error | Choose "Team" | "Could not change who can open this session." and the old choice stays | 30 s |
| 27 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 20 s |
| 28 | Error | Choose it again | The link shows | 20 s |
| 29 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 20 s |
| 30 | Offline | Choose "Public" | The failure words; the old choice stays | 20 s |
| 31 | Offline | Set up BROWSER-ONLINE | The shared steps are done and this screen is in front again | 20 s |
| 32 | Offline | Choose it again | It saves | 20 s |
| 33 | Refresh | Reload | The page or window is in front and has loaded | 30 s |
| 34 | Refresh | Open "Share" | The saved choice | 30 s |

### Pass

Only the chosen audience could open the link, and stopping closed it at once.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the choice and which account opened the link.

### Reset

1. Set the session to "Private", set up GATE-NORMAL and BROWSER-ONLINE.

## Flow CODE-SCAN-01: Security scan of a session

Covers: `web:/code/[sessionId]/security`, `panel:web/security-scan-page`

First run: to confirm

### Preconditions and visual anchors

- Start: a session in Code with a repository, signed in as `premium`, window 1280 by 800, gate on Normal.
- State: needs a session and a model. Without them the steps after 1 are BLOCKED.
- Anchors: "Security scan" in "Session actions"; the page with "Folder to scan" and "Scan repository".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/code/qa-no-such-session/security` | A page that says the session is not available, or an error with "Try again" and "Back to session". Write the words | 30 s |
| 2 | Click "Session actions" | "Security scan" is on screen | 2 s |
| 3 | Click "Security scan", in a session | A page with "Folder to scan" ("Whole repository"), "Model" ("Auto" or "Default"), "Effort", a box "Send source files from this repository to the scan model" and "Scan repository" | 30 s |
| 4 | Look | "Scan repository" does not start without the box ticked | 3 s |
| 5 | Click the box | "Scan repository" is on screen | 2 s |
| 6 | Click "Scan repository" | Progress, then findings or a statement that none were found | 300 s |
| 7 | Click "Approve fix" on a finding | "Fix approved", later "View pull request" | 120 s |
| 8 | Click "Dismiss" on another finding | "Dismissed" | 15 s |
| 9 | Click "Scan again" | A new run; decided findings keep their state | 300 s |
| 10 | Click "Back to session" | The session | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW | The shared steps are done and this screen is in front again | 40 s |
| 12 | Loading | Reload | A loading state, then the page | 40 s |
| 13 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 14 | Repeated press | Triple-click "Scan repository" | One scan | 300 s |
| 15 | Session ends while idle | Set up SESSION-REVOKED | The shared steps are done and this screen is in front again | 30 s |
| 16 | Session ends while idle | Click "Scan again" | A sign-in page or a message; no scan | 30 s |
| 17 | Session ends mid-action | Set up SESSION-END while a scan runs, sign in again | One scan, running or finished | 300 s |
| 18 | Input limits | Type `../<b>` in "Folder to scan" and start a scan | A refusal in words, or an empty result; nothing outside the repository is read | 60 s |
| 19 | Empty | Look before the first scan | No findings list and no error | 10 s |
| 20 | Error | Set up GATE-FAILING | The shared steps are done and this screen is in front again | 30 s |
| 21 | Error | Reload | A red message with "Try again" | 30 s |
| 22 | Error | Set up GATE-NORMAL | The shared steps are done and this screen is in front again | 30 s |
| 23 | Error | Click "Try again" | The page | 30 s |
| 24 | Offline | Set up BROWSER-OFFLINE | The shared steps are done and this screen is in front again | 30 s |
| 25 | Offline | Click "Approve fix" | A message; the finding is unchanged | 30 s |
| 26 | Offline | Set up BROWSER-ONLINE | The page works again | 15 s |
| 27 | Offline | Click "Approve fix" | One approval, not two | 60 s |
| 28 | Refresh | Reload | The last results | 30 s |

### Pass

A scan sent files only after consent, and each finding could be decided once.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the folder and the finding title.

### Reset

1. Delete the session and any pull request on the test repository, set up GATE-NORMAL and BROWSER-ONLINE.
