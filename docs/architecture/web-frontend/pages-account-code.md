# Account pages: Code

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page describes the Code tab of the website: the start page, the list, a chat that works in a cloud environment, its
files, changes, terminal and permissions, sharing, and the security scan. The last part describes the pages under `/dev`
that developers use to look at parts of the product.

It does not own which program is behind the name AGI Code, where work runs and what a plan includes
([agi-code.md](../agi-code.md)), the message box and the cards it shares with a normal chat
([pages-chat-message-box.md](pages-chat-message-box.md)), or the test steps
([docs/qa/code](../../qa/code/web-code-home-and-session.md)). How each statement is known is explained in
[pages-account.md](pages-account.md#how-to-read-it).

The example build has no cloud environments and no GitHub app. So the start page, its menus and the refusals are Seen; a running
chat, its changes and its files are Read. A run with a sandbox and a test repository would settle them.

## Who draws the tab

`/code` is drawn by `CodeTab` in `apps/web/features/code`; `/chat/code` is an old address that redirects to it. In a browser the tab always
shows `CloudCodePage`. In AGI Desktop, `CodeTab` decides between it and the separate AGI Code window (`AgiCodeSurface`): with the window on,
this page only keeps its place, a waiting screen, and the switch back to Home. In Desktop the same component also lists chats that run on the
person's computer; those parts have names that start with `Local` and are not described here.

A person without a plan for Code sees "AGI Code is on paid plans", a sentence with the plan that has it, and "Upgrade" (Read,
`planUpgradeRequired`). When new chats are switched off for the whole service, a card right above the message box says so and says that
earlier chats stay (Seen); the box is off and the choices around it still open.

## The start page

Seen at 1440 and 390, dark.

The frame is the one of Home, with the switch at the top of the list on Code. The list has "New chat", "Search", "Scheduled",
"Artifacts" and "More"; "More" holds "Plugins", "Your computer", "Use the terminal", "Open in the editor extension", "Work with local
code", and "Edit sidebar", which decides what stands outside of it. Below is the list **Cloud** with a filter: search, state, internet access,
sorting, and "Clear filters".

At the right, "What should we work on?" stands above the message box, in the middle of the page. On a phone the box is at the foot and the
words in the row under it become icons.

| Control             | Opens                                                                                                                                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Choose a repository | A panel of 320 px: search, the person's repositories, "No repository", or an address and a branch by hand. A chosen repository shows its branches. If GitHub is not connected or not configured, one sentence says which, and what still works         |
| Cloud, no internet  | Where it runs. "Local" is named with "AGI Desktop app only" and the download. "Cloud" has three levels of internet access, each with a sentence. "Edit environment" opens a window with the same levels, more addresses, and which agent does the work |
| The model           | A panel of 640 px with search, favourites and the models, by keyboard or number key. It says that in the cloud each model sets its own reasoning                                                                                                       |
| The permission      | "Ask first", "Ask for changes", "Routine actions", the same three as in a chat and valid for the whole account; and "Plan", which reads and proposes without changing anything                                                                         |
| The plus            | "Add connectors"                                                                                                                                                                                                                                       |
| Send                | Starts the task and opens the chat. Three dots beside it offer "Send and stay here", which starts it in the background                                                                                                                                 |

Rules a person meets here:

- A repository needs internet access to code sites, so choosing one raises the level from "No internet" by itself, and the panel says so
  before.
- "Full internet" asks for a box to be ticked that names what it allows.
- An agent of another company may need the person's own key. The field says that the key stays in the sandbox and is not stored in the account.
- The words in the box survive a visit to GitHub, which opens in a new tab.

### First run

A person who has never used Code sees a card in place of the greeting (`CodeFirstRunWizard`): what it is, the command that signs in the
terminal with "Copy", and GitHub. The last step can be skipped, and the card does not return. Read; the example account had been
through it or is not offered it while new chats are off.

## The list of chats

Chats are grouped under their repository; those without one stand under "No repository". A group "Needs you" at the top holds chats that wait for an
answer, "Archived" those that were put away. A row has a title, a state and three dots with "Rename", "Share", "Archive" and "Delete". On hover it shows
more about the chat. Closed chats are hidden until the filter asks for them. Read; empty it says "Chats you start show up here." (Seen).

## A chat in the cloud

`/code/[sessionId]`, Read. Three columns at most: the list, the transcript with its box, and one side.

```mermaid
flowchart LR
  S["Send"] --> P["Preparing: container, repository, agent"]
  P -->|"failed"| F["The step that failed, in words, and Run this task again"]
  P --> W["Working: one live line and the steps"]
  W -->|"needs a yes"| A["Card with the command in place of the box"]
  A -->|"Allow or Deny"| W
  W --> D["Answer, changed files, next step"]
  D --> W
  D --> C["Closed or archived: readable, no box"]
```

- **The first row** has the title, three dots ("Chat actions"), "Changes" with the number of lines, and "Share". The three dots hold artifacts, terminal,
  rename, a short or full view of the steps, sharing, the security scan, the environment, archive, close and delete.
- **The transcript** shows tasks at the right and answers at the left, in a column as wide as a chat's. Above an answer a group of steps unfolds: reading,
  editing, commands with their exit code. "Verbose" shows all of them. Failed steps are named and not hidden in the group. Under an answer stand copy, read
  aloud and "Run this task again".
- **Files that were changed** stand under the answer as a chip with added and removed lines, and an undo that asks first and names the files.
- **The box** can be written in while AGI works; Enter keeps the words until the task is done, and Escape stops the task.
- **A permission** takes the place of the box, not a window over the page. The card "Run this command?" shows the command exactly, one or two facts about it,
  "Deny", "Allow" and a menu with less common answers. The keys for yes and no work only when the person is not typing and not in the first moment after the
  card appears, so a key meant for something else never answers it (`ApprovalPrompt`).
- **Under the box** stand the repository, the branch and the internet level. They cannot be changed in a running chat, and the environment window says so.
- A chat that does not exist or was deleted says so in place of the transcript.

### The side: changes and files

**Changes** (`CodeChangesPanel`) lists the changed files with their state and a difference for each. A file can be left out of the commit, or its changes thrown
away, which asks first and cannot be undone. Then: a message and "Commit and push"; "Create pull request"; the state of its checks and review with a refresh; "Continue in VS
Code"; and the terminal with the commands AGI ran and a field for one's own. The panel can be widened.

It also says the most important limit of the page: files that were not pushed are deleted after a time without use (`FILES_KEPT_HOURS`). Without a repository there is
nothing to push to, and the sentence says to download instead.

**The file pane** (`CodeSessionFilePane`) opens a file from the transcript or the tree, read only, in tabs, with copy path, download and full width. While a task runs
files open when it is done, and the pane says that.

### Ending a chat

| Action  | What stays                       | Question                                                                                                                                            |
| ------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Archive | Everything; it can be taken back | None                                                                                                                                                |
| Close   | The transcript, to read          | "The environment and its files are destroyed. Uncommitted work is lost and the chat cannot be reopened."                                            |
| Delete  | Nothing                          | "The transcript, every command it ran and its approvals go with it. Nothing here can be recovered." An open chat has to be closed or archived first |

## Sharing a chat

The window "Share chat" offers private, team and public, each with a sentence. Public means anyone who is signed in to AGI. A warning says that a chat can contain code
and credentials. Making it private again asks first and says that the old link stays closed for good.

`/code/shared/[token]` shows such a chat to its reader: title, repository, who shared it, when, and the transcript without any control. Read; an unknown link says "This
shared chat is not available."

## Security scan

`/code/[sessionId]/security`, Read. A page of its own for the repository of a chat: folder, model and effort, and a box that must be ticked before source files are sent to a
model. The result lists findings by severity with the reason, the code, how it was checked and a proposed fix. "Approve fix" asks first and names the file, the branch and the
pull request; "Dismiss" asks too. Without a repository the page says what is missing.

## Narrow windows

- Below 900 px the list is a drawer. At 900 px and less the changes panel stands under the transcript in place of beside it. Below 640 px the greeting is 24 px in place of 28. Seen, except
  for the changes panel.
- The transcript never becomes narrower than 380 px beside a panel.
- Buttons and rows grow to 44 px for a finger, and what appears on hover is always shown on a touch screen.
- Reduced motion takes the turning arrows away.

## Keyboard

| Keys                                                 | Does                                                                                                                   | Known               |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Command K, Command Shift F, Command B, Command slash | Command menu, search, the list, the list of keys, as on every page with the list                                       | Seen                |
| Command Shift O                                      | A new chat on Home, not a new Code chat: it leaves Code                                                                | Seen                |
| Enter; Shift Enter                                   | Sends; a new line. While a task runs, Enter keeps the words until it is done                                           | Read                |
| Command Enter                                        | On the start page: starts the task in the background and stays                                                         | Read                |
| Escape                                               | Stops the running task while the caret is in the box. It does not bring the caret into the box, as it does in the chat | Seen for the second |
| Command Enter; Escape                                | On a permission question: Allow; Deny. Not while the person is typing, and not in the first moment                     | Read                |
| Tab in an empty box                                  | Takes the suggested next step into the box                                                                             | Read                |
| Up, Down, Enter, Escape                              | In the menu of `/` commands. In the model panel a digit picks a row and a letter goes to the search                    | Read                |
| Control and backtick                                 | Shows or hides the terminal of the open chat (`code-terminal-toggle` in the registry, `useShowTerminal`)               | Read                |

## Known limits

- **At exactly 900 px the list is gone and its button too.** `CloudCodePage.module.css` hides the list with `max-width: 900px`, while the shell opens it from 900
  (`SHELL_LIST_MIN_WIDTH`). One pixel more or less, and the list or its button is there. Seen.
- **The keys for a new chat leave Code.** Command Shift O opens a new chat on Home, while **New chat** in the list of Code starts a Code chat and shows these very keys (`newChatShortcutLabel` in `CodeRail`). Seen.
- **Two words for one thing.** The Code tab calls its work a chat everywhere, and the security scan calls it a session ("Back to session", "Open this session on a
  GitHub repository"). Read.
- **Deleting files that were not pushed is not announced beforehand.** The panel states the limit, but nothing warns a person before the time is over
  (`WEB-CODE-IDLE-WORK-DELETED-24H-01`).
- **Saved environments and turns that outlive the page** are partly built; see the state table in [agi-code.md](../agi-code.md#state-of-each-2026-12-26).
- **`CloudCodePage` holds nearly the whole tab in one file**, cloud and local together. Read its regions before you change it.

## Developer previews

Six pages under `/dev` draw parts of the product with made-up data, so that a developer can look at them or a test can photograph them. They exist only outside a production
build: `apps/web/app/dev/layout.tsx` answers "not found" otherwise (Seen: 404). They have no entry anywhere.

| Route                       | Draws                                                                            |
| --------------------------- | -------------------------------------------------------------------------------- |
| `/dev/agi-code-prompts`     | The questions and permission cards of Code, one state for each value of `?view=` |
| `/dev/inline-toolcall-demo` | The rows for tool calls and the web search card                                  |
| `/dev/mockup-fidelity`      | The small pictures of the apps that the public pages show, next to each other    |
| `/dev/renderer-probe`       | The text renderer of answers                                                     |
| `/dev/rich-blocks-probe`    | Long cards for writing and email inside a scrolling transcript                   |
| `/dev/token-probe`          | A block for each colour, radius and shadow token, read by a check                |

## Related documents

- [agi-code.md](../agi-code.md): the programs called AGI Code, their state and their permissions.
- [docs/qa/code/web-code-changes-and-share.md](../../qa/code/web-code-changes-and-share.md): changes, sharing and the scan, step by step.
- [trust-boundaries.md](../trust-boundaries.md): what may leave a sandbox.
- [design-system.md](design-system.md): the sizes and colours used here.
