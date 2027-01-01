# Chat pages: the message box

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page specifies the message box of the chat: its layout, its menus, files, dictation, sending and
stopping, waiting messages, the notices above it and the question that takes its place. The rest of the
chat is on [`pages-chat.md`](pages-chat.md), which also explains the words Seen, Read and Unverified.
Which models exist and what a plan includes is owned by the model catalog and the billing catalog
([`model-registry.md`](../model-registry.md), [`billing-and-pricing.md`](../billing-and-pricing.md)).

The box is `ChatComposerNew` with `ComposerFooter` under it
(`apps/web/features/chat/components/Composer/`). Its shape is in one file,
`message-box.ts`, which the Code surface reads as well, so Home and Code cannot drift apart
(D-2026-12-27-04). A project page uses the same component.

## Layout

```text
start page (96 high)                          in a chat, empty (44 high)
+------------------------------------------+  +------------------------------------------+
| Ask AGI                                  |  | +  Ask AGI                       mic  ))) |
| +                                mic ))) |  +------------------------------------------+
+------------------------------------------+    AGI can make mistakes.   model  permission
  Project                  model  permission
```

Known: Seen in dark and light.

| Part                        | Size and look                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| The box                     | 768 wide, corners 14 (`--corner-bubble`), one hairline (`--chat-border`), ground `--chat-input-bg`. No shadow                               |
| Empty, in a chat            | 44 high: plus, words, microphone and voice on one line                                                                                      |
| With words, files or a mode | The words move above the buttons. With one line 83 high                                                                                     |
| Growing                     | Up to 240 of text, then the text scrolls inside. "Expand message input" makes the field 60 percent of the window high, Escape folds it back |
| Plus, microphone, voice     | 32 by 32                                                                                                                                    |
| Send, Stop                  | 28 by 28, the only filled button: blue (`--chat-accent-primary`) when it sends, dark when it stops, grey when it is off                     |
| The row under the box       | 28 high, 8 below the box, 13 px words. No icons where the words fit; under 520 px the permission and the effort shrink to an icon           |
| Focus by keyboard           | A ring around the whole box, 2 px, 2 px away. A press with the mouse draws none                                                             |

The grey words in the field say **Ask AGI**, while an answer runs
**Add a message. It waits until this is done.**, in a chat with an agent a message to that agent, and in
picture and video mode what to describe.

The field takes the focus by itself when a page opens and when an answer ends, on a device with a mouse,
and never away from another field, a dialog, a menu or the side panel.

## The plus menu

A menu of 320 px that opens above the box and scrolls when the window is low. Known: Seen for an account
with a paid plan; the rows of AGI Desktop are Read.

| Row                    | What it does                                                                                                                            |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Add photos & files** | The file window. The row names how many files and how large they may be                                                                 |
| **Add from library**   | Unfolds to the newest files of the Library and a link to all of them                                                                    |
| **Connectors**         | Unfolds to the connected apps, each with a switch for this chat, and **Manage connectors** (**Connect an app** while none is connected) |
| **Skills**             | Unfolds to the person's own skills, and **Manage skills** (**See skills** while there are none)                                         |
| **Deep Research**      | Arms the next message; a pill with that name stands beside the plus until it is pressed again                                           |
| **Council**            | The same, with what it does and **Very high cost** under its name ([side panel](pages-chat-side-panel.md#council))                      |
| **Create image**       | The box becomes a form for a picture (below)                                                                                            |
| **More**               | Unfolds: **Create video**, **Study**, **Style**, **Output**, **Memory**, **Plugins** and **Temporary chat** (that name Read)            |

Only in AGI Desktop: **Attach from local folder**, **Attach clipboard**, **Run a local command**, **Use the
browser** and **Use this computer**. Recording a skill appears where the window can record.

**A row that cannot be used says why in place.** **Upgrade** opens the plans, **Retry** asks again when
the plan or the models could not be read, **Checking** shows while they are read, **Unavailable** means
that the deployment has no provider for it, and a greyed row has its reason under it, for example that
memory is switched off in Settings.

**Output** asks for an office file as the answer. **Style** opens a panel with **Default**, **Concise**,
**Explanatory**, **Learning** and **Formal**, and with styles of the person's own, which can be written, changed and
deleted there. An option that is on shows as a quiet word in the row under the box, with "+1" when there
is more than one.

## Model, effort and permission

Three plain words at the right end of the row under the box. They are the same in Home and Code.

**Model.** **Auto** picks a model for each message. Pressing the word opens a list of 320 px: Auto, the
free models, then one model of each maker with a word about what it is for, "More from" that maker, and
**All models**, a catalogue with search, makers at the side and filters by capability. Seen. "About"
beside a model opens a card with its family, limits, capabilities and what a typical message uses. When a
chosen model cannot do what the chat already holds, the list asks before it switches and says what would be lost. Read. A
model on this device is marked so and makes the chat a temporary one. Read.

**Effort** is there only for a model with levels: a slider from less to more thinking with a sentence for
each stop, a lock on the levels the plan does not include, a switch for thinking where the model has one,
and **Fast mode** where the provider offers it, with its extra cost. A choice made in a chat holds for
that chat and can be set back to the default. Read.

**Permission** says how AGI asks before it acts. Seen:

| Word on the row     | Meaning                                                         |
| ------------------- | --------------------------------------------------------------- |
| **Ask first**       | Every action asks                                               |
| **Ask for changes** | Reading and searching run on their own, changes ask             |
| **Routine actions** | Actions run on their own; sending, changing apps and paying ask |

The choice belongs to the account and holds for every chat and Code session; the menu says so. A
workspace can take **Routine actions** away. If saving fails, the word goes back and a message says so.

While Council is on, the model word is gone, because the council chooses its models.

**Project**, at the left end of the row on the start page only, opens a search over the projects,
**New project**, which opens the same window as the list, and **View all projects**. In a chat that place says **AGI can make mistakes.**

## Files

Known: Read. The example has no file storage to fill, and an attached file is uploaded at once. Test steps:
`docs/qa/chat/composer-drafts-queue-and-files.md`.

A file gets in through the plus menu, Command Shift U, dropping it anywhere on the page (a cover says
**Drop files here**), pasting, the Library, or an `@` name.

| Moment                   | What a person sees                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Attached                 | A small picture or a chip inside the box, above the words, with an x                                                  |
| Uploading                | Its progress on the chip. The upload starts when the file is attached; Send waits for it                              |
| Failed                   | **Upload failed** or the reason on the chip, with a way to retry. Send stays off until the file is retried or removed |
| Too many or too large    | A message names the limit (`MAX_CHAT_ATTACHMENT_COUNT` and its neighbours, read in `use-attachments.ts`)              |
| The model cannot read it | A notice that offers to remove the file, to choose a model that can, or Auto                                          |
| A long paste             | It becomes a text file with **Put it back in the message** (`LARGE_PASTE_THRESHOLD`)                                  |
| A paste that is code     | It is wrapped as a code block, with **Paste as plain text**                                                           |
| A paste over the limit   | It is kept out of the message and offered as a file, or can be discarded                                              |

The same file can be dropped on the box of a project page. In a temporary chat a file stays out of the
Library.

## Pictures and videos

**Create image** turns the row under the box into choices: a pill **Image** that ends the mode, the shape,
a style that adds words to the prompt, transparent ground, what to do with an attached picture (edit it, or paint the part
to redraw) and the picture model. **Create video** does the same with length, quality, shape, model and
an estimate of what it costs in usage. On a narrow box the words become icons. What the choices are comes
from the chosen model (`imageGenerationOptions.ts`). Known: Read; in the example the row answers "This
deployment is not ready for image generation." (Seen).

## Writing commands

**`/` at the start** opens a menu as wide as the box with three parts. Seen.

| Part                   | Entries                                                                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Commands for a message | `/search`, `/think`, and `/image` and `/code` where the model and the deployment can. They run when the message is sent; a line in the box says so |
| Commands for the chat  | `/new`, `/rename`, `/archive`, `/pin`, `/share`, `/model`, `/status` (`CHAT_SLASH_COMMANDS`). `/status` shows model, plan and usage above the box  |
| Skills                 | Suggested skills and all others. A chosen skill stands above the box as a chip                                                                     |

**`@`** opens a menu at the words with skills, projects, connected apps, files of the Library and, in the
desktop app, approved folders. Up and down move, Enter or Tab takes the entry, Escape closes. When nothing
matches, Enter still sends the message.

## Dictation

"Start voice input" replaces the words by a strip with a moving level, "Discard recording", a stop button
that puts the words into the box for editing, and a button that sends them at once. Without a microphone
the button is pale and says why. Read. The other button, "Start voice mode", is a spoken conversation
([other views](pages-chat-other-views.md#voice-mode)). It stands where Send would stand and gives its
place to Send as soon as there is something to send. Seen.

## Sending, stopping and waiting messages

Known: Read, except the off state of Send without a connection (Seen).

- **Enter** sends and Shift Enter makes a new line. A setting turns this round: then Enter makes a new
  line and Command Enter sends (`sendWithEnter`). Enter never sends while a word is still being composed,
  as in Japanese or Chinese.
- **Send is off** while the box is empty, a file uploads or failed, there is no connection, or the plan
  allows no message. A screen reader hears the reason (`SEND_REASON`); for the connection it is also on the screen.
- **While an answer runs** Send becomes **Stop**. With words in the box a grey Stop and a blue Send stand
  side by side. Escape stops as well. Pressing two different of these buttons within a moment counts as one,
  so a double press on Send does not stop the answer (`PRESS_BURST_MS`).
- **A message sent while an answer runs waits.** It stands above the box as **Queued** with its words, a
  pencil and an x, and is sent when the answer ends. A setting sends it into the running answer instead
  (`followUpBehavior`); Command Shift Enter does the other of the two for one message. In a chat with an
  agent it always goes to the running work.
- **Nothing written is lost.** The draft of each chat is kept in the browser and with the account, so it
  is there again after a reload and in another window. If two windows changed it, a dialog asks which one
  to keep (`DraftConflictDialog`). A message that could not be sent comes back into the box with its
  files. A temporary chat keeps no draft in the account.
- Close to the longest message allowed (`MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH`) a counter shows in the
  corner of the field.

## Notices above the box

Every notice of the chat stands directly above the box and is as wide as it (`NoticeCard` in
`packages/ui/ui/src/primitives/NoticeCard.tsx`): an icon, one bold sentence, at most one line more, and
the choices under it, the main one at the right. One that asks nothing has an x instead.

**Only one notice is on the screen at a time.** One that stops the person (role `alert`) hides the
others; otherwise the first in the order below wins. The rule is in `apps/web/app/globals.css` at
`.chat-notices`. On the start page notices take their room from the greeting, so the box does not move: those the box itself raises go there too (`passingNotices` and
`noticeSlot` in `ChatComposerNew.tsx`). A message from the operator stays out of sight until the page has its place for it, and never jumps. Seen.

| Notice                                                           | Choices                                                                                                                                                                    | Source                                                 |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| The last question has no answer row: not sent, or never answered | **Retry**; **Status** or **Turn on two-factor** where it applies. An answer that failed says so itself, as a red line in the conversation ([states](pages-chat.md#states)) | `WebChatPage`                                          |
| A picture or its result was not saved                            | Retry, dismiss                                                                                                                                                             | `ImageTranscriptRecoveryNotice`                        |
| The chat is full, or almost                                      | Continue with a summary, new chat, upgrade                                                                                                                                 | `ContextWindowFullNotice`                              |
| The model is no longer there                                     | Use its successor                                                                                                                                                          | `UnavailableModelNotice`                               |
| The plan's window is almost used, or used                        | **Not now**, **See plans**, notify me, buy credits                                                                                                                         | `UsageWarningBanner`, usage block in `ChatComposerNew` |
| A message from the operator                                      | What it says                                                                                                                                                               | `ProductNoticeHost`                                    |
| Some tools run without asking                                    | **Review**                                                                                                                                                                 | `AgiWorkAutonomyNotice`                                |
| Get notified when the response is ready                          | **Enable**. Shown once in a browser, for work that takes long                                                                                                              | `WebChatPage`                                          |
| Files, paste or mode do not fit together                         | Named choices, such as removing the files                                                                                                                                  | `ChatComposerNew`                                      |

Known: Read; the notice about pictures and the one without a connection are Seen. What the usage notices
say and when is in `docs/qa/chat/limits-and-upgrade-cards.md`.

## The question that takes the place of the box

When AGI needs a person, the question stands where the message box was (D-2026-12-27-05). Known: Seen,
simulated, at 1440 and 390 px, with a request to send an email. Component: `DockedApproval` around
`ToolApprovalCard` (`apps/web/features/chat/components/approvals/`).

```text
+------------------------------------------------------+
| Send this email from Gmail?          Question 1 of 2 |
| To        lena@example.com                           |
| Subject   Invoices for March                         |
| Hello Lena, ...                      (scrolls here)  |
|                                                      |
|                              [Deny] [Allow]  [ ... ] |
+------------------------------------------------------+
                                       model  permission
```

- It asks in words of the person and shows the whole content: every field, the full text, the file change.
  It is at most 60 percent of the window high; the content scrolls and the answers stay in sight.
- **Deny** and **Allow** are always visible, 32 high, 44 on a touch screen. "More answers" holds the rarer
  ones: **Allow for this task**, **Allow in this chat**, **Always allow** where the tool permits them, and **Say
  what to change**. Allowing more than once something that cannot be undone asks a second time.
- It never uses the word risk. When private data could leave AGI or something cannot be undone, a
  sentence says so.
- Several questions come one after the other, with "Question 1 of 2".
- **Say what to change** brings the message box back. The chat keeps a line **Waiting for your answer**
  with a button **Answer** that brings the question back. Sending a message closes the question.
- A person who had written something keeps it: a box with words or files stays under the question. Typing
  while the question has the focus also brings the box back with that letter in it.
- A press in the first moments after the question appeared does not count, so a press meant for something
  else cannot allow anything (`APPROVAL_SETTLE_MS`). Enter alone answers nothing. The arrow keys, Page Up, Page Down and
  Space scroll the content.
- A request can expire. A short time before, it says when; then the question leaves and the step in the
  chat says that it ran out. An answer given in another window or on a phone takes the question away here.
- If the answer did not arrive, the card says **Your answer was not sent. Try again.**

Past answers are in Settings, Capabilities, Approval history. Test steps:
`docs/qa/chat/tools-approvals-and-tasks.md`.

Other things a chat waits for are drawn inside the answer: the plan of a Deep Research run and its
questions, a plan of a council, a card that asks for a choice, and an app that must be connected first.

## Keyboard

| Keys                          | In the message box                                                               |
| ----------------------------- | -------------------------------------------------------------------------------- |
| Enter, Shift Enter            | Send, new line                                                                   |
| Command Shift Enter           | While an answer runs: send this message the other way (wait, or into the answer) |
| Up, in an empty box           | Edit the last message                                                            |
| Escape                        | Closes an open menu; then folds an expanded field; then stops the answer         |
| Command Shift U               | Add files                                                                        |
| Command Shift S               | Start or stop dictation                                                          |
| `/` and `@`                   | Commands and names; arrows, Enter or Tab, Escape                                 |
| 1 to 9 in the permission menu | Choose that row                                                                  |

## On a phone

Known: Seen at 390 by 844. The box is 374 wide, 8 px from each side. The row under it is 44 high, the
permission word becomes a shield. The text is 16 px so that the phone does not zoom in. The box and the
notices move above the keyboard together (`useSoftKeyboardInset`). The page does not open the keyboard by
itself.

## Known limits

- A message armed with Council cannot carry files or be sent from a temporary chat; the plus menu and a
  notice say so.
- Memory, connectors and style are set for one chat in the plus menu and for all chats in Settings; the
  menu does not show which of the two is in force, except that memory names Settings when it is off there.
- The labels of the box follow the chosen language, and these parts are English in every language: the rows of the plus
  menu (the `ROW_LABEL_*` constants in `ComposerPlusMenu.tsx`), the names of the picture styles and shapes
  (`imageGenerationOptions.ts`), the notices about files and models, and the descriptions of models
  (`WEB-SETTINGS-ENGLISH-TEXT-LANG-01`). Read.

## Related documents

- [`pages-chat.md`](pages-chat.md): frame, conversation, states, all keys.
- [`pages-chat-side-panel.md`](pages-chat-side-panel.md): Deep Research and Council after sending.
- `docs/decisions/2026-12-27-frame-of-the-chat.md`: D-2026-12-27-04 and -05.
- `docs/qa/chat/models-and-effort.md`, `docs/qa/chat/images-and-video.md`,
  `docs/qa/chat/composer-new-chat.md`: step by step.
