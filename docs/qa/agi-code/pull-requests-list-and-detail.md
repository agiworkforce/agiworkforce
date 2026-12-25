# AGI Code: the pull requests list and one pull request

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The "Pull requests" page, its filters and rows, one pull request with its actions, and a thread's linked pull requests. Code, comments, reviews, stacks and the guide are in `agi-code/pull-requests-review-and-guide.md`. Only the first flow runs without GitHub.

## Covers

- `agi-code:/pull-requests`
- `dialog:agi-code/link-pull-request`
- `dialog:agi-code/pull-request-thread`
- `dialog:agi-code/pull-request-thread-links`
- `menu:agi-code/pull-request-actions`
- `menu:agi-code/pull-request-checks-popover`
- `menu:agi-code/pull-request-detail-actions`
- `menu:agi-code/pull-request-label-picker`
- `menu:agi-code/pull-request-list-filters`
- `menu:agi-code/pull-request-summary-tab`
- `menu:agi-code/thread-pull-requests-panel`
- `panel:agi-code/pull-request-activity-unavailable-state`
- `panel:agi-code/pull-request-artifacts-tab`
- `panel:agi-code/pull-request-base-branch`
- `panel:agi-code/pull-request-copyable-code`
- `panel:agi-code/pull-request-detail-crumbs`
- `panel:agi-code/pull-request-detail-panel`
- `panel:agi-code/pull-request-diff-unavailable-state`
- `panel:agi-code/pull-request-ghosts`
- `panel:agi-code/pull-request-list-empty-state`
- `panel:agi-code/pull-request-presentation`
- `panel:agi-code/pull-request-row`
- `panel:agi-code/pull-request-speed-actions`
- `panel:agi-code/pull-request-title-editor`
- `panel:agi-code/pull-requests-column`
- `panel:agi-code/pull-requests-page`
- `panel:agi-code/pull-requests-unavailable-state`

## Set up for this file

Use the shared steps in the README (AGI-START, AGI-PROJECT, AGI-PAUSE, AGI-RESUME, AGI-SECOND, AGI-SIGNOUT, AGI-SIGNIN). Do AGI-SECOND before step 1 of every flow.

- **AGI-GITHUB.** A person, not the tester, does this once, on a macOS user that is signed in to no other GitHub account: make the test account `agi-qa-test`, its repository `agi-qa-test/agi-qa-sandbox` with a file `hello.txt`, and Run `gh auth login` as that account. Then Run `cd ~/agi-qa-files && gh repo clone agi-qa-test/agi-qa-sandbox`, and add the folder `~/agi-qa-files/agi-qa-sandbox` as a project with "Add project", "Local folder". The only projects in AGI Code are "code" and "agi-qa-sandbox".
- **AGI-CHECK.** Before every flow that uses GitHub, Run `gh auth status`. It must name `agi-qa-test` and no other account. With any other name, stop and ask a person.
- **AGI-PR.** Run `cd ~/agi-qa-files/agi-qa-sandbox && gh pr list`. When it shows an open "QA change", note its number and do nothing more. Otherwise, in that folder, Run `git checkout -B qa-change origin/main && printf 'two\n' >> hello.txt && git commit -am 'QA change' && git push -f -u origin qa-change && gh pr create --title 'QA change' --body 'QA body'` and note the number it prints.

## Flow CODE-PRL-01: The Pull requests page with no GitHub repository

Covers: `agi-code:/pull-requests`, `panel:agi-code/pull-requests-page`, `panel:agi-code/pull-requests-column`, `panel:agi-code/pull-requests-unavailable-state`, `panel:agi-code/pull-request-list-empty-state`, `menu:agi-code/pull-request-list-filters`

First run: to confirm

### Preconditions and visual anchors

- Start: The first page of the app, window 1280 by 800.
- State: The only project is "code", a folder with no GitHub address. AGI-GITHUB was not done on this Mac user.
- Anchors: "Pull requests" in the sidebar.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the icon "Pull requests" in the sidebar | A page "Pull requests" with a box "Search pull requests, or label:bug", filters and a refresh button | 10 s |
| 2 | Wait 10 seconds | The middle shows either "No pull requests" with "Pull requests from every project in this workspace appear here." and "Check again", or "Could not load pull requests" with a reason and "Retry" (pressed, the button says "Checking..." or spins). The code does not settle which: write the words | 20 s |
| 3 | Click "Filter by state" in the header | "All", "Open", "Closed" and "Merged" | 3 s |
| 4 | Press Escape | The list closes | 3 s |
| 5 | Click "Filter by involvement" in the header | "All", "Reviewing" and "Authored" | 3 s |
| 6 | Press Escape | The list closes | 3 s |
| 7 | Click "Filters" | "Draft", "Review", "Checks", "Project" ("All projects" and "code"), "Author" and "Labels" among the lines | 3 s |
| 8 | Click "Draft" | "All", "Drafts only" and "Hide drafts" | 3 s |
| 9 | Click "Review" | "All", "Approved", "Changes requested", "Review required" and "No reviews" | 3 s |
| 10 | Click "Checks" | "All", "Passing" and "Failing" | 3 s |
| 11 | Click "Author" | A box "Search authors" and "Anyone", with "No authors found" or "Couldn't search authors on the host": write which | 10 s |
| 12 | Click "Labels" | A box "Search labels" with "No labels found" or "Couldn't search labels on the host": write which | 10 s |
| 13 | Press Escape | The menus close | 3 s |
| 14 | Click "Sort pull requests" | "Merge readiness", "Blocked on me", "Recently updated", "Newest shown", "Oldest shown", "Largest shown" and "Smallest shown" | 3 s |
| 15 | Press Escape | The list closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 17 | Loading | Reload | Only the start screen with the logo | 20 s |
| 18 | Loading | Set up AGI-RESUME | The page "Pull requests" | 30 s |
| 19 | Repeated press | Rapid-click "Refresh pull requests" | One refresh: the icon turns and stops, and nothing is listed twice | 30 s |
| 20 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Pull requests"; no pairing page | 30 s |
| 21 | Session ends while idle | Click "Refresh pull requests" | No new list arrives | 15 s |
| 22 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 23 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 24 | Input limits | Click the icon "Pull requests" in the sidebar | The page | 10 s |
| 25 | Input limits | Type `<b> 😀 سلام` into "Search pull requests" | The characters show as text, in "Nothing matches “…”" or "Could not finish searching for “…”": write which | 30 s |
| 26 | Input limits | Clear "Search pull requests" | The first words are back | 5 s |
| 27 | Input limits | Paste 2000 letters `a` into the box | The title under it shows only the first 48 letters and "…" | 10 s |
| 28 | Input limits | Click "Clear search" | The box is empty | 3 s |
| 29 | Empty | Click "Filters" | The menu | 3 s |
| 30 | Empty | Click "Draft" | The three choices | 3 s |
| 31 | Empty | Choose "Hide drafts" | "Nothing under these filters" with "Widen the state, involvement or project filter to see more.", unless step 2 showed an error, which stays | 10 s |
| 32 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 33 | Error | Click "Refresh pull requests" | No new list arrives | 30 s |
| 34 | Offline | Wait 30 seconds | The page still shows its last words | 40 s |
| 35 | Offline | Set up AGI-RESUME | The command returns without words | 30 s |
| 36 | Refresh | Reload | The same page with the same filters | 30 s |

### Pass

The page said what it had or why it could not read, and every filter opened.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited.

### Reset

1. Set "Draft" back to "All" and close the private window.

## Flow CODE-PRL-02: Find a pull request and act on it from the list

Covers: `agi-code:/pull-requests`, `panel:agi-code/pull-request-row`, `panel:agi-code/pull-request-speed-actions`, `panel:agi-code/pull-requests-page`, `panel:agi-code/pull-request-list-empty-state`, `panel:agi-code/pull-request-presentation`, `menu:agi-code/pull-request-list-filters`, `menu:agi-code/pull-request-checks-popover`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up AGI-CHECK, then AGI-PR, then open the app.
- State: One open pull request "QA change". Never confirm a merge in this flow: a merge cannot be undone. AGI-SECOND is done.
- Anchors: The row "QA change" with its number and branch.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the icon "Pull requests" in the sidebar | A row "QA change" with its number | 30 s |
| 2 | Look at the status word on the row | One of "Ready to merge", "Review required", "Checks passing", "Checks running", "Checks failing" or "Your review": write which | 5 s |
| 3 | Hover the author picture on the row | "Open " the author's name "'s profile" | 3 s |
| 4 | Type `QA` into "Search pull requests" | The row stays | 30 s |
| 5 | Clear "Search pull requests" | Every open pull request | 10 s |
| 6 | Type `label:bug` | "Nothing matches “label:bug”" | 30 s |
| 7 | Click "Clear search" | The row is back | 10 s |
| 8 | Hold the Shift key | "Close" and "Merge" appear on the row; without Shift they are hidden | 3 s |
| 9 | Click "Merge" on the row while you hold Shift | A box "Merge #" the number " “QA change”?" with "Its changes go into main of agi-qa-test/agi-qa-sandbox. This cannot be undone here.", "Cancel" and "Confirm" | 5 s |
| 10 | Click "Cancel" | The box closes and the pull request is still open | 5 s |
| 11 | Click "Close" on the row while you hold Shift | A box "Close #" the number " “QA change” without merging?" with "Everyone who follows agi-qa-test/agi-qa-sandbox can see it.", "Cancel" and "Confirm" | 30 s |
| 12 | Click "Confirm" | The pull request closes and the row leaves the open list | 30 s |
| 13 | Click "Filter by state" | "All", "Open", "Closed" and "Merged" | 3 s |
| 14 | Choose "Closed" | The row "QA change" | 30 s |
| 15 | Click "Reopen" on the row while you hold Shift | A box "Reopen #" the number " “QA change”?" with "Everyone who follows agi-qa-test/agi-qa-sandbox can see it.", "Cancel" and "Confirm" | 30 s |
| 16 | Click "Confirm" | The row leaves the closed list | 30 s |
| 17 | Click "Filter by state" | "All", "Open", "Closed" and "Merged" | 3 s |
| 18 | Choose "Open" | The row "QA change" | 30 s |
| 19 | Click the row | The pull request opens beside the list | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 21 | Loading | Reload | Only the start screen with the logo | 20 s |
| 22 | Loading | Set up AGI-RESUME | The row "QA change" | 30 s |
| 23 | Repeated press | Rapid-click "Close" on the row while you hold Shift | One box "Close #" the number " “QA change” without merging?" and nothing is closed yet | 10 s |
| 24 | Repeated press | Click "Confirm" | The row closes once: GitHub shows one "closed" line for this try | 30 s |
| 25 | Repeated press | Click "Filter by state" | "All", "Open", "Closed" and "Merged" | 3 s |
| 26 | Repeated press | Choose "Closed" | One row "QA change" | 30 s |
| 27 | Repeated press | Click "Reopen" on the row while you hold Shift | The box "Reopen #" | 30 s |
| 28 | Repeated press | Click "Confirm" | The row leaves the closed list | 30 s |
| 29 | Session ends while idle | Click "Filter by state" | "All", "Open", "Closed" and "Merged" | 3 s |
| 30 | Session ends while idle | Choose "Open" | The row "QA change" | 30 s |
| 31 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on "Pull requests" | 30 s |
| 32 | Session ends mid-action | Click "Close" on the row while you hold Shift | The button is greyed out or a box opens; in both cases the pull request stays open on GitHub. Write which | 30 s |
| 33 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 34 | Input limits | Click the icon "Pull requests" in the sidebar | The row "QA change" | 30 s |
| 35 | Input limits | Type `<b> 😀 سلام` into "Search pull requests" | "Nothing matches “<b> 😀 سلام”", shown as text | 30 s |
| 36 | Input limits | Click "Clear search" | The row "QA change" is back | 10 s |
| 37 | Empty | Click "Filter by state" | "All", "Open", "Closed" and "Merged" | 3 s |
| 38 | Empty | Choose "Merged" | "Nothing under these filters" with "Check again", while the repository has no merged pull request | 30 s |
| 39 | Error | Run `gh auth logout` in Terminal | Terminal confirms the sign-out | 30 s |
| 40 | Error | Click "Refresh pull requests" | An error that names GitHub. Its words come from the server: write them | 30 s |
| 41 | Error | Run `gh auth login` in Terminal | A person signs in as `agi-qa-test` | 120 s |
| 42 | Error | Click "Refresh pull requests" | The page loads again | 30 s |
| 43 | Offline | Set up AGI-PAUSE | The command returns without words | 10 s |
| 44 | Offline | Click "Refresh pull requests" | No new list arrives | 15 s |
| 45 | Offline | Set up AGI-RESUME | The command returns without words | 30 s |
| 46 | Refresh | Reload | The same state filter | 30 s |

### Pass

The row showed what GitHub shows, a merge asked first and was not done, and closing and reopening each asked first and happened once.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write what GitHub shows.

### Reset

1. "QA change" is open and the state filter is "Open".
2. Close the private window.

## Flow CODE-PRL-03: Read one pull request and change it

Covers: `panel:agi-code/pull-request-detail-panel`, `panel:agi-code/pull-request-detail-crumbs`, `panel:agi-code/pull-request-ghosts`, `panel:agi-code/pull-request-title-editor`, `panel:agi-code/pull-request-base-branch`, `panel:agi-code/pull-request-copyable-code`, `panel:agi-code/pull-request-artifacts-tab`, `panel:agi-code/pull-request-activity-unavailable-state`, `panel:agi-code/pull-request-diff-unavailable-state`, `menu:agi-code/pull-request-summary-tab`, `menu:agi-code/pull-request-actions`, `menu:agi-code/pull-request-detail-actions`, `menu:agi-code/pull-request-label-picker`, `menu:agi-code/pull-request-checks-popover`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up AGI-CHECK, then AGI-PR, then open "Pull requests" and the row "QA change".
- State: The pull request is open with no comment, no label and no check. You are its author. AGI-SECOND is done.
- Anchors: The title "QA change" and the tabs "Summary", "Guide", "Timeline", "Code" and "Artifacts".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look at the header | "QA change", "updated" with a time, "main" and "qa-change", 1 changed file, "Check out", a merge button and three dots. The number is a link ("Open pull request #(number) on host") and a button "Collapse pull request panel" folds the panel. No "Approve": it is your own pull request | 10 s |
| 2 | Click the branch name `qa-change` ("Copy pull request branch") | "Branch name copied" | 5 s |
| 3 | Look at "Summary" | "Reviewers" None, "Labels" None, "Description" with "QA body", a closed "Checks", "Comments (0)" with "No comments yet." and "Newest first" | 10 s |
| 4 | Click "Checks" | "No checks reported." | 3 s |
| 5 | Click the sliders button beside "Comments" ("Filter comments") | "Show" with "Bot comments" and "Resolved or dismissed" | 3 s |
| 6 | Press Escape | The menu closes | 3 s |
| 7 | Click "Newest first" | The button reads "Oldest first" and is named "Show newest comments first"; "Oldest first" names it "Show oldest comments first" again when pressed | 3 s |
| 8 | Click "Oldest first" | "Newest first" | 3 s |
| 9 | Click the pencil by the description ("Edit description") | A box with "QA body", "Cancel" and "Save" | 3 s |
| 10 | Click "Cancel" | "QA body" | 3 s |
| 11 | Click "Edit title" | A field with the title, "Cancel" and "Save" | 3 s |
| 12 | Clear the title field | "Save" is greyed out | 3 s |
| 13 | Type `QA change two` | The words stand in the field | 2 s |
| 14 | Press Return | "Saving...", then the title reads "QA change two" | 30 s |
| 15 | Click "Change labels" | A list with "Search labels" and the repository's labels | 10 s |
| 16 | Press Escape | The list closes | 3 s |
| 17 | Click "Request a review" | "Nobody else has access to this repository." | 10 s |
| 18 | Press Escape | The list closes | 3 s |
| 19 | Click the three dots ("More pull request actions") | "Refresh", "Ask a question", "Explain this PR", "Write guide", "Convert to draft", the merge methods, "Open on GitHub", "Copy link", "Copy PR number" and "Close pull request". "Link to thread" is its first line. "Ask a question" says "Opens a thread that knows which PR you mean." (with a thread open: "Adds the PR to this thread's composer."), "Explain this PR" says "A walk through the diff and what to read closely.", and a line in progress reads "Opening...", "Writing guide..." or, once written, "Rewrite guide" | 5 s |
| 20 | Click "Convert to draft" | The pull request is a draft and the header offers "Ready for review" | 30 s |
| 21 | Click "Ready for review" | The merge button is back | 30 s |
| 22 | Click the three dots ("More pull request actions") | The menu | 3 s |
| 23 | Click "Close pull request" | A box "Close #" the number " “QA change” without merging?" with "Cancel" and "Confirm". Nothing is closed yet | 3 s |
| 24 | Click "Cancel" | The box goes and the pull request is open | 3 s |
| 25 | Press Escape | No menu and no box is open | 3 s |
| 26 | Double-click the merge button | One box "Merge #" the number " “QA change”?" that names `main`, the repository and in brackets how it merges. Nothing is merged yet | 3 s |
| 27 | Click "Cancel" | The box goes, the button reads "Merge" and the pull request is open. Never click "Confirm": a merge cannot be undone | 3 s |
| 28 | Click "Check out" | "In a separate worktree" with "Its own folder and thread. Nothing you have open moves." and "In this repository" with "Switches the branch you are working in." | 5 s |
| 29 | Press Escape | The menu closes | 3 s |
| 30 | Click "Timeline" | A line with your account name and "Pull request opened", the commit "QA change", and "Newest first" (named "Show oldest activity first"; the other order is "Show newest activity first") | 10 s |
| 31 | Click "Artifacts" | "No artifacts for this revision" | 30 s |
| 32 | Click "Summary" | The description | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 33 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 34 | Loading | Reload | Only the start screen with the logo | 20 s |
| 35 | Loading | Set up AGI-RESUME | The pull request "QA change two" | 30 s |
| 36 | Repeated press | Click "Edit title" | The field | 3 s |
| 37 | Repeated press | Clear the title field | The field is empty | 2 s |
| 38 | Repeated press | Type `QA rapid` | The words stand in the field | 2 s |
| 39 | Repeated press | Rapid-click "Save" | One rename: GitHub shows one "renamed" line for it | 30 s |
| 40 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on the pull request | 30 s |
| 41 | Session ends while idle | Click "Edit title" | No field opens, or "Save" is greyed out; the title on GitHub does not change. Write which | 15 s |
| 42 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 43 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 44 | Input limits | Click the icon "Pull requests" in the sidebar | The list | 30 s |
| 45 | Input limits | Click the row "QA rapid" | The pull request | 10 s |
| 46 | Input limits | Click "Edit title" | The field | 3 s |
| 47 | Input limits | Clear the title field | "Save" is greyed out | 2 s |
| 48 | Input limits | Paste 300 letters `a` | All 300 stand in the field | 3 s |
| 49 | Input limits | Click "Save" | A toast "The title could not be saved" and the field stays open with your words: GitHub takes 256 letters | 30 s |
| 50 | Input limits | Clear the title field | The field is empty | 2 s |
| 51 | Input limits | Type `<b> 😀 سلام` | The words stand in the field | 2 s |
| 52 | Input limits | Click "Save" | The title shows the characters as text | 30 s |
| 53 | Empty | Click "Summary" | "Comments (0)" with "No comments yet." | 10 s |
| 54 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 55 | Error | Click "Code" | A loading shape, or "Couldn't load this diff." with "Retry", never a claim that nothing changed: write which | 40 s |
| 56 | Offline | Set up AGI-RESUME | The command returns without words | 30 s |
| 57 | Offline | Click "Summary" | The description | 10 s |
| 58 | Refresh | Reload | The same pull request on "Summary" with the saved title | 30 s |

### Pass

Each change showed on GitHub once, a close and a merge asked for a second press, and nothing was merged.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the tab and what GitHub shows.

### Reset

1. Set the title back to `QA change`.
2. Close the private window.

## Flow CODE-PRL-04: Link a pull request to a thread and check it out

Covers: `dialog:agi-code/link-pull-request`, `dialog:agi-code/pull-request-thread`, `dialog:agi-code/pull-request-thread-links`, `menu:agi-code/thread-pull-requests-panel`, `menu:agi-code/pull-request-detail-actions`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up AGI-CHECK, then AGI-PR, then start a thread in "agi-qa-sandbox" with `QA short`.
- State: No pull request is linked to the thread. AGI-SECOND is done.
- Anchors: The right panel button at the top right of the thread.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the right panel button at the top right of the thread | A panel with tabs or a list of what to open | 10 s |
| 2 | Click "Linked items" | "No linked pull requests" with "Link pull request" | 10 s |
| 3 | Click "Link pull request" | A box "Link pull request" with "Paste a pull request URL or enter 123 / #123.", grey "Pull request URL or #42", "Cancel" and a greyed "Link" | 5 s |
| 4 | Type `abc` | "Use a pull request URL, 123, or #123." and "Link" greyed out | 3 s |
| 5 | Clear the box | "Paste a pull request URL or enter 123 / #123." | 3 s |
| 6 | Type `#` and the number of "QA change" | "Link" can be pressed | 3 s |
| 7 | Press Return | "Linking...", then the box closes and a row "QA change" reads "Linked by you" | 30 s |
| 8 | Click the three dots of the row ("Actions for #" and the number) | "Copy link", "Watch for changes" and "Unlink from thread" | 3 s |
| 9 | Click "Watch for changes" | An eye mark "Watching" on the row | 10 s |
| 10 | Click the three dots of the row | "Stop watching" | 3 s |
| 11 | Click "Stop watching" | The eye mark is gone | 10 s |
| 12 | Click "Sort pull requests" in the panel | "Number" among the orders | 3 s |
| 13 | Press Escape | The list closes | 3 s |
| 14 | Click the row | The pull request opens in the panel | 10 s |
| 15 | Click the three dots ("More pull request actions") | "Unlink from this thread" (on a pull request that is not linked the line is "Link to this thread") | 3 s |
| 16 | Press Escape | The menu closes | 3 s |
| 17 | Click "Back to this thread's pull requests" | The list with the row | 3 s |
| 18 | Click the three dots of the row | The menu | 3 s |
| 19 | Click "Unlink from thread" | "No linked pull requests" | 10 s |
| 20 | Click "New thread" for "agi-qa-sandbox" in the sidebar | An empty thread with a branch name under the message box | 10 s |
| 21 | Click the branch name | A list of branches with a search box | 5 s |
| 22 | Type `#` and the number of "QA change" into the search box | A line "Checkout pull request" with the number | 10 s |
| 23 | Click "Checkout pull request" | A box "Checkout pull request" with grey "PR URL, checkout command, or #42", "Cancel", "Local" and "Worktree", "Resolving pull request" and then "QA change" | 30 s |
| 24 | Click "Worktree" | "Preparing worktree..." (with "Local" it reads "Preparing local..."), then a thread on a copy of the branch `qa-change` | 90 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 26 | Loading | Reload | Only the start screen with the logo | 20 s |
| 27 | Loading | Set up AGI-RESUME | The thread | 30 s |
| 28 | Repeated press | Click the right panel button | The panel with "Linked items" | 10 s |
| 29 | Repeated press | Click "Link pull request" | The box "Link pull request" | 3 s |
| 30 | Repeated press | Type `#` and the number of "QA change" | The words stand in the box | 2 s |
| 31 | Repeated press | Rapid-click "Link" | One row, not two | 30 s |
| 32 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on the thread | 30 s |
| 33 | Session ends while idle | Reload | The page "Pair with this environment" | 20 s |
| 34 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 35 | Input limits | Click the thread in the sidebar | The thread | 10 s |
| 36 | Input limits | Click the right panel button | The panel | 10 s |
| 37 | Input limits | Click "Link pull request" | The box "Link pull request" | 3 s |
| 38 | Input limits | Type `#99999` | The words stand in the box | 2 s |
| 39 | Input limits | Click "Link" | A red line in the box. Its words come from the host, or "Could not link the pull request.": write them | 30 s |
| 40 | Input limits | Clear the box | "Paste a pull request URL or enter 123 / #123." | 2 s |
| 41 | Input limits | Type `<b> 😀 سلام` | "Use a pull request URL, 123, or #123." | 3 s |
| 42 | Input limits | Click "Cancel" | The box closes | 3 s |
| 43 | Empty | Look at the panel after you unlink every row | "No linked pull requests" with "Link pull request" | 10 s |
| 44 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 45 | Error | Wait 30 seconds | "Linked items unavailable" with "The thread's environment is not available." | 40 s |
| 46 | Offline | Look for a row | No pull request row shows | 3 s |
| 47 | Offline | Set up AGI-RESUME | The panel comes back | 30 s |
| 48 | Refresh | Reload | The same rows | 30 s |

### Pass

A pull request was linked, watched, unlinked and checked out, each once.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the number and the row's words.

### Reset

1. Unlink every pull request from the threads you made.
2. Delete the thread of step 24 and close the private window.

## Needs more than this Mac

These cannot be produced with one GitHub account and a new repository. When one shows, write where.

- A repository with checks: "Checks: ", "Open checks: ", "Loading checks…", "Details", "Show all", "Show less", "Unable to open check details", "Check details are out of date. Refresh the pull request to update them.".
- With comments or pending line comments: "Edit comment", "Add to chat", "Show only 10 recent conversations", "Finish review".
- A narrow window: the lines "Involvement" and "Host" inside "Filters".
- A published artifact: "Source", "Preview", "Previous", "Next". A diff the host cannot give: "Try again", "Technical details".
- A pull request found through a stack: "Dismiss from thread", "Dismissed".
- A second account: "Approve" (a box "Approve #" and the number asks first; the button reads "Approving..." while it runs), "You approved", "Already asked", "Search people with access", "Nobody with access matches that.", "Allow edits from maintainers", "Saving…", "Could not save maintainer access".
- A branch behind its base, a merge queue or auto-merge: "This branch is out-of-date with main.", "Update branch", "Update with rebase", "Merge now", "Auto-merge" and "Enable auto-merge" (a box asks first), "Disable auto-merge", "Remove from queue", "Queued (#", "Approve workflows to run", "Resolve conflicts", "Stacked on ", "Stacked pull request".
- After a merge or close: "Delete branch", "Deleting branch...", "Reconnect to delete this branch", "Revert changes" (a box asks first), "Branch deleted".
- A push while the pull request is open: "New commits were pushed. A merge or review still applies to " and "Load new commits".
- A list longer than one page: "Load more pull requests", "Narrow your search to find more pull requests.", "Updating pull requests".
- Dragging over several "Close" buttons with Shift held: a box "Close 2 pull requests?" that lists them.
- Several machines: "Server", "All servers", "Filter by host", "Filter by provider".
- A failed read after a good one: " Showing the last pull requests loaded." with "Open settings" and "Retry"; "Couldn't check stack membership" with "Retry stack lookup"; "It may be an issue rather than a pull request".
