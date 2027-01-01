# Chat pages: side panel, overview and what opens in them

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page specifies everything that stands beside the conversation: the side panel with its tabs, full
view, the overview, side chats, files and artifacts, Deep Research and Council. The frame and the
conversation are on [`pages-chat.md`](pages-chat.md), which also explains the words Seen, Read and
Unverified. How a research run or a council works on the server is not here
([`agent-runtime.md`](../agent-runtime.md), [`chat-turn-pipeline.md`](../chat-turn-pipeline.md)).

The rule behind it: there is one panel and one button for it, and a feature that needs room beside the
chat adds a tab, never a panel of its own (D-2026-12-27-03). What a chat made, read and is connected to
stands in the overview.

## Which one is where

| Width of the row beside the list                | Side panel                                                          | Overview                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------- |
| 960 or more                                     | Beside the chat, half of the row, 360 or more                       | A column of 320 at the right, while the side panel is shut |
| 680 or more, counting an open list as free room | Beside the chat. The list folds by itself when all three do not fit | A card of 320 under its button                             |
| Less                                            | Over the chat, at most 480 wide, on a phone the whole screen        | The same card                                              |

The numbers are `MIN_PANEL_WIDTH`, `MIN_CHAT_BESIDE_PANEL`, `OVERVIEW_WIDTH` and
`MIN_CHAT_BESIDE_OVERVIEW` in `apps/web/features/chat/components/side-panel/side-panel-place.ts`. Seen at
390 (over the chat), 768 (384 and 384), 1024 (376 and 376 beside the list) and 1440 (584 and 584).

While the panel stands beside the chat, the overview is always a card, because a third column would leave
the chat too narrow.

## The side panel

Known: Seen. Components: `SidePanel`, `ChatSidePanel` and `useSidePanel`
(`apps/web/features/chat/components/side-panel/`).

**Its first row** is 44 high, like the first row of the chat: tabs at the left, a plus for a new tab, "Full
view" and "Close side panel" at the right. The close button stands exactly where the open button stood.

| Kind of tab                 | Comes from                                                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| A file                      | A card in an answer, a file in the overview, "Edit this code beside the chat", "Open this table beside the chat" |
| **Files**                   | The new tab page                                                                                                 |
| **Side chat**               | The new tab page or Command semicolon                                                                            |
| **Research** or **Sources** | A research report, **Sources** under an answer, or **Research reports** on the new tab page                      |
| **Council**                 | **Follow along** or **Open report** in an answer                                                                 |
| The agent's name            | The header of a chat with an agent                                                                               |
| **Browser**                 | AGI Desktop only (Read)                                                                                          |

A tab is 28 high (36 under a finger) and at most 184 wide with an icon, a name and an x. It keeps its width whether it is on show or not, and under a finger the x answers in 44 by 44 px and
shows on the open tab only. Seen. A file has one tab, and a new version
of the file takes its place. A side chat that comes forward because its neighbour was closed does not take the caret. Closing the open tab moves to its neighbour, and closing the last one shuts
the panel. Each chat remembers its tabs while the page stays open. A reload starts without them, except
that a file which was open comes back (`useArtifactPanelMemory`).

**The page of a new tab** has a field to search the files of this chat, then **Files**, **Side chat** and
**Research reports**, and the newest files that were made. In AGI Desktop the field also takes a web address.

**Width.** The edge can be dragged from 360 px to 78 percent of the row, as long as the chat keeps 320 px, or moved with the arrow keys; a
double-press or Enter sets it back to half. The width is kept in the browser under `agi-side-panel`.

**Full view.** The panel takes the place of the conversation. The list stays, the message box stays at the
bottom, 560 wide, and the button reads **Exit full view**; Escape does the same. A side
chat in full view hides the message box, because it has its own. Seen.

| Keys                   | In the panel                                                  |
| ---------------------- | ------------------------------------------------------------- |
| Command Shift A        | The newest file, or Files; again to shut the panel            |
| Command semicolon      | Side chat, and again to shut it                               |
| Command Shift B        | Browser, AGI Desktop only                                     |
| Left, Right, Home, End | Move between tabs                                             |
| Delete                 | Close the tab that has the focus                              |
| Escape                 | Leaves full view; shuts the panel where it lies over the chat |

Where the panel lies over the chat it is a dialog: the page behind it is dark, Tab stays inside, and
Escape or a press beside it shuts it. Beside the chat it is a region of its own named "Side panel". After a
press in the panel the focus never falls back to the top of the page (`panel-press.ts`).

## The overview

Known: Seen as a column, as a card and on a phone. Component: `WorkSessionPanel` in
`apps/web/features/chat/components/work-session/`.

A list of short sections. Each one shows only when it has something to say:

| Section             | What it holds                                                                         |
| ------------------- | ------------------------------------------------------------------------------------- |
| **Files made**      | Every file and artifact of this chat. A press opens it as a tab; an icon downloads it |
| **Sources**         | The pages the answers used, with the icon of the site                                 |
| **Side chats**      | The side chats opened beside this chat since the page was loaded                      |
| **Connections**     | The connected apps, files and folders the chat used                                   |
| **Progress**        | The steps of the last task. It starts folded to one line such as "3 of 4 steps"       |
| **About this chat** | Created, last used, the models that answered, the number of messages                  |

A heading folds its section to one short answer at the right. Headings can be dragged, or moved with Alt
and an arrow key; the order, the folding and whether the column is open are kept in the browser. An older
chat with nothing made shows only **About this chat**.

A dot on the overview button says that a file came since the person last looked, and only for an answer
that ran while this window was open (`useFileNews`).

In AGI Desktop the last section offers **Open in a window of its own**. Read.

## Side chat

Known: the empty tab Seen, the exchange Read. Component: `SideChat`.

A second, separate chat beside the one on the screen: "A chat of its own beside this one. Neither chat
sees the other." It is for a quick question that should not disturb the main chat.

- It needs a chat to stand beside. On a new, empty chat it asks to write there first.
- Its box has one field and Send, nothing else. The model is the one chosen in the chat.
- It is kept as a normal chat in the list, except when the chat beside it is temporary or all new chats are.
- **Open as full chat** opens it in the main place; **New side chat** starts another one.
- An answer goes on while the tab is closed or another chat is open.
- When AGI asks for something there, the tab says "It waits for your answer. Open it as a full chat to
  reply." The question itself is not shown in the tab.
- A message that was not sent comes back into the field with a sentence that says so.

## Files and artifacts

An **artifact** is something the answer made that is more than text: a page, a document, a table, slides, a diagram, code, a
study set. A **file** is what a tool wrote, such as a spreadsheet. Both appear in the answer and in the overview, and open
here. Test steps: `docs/qa/chat/artifacts-panel.md` and the three files `artifact-editing*.md` beside it.

### The Files tab

Known: Seen while empty. Everything this chat made, with a search, **Download all** when there is more
than one, and a menu that starts a new document from a template. In a project the project's sources stand
under it. While there is nothing: "Files that AGI makes in this chat show up here." with **New document**.
When the browser has no room left, or saving to the account fails, a red line at the top says so.

### One file

Known: a code file Seen; the other kinds Read. Component: `ArtifactPreview` inside `ArtifactsPanel`
(`apps/web/features/chat/components/artifacts/`).

A row of 40 px, then the file:

| Place  | Control                                                                                                                                                                                                                 |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left   | "Preview" and "Source" where the kind has both, then the name. A press on the name renames it                                                                                                                           |
| Middle | The version, such as "v2/3", with arrows and a list of versions, once there is more than one                                                                                                                            |
| Right  | While the source is edited **Save** and **Cancel**; otherwise **Edit** for a document in its preview, then "Download artifact" and "More artifact actions". Every other kind that can be edited is edited from the menu |

The menu of the three dots is grouped. Seen for a code file:

| Group             | Rows                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| **Edit**          | **Edit source**                                                                                   |
| **View**          | **Comments**, **Version history**, **Full screen**; for a page also refresh and open in a new tab |
| **Share**         | **Copy contents**, **Publish**                                                                    |
| **Save**          | **Save to Library**, one **Save to project:** row for each project                                |
| **Organize**      | **Rename**, **Duplicate**                                                                         |
| **All artifacts** | **New from template**, **Download all**, **Privacy settings**                                     |

- **Editing.** A document opens in an editor with a toolbar, code in a code editor, slides and study sets in their own
  editors. Saving makes a new version; older versions can be read, compared and restored, never changed.
  A draft that was not saved stays on this device.
- **Code opened from an answer** is shown here before it is a file: it is not listed under **Files** or in the overview,
  and nothing of it is saved. The first change, opening its comments or publishing it makes it a file of the chat
  (`openCodeForEditing` and `keepOpenedCode` in `artifacts-store.ts`). Seen for the first change. The sentence "Saved to your account" stays away while the newest words are only in this browser
  and while saving fails (`isUnsavedArtifact`). Seen.
- **Asking for a change.** On a preview a person can mark a part and write what to change. It is sent as a
  message in the chat.
- **Pages run apart from the site.** A made page is shown in a frame on another address, so its code
  cannot reach the account (`SandboxedIframe`).
- **Publishing** asks first and says that anyone with the link can open it. Afterwards a bar shows the link and who can open it:
  anyone, invited people, or the workspace. The public page is on
  [other views](pages-chat-other-views.md#published-artifacts).

| State                          | What a person sees                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Being written                  | The text grows in the panel; in the answer a row says **Creating** with the name                              |
| Cut off                        | The answer says that the file may be incomplete and offers to make it again                                   |
| Changed in two windows         | A bar asks whether to keep the own version or the other one                                                   |
| Deleted elsewhere while edited | A bar asks whether to keep the edit; letting it go asks once more                                             |
| Not saved                      | **Not saved** or **Couldn't save, retrying** at the top                                                       |
| Saved for the first time       | A note at the bottom, **Saved to your account**, with a link to the privacy settings, until it is closed once |

## Deep Research

Known: the empty tab Seen; a run is Read, because no model answers in the example. Test steps:
`docs/qa/chat/tools-approvals-and-tasks.md`, flow CHAT-TOOLS-03.

```mermaid
stateDiagram-v2
    [*] --> Asking: the question needs details
    [*] --> Planning
    Asking --> Planning: Continue or Skip
    Planning --> Plan
    Plan --> Searching: Start, or the countdown ends
    Plan --> Cancelled: Cancel
    Searching --> Paused: Pause
    Paused --> Searching: Resume
    Searching --> Writing
    Writing --> Report
    Searching --> Failed
    Failed --> Searching: Retry
```

1. **Before.** A run is armed in the plus menu, or offered under an answer that would gain from it.
2. **Asking.** A card "A few details before I search" with choices and an own answer. A countdown presses
   **Skip** for a person who is away.
3. **Plan.** A card with numbered steps that can be changed, removed and added, the kind of report, its
   form, and the sources: only or never some sites, own files, a connected app. **Start** has a countdown too.
4. **Running.** The card in the chat shows what is searched and read, with **Pause** and a field that steers the run.
   The work goes on when the page is closed.
5. **Report.** A card in the chat opens it in the panel.

**The tab** has the views **Activity** (only while a run belongs to the open answer), **Sources**, **Report**
and **Library**, which holds the reports of all chats. The report has a table of contents, its sources, and
buttons to run it again, to open it as an artifact, to save it to the Library or a project, to download it as Markdown,
PDF or Word, and a field for a further question. That question goes into the chat with the report as its
ground. **Sources** under a normal answer opens the same tab at that view, and the tab is then called
**Sources**.

## Council

Several models plan, answer, review and decide as a team. Name and wording come from `interactionMode('council')`.
Test steps: `docs/qa/chat/council-setup.md` and `docs/qa/chat/council-run.md`. Components:
`apps/web/features/council/`.

**Turning it on.** Council in the plus menu puts a pill with a pair of scales into the message box and a
line above it: what it does and **Very high cost**, and once it is known what the run usually takes and where it stops.
Seen; the figures Unverified, because the example has no model for the roles. It holds for one message.

**Setting it up.** A press on the pill opens a dialog of 672 by 736, on a phone a sheet from the bottom.
Seen in light.

| Tab                   | Holds                                                                                                                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Default Council**   | Who takes part, with the model of each                                                                                                                                                                         |
| **Customize Council** | A saved or ready-made council to start from; the seven kinds of roles with **Add**, a model for each or **Chosen for you**; priority; web research, code, more specialists, **Ask me before starting**; limits |

At the foot stand the estimate, **Turn off Council** and **Use this council**. A council of one's own can be
saved, renamed and deleted.

**In the chat** (`CouncilActivity`; the finished line Seen, the rest Read):

| Moment          | What stands above the answer                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Working         | What the council does now, a clock, what it used, **Follow along**, and the agents at work with their models                                     |
| Waiting         | A card **Review the plan** or **Council paused** with the reason and the choices: approve, resume, raise the limit, finish now, stop             |
| Finished        | One quiet line such as "Council of 7 agents, 4 min" with **Open report**; with gaps or a failure it says so and may offer **Continue from here** |
| Connection lost | "Connection lost. The council keeps running."                                                                                                    |

**The tab** has **Progress** (plan and stages), **Agents** (each with its state; one can be paused, stopped or
written to), **Findings** (agreement, disagreement, checks and the limits of the answer) and **Usage**. While
it runs its foot has **Pause**, **Finish now**, **Message** and **Stop**, which asks first.

A council starts only when no answer runs, and messages sent while it works wait for it. It needs a saved
chat in the cloud: a temporary chat and a chat on this device cannot have one.

## An agent's tab and the browser

A chat with an agent has a tab with the agent's tasks, its schedules and its memory, with a switch for
memory and a delete for each entry, and for an agent with a cloud computer a way to watch it and take it over (`AgentThreadPanel`).
Read.

The browser tab exists in AGI Desktop only: back, forward, reload, an address and a menu with **Open in your own
browser** and **Allowed sites**. AGI asks before it opens a site the person has not allowed. A web page
shows no trace of it (`useBrowserTab`). Read; the desktop side is in [`desktop.md`](../desktop.md).

## Known limits

- The tabs of a chat, apart from an open file, are forgotten at a reload; the width of the panel and the order of the overview are kept.
- The overview lists only the side chats of this visit, although they are kept in the list.
- A file card opens as a tab only when its content is known to the page; otherwise a press opens its address
  in a new browser tab or downloads it.
- A made table, document or deck was not opened in this review, so their editors are described from the code
  and the test steps only.

## Related documents

- [`pages-chat.md`](pages-chat.md), [`pages-chat-message-box.md`](pages-chat-message-box.md),
  [`pages-chat-other-views.md`](pages-chat-other-views.md)
- `docs/decisions/2026-12-27-frame-of-the-chat.md`: one side panel, and how to go back.
- [`routes-chat.md`](../../generated/web-frontend/routes-chat.md): the addresses.
- `knowledge-base/20-features/`: what each capability can do on every surface.
