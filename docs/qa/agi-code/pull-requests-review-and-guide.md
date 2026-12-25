# AGI Code: reviewing a pull request, stacks and the review guide

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The "Code" and "Timeline" tabs, comments, the review form, reactions, stacks and the written review guide. The list and the actions are in `agi-code/pull-requests-list-and-detail.md`. Every flow needs a GitHub test account.

## Covers

- `menu:agi-code/pull-request-code-tab`
- `menu:agi-code/pull-request-reviewer-picker`
- `menu:agi-code/pull-request-stack`
- `menu:agi-code/pull-request-stack-popover`
- `panel:agi-code/guide-excerpt`
- `panel:agi-code/guide-rail`
- `panel:agi-code/guide-stop`
- `panel:agi-code/pull-request-comment-body`
- `panel:agi-code/pull-request-comment-form`
- `panel:agi-code/pull-request-composer`
- `panel:agi-code/pull-request-guide-tab`
- `panel:agi-code/pull-request-markdown`
- `panel:agi-code/pull-request-markdown-editor`
- `panel:agi-code/pull-request-markdown-textarea`
- `panel:agi-code/pull-request-more-replies`
- `panel:agi-code/pull-request-reactions`
- `panel:agi-code/pull-request-resolve-thread-button`
- `panel:agi-code/pull-request-review-annotation`
- `panel:agi-code/pull-request-review-form`
- `panel:agi-code/pull-request-stack-layers`
- `panel:agi-code/pull-request-timeline-tab`

## Set up for this file

Use the shared steps in the README (AGI-START, AGI-PROJECT, AGI-PAUSE, AGI-RESUME, AGI-SECOND, AGI-SIGNOUT, AGI-SIGNIN). Do AGI-SECOND before step 1 of every flow. AGI-GITHUB, AGI-CHECK and AGI-PR are written in `agi-code/pull-requests-list-and-detail.md`; do them as written there.

- **AGI-STACK.** Only for CODE-PRR-03, after AGI-PR. In the sandbox folder Run `git checkout -B qa-change-2 qa-change && printf 'three\n' >> hello.txt && git commit -am 'QA change 2' && git push -f -u origin qa-change-2 && gh pr create --base qa-change --title 'QA change 2' --body 'QA body'`.

## Flow CODE-PRR-01: Read the diff and write a comment on a line

Covers: `menu:agi-code/pull-request-code-tab`, `panel:agi-code/pull-request-review-annotation`, `panel:agi-code/pull-request-resolve-thread-button`, `panel:agi-code/pull-request-markdown-textarea`, `panel:agi-code/pull-request-more-replies`, `panel:agi-code/pull-request-comment-body`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up AGI-CHECK, then AGI-PR, then open "Pull requests" and the row "QA change".
- State: One changed file, no comment, the diff settings never changed. You are the author. Nothing in this flow sends anything to GitHub. AGI-SECOND is done.
- Anchors: The tabs "Summary", "Guide", "Timeline", "Code".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Code" | `hello.txt` with one added line "two", and "All commits" above | 30 s |
| 2 | Click the arrow of the file ("Collapse diff") | Only the file's header | 3 s |
| 3 | Click the arrow of the file ("Expand diff") | The lines again | 3 s |
| 4 | Click "Viewed" on the file | It is ticked | 10 s |
| 5 | Click "Viewed" again | The tick is gone | 10 s |
| 6 | Click "All commits" ("Diff scope: All commits") | A list with "All commits" and the commit "QA change" | 3 s |
| 7 | Press Escape | The list closes | 3 s |
| 8 | Click "Split diff view" | Under "Diff layout" the old and new lines stand side by side | 3 s |
| 9 | Click "Stacked diff view" | One column again | 3 s |
| 10 | Click "Show whitespace changes" | The button is now "Hide whitespace changes" | 5 s |
| 11 | Click "Hide whitespace changes" | It is "Show whitespace changes" again | 5 s |
| 12 | Click "Disable diff line wrapping" | The button is now "Enable diff line wrapping" (the menu of a narrow window calls it "Wrap lines") | 3 s |
| 13 | Click "Enable diff line wrapping" | It is "Disable diff line wrapping" again | 3 s |
| 14 | Click "Collapse all files" | The file is closed | 3 s |
| 15 | Click "Expand all files" | It is open | 3 s |
| 16 | Click "Show file tree" | A tree of the changed files | 3 s |
| 17 | Click "Hide file tree" | The tree is gone | 3 s |
| 18 | Hover the added line | A plus at its left | 3 s |
| 19 | Click the plus | A writing box with "Add to review" and "Add to agent" | 3 s |
| 20 | Type `QA line note @` | A list "Mention a user" opens | 10 s |
| 21 | Press Escape | The list closes and the words stay | 3 s |
| 22 | Type ` #` | A list "Reference an issue or change request"; a row in it is marked "Open issue" or "Closed issue" | 10 s |
| 23 | Press Escape | The list closes | 3 s |
| 24 | Click "Add to review" | A card "Pending. Sent when you submit the review" under the line | 5 s |
| 25 | Look at the round button at the bottom | It shows 1 and is named "Review pull request, 1 comment pending" | 3 s |
| 26 | Click "Discard this comment" | The card is gone | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 28 | Loading | Reload | Only the start screen with the logo | 20 s |
| 29 | Loading | Set up AGI-RESUME | The pull request | 30 s |
| 30 | Repeated press | Click "Code" | The diff | 30 s |
| 31 | Repeated press | Click the plus of the added line | A writing box | 3 s |
| 32 | Repeated press | Type `twice` | The word stands in the box | 2 s |
| 33 | Repeated press | Rapid-click "Add to review" | Exactly one pending card | 10 s |
| 34 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on the pull request | 30 s |
| 35 | Session ends while idle | Reload | The page "Pair with this environment" | 20 s |
| 36 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 37 | Session ends mid-action | Click the icon "Pull requests" in the sidebar | The list | 30 s |
| 38 | Session ends mid-action | Click the row "QA change" | The pull request | 10 s |
| 39 | Session ends mid-action | Click "Code" | The pending card "twice" is still under the line: it is kept in this browser | 30 s |
| 40 | Input limits | Click the plus of the added line | A writing box | 3 s |
| 41 | Input limits | Click "Add to review" | Nothing is added for an empty box | 3 s |
| 42 | Input limits | Type `<b> 😀 سلام` | The characters show as text | 2 s |
| 43 | Input limits | Click "Add to review" | A second card with those characters as text | 5 s |
| 44 | Empty | Click "Discard this comment" on the second card | It is gone | 3 s |
| 45 | Empty | Click "Discard this comment" | No card is left | 3 s |
| 46 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 47 | Error | Click "All commits" | The list, or nothing new: write which | 10 s |
| 48 | Offline | Press Escape | The diff that was loaded stays on screen | 3 s |
| 49 | Offline | Set up AGI-RESUME | The command returns without words | 30 s |
| 50 | Refresh | Reload | The same pull request and no pending card | 30 s |

### Pass

The diff read in both layouts, and a pending comment was added once, kept in the browser and thrown away.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the file and the line.

### Reset

1. Discard every pending comment and close the private window.

## Flow CODE-PRR-02: Comment, react and send a review

Covers: `panel:agi-code/pull-request-comment-form`, `panel:agi-code/pull-request-composer`, `panel:agi-code/pull-request-review-form`, `panel:agi-code/pull-request-markdown-editor`, `panel:agi-code/pull-request-markdown`, `panel:agi-code/pull-request-reactions`, `panel:agi-code/pull-request-timeline-tab`, `menu:agi-code/pull-request-reviewer-picker`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up AGI-CHECK, then AGI-PR, then open "Pull requests" and the row "QA change".
- State: No comment and no draft. You are the author, so GitHub lets you comment but not approve or request changes. AGI-SECOND is done.
- Anchors: The round button at the bottom of the pull request ("Comment on pull request").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the round button ("Comment on pull request") | A box "Comment on pull request" with the choice "Comment" and "Review" (named "Composer mode"), a field "Leave a comment" (named "Comment on this pull request"), "Close with comment" and a greyed "Comment" | 5 s |
| 2 | Type `QA comment` | The words stand in the field and "Comment" can be clicked | 2 s |
| 3 | Click "Close composer" | The box closes | 3 s |
| 4 | Click the round button | `QA comment` is still in the field | 3 s |
| 5 | Click "Comment" | "Posting...", then the box closes | 30 s |
| 6 | Click "Summary" | "Comments (1)" with `QA comment` | 30 s |
| 7 | Click the pencil on the comment ("Edit comment") | A box with "Write" and "Preview" (named "Markdown editor mode"), "Cancel" and "Save" ("Saving..." while it saves) | 3 s |
| 8 | Click "Preview" | The comment as it will look | 3 s |
| 9 | Click "Write" | The writing box again | 3 s |
| 10 | Click "Cancel" | The comment is unchanged | 3 s |
| 11 | Click the face button under the comment ("Add a reaction") | A row of faces | 3 s |
| 12 | Click the thumbs-up | A pill with the thumbs-up and 1 | 10 s |
| 13 | Click that pill | It is gone | 10 s |
| 14 | Click "Add to chat" on the comment | A toast "Added to the composer" or a new thread with the comment in its message box: write which | 15 s |
| 15 | Click "Pull requests" in the sidebar | The list | 10 s |
| 16 | Click the row "QA change" | The pull request | 10 s |
| 17 | Click "Timeline" | "Pull request opened", the commit "QA change" and your comment with "commented"; the commit is a button "View commit " with its id, and a link "Open activity on host" sits on your comment | 10 s |
| 18 | Click the round button | The composer box | 3 s |
| 19 | Click "Review" in the choice at its top | A field "Review summary" with grey "Summarize your review or add line comments" and a greyed "Submit review". There is no "Approve" or "Request changes" | 3 s |
| 20 | Type `QA review` | "Submit review" can be clicked | 2 s |
| 21 | Click "Submit review" | "Submitting...", then a toast "Review submitted" and the box closes | 30 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 22 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 23 | Loading | Reload | Only the start screen with the logo | 20 s |
| 24 | Loading | Set up AGI-RESUME | The pull request | 30 s |
| 25 | Repeated press | Click the round button | The composer box | 3 s |
| 26 | Repeated press | Click "Comment" in the choice at its top | The comment field | 3 s |
| 27 | Repeated press | Type `once` | The word stands in the field | 2 s |
| 28 | Repeated press | Rapid-click "Comment" | Exactly one comment "once" on GitHub | 30 s |
| 29 | Session ends while idle | Click the round button | The composer box | 3 s |
| 30 | Session ends while idle | Type `half typed` | The words stand in the field | 2 s |
| 31 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on the pull request | 30 s |
| 32 | Session ends mid-action | Click "Comment" | A toast "Could not post the comment" and the words stay; nothing new on GitHub | 30 s |
| 33 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 34 | Session ends mid-action | Click the icon "Pull requests" in the sidebar | The list | 30 s |
| 35 | Session ends mid-action | Click the row "QA change" | The pull request | 10 s |
| 36 | Session ends mid-action | Click the round button | `half typed` is still in the field: the draft is kept in this browser | 5 s |
| 37 | Input limits | Clear the field | "Comment" is greyed out | 3 s |
| 38 | Input limits | Type `<b> 😀 سلام` | The characters show as text | 2 s |
| 39 | Input limits | Press Command Return | "Posting...", and the comment shows the characters as text | 30 s |
| 40 | Input limits | Click the round button | An empty field | 3 s |
| 41 | Input limits | Paste 70000 letters `a` | They stand in the field | 10 s |
| 42 | Input limits | Click "Comment" | A toast "Could not post the comment" and the text is still there: GitHub takes 65536 letters | 30 s |
| 43 | Empty | Clear the field | "Comment" is greyed out | 3 s |
| 44 | Error | Type `offline note` | The words stand in the field | 2 s |
| 45 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 46 | Error | Wait 30 seconds | The words stay in the field | 40 s |
| 47 | Error | Click "Comment" | A toast "Could not post the comment" and the words stay | 30 s |
| 48 | Offline | Set up AGI-RESUME | The command returns without words | 30 s |
| 49 | Offline | Click "Comment" | "Posting...", then exactly one comment "offline note" | 30 s |
| 50 | Refresh | Reload | Every comment once | 30 s |

### Pass

Each comment, the reaction and the review reached GitHub once, and a failed post kept the words.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write what GitHub shows.

### Reset

1. Delete your test comments on GitHub and close the private window.

## Flow CODE-PRR-03: The review guide and two pull requests on top of each other

Covers: `panel:agi-code/pull-request-guide-tab`, `panel:agi-code/guide-rail`, `panel:agi-code/guide-stop`, `panel:agi-code/guide-excerpt`, `menu:agi-code/pull-request-stack`, `menu:agi-code/pull-request-stack-popover`, `panel:agi-code/pull-request-stack-layers`

First run: to confirm

### Preconditions and visual anchors

- Start: Set up AGI-CHECK, then AGI-PR, then AGI-STACK, then open "Pull requests".
- State: Two open pull requests. No guide was written. Never confirm a merge or a rebase. AGI-SECOND is done.
- Anchors: The tab "Guide".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the row "QA change 2" | The pull request, with "Stacked on qa-change" beside its branches | 30 s |
| 2 | Look for a "Stack" button in the header | It shows only when GitHub itself reports a stack. The code does not settle that for this pair: write whether it shows | 10 s |
| 3 | Click "Guide" | "No review guide yet", "A guide is a tour of the change: stops through the code in reading order, with the calls only a maintainer can make." and "Write guide" | 15 s |
| 4 | Click "Write guide" | "Writing a review guide" and "An agent is reading the change. A large one takes a few minutes. You can leave; you will be told when it is ready." | 30 s |
| 5 | Wait 90 seconds | A tour with stops, or "Could not write a review guide" with "Check the review guide model in Settings → Source control & issues.", "Technical details" and "Try again". What the test model gives is not settled: write which | 120 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 6 | Loading | Set up AGI-PAUSE | The command returns without words | 10 s |
| 7 | Loading | Reload | Only the start screen with the logo | 20 s |
| 8 | Loading | Set up AGI-RESUME | The pull request | 30 s |
| 9 | Repeated press | Click the icon "Pull requests" in the sidebar | The list | 30 s |
| 10 | Repeated press | Click the row "QA change" | The pull request | 10 s |
| 11 | Repeated press | Click "Guide" | "No review guide yet" | 15 s |
| 12 | Repeated press | Rapid-click "Write guide" | One "Writing a review guide" | 30 s |
| 13 | Session ends while idle | Set up AGI-SIGNOUT | The first tab stays on the pull request | 30 s |
| 14 | Session ends mid-action | Reload | The page "Pair with this environment" | 20 s |
| 15 | Session ends mid-action | Set up AGI-SIGNIN | The app opens | 30 s |
| 16 | Input limits | Click the icon "Pull requests" in the sidebar | The list | 30 s |
| 17 | Input limits | Click the row "QA change" | The pull request | 10 s |
| 18 | Input limits | Click "Guide" | The result of step 5 for this pull request, or a run still going: write which | 15 s |
| 19 | Empty | Click the row "QA change 2" | The pull request | 10 s |
| 20 | Error | Set up AGI-PAUSE | The command returns without words | 10 s |
| 21 | Error | Click "Guide" | The tab opens with no new result | 15 s |
| 22 | Offline | Click "Summary" | The description that was loaded | 5 s |
| 23 | Offline | Set up AGI-RESUME | The command returns without words | 30 s |
| 24 | Refresh | Reload | The same pull request | 30 s |

### Pass

A guide was written once or said why not, and nothing was merged or rebased.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the window size and how long you waited. Write the words of the tab.

### Reset

1. On GitHub close "QA change 2".
2. Close the private window.

## Needs more than this Mac

These cannot be produced by the steps above. When one shows, write where.

- A model that writes a guide: "Review tour", "Look closely", "Stop 1, read", "Previous stop", "Next stop" (keys K and J), "Questions to consider", "Ask an agent: ", "Ask about this stop", "Files in this stop", "Also in this stop", "Notes on this stop", "Open in Code", "Open " a file " in Code", "Add a comment…", "Ask the agent about these lines…", "Ask agent", "Loading the diff...", "This file is not in the loaded diff.", "Finish review", "This change has no files to tour.", "Reading the change...", "Written before the latest push.", "Rewrite", "Rewriting this guide. You will be told when the new one is ready.", "Could not rewrite this guide.", "Could not start a review guide".
- A stack that GitHub reports: "Stack " a number ", layer 1 of 2", "Retry stack refresh", "Merge stack", "Auto-merge stack", "Cancel stack auto-merge", "Rebase stack", "Every layer being merged must be open and ready for review.", "Checking the stack with the host…", "Loading stack…", "This pull request is no longer in a stack.", "Enable auto-merge".
- A second account: "Approve", "Request changes", "Review verdict", "Summarize your review (required to request changes)", "Changes requested", "The review could not be submitted", "The host refused the review. Your draft is still here to try again.", "Approved, before the latest commits", "Previously approved", "Review dismissed".
- A talk from another person: "Reply to this conversation", "Resolve", "Unresolve", "Resolved", "Outdated", "Fix in a thread", "Preparing...", "Load more comments", "View on host", "Show full comment", "Show less", "Overview", "Conversations not on the current diff".
- A large or changed diff: "Load diff", "Load more files", "Loading more files...", "The rest of this diff could not be loaded.", "Couldn't load this diff.", "Diff too large to display.", "No text diff for this file.", "This commit has no file changes.", "Changed", "This file has been pushed to since you marked it viewed.", "Hide test files", "Show test files", "Unchanged lines are unavailable in a file with cut lines.".
- An image or file in a comment: "Open attachment on".
- A closed or merged pull request: "Reopen with comment", "Pull request merged", "Pull request closed".
- Other timelines: "Resolved Review dismissed Outdated" (marks on a line talk), a deleted author "ghost", "Untitled commit".
- A repository with other people: "Request a review" (flow CODE-PRL-03 covers the empty list).
- Failures: "The reaction could not be saved", "Could not save the comment", "Discard pending line comments" (only with a pending comment in "Review" mode), a box before "Close with comment", "Closing...".
