# Chat pages: search, modes, shared chats, Library and smaller pages

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page specifies what belongs to the chat but is not the conversation, its message box or its side
panel: finding things, the ways to have a different kind of chat, chats and artifacts shown to other
people, and the pages under `/chat` that open in the same frame. The words Seen, Read and Unverified are
explained on [`pages-chat.md`](pages-chat.md#how-to-read-it). Projects, scheduled tasks and agents
are pages of their own, specified in [`pages-account-work.md`](pages-account-work.md).

## Search

Command Shift F or **Search** in the list. Known: Seen. Component: `GlobalSearchDialog`. Test steps:
`docs/qa/chat/search-palette-and-shortcuts.md`.

A dialog of 672 px near the top of the window with a field, **Filters**, and one row of kinds: **All**, **Artifacts**,
**Chats**, **Code**, **Projects**, **Scheduled**. It starts at two letters and shortly after the last key.

| State                | What a person sees                                                                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nothing typed        | The recent searches with **Clear**, which asks first, or a sentence that they will be listed here                                                   |
| Searching            | A ring                                                                                                                                              |
| Found                | "Found 2 results (1 conversation, 1 project)", then rows with title, date, what matched (chat title, own message, reply, file) and the words marked |
| Nothing found        | **No results found** and what to try                                                                                                                |
| Failed, switched off | **Search could not be completed**, or **Search unavailable**                                                                                        |

**Filters** opens the kind of message, two dates and archived chats, and counts how many are set. A result
opens the chat at that message with the words marked. In AGI Desktop the row also has **Local Code**, which searches
titles on this device only.

**The command menu** (Command K) is a second, faster way for actions: 576 px, a field and the groups **Quick actions**,
**Recents**, **Actions** and **Preferences** (`apps/web/shared/components/CommandPalette/`). Typing also finds chats, projects
and files. It holds every page of the list, the settings, the models and the switch between light and dark.
Seen.

**Find in this chat** (Command F) is described with the conversation, and the list of keys (Command slash) with
[the keyboard](pages-chat.md#keyboard).

## Share a chat

Known: the dialog Seen, everything after **Create public link** Read. Component: `ShareConversationDialog`. Test
steps: `docs/qa/chat/share-and-continue.md`.

A dialog of 512 px. It says what is shared before anything happens: "a read-only copy of the chat as it is
now. Later messages aren't added." A person chooses how long the link lasts and, in a workspace, who can
open it: anyone with the link, or people of the workspace. The button names both choices, such as **Create
public link, 7 days**.

Afterwards the same dialog shows the link with a copy button, lets the person change the audience, replace
the copy by the chat as it is now, and withdraw the link. Each of these asks first and names what stops
working. A temporary chat cannot be shared.

### The shared page

`/share/[token]`, for anyone, without the list. Known: Read; the page for a link that no longer works Seen.
Component: `SharedSessionViewer`.

- A band at the top says that it is read-only and, for a visitor, offers an account.
- Title, model, who shared it (in a workspace), number of messages, when it expires, and **Open in AGI**.
- The messages in one column of 768: questions as bubbles, answers with their tables, code and cards.
  Cards cannot be used here. A link to report the content stands at the end.
- A link that expired, was withdrawn or is wrong shows "Shared conversation unavailable" and what to do.

**Open in AGI** leads to `/chat/from-share/[token]`, which names the chat, the number of messages and the
workspace the copy goes to, and copies only after **Continue in a new chat**. A visitor signs in first.

### Published artifacts

`/shared-artifact/[token]` shows one published page, document or app, at most 1024 wide, with its title,
the date, **Save a copy to my chats** and a link to report it. When the artifact uses AI, keeps data or
reads connected apps, a visitor is asked to sign in, and a signed-in person can refresh the data and manage
the apps. A person who was not invited is told so, with the address to use. Known: Read; the page for a
link that no longer works Seen. Test steps: `docs/qa/chat/shared-artifacts-and-gallery.md`.

`/share/schedules/[token]` shows a shared scheduled task: name, when it runs, its instructions and **Add to
my tasks**, which makes a copy. Known: the same.

## Temporary chat

Known: Seen before the first message. A chat that is not kept: it is not in the list, the search or the
memory, and its files stay out of the Library.

- **On:** the crossed eye in the first row of a new chat, or **Temporary chat** under **More** in the plus menu (that name Read). All
  new chats can start so by a setting (`newChatsTemporary`).
- **While on:** the first row says **Temporary**. A press explains it and holds the switch **Personalized**:
  whether the chat uses the person's profile, instructions and style.
- **What is not there:** share, pin, project, link, chat instructions, rating, Council. A connected app asks
  before every call, also where it was always allowed.
- **Off:** before the first message, the same button. Later, keeping the chat asks first and saves the messages; **End
  temporary chat** asks first and removes it for good. Read.

A model on this device makes a chat temporary too, because nothing of it may leave the device.

## Voice mode

Known: the screen without a microphone Seen, a call Unverified (it needs a microphone and a voice service).
Components: `VoiceModeSurface` and its neighbours in `apps/web/features/chat/components/Voice/`. Test steps:
`docs/qa/chat/voice-mode.md`.

The sound bars in an empty message box, or Command Shift Y, replace the message box by the voice screen. It
stays in the same chat: what is said becomes messages of this chat.

| Place             | What is there                                                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| First row         | **Voice** and the button "Voice settings": voice, thinking, language, pace                                                                |
| Middle            | Captions, then the orb. A press on the orb hides the text and leaves the orb alone                                                        |
| Above the row     | The name of the voice, what AGI does now, and time left when it is short                                                                  |
| Row at the bottom | "Add photos and files", a field **Type** for a written turn, the model, the microphone, **End**; camera and speaker where the browser can |

Escape or **End** leaves at once. Space in the empty field switches the microphone. A question AGI asks stands
above the row, in the same card as in a written chat.

| State                                          | What a person sees                                                                                         |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| No microphone, access refused, connection lost | A sentence that says which, and **Try again**. The way out is **End** or Escape. Seen without a microphone |
| Voice service missing                          | A sentence and **Continue in text**                                                                        |
| Minutes of the plan used up                    | **Upgrade** and **Continue in text**                                                                       |
| Paused                                         | The call is closed and uses nothing, with **Resume**                                                       |
| Another call is open in this chat              | Whether to continue that one                                                                               |

## The chat for visitors

`/chat` without a session, while the switch `guest.chat` is on and a rate limit store answers
(`isGuestChatAvailable`); otherwise the address leads to sign-in. Known: Read. The example treats every
visitor as signed in, so the page could not be opened there; that needs an instance with real sign-in and
the switch on. Component: `GuestChat` (`apps/web/features/chat/guest/`). Test steps: `docs/qa/chat/guest-chat.md`.

It is a small page of its own without the list, menus or side panel:

1. A row with the mark, **Log in** and **Sign up for free**.
2. The same question as on the start page, and first a field for the age, because the service is for adults.
3. A message box with words, Send and Stop only, and under it how many messages a day are possible and the
   terms. After the first message the box moves to the bottom and the line counts what is left.

Messages are not kept: a reload starts anew. A failed answer offers **Retry**; when the day's messages are
used, the box says so and offers an account.

## Quick ask

`/quick-ask` and `/quick-ask/[sessionId]` are the same chat without list, greeting, title menu and side
panel. AGI Desktop opens them in a small window by a keyboard shortcut. Before the first message only the
message box stands in the middle. In a chat a first row of 40 px has **Open full chat** and "New chat". Seen in
a browser tab; the desktop window is Unverified here.

`/quick-ask/write` is the Quick Write panel AGI Desktop on a Mac lays over another app while a person holds a key
to dictate there or asks for text. In a browser it only says so. Read; what it does over other apps is in
[its spec](../../specs/desktop-global-voice/spec.md).

## All chats and tasks

`/chat/chats`. Known: Seen. Component: `ChatsAndTasksList`. Test steps:
`docs/qa/chat/chats-list-and-conversation-menu.md`.

Title 28 px; at its right **Select**, a filter (**All**, **Chats**, **Tasks**) and **New**; under it a search by title;
then one row for each chat with its name and when it was last used, and "Needs you", "Running" or "Unread"
where true. **Select** puts a box before each row and a bar with **Move to project**, **Archive** and
**Delete**, which asks first. More chats load at the end of the list. When nothing matches, the page says
whether older chats were searched too.

## Library

`/chat/library`. Known: Seen with three projects and no files; the file actions and the viewer Read.
Components: `LibraryView` in `apps/web/features/library/components/`, around the shared one in
`packages/ui/unified-chat/src/components/library/LibraryView.tsx`. Test steps: `docs/qa/library/`.

Everything the account uploaded or AGI made. From top to bottom:

1. **Library**, how much of the file storage is used, and **New** with **Upload file** and **New project**.
2. A search by name.
3. **All**, **Images**, **Videos**, **Documents**, **Artifacts** as tabs; **Uploads** and **Generated files** as
   a second filter; at the right the order (**Modified**, **Name**, **Size**, **Type**), **Recently
   deleted**, and grid or list.
4. The projects as folders, then the files: four columns on a wide window, three from 640 px, two on a phone. The
   list view is a table that scrolls sideways when it must.

A file opens in a viewer over the page with zoom, download and a field "Ask about this file", which starts a
chat with it. Its menu has **Download**, **Add to chat**, **Open chat** or **Open project** where it comes
from one, **Remix** for a picture, **Add to project**, **Share link** and **Delete**. Deleted files wait in
**Recently deleted** and can be restored there for the time that page names; a project's file has no such
place. Pictures and videos that are still being made stand in a section of their own at the top, with cancel and retry.

`/chat/images` and `/chat/artifacts` lead here, with the matching filter set. A storage that is full, a
failed upload and a failed list each say so above the files with a way to go on.

## Other pages in the same frame

All of them stand beside the same list, with a title of 28 px, in one centred column of at most 1024 px (`PageFrame`,
[pages-account-work.md](pages-account-work.md#what-the-pages-share)). The address of each, with what it needs, is in
[`routes-chat.md`](../../generated/web-frontend/routes-chat.md).

| Page                                      | What it is for                                                                                                                                                                                        | What was seen                                          |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **Study** `/chat/study`                   | A form: subject, how to work on it (learn, practise, revise), what is known already, a project as material. **Start studying** opens a chat; a line in it says that study mode is on and can be ended | The form; a session Read                               |
| **Sites** `/chat/sites`                   | The apps published from artifacts, as cards with a picture, the address and who can open them                                                                                                         | The empty page                                         |
| **A site** `/chat/sites/[token]`          | **Visit**, **Edit in chat**, copy link; a settings tab for name, audience and withdrawal, and a data tab                                                                                              | "This site is not available"                           |
| **Live artifacts** `/chat/live-artifacts` | Artifacts that read connected apps; each can refresh when opened or only when asked, or stop                                                                                                          | The empty page with **New live artifact**              |
| **Finances** `/chat/finance`              | Balances, spending and transactions of connected banks, read only                                                                                                                                     | "Connecting Bank accounts needs setup by the operator" |
| **Health** `/chat/health`                 | The way into the Health space (below). In the list only where it is offered                                                                                                                           | "Health is not available yet."                         |
| **Computer** `/chat/computer/[agentId]`   | The cloud computer of an agent, with **Take over** and **Return control**                                                                                                                             | "This computer cannot be opened"                       |
| **Open an agent** `/chat/agents/[id]`     | Opens the chat with this agent, or makes it, and leaves                                                                                                                                               | "This agent cannot be opened"                          |

Each page has its own words for loading, for being empty and for a failed read; a failed read always offers to
try again.

### The Health space

`/chat/health` makes the space on the first visit and leads to it at once; the space is a project, so everything else happens on
`/chat/projects/[id]` ([a project](pages-account-work.md#a-project)). Read; the example answers "Health is not available yet."

- It cannot be shared: there is no share button, and a `?share=1` address does nothing (`isHealthSpace` in the page of the project).
- Under the title stands what is different: "Health stays out of your other chats, and only uses models that keep chats out of
  training.", with a link **Connect health records**.
- Its settings end with **Delete Health** instead of deleting a project. The question says that the chats, files and memories are gone
  for good and that connected health records stay connected until they are disconnected.
- Where it is not offered the page gives one of three reasons: not available yet, only in the United States, or only in the personal
  account (`UNAVAILABLE_COPY` in `HealthSpaceLanding.tsx`). A failed opening has **Try again**.

## Known limits

- `/chat/finance` is in no menu. It is reached by its address and from the message after a bank was
  connected (`FINANCE_PAGE_HREF`).
- Two pages list chats in different ways: search finds words inside messages, `/chat/chats` finds titles.
- The guest chat, a voice call, a shared chat with content and a published artifact could not be opened in the
  example. They were read, and `docs/qa/` holds the steps that would show them.

## Related documents

- [`pages-chat.md`](pages-chat.md), [`pages-chat-message-box.md`](pages-chat-message-box.md),
  [`pages-chat-side-panel.md`](pages-chat-side-panel.md)
- [`information-architecture.md`](information-architecture.md): which menu leads where.
- `docs/architecture/desktop.md`: the windows of AGI Desktop that show these pages.
- `docs/security/security.md`: what a shared link gives away and how it ends.
