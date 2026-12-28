# Chat pages: frame, start page and conversation

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page specifies the signed-in chat as it is built: the frame around it, the list at the left, the
start page, the first row of a chat and the conversation itself. It is the first of four pages about the
chat. It does not own the decisions behind the frame
(`docs/decisions/2026-12-27-frame-of-the-chat.md`), the way an answer is produced on the server
([`chat-turn-pipeline.md`](../chat-turn-pipeline.md)) or the test steps for each control (`docs/qa/chat/`).

| Page                                                     | Holds                                                                                                                       |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| This page                                                | Frame, list, start page, first row and title menu, questions and answers, states, keyboard, phone, known limits             |
| [`pages-chat-message-box.md`](pages-chat-message-box.md) | The message box and its menus, files, voice input, waiting messages, notices above it, the question that takes its place    |
| [`pages-chat-side-panel.md`](pages-chat-side-panel.md)   | The side panel and its tabs, full view, the overview, side chats, files and artifacts, Deep Research, Council               |
| [`pages-chat-other-views.md`](pages-chat-other-views.md) | Search, commands, temporary chat, voice mode, guest chat, shared chats, quick ask, all chats, Library and the smaller pages |

The facts of each address (sign-in, boundaries, page file) are generated in
[`routes-chat.md`](../../generated/web-frontend/routes-chat.md).

## How to read it

- **Seen** means: looked at on 2026-12-27 in the finished build with the example account, at 1440 and
  390 px, and at 768, 860, 1024 and 1280 px where the layout changes. Most of it was in dark; the start page, a
  chat, the side panel, the model catalogue and the Council setup also in light, with the same layout.
- **Read** means: from the code only.
- **Unverified** means: neither. No model answers in the example, so everything that happens while an
  answer runs is Read or Unverified here. The browser tests in `apps/web/e2e/`
  cover parts of it.
- **Seen, simulated** means: seen in the running app while the browser was given a made-up reply for one
  request, such as an error or a waiting question. No data was changed for it.
- Words in **bold** are the words on the screen. A name in quotation marks is what a screen reader says
  where no word is shown.
- Sizes are in CSS pixels. Colours are tokens of `packages/ui/design-tokens/src/chat.css`; what they mean
  is in [`design-system.md`](design-system.md).

## What builds it

`/chat` and `/chat/[sessionId]` render the same thing, `WebChatRoot`
(`apps/web/features/chat/components/WebChatRoot.tsx`), which loads `WebChatPage`
(`apps/web/features/chat/pages/WebChatPage.tsx`) in the browser only. The first message of a new chat
therefore does not rebuild the page: the address changes, the message box stays the same element and
slides to the bottom in 200 ms (`useBoxMove`), at once when the person asked for reduced motion. While the
code of the first chat is on its way, `WebChatRoot` draws the list in `WebAppShell` with a sign of waiting beside
it, so the list does not leave the screen when a person comes from another page (Seen).

| Part of the screen         | Component                                                      | Source                                                              |
| -------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------- |
| The list                   | `Sidebar`, `SidebarTopRow`, `FoldedListRow`, `SessionItem`     | `packages/ui/ui/src/sidebar/`                                       |
| First row of the chat      | `ConversationTitleMenu`, `HeaderIconButton`, `SidePanelButton` | `apps/web/features/chat/components/`                                |
| Greeting and rows under it | `GreetingBanner`, `HomeStarters`, `HomeActiveTasks`            | `apps/web/features/chat/components/`                                |
| Conversation               | `ChatMessageList`, `MessageBubble`                             | `apps/web/features/chat/components/messages/`                       |
| Text of an answer          | `MarkdownContent`, `StreamingMarkdownContent`                  | `packages/ui/unified-chat/src/components/markdown/`                 |
| Steps of an answer         | `AgentActivityTimeline`                                        | `packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx` |
| Message box                | `ChatComposerNew`, `ComposerFooter`                            | `apps/web/features/chat/components/Composer/`                       |
| Side panel                 | `ChatSidePanel`, `OverviewColumn`                              | `apps/web/features/chat/components/side-panel/`                     |

A failure inside the conversation is caught by `ChatConversationBoundary`, which keeps the list and the
first row on the screen. A failure of the page itself reaches `apps/web/app/chat/error.tsx`. Both show
`ChatFailureNotice` (see [States](#states)).

## The frame

```text
+----------+------------------------------------------+------------------+
| list     | first row, 44 high                       | side panel       |
| 272 wide |------------------------------------------| or overview      |
|          | conversation, 736 wide in the middle     | (320 wide)       |
|          |                                          |                  |
|          | message box, 768 wide                    |                  |
|          | row under it, 28 high                    |                  |
+----------+------------------------------------------+------------------+
```

Known: Seen. The whole page is fixed to the window; only the list and the conversation scroll.

| Measure                    | Value                                                                                        | Owner                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Width of the list          | 272 as it opens, 208 to 400 by dragging, and never so wide that the chat keeps less than 640 | `packages/ui/ui/src/sidebar/width.ts`, `CHAT_KEEPS_WIDTH` in `Sidebar.tsx` |
| First row                  | 44 high in the list, the chat and the side panel                                             | `h-11` in `SidebarTopRow`, `WebChatPage` and `SidePanel`                   |
| Conversation column        | 46rem (736) with 24 at each side                                                             | `.chat-reading` in `apps/web/app/globals.css`                              |
| Lines of text in an answer | At most 42.5rem (680); tables, code and pictures use the whole 736                           | `--chat-text-width` in the same rule                                       |
| Message box                | 768: the column and 16 more at each side                                                     | `--chat-box-overhang`                                                      |
| Text of a chat             | 15 px on 24 px lines                                                                         | `--chat-type-body-size`                                                    |
| Icons in the first row     | 32 by 32 with a 16 px glyph                                                                  | `HeaderIconButton`                                                         |

**The first row never moves** (D-2026-12-27-01). The button that folds the list, the word **AGI** and the
switch **Home** and **Code** stand at the same place in Home and in Code. When the list is folded, the
same button and **New chat** stay at the left end of the first row, and the title of the chat follows
them. At 1440 px folded: button at 10, New chat at 42, title at 74. Under a finger both buttons are 44 wide,
and the icon of the first stays 26 from the edge.

## The list at the left

What the list contains and where each entry leads is in
[`information-architecture.md`](information-architecture.md#the-list). This section is about how it
behaves. Known: Seen, unless a line says otherwise. Test steps: `docs/qa/chat/sidebar-and-shell.md` and
`docs/qa/chat/chats-list-and-conversation-menu.md`.

A row is 32 high with 10 px at each side, 14 px text, an icon at 18 and its words at 44 px from the edge. A heading is
12 px and grey. A title that does not fit fades out at its end instead of ending in dots.

| Action                                        | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Press a chat                                  | It opens. A press with a modifier key opens it like any link, because every row is one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Double-press a chat                           | The name becomes a field. Enter or leaving the field saves, Escape keeps the old name. At the longest name allowed the row says so. On a chat that is not open the first press also opens it, and the field with its words stays while the page changes, and no letter typed in between is lost (`rename-draft.ts`). The chat of the first press gets the field, also when that page moves the rows before the second press (`expectSecondPress` there). Until something is typed the field follows a title that changes elsewhere, and leaving it saves nothing. Where the list is a drawer it closes with that first press, so there the menu of the row renames. Seen |
| Rest on a chat                                | After half a second a tooltip gives the whole name, the project and how long ago it was used                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| The three dots on a row                       | **Share**, **Rename**, then **Pin**, **Mark as unread**, **Move to project** (a list of projects), **Archive**, and apart from them **Delete**, which asks first                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Press a project                               | It unfolds in place to its newest chats, then **Show more**. The project of the open chat is unfolded by itself                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Icons on a project row                        | **New chat in project** and a menu: share, rename, settings, project home, pin, delete. A person who may only read the project gets fewer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Press a heading                               | The section folds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Drag a heading, or Alt and an arrow key on it | Pinned, Projects and Recents change their order. The new place is read out                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The sliders on **Recents**                    | **In one list** or **By project**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **View all**                                  | `/chat/chats`. Recents itself lists only the newest chats (`RECENTS_SHOWN` in `Sidebar.tsx`), and beyond them every chat that is open, at work or waiting for the person                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Drag the right edge                           | The width changes. Double-press sets it back. With the keyboard the edge takes the arrow keys                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Command B (Control B)                         | Folds and unfolds the list, also while the caret is in the message box. A name being edited is saved, and the keyboard goes on at the button that opens the list. Seen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

**A row says one thing at its end:** **Needs you**, a turning ring while the chat works, or **Failed**.
An unread chat is written in bold. On a touch screen the row shows its state and its
three dots at the same time. The accessible name of a row carries every one of these words.

**When the list is folded**, a small dot on its button says that a chat waits, and the accessible name
says how many ("Open list, 2 chats need you"). Read.

**When the side panel opens** and the open list, the chat and the panel do not fit beside each other, the
list folds by itself for as long as the panel is open. The person's own choice is not overwritten, and
pressing the button brings the list back (`usePanelSidebarLatch` in
`apps/web/features/chat/pages/web-chat-layout.ts`). Read.

**The foot** is 48 high: the first letter and the name of the person, the plan in grey, and a ring that
shows how much of the plan window is used, for paid plans only. The ring opens Usage in Settings. A free
account has **Upgrade** there instead. The name opens the account menu.

| State of the list             | What a person sees                                                            |
| ----------------------------- | ----------------------------------------------------------------------------- |
| Loading, nothing known yet    | Five grey bars under the heading                                              |
| No chat yet                   | **No chats yet** and **Start a new chat**                                     |
| Loading failed, nothing known | **Couldn't load chats**, the reason and **Retry**. Chats already shown stay   |
| Archived chats exist          | A row **Archived** with their number under More; it switches the list to them |
| A window at most 700 px high  | Projects starts folded, so that Recents keeps room                            |

## The start page

Address `/chat`. Known: Seen; the starters Seen, simulated; the unfinished work Read, because nothing
runs in the example. Test steps: `docs/qa/chat/composer-new-chat.md`.

From top to bottom, in the middle of the page:

1. **The question** "What do you want to get done?" (`BrandedGreeting`), 28 px on a wide window. It is the
   same at every hour and has no name in it. In a workspace of an organization a grey line under it names
   the workspace the chat will belong to (`NewChatWorkspace`).
2. **The message box**, 96 high: two rows from the first moment, words above and buttons below.
3. **The row under it**: **Project** at the left, model and permission at the right.
4. **Rows** of 32 px under that: either starters or unfinished work, never both.

From 768 px width the top edge of the box stands 24 px above 42 percent of the height under the first row
(`START_PAGE_ABOVE_BOX_CLASS` in
`apps/web/features/chat/components/Composer/message-box.ts`). It does not move when a notice appears: the
notice takes its room from the greeting above (D-2026-12-27-04). Seen with the cost line of Council and with the notice that the person is offline.

**Starters** stand there only in a new account that has no chat yet. Three of these five show, the
first three that fit the account: **Create image**, **Help me write**, **Connect your apps**, **Summarize a file** and
**Explain a topic** (`selectHomeStarters` in
`packages/ui/unified-chat/src/lib/homeStarterDefinitions.ts`). **Create image** is among them only where a picture
model can run for this account; an answer that takes longer than three seconds leaves it out (`useHomeStarterEligibility`, `useBoundedWait`, Read). Two put the beginning of a sentence into the
box, one opens the connectors in Settings, one opens the file window and one switches the box to pictures.
They fade while the person types, and keep their place so nothing above moves.

**Unfinished work** takes that place in an account with chats: up to three rows "Continue:" and the name
of the task, each a link to its chat (`HomeActiveTasks`). The list is read again while something runs and
the window is watched. When it cannot be read, the row says so and offers **Retry**; without a connection
it stays empty, because the page says that elsewhere.

**The first row on this page** has no title. At its right end stand "Temporary chat" and "Open side
panel".

**A chat with an agent** replaces the greeting by the agent's own introduction and its conversation
starters (`AgentThreadIntro`), and the message box asks for a message to that agent. Read.

## The first row of a chat

Known: Seen. The row has a line under it as soon as the chat has messages, and starts with the title.

| Control                         | What it does                                                                                              | When it is there                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Title with three dots           | Opens the menu below. The title takes at most 60 percent of the row and fades where it is cut             | A chat with messages. While it loads a grey bar stands there                    |
| **Temporary**                   | Says that this chat is not kept and holds the switch **Personalized**                                     | A temporary chat                                                                |
| Name of an agent                | Opens the agent's tab of the side panel                                                                   | A chat with an agent                                                            |
| "Temporary chat", a crossed eye | Turns the new chat into a temporary one, or back                                                          | Only before the first message, and not in a project                             |
| "Share chat"                    | The share dialog ([other views](pages-chat-other-views.md#share-a-chat))                                  | A kept chat, while the side panel is closed and the row is at least 448 px wide |
| "Overview"                      | The column or card with what the chat made and read ([side panel](pages-chat-side-panel.md#the-overview)) | A chat with messages. A dot says that a file came since the person last looked  |
| "Open side panel"               | The side panel, always the last icon                                                                      | Always, except in voice mode and while the panel stands beside the chat         |

### The menu of the title

240 wide, rows of 30 px, with a letter at the end of a row that runs it while the menu is open.

| Row                                                     | Letter | What happens                                                                                                                                             |
| ------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pin** or **Unpin**                                    | P      | The chat moves to or from Pinned in the list                                                                                                             |
| **Mark as unread** or **Mark as read**                  | U      | Its row is written in bold, or no longer                                                                                                                 |
| **Rename**                                              | R      | The title becomes a field. Enter saves, Escape cancels, and a name the server refuses goes back to the old one                                           |
| **Copy link**                                           | C      | The address is copied, with the note that only the person can open it                                                                                    |
| **Move to project** or **Change project**               |        | A list of projects, and **Remove from project**                                                                                                          |
| **Add chat instructions** or **Edit chat instructions** |        | A dialog for instructions that hold in this chat only                                                                                                    |
| **Duplicate**                                           | D      | A new chat with the same messages                                                                                                                        |
| **Share**                                               | S      | The share dialog                                                                                                                                         |
| **Export**                                              |        | **PDF**, **Markdown** and **Word and other formats** open a dialog with format, file name and timestamps; **Copy as Markdown** and **Print** act at once |
| **Archive** or **Unarchive**                            | A      | The chat leaves the list and stays findable                                                                                                              |
| **Delete**                                              |        | Asks first                                                                                                                                               |

After a choice the focus returns to the title, so whatever the row opens hands it back there. A temporary
chat has no pin, unread, link, project, share or instructions. **Print** exists because the page draws
only the messages in view, so the browser's own print command would print only those
(`printConversation`).

## Questions and answers

Known: the look, the menus and the controls are Seen on finished messages. Everything while an answer runs
is Read. Test steps: `docs/qa/chat/transcript-and-message-actions.md` and
`docs/qa/chat/answer-blocks.md`.

**A question** is a grey bubble at the right (`--chat-user-bubble-bg`, corners 14, 10 px above and below,
16 at the sides). Text that is higher than 320 px is cut and offers **Show more**. Pictures stand under it as
squares of 96 px, other files as labelled chips.

**An answer** has no bubble and no picture of the sender. It uses the whole column. Its parts come in this order:

1. Steps, as one grey line (next section).
2. Cards that lead the answer, such as weather or a map.
3. The text, with its tables, code, formulas, diagrams and pictures.
4. Other cards, files and artifacts that were made.
5. Sources, and a line where something needs to be said, such as "Answered without a web search."
6. The row of actions.

A new question is placed near the top of the window, so its answer grows below it. While the person has
scrolled up, new text does not pull the page down; a round button "Scroll to bottom" (44 px) brings them
back. Long chats draw only the messages near the window (`ChatMessageList` with a virtual list).

### Steps of an answer

`AgentActivityTimeline` puts thinking and tools into one line that names what happens now, for example
"Searching the web", with a light that runs over the words. When the answer is complete the line reads
**Worked for** and a time, or **Thought for** and a time. Pressing it opens the list of steps: what was
searched, read and run, which app was asked, and what failed. Seen on a finished task with a search, a
page, a code run, an app that failed and a file.

| The line says                       | Meaning                                                                                                                                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What happens now                    | The answer runs                                                                                                                                                                                          |
| **Waiting for your answer**         | AGI asks something at the message box                                                                                                                                                                    |
| **Paused**, **Stopped**, **Failed** | The run ended early; a failure names its reason and offers **Retry**                                                                                                                                     |
| **Finished with errors**            | A step failed and the answer still came, and no time is known. With a time the line reads **Worked for** as usual, and only a screen reader hears "Agent activity finished with errors". Seen, simulated |

### What an answer can hold

| Block                                            | What a person can do with it                                                                                                                                                                                                                                                                                                                             | Known                                                   |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Table                                            | "Copy table", "Download as CSV", "Expand table". A wide table scrolls inside its own frame                                                                                                                                                                                                                                                               | Seen                                                    |
| Code                                             | A box with the language at the left and "Edit this code beside the chat", "Download", "Expand code" and "Copy code" at the right, 32 px each. The first opens it in the editor of the side panel. Until something is changed nothing is saved and the box stays; with the first change it is a file of the chat, and the box becomes a card of that file | Seen, also that nothing is sent before the first change |
| Web page code                                    | The same box with a still preview of the page above the code                                                                                                                                                                                                                                                                                             | Seen                                                    |
| Checklist, formula, diagram, chart, map, gallery | Drawn in place. A diagram and a picture open large                                                                                                                                                                                                                                                                                                       | Read                                                    |
| Made file                                        | A row of 56 px with name, kind, size and a download icon                                                                                                                                                                                                                                                                                                 | Seen                                                    |
| Artifact                                         | A line **Created a file** and a card, or a frame that shows the page, which open the file in the side panel                                                                                                                                                                                                                                              | Seen for code, else Read                                |
| Email or text to use elsewhere                   | A block with its own copy, edit and, where a mail app is connected, send                                                                                                                                                                                                                                                                                 | Read                                                    |
| Cards                                            | Weather, places, route, prices, news, products, quiz, recipe, steps, calculation and more (`apps/web/features/chat/components/messages/cards/`, `apps/web/features/chat/components/cards/`)                                                                                                                                                              | Read                                                    |
| Generated picture                                | Opens large with zoom; **Edit image**, share, copy, download, revise with another shape or a painted area, and arrows between versions (`ImageGenerationCard`, `ImageLightbox`)                                                                                                                                                                          | Read                                                    |
| Generated video                                  | A player. A run that was interrupted can be taken up again                                                                                                                                                                                                                                                                                               | Read                                                    |

A source in the text is a small chip with the name of the site; more than one is gathered in **Sources**
at the end of the answer, which opens the Sources view of the research tab. An answer that drew on
earlier chats says "Previous chats this answer used" and links them.

### Actions under a message

Icons of 28 px, 16 px glyphs, grey until the pointer is on them. On a touch screen they are 44 px.

| Under an answer                 | What happens                                                                                                                                                                                          |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Copy message"                  | The answer is copied; the icon becomes a tick                                                                                                                                                         |
| "Good response", "Bad response" | The rating is saved. A bad one opens a small form that asks what was wrong and can be skipped                                                                                                         |
| "Regenerate response"           | **Try again**, or **Try again with** another model of the plan. The new answer joins the old one: arrows and "2/2" lead between them                                                                  |
| "More message actions"          | Time and model, **Read message aloud**, **Pin message**, **Branch conversation from here**, **Save as document**, **Run this on a schedule**, **Save as skill**, **Report this response**, **Delete** |

| Under a question          | What happens                                                                                                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Retry from this message" | The reply is made again                                                                                                                                                                   |
| "Edit message"            | The bubble becomes a field over the whole column with **Cancel** and **Save & Retry**. Command Enter saves, Escape cancels. The new text becomes a version of its own with its own answer |
| "Copy message"            | The text is copied                                                                                                                                                                        |
| "More message actions"    | Time, **Pin message**, **Branch conversation from here**, **Delete**                                                                                                                      |

The row under the last answer is always there. Under earlier answers and under every question the icons show when the pointer or
the focus is on the message, and always on a touch screen.
Editing is off while an answer runs. **Save to project** appears for a chat in a project, **Share answer
text** where the browser can share.

**Two ways to go another way.** An edit or a new answer makes a _version_, kept in the same chat and
reached with the arrows. **Branch conversation from here** makes a _new chat_ that ends at this message
and leaves the first one as it was. Deleting asks first; with several versions it says how many messages
go with it.

### Suggestions

After some answers up to three short follow-ups stand below, each a row with an arrow, and a row that
hides them. Pressing one puts it into the message box (`FollowUpSuggestions`). They are absent while the
person types, and Settings switches them off (`followUpSuggestionsEnabled`). Read.

## States

| State                               | What a person sees                                                                                                                                                                                                                            | Known           |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| The page loads                      | The list stays and a sign turns in the middle (`apps/web/app/chat/loading.tsx`, and `WebChatRoot` for the code of the first chat)                                                                                                             | Seen            |
| The chat loads                      | Grey lines in the place of messages and a grey bar for the title, never the start page                                                                                                                                                        | Seen, simulated |
| Unknown, deleted or foreign chat    | A short message that the conversation is unavailable, and the start page                                                                                                                                                                      | Seen            |
| The chat cannot be read             | **Chat could not be displayed**, or **You are offline**, with **Try again** and **Back to chat**                                                                                                                                              | Seen, simulated |
| The site was updated meanwhile      | **Reload to continue** with **Reload page**                                                                                                                                                                                                   | Read            |
| Nothing arrived yet                 | Three grey lines, or the line of steps                                                                                                                                                                                                        | Read            |
| The answer failed                   | One red line in the place of the answer with the reason and **Retry**, such as "The model did not answer. Try again." Nothing stands above the message box                                                                                    | Seen, simulated |
| A question that never got an answer | A notice above the message box, "This message was not answered. Retry to send it again.", with **Retry**. It comes when no answer row exists to carry the reason, for example in a chat that is opened again later (`resolveTurnErrorNotice`) | Seen            |
| The chat could not be made          | A notice above the message box, "Failed to create conversation", with **Retry**                                                                                                                                                               | Seen, simulated |
| Stopped by the person               | "Response stopped." under the text that had come; **Try again** when no word had come                                                                                                                                                         | Read            |
| Cut off by the length limit         | A line with **Continue**, which adds to the same answer                                                                                                                                                                                       | Read            |
| Connection lost during an answer    | What arrived is kept, with the reason and **Retry**                                                                                                                                                                                           | Read            |
| Refused for safety                  | A line that says so, with a way to report a wrong refusal                                                                                                                                                                                     | Read            |
| No usage left                       | A card in the place of the answer, or a notice above the message box with what the person can do: wait, upgrade, buy credits, use the own key (`InlinePaywallCard`)                                                                           | Read            |
| The chat is full                    | A notice that offers to continue in a new chat with a summary, or to start empty (`ContextWindowFullNotice`)                                                                                                                                  | Read            |
| Waiting for a person                | **Waiting for your answer** in the chat, the question at the message box, **Needs you** in the list ([message box](pages-chat-message-box.md#the-question-that-takes-the-place-of-the-box))                                                   | Seen, simulated |

## Keyboard

Most keys live in one registry, `CHAT_SHORTCUTS` in `packages/ui/unified-chat/src/lib/shortcutRegistry.ts`. Command and slash
(Control and slash) opens a dialog that lists them, records other keys and switches single ones off
(`KeyboardShortcutsDialog`). Four keys are outside it: Command K (`command-palette-shortcut.ts`, listed in the dialog as fixed),
Command F (`ChatMessageList`), Command semicolon and, in AGI Desktop, Command Shift B (both `side-panel-shortcuts.ts`). The dialog
does not name the last three. The registry also holds one key of Code, on
[its page](pages-account-code.md#keyboard). On a Mac the first key is Command, elsewhere Control. Known: the dialog and the
keys of the list, search, palette and find were Seen.

| Keys            | Does                                                   | Keys                    | Does                              |
| --------------- | ------------------------------------------------------ | ----------------------- | --------------------------------- |
| Command Shift O | New chat                                               | Command Shift A         | Files in the side panel           |
| Command Shift F | Search the workspace                                   | Command semicolon       | Side chat                         |
| Command K       | Command menu                                           | Command Shift K         | Choose the model                  |
| Command F       | Find in this chat                                      | Command Shift Y         | Voice mode                        |
| Command B       | Fold or unfold the list                                | Command Shift H         | Instructions for all chats        |
| Command Shift C | Copy the last answer                                   | Command Shift X         | Copy the last code block          |
| Command Shift R | Make the last answer again                             | Command Shift Backspace | Delete the chat, after a question |
| Escape          | Stop a running answer; otherwise go to the message box | Command slash           | This list of keys                 |

In the list, up and down move from chat to chat, Home and End to the first and last, Enter opens. The list
is one stop for the Tab key: Tab enters it at the open chat and leaves it again. Keys inside the message
box are on [its own page](pages-chat-message-box.md#keyboard).

**Find in this chat** is a bar 51 px high over the whole width of the chat, with a line under it: a field of 34 px, "1 of 3 matches", two
arrows and a close button. Enter goes to the next match, Shift Enter to the one before.

A screen reader hears the answer in pieces of about two seconds, always whole words, and one short sentence when
the state of the turn changes (`StreamAnnouncer`; the full list is in
[responsive-and-accessibility.md](responsive-and-accessibility.md#screen-readers)).

## On a phone

Known: Seen at 390 by 844.

- The first row holds "Open list", "New chat", the title, "Overview" and "Open side panel". **Share** moves
  into the title menu.
- The list opens as a drawer of 280 px over the page. Closing it, also with Escape, returns the focus to
  its button. The drawer takes the place of the list below 900 px, on a phone turned on its side
  (`resolveShellLayout` in `apps/web/shared/components/layout/app-shell-layout.ts`) and below 1024 px while
  the side panel is open.
- On the start page the greeting stands in the middle and the message box at the bottom edge, 8 px from
  the sides. Starters and unfinished work stand above the box.
- The notices and the box move up together above the keyboard of the phone (`BoxColumn`).
- Buttons take 44 px of touch, some by an invisible margin around a smaller icon. The message field uses 16 px text, because
  a smaller one makes the phone zoom in.

## Known limits

- The list shows only the newest chats and no dates. The dates are in the tooltip and on `/chat/chats`.
- The order of the list's sections, its width and the folded state are kept in the browser, not in the
  account (`web-settings-store.ts` and `layout-store.ts` in
  `apps/web/shared/stores/`).
- The list of keys calls the side panel's files the "artifacts panel".
- The card for a stock loads the company's logo from the address the stock service gives, so that service learns the
  address of the person (`WEB-STOCK-CARD-LOGO-THIRD-PARTY-01`). The card is off unless the service is configured. The
  icons of sources come from our own server. Read.

## When you change it

1. Change the canonical place: the list in `packages/ui/ui/src/sidebar/`, blocks of an answer in
   `packages/ui/unified-chat/`, everything else in `apps/web/features/chat/`. Code uses the same list row
   and message box, so look at `/code` too.
2. Update this page, the notes in `docs/architecture/web-frontend/routes/chat.json` and the steps in
   `docs/qa/chat/`.
3. Run `pnpm check:web-frontend-docs`, `pnpm check:qa-coverage` and the tests beside the component.

## Related documents

- `docs/decisions/2026-12-27-frame-of-the-chat.md`: why the frame looks like this.
- [`chat-turn-pipeline.md`](../chat-turn-pipeline.md) and [`agent-runtime.md`](../agent-runtime.md): what
  happens on the server.
- [`components.md`](components.md): the shared components named here.
- `docs/standards/ui-colour-and-interaction.md`: the rules of the look.
- `docs/qa/chat/`: every control, step by step.
