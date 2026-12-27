# Components to reuse

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

The parts of `apps/web` that a designer or an engineer picks from before drawing something new: what each is for, how it behaves,
its states, and which look-alike to leave alone. Props are not repeated here. They are in the generated lists that start at [`docs/generated/web-frontend/components.md`](../../generated/web-frontend/components.md), which hold every exported component with
the files and pages that use it and what it is built from. Colours, corners
and sizes are in [design-system.md](design-system.md), widths and keys in
[responsive-and-accessibility.md](responsive-and-accessibility.md). What a whole page does with them is in the `pages-*.md` files of this folder.

## Where to look

| Folder                                    | Holds                                                                        | Import                       |
| ----------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------- |
| `packages/ui/ui/src/primitives`           | Buttons, fields, menus, windows, notices. No data, no account                | `@agiworkforce/ui`           |
| `packages/ui/ui/src/sidebar`              | The list at the left, for Home and Code                                      | `@agiworkforce/ui`           |
| `packages/ui/unified-chat/src/components` | Parts of an answer, and a whole chat for apps that have none of their own    | `@agiworkforce/unified-chat` |
| `packages/ui/icons/src`                   | Icons, listed by name in [`icons.md`](../../generated/web-frontend/icons.md) | `@agiworkforce/icons`        |
| `apps/web/shared/components`              | Parts of the web app used by more than one area                              | `@shared/components/...`     |
| `apps/web/features/chat/components`       | The web's own message box, message, side panel, permission questions         | `@/features/chat/...`        |
| `apps/web/features/site/components`       | The frame and the parts of public pages                                      | `@/features/site/...`        |

The site and the app do not share buttons, fields or cards. A site part placed in the app looks wrong and the other way round, because
each reads its own tokens.

**How this was checked.** Every entry was written from the source. Of the largest files (`ChatComposerNew`, `ComposerFooter`, `MessageBubble`, `ChatMessageList`,
`SettingsModal`, `DirectoryPanel`) the parts that draw and answer were read, not every line. "Seen" at the end of an entry means it was also used or measured
in the running app on 2026-12-27; without that word the entry is from the code. Nothing that needs a model to answer was seen: those entries say
so.

**Two names, two things.** `apps/web` keeps its own version of some parts that also exist in `unified-chat`. The web renders the first column.

| Use in the web                                       | Not this one from `unified-chat` | Why the second exists                            |
| ---------------------------------------------------- | -------------------------------- | ------------------------------------------------ |
| `ChatComposerNew`                                    | `ChatInput`, `ChatInputToolbar`  | The message box of apps that use the shared chat |
| `messages/MessageBubble`, `messages/ChatMessageList` | `MessageBubble`, `MessageList`   | The same                                         |
| `Composer/SendButton`                                | `SendButton`                     | The same                                         |
| `ModelCatalogue` in `ComposerFooter`                 | `ModelSelector`                  | The same                                         |
| `Composer/SlashCommandMenu`                          | `SlashCommandMenu`               | The same                                         |
| `ThinkingBlock` of `features/chat`                   | `ThinkingBlock`                  | The same                                         |
| `EmptyState` of `@agiworkforce/ui`                   | `EmptyState`                     | The empty chat of the shared chat                |
| `SettingsModal` of `@agiworkforce/ui`                | `SettingsModal`                  | A smaller one for hosts without settings         |
| `shared/components/CommandPalette`                   | `CommandPalette`                 | The same                                         |

## Buttons

### Button

`packages/ui/ui/src/primitives/Button.tsx`

The button of the signed-in app. **Kinds:** `default` (filled with the ink; one for each place), `secondary` (grey), `outline`, `ghost`
(no ground until the pointer is on it), `link`, `destructive`. **Sizes:** 40, `sm` 36, `xs` 28, `lg` 44, `icon` 40 square. **States:**
the ground changes under the pointer and when pressed, and the button shrinks to 98 percent; under a finger it answers in at least 44 by 44, whatever its size (Read); disabled is half as strong and cannot be
pressed; `isLoading` disables it and tells a screen reader to wait, but draws no spinner, so put a `Spinner` before the word yourself.
**Access:** a ring for the keyboard; a button without words needs an `aria-label`, or it is read as "Button". An icon and a word already
have a gap of 8, so an icon takes no margin of its own (`button-icon-gap.test.ts`). With `asChild` a link looks like a button. Used
everywhere. Seen.

**Not:** `Action` and `.s-btn`, which are the site's. Not a `button` with your own classes.

### ApprovalAnswers

`packages/ui/ui/src/primitives/ApprovalQuestion.tsx`

The two answers to every permission question: Deny, grey, then Allow, blue. Other ways to allow stand behind one button with three dots.
**States:** while an answer is sent all are off and Allow shows a spinner; each answer can be off alone. **Access:** `aria-keyshortcuts` and a
hint when an answer has a key; for a list of requests each answer can say what it allows. Used by the chat, Code, schedules and the
agent timeline.

**Not:** two `Button`s of your own, and never a third answer in sight.

### HeaderIconButton

`apps/web/features/chat/components/side-panel/HeaderIconButton.tsx`

An icon in the first row of the chat and of the side panel: 32 square, 44 on touch, quiet until the pointer is on it. `open` keeps the grey
ground and sets `aria-pressed`. `news` draws a small dot and adds its meaning to the name ("Overview. New file"). A number never stands on it.
Used for Share, Overview, Temporary chat, the side panel and its tabs row. Seen.

**Not:** `Button size="icon"`, which is 40 and filled by its kind.

### SendButton

`apps/web/features/chat/components/Composer/SendButton.tsx`

Sends, stops or queues, in one place. **Modes:** `send` (blue once there is something to send, grey before), `stop` (ink with a square), `queue`
(sends an update that waits for the running reply). **States:** with nothing to send, the reason is spoken; while sending it spins. The mark is
28 square with a larger area to press on touch. Used by the chat, voice mode, Code, the guest chat and the model comparison. The side chat draws a smaller
one of its own. The start page
shows voice mode at this place until you type. Seen for the empty state.

### Action

`apps/web/features/site/components/Action.tsx`, drawn by `.s-btn` in `apps/web/features/site/styles/base.css`

The button of a public page, always a link. **Kinds:** `solid` blue, `dark`, `line`, `text`. **Sizes:** 44 and 36 high. It gets smaller for a moment
when pressed. A real `button` on the site takes the same class with `data-kind`. **States:** `disabled` and `aria-disabled` are grey. It carries no
arrow. Seen.

**Not:** `Button`; the sign-in pages use the site's too.

### SurfaceSwitch

`packages/ui/ui/src/sidebar/SurfaceSwitch.tsx`

Home and Code as two halves of one control. The half you are in is raised and has `aria-current="page"`. Each half has a hint. Used once, in the
first row of the list (`SidebarTopRow`). Seen.

## Fields and choices

### Input, Textarea and Label

`packages/ui/ui/src/primitives/Input.tsx`, `Textarea.tsx`, `Label.tsx`

One line of text, several lines, and their name. 40 high, 8 px corners, 14 px text (16 on touch). **States:** with the caret the edge turns to the
stronger grey, never blue; `hasError` does the same and sets `aria-invalid`; `errorMessageId` ties the sentence that explains it. Disabled is half as
strong. The error sentence is yours to write, in red, under the field. Used in every form. Seen.

**Not:** `.s-input`, the field of the site.

### SearchInput

`packages/ui/ui/src/primitives/SearchInput.tsx`

The one search field of the app, with the glass inside. **Sizes:** 40 and 32. `aria-label` is required by its type. It must not get classes of its own
(`signed-in-look.test.ts`); place it with `containerClassName`. Under a finger the area around it puts the caret into it (Read). Used on projects, library, schedules, sites, chats and tasks, plugins, memory, the lists of shortcuts and settings. Seen.

**Not:** `PanelSearch`, a filled field for the side panel only, and not `type="search"` by hand on a page.

### A list of choices: `select`

A native `select`. `globals.css` gives every one the same arrow, so it needs no component. In settings it takes `SETTINGS_SELECT_CLASS`
(`features/settings/components/SettingsPreferenceRow.tsx`): 32 high, 224 wide, full width on a phone. On touch the system's own picker opens.
Used in settings, the workspace, schedules, the founder console. Seen.

**Not:** `Select` from `packages/ui/ui/src/primitives/Select.tsx`, a drawn list with groups. Six places still use it, among them the council's setup and onboarding
(`git grep -l "<SelectTrigger" -- apps/web`); the [standard](../../standards/ui-colour-and-interaction.md) asks for the native one.

### Switch

`packages/ui/ui/src/primitives/Switch.tsx`

On or off, at once, without a Save button. 44 by 24, and 44 by 44 to press with a finger (Read). On is the ink; off has an edge that can be seen on white and on black
(`--switch-off-*`). **Access:** `role="switch"`, Space changes it, the name comes from its row or an `aria-label`. Used in settings, schedules, the desktop
settings, agents. Seen.

**Not:** a checkbox for a setting that acts at once, and no track of your own (`theme-contrast.test.ts` looks for one).

### Checkbox and RadioGroup

`packages/ui/ui/src/primitives/Checkbox.tsx`, `RadioGroup.tsx`

Several of many, and one of few, inside a form that is saved. 16 square; put them in a `label` so that the words can be pressed too. The arrow keys move
between radio buttons. Used in the forms of agents, schedules, sites, connectors and Slack, in API keys, the first-run steps, and in Code for sharing and for the rows of its sidebar.

### Slider

`packages/ui/ui/src/primitives/Slider.tsx`

A value on a line, with optional marks. The thumb speaks the value in words (`valueLabel`). It has two uses: the effort of a model in the model
menu, where it is a thick bar filled with the accent, and one in the shared chat.

### ChipInput

`packages/ui/ui/src/primitives/ChipInput.tsx`

A field that collects short entries, such as addresses or domains. A comma, a space or Enter makes a chip; pasted text is split. **States:** a wrong entry
stays in the field with a sentence (`role="alert"`); a full list says so. Backspace and the arrow keys reach the chips. Used in the workspace console and in
settings.

### ContactField

`apps/web/features/site/components/ContactField.tsx`

The email field with one button that closes public pages. The two consent boxes appear once you type and are `inert` before; nothing is stored without the
first. **States:** idle, a problem under the field with the caret put back, sending, sent (one sentence takes the place of the form). Used in `ContactBand`,
`/contact` and `/contact-sales`. Sending was not tried.

### useCombobox

`packages/ui/ui/src/primitives/useCombobox.ts`

Not a component but the behaviour of a field with a list under it: arrow keys, Home, End, Enter, Escape, `aria-activedescendant`, and no reaction while an
input method is composing. Used by the command palette, the choice of an agent's skills and the desktop settings. Take it before writing your own list.

## Tabs and segments

### Tabs, tabClass and SegmentedControl

`packages/ui/ui/src/primitives/Tabs.tsx`, `SegmentedControl.tsx`

One look for every row of choices: words, and a grey fill under the chosen one. 32 high, 44 on touch. Which to take depends on what happens: `Tabs` when a
panel changes below (`role="tab"`, arrow keys switch), `SegmentedControl` when a list is filtered (`aria-pressed`, arrow keys move the focus and Enter
chooses), `tabClass(chosen)` when the choice is a link or needs its own element. `useTablistKeyboard` gives a hand-made `tablist` the same keys. Used on
agents, sites, council, tasks, schedules, projects, the founder console. Seen.

**Not:** the site's `.s-seg`, a raised key that slides. No outline or line under the chosen tab.

### Segmented control of the site

`.s-seg` in `apps/web/features/site/styles/surfaces.css`; `pricing/Segmented.tsx` uses it with radio buttons

Two to six choices on a grey ground; the chosen one is a white key, which slides where the browser can anchor. It scrolls sideways when it does not fit. 36
high, 44 on touch. Works with `aria-selected`, `aria-pressed` or real radio buttons inside. Seen.

## Menus and small floating things

### DropdownMenu

`packages/ui/ui/src/primitives/DropdownMenu.tsx`

The menu of a button. Lines, ticked lines, one-of-many lines, groups, a second level. It opens beside its button, turns to the side with room and scrolls
inside. **Access:** arrow keys, Home, End, letters, and a digit presses the line that shows it in `DropdownMenuShortcut`. Focus returns to the button.
Used in Code, the chat, the account menu, schedules, live artifacts. Seen.

### Menu and MenuItem

`packages/ui/ui/src/sidebar/Menu.tsx`

The same look for the lines of the list (Share, Rename, Pin, Delete). It exists because the list has arrow keys of its own and may lie inside a sheet that
holds the focus: this menu wins the keys and opens inside the sheet. `destructive` lines are red. Used only in the list and the directory. Seen.

**Not:** outside a list. Take `DropdownMenu`.

### AnchoredComposerMenu

`apps/web/features/chat/components/Composer/AnchoredComposerMenu.tsx`

The panel behind plus, `/` and `@` in the message box. It cannot be cut off by the chat's own scrolling, flips below when there is more room, and fades at
its lower edge when more follows. `autoFocusFirstItem={false}` is for a menu that opens while you type, so the caret stays. It is a `dialog` with
buttons, not a `menu`. 16 px corners, while other menus have 12. Used only around the message box. Seen for plus.

### Popover

`packages/ui/ui/src/primitives/Popover.tsx`

A small box with anything in it, 288 wide unless told otherwise. It closes on a press outside and on Escape. Used for the overview card, notifications, side
settings of Code and the council. **Not** for a list of commands: that is a menu. Seen for the overview.

### Tooltip

`packages/ui/ui/src/primitives/Tooltip.tsx`

One or two lines that name an icon or give the full text of a cut name. It opens on hover after a moment and on focus from the keyboard, not on a focus that
the app moved. A touch screen never shows it, so nothing may be only there. Used in the list, the first row and the shared chat. Seen.

### PermissionMenuContent

`apps/web/features/chat/components/Composer/PermissionMenu.tsx`

The list behind the approval word under the message box: a heading, one line for each mode with its explanation and a digit. The same in the chat and in
Code. The word itself becomes an icon in a narrow box. Seen.

### ModelCatalogue

`apps/web/features/chat/components/Composer/ModelCatalogue.tsx`, framed by `ModelPickerChrome.tsx`

The choice of a model: a title, a search field, filters behind one line, Auto, then models by maker, and the effort of the chosen one. 320 wide; on a phone a sheet from below (`Drawer`). **States:**
the free models say when they load, fail or are full, with Retry; a model the plan does not include is shown with what would unlock it. Used by
`ComposerFooter` and the council. Prices and names come from the catalog and are never typed here. Seen for opening.

## Windows

### Dialog

`packages/ui/ui/src/primitives/Dialog.tsx`

The window of the app: `DialogHeader`, your content, `DialogFooter`. 672 wide or 96 percent of the screen, never higher than the screen, and it scrolls
inside. A close button stands in the corner (44 on touch). **Rule:** take it as it comes, with no ground and no corner of your own. **Access:** it needs a
`DialogTitle`; Tab stays inside, Escape and a press outside close it, and the focus goes back to what opened it, even a line of a menu that is gone.
Used in about every area. Seen.

**Not:** `Drawer`, a sheet from below that only the model menu uses, on a phone; and no fixed `div`. A hand-made `role="dialog"` that cannot be avoided gets
`useDialogKeyboard`.

### useConfirmAction

`packages/ui/ui/src/primitives/ConfirmAction.tsx`

Asks before anything that cannot be undone. `confirm({ title, description, confirmLabel, onConfirm })` opens the question; render the returned `dialog`
once. The description names what is lost, not "are you sure". The answer button is red unless `destructive: false`. **States:** while the action runs both
buttons are off and the word becomes "Working…". An error of the action is not shown by the window: the caller says it. Used in settings, the workspace, the founder
console, the chat and Code. No deletion was tried.

**Not:** `ConfirmDialog`, an older window without the busy state (still in `BulkConversationControls` and `ArchivedChatsSection`), nor `useConfirm` and
`usePrompt`, which no page of the web uses.

### Sheet

`packages/ui/ui/src/primitives/Sheet.tsx`

A window that slides in from an edge: the list on a narrow window, on Home and on Code; the menu of the site and of the documentation and help pages; the setup of a council; the latest
result of a schedule. `hideCloseButton` when the content
brings its own. On a wide window it is 384 wide. The page behind is `inert` where the shell opens it. Seen.

### SettingsModal

`packages/ui/ui/src/settings-modal/SettingsModal.tsx`

The settings window: sections at the left with a search, the open pane at the right, 1024 by 800; on a small window it fills the screen. It is given its panes and data by
`apps/web/features/settings`. Its address changes with the pane, so a link can open one. It does not close on a press outside. A new setting is a row in a
pane, not a window of its own. Seen.

### CommandPalette and GlobalSearchDialog

`apps/web/shared/components/CommandPalette/CommandPalette.tsx`, `apps/web/features/chat/components/dialogs/GlobalSearchDialog.tsx`

Two windows with a search field that overlap. The palette (Ctrl or Cmd with K) starts a new chat, goes to pages, changes the model or the theme, lists
the newest chats, and finds chats, projects and files too. The search (Search in the list, or with Shift and F) is for finding only: it has more categories, shows where a
word stands in a chat, and in AGI Desktop looks through local Code sessions. Both answer the arrow keys. Give a new kind of content to both
(`SEARCH_TYPE_FILTERS`, `GLOBAL_SEARCH_CATEGORIES`). Seen.

### useUnsavedChangesGuard

`packages/ui/ui/src/primitives/UnsavedChanges.tsx`

Asks "Discard unsaved changes?" when a person leaves a form that is `dirty`, by a link, by closing the tab or by your own button
(`confirmDiscard`). Used by the forms of the workspace, projects, agents, skills and settings.

## Notices and states

### NoticeCard

`packages/ui/ui/src/primitives/NoticeCard.tsx`

Something that stays until it is read or answered: an icon, one sentence, a second line, and buttons at the end. The last button is the main one, filled with the
ink. Without buttons it has a small close mark; with them, closing is the button "Not now". `failed` makes only the icon red. **Access:** `status` for news,
`alert` for something that stops you. Above the message box only one is shown at a time (`.chat-notices` in `globals.css`). Used in the chat, Code, onboarding. Seen.

**Not:** `Alert` (settings, account security and one place of the chat still use it) and no tinted box.

### ProductNoticeCard, ProductNoticeStack and ProductNoticeHost

`apps/web/shared/components/ProductNotice.tsx`, `ProductNoticeHost.tsx`

Notices about the service itself: an incident, a release, a second factor the workspace asks for. They are the same card with a long text folded to two lines.
The host says where they stand: above the message box in the chat (`atTheBox`), in a band of their own in other pages (`inFlow`). A page on its way, or a chat whose messages have not arrived, says
`waiting`, and a page the server sent keeps them out of sight until its host is taken over (`HOST_ON_ITS_WAY`), so they appear once and in their place. Seen.

### SonnerToaster

`packages/ui/ui/src/primitives/SonnerToaster.tsx`; send with `sonnerToast` or `toast`

A message that passes: "Link copied". Top centre, under the first row, a plain card with a coloured icon at most and a close mark. For what can be missed. A
failure that needs an answer is a `NoticeCard`. Mounted once in `apps/web/app/Providers.tsx`.

### EmptyState

`packages/ui/ui/src/primitives/EmptyState.tsx`

A place with nothing in it yet: a small icon, one title, one sentence, one button. No box, no dashed line. Used on projects, sites, schedules, the library, settings.

**Not:** `SuccessState` (`apps/web/shared/components`), for something that is done, used once.

### TranscriptNotice

`apps/web/features/chat/components/messages/TranscriptNotice.tsx`

One quiet line inside a conversation: stopped, failed, withheld, with one action such as Retry. `framed` or `bare`; `danger` colours only the icon. Used under an
answer, in the guest chat and in the model comparison. Read only: it needs a turn that ended this way.

### RouteLoading, Skeleton, Spinner and RunningRing

`apps/web/shared/components/RouteLoading.tsx`, `packages/ui/ui/src/primitives/Skeleton.tsx`, `Spinner.tsx`, `RunningRing.tsx`

Four signs of waiting. `RouteLoading` is the `loading.tsx` of a page; it appears only after 300 ms, so a quick page shows none. `Skeleton` keeps the place of
content whose shape is known. `Spinner` is our mark with a moving light, in 16, 24, 32 and 48, with a hidden "Loading...". `RunningRing` is a small ring beside words
that say what runs; it is hidden from a screen reader because the words say it.

With reduced motion the mark and the ring fade slowly in place of turning (Read, [responsive-and-accessibility.md](responsive-and-accessibility.md#motion)). Something else that
waits takes `data-waiting` to do the same.

**Not:** `animate-spin` by hand: it says nothing to a screen reader.

### Progress

`packages/ui/ui/src/primitives/Progress.tsx`

A bar for a known part of a whole: use of a plan (Settings and `/upgrade`), a council's run, the steps of a recipe card. `role="progressbar"`; give it an `aria-label`. An upload in the
message box draws a bar of its own (`AttachmentPreview`).

### SectionErrorBoundary and ChatFailureNotice

`packages/ui/ui/src/primitives/SectionErrorBoundary.tsx`, `apps/web/features/chat/components/ChatFailureNotice.tsx`

What a part shows when it breaks, so that the page around it stays. The first is a card with Try again, or one line with `compact`. The second is the whole conversation
column with Try again and a way home. A page that breaks as a whole shows `Trouble`.

### Badge, ModelBadge and TrustBadge

`packages/ui/ui/src/primitives/Badge.tsx`, `ModelBadge.tsx`, `TrustBadge.tsx`

A word in a small box with 4 px corners. `Badge` for a state (grey, or red words for a failure), `ModelBadge` for a model's name, `TrustBadge` for where work runs
(Local, your own key, Cloud) with its icon. They cannot be pressed. A count in a menu is plain text, not a badge.

## The message box

### ChatComposerNew

`apps/web/features/chat/components/Composer/ChatComposerNew.tsx`

The message box with everything it can do: text, files, `/` commands, `@` mentions, voice, the queue of follow-ups, the notices above it and the row below. **Shapes:**
one line that grows to 240 px, then scrolls; on the start page two rows from the beginning. **States:** empty (voice mode at the place of Send), typed, files that upload or
failed, blocked with a spoken reason (offline, limit reached, a file the model cannot read), running (Stop), a queue, a drag of files over the window
(`DragDropOverlay`), replaced by a permission question. A draft is kept for each chat. **Access:** the field is named "Message input"; Enter sends, Shift and Enter
breaks the line; the ring appears only for Tab. Used on `/chat`, a chat and a project's page. Seen at rest.

**Not:** `ChatInput`. A box that only looks like it, as in Code, takes the classes of `message-box.ts`.

### message-box.ts and BoxColumn

`apps/web/features/chat/components/Composer/message-box.ts`, `BoxColumn.tsx`

The shape of the box as class names (`MESSAGE_BOX_CLASS`, `MESSAGE_BOX_BUTTON_CLASS`, `BOX_ROW_ITEM_CLASS`), shared by the chat and Code, and the column that holds
notices and box together and lifts both above a phone's keyboard. Change the box here and it changes in both. The side chat is not one of them: `SideChat` writes its own classes. Seen: the start pages of the chat and of Code
have the box at the same place in the same size.

### ComposerPlusMenu

`apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx`

Everything that can be added: files, the library, an image or a video, a council, research, study, skills, connectors, plugins, a folder in AGI Desktop. A line that is on has a
tick; one the plan or the workspace does not allow says why. More holds the rest. Where a new way to start work belongs. Seen.

### ComposerFooter

`apps/web/features/chat/components/Composer/ComposerFooter.tsx`

The quiet row under the box: at the left the project, at the right model, effort and approval, as plain words. Each word opens its menu. In a narrow box the words of the
approval turn into an icon. A new control does not belong here without a reason that is stronger than calm. Seen.

### AttachmentPreview

`apps/web/features/chat/components/Composer/AttachmentPreview.tsx`

The files that go with the next message, in rows above the text. **States:** uploading with its part spoken (`progressbar`), failed in red with Retry, ready; a picture
shows itself; many files fold behind "Show more". Also used by Code.

### SlashCommandMenu

`apps/web/features/chat/components/Composer/SlashCommandMenu.tsx`

Commands and skills while you type `/`. The caret stays in the box and the arrow keys move the mark in the list. Enter takes the line, Escape closes. Used by the chat and Code.

### DockedApproval and ToolApprovalCard

`apps/web/features/chat/components/approvals/DockedApproval.tsx`, `ToolApprovalCard.tsx`

A permission question at the place of the message box: the question in words, the content in full with its own scrolling, Deny and Allow. "Say what to change" behind the three
dots brings the box back. Several questions come one after another ("Question 1 of 2"). For the first 400 ms no press counts. **States:** open, sending, not sent with a
sentence, out of time. Only the chat uses it; elsewhere take `ApprovalCard` from `@agiworkforce/ui`. Needs a model: not seen.

## The list

### Sidebar

`packages/ui/ui/src/sidebar/Sidebar.tsx`

The list of Home: first row, New chat, Search, places, then Pinned, Projects and Recents, then the account. Everything it shows and does is given by the page, so it holds no data.
The person can fold a section, move it, change the width, sort chats in one list or by project, and pin a place out of More. **States:** loading (five grey lines), failed with
Retry, empty, archived chats, folded, as a sheet. Rendered by `WebAppShell` and `WebChatPage`. Seen.

### SidebarTopRow, FoldedListRow, SidebarPageRow, SidebarRow and SidebarUsage

`packages/ui/ui/src/sidebar/SidebarHead.tsx`, `Sidebar.tsx`

The parts a second list is built from, as Code does: the first row with fold, name and Home and Code; what stays when the list is folded; a line that leads to a page, which is a link (Read); one line with an icon, a word and its
shortcut on hover, for an action; the ring that shows how much of the plan is used. Take them instead of copying a row's classes. Seen.

### SessionItem

`packages/ui/ui/src/sidebar/SessionItem.tsx`

One chat in the list. It is a real link, so it can open in a new tab. The menu renames it in place, and so does a double click on any chat: the field and its words outlive the page change that the first click starts, also when that page moves the rows (Seen). **States:** open (grey fill), unread (bold), Needs you, running
(a ring), failed. The eye sees one of them, the name says all. The menu button appears on hover, on focus, and always on touch. Seen.

### AccountFooter and AccountMenuItems

`apps/web/shared/components/layout/AccountFooter.tsx`, `AccountMenuItems.tsx`

The person at the foot of the list with name and plan, and the menu that opens from it: notifications, workspace, settings, use of the plan, help, upgrade, log out. A dot says that there is something
new. On the Free plan Upgrade stands beside it. While the account loads, two grey shapes keep the height. Seen.

### WebAppShell

`apps/web/shared/components/layout/WebAppShell.tsx`

The frame of every signed-in page that is not a chat: the list, the notices, `main`, the search, feedback and shortcuts windows. A new page wraps its content in it and starts with
`PageFrame`. `rail={false}` for a page with a left column of its own, which then says what the keys for a new chat and for the list do (`onNewChat`, `onToggleSidebar`, Read). The chat page builds the same frame itself (`WebChatPage`). Seen.

A frame the server draws holds the list in both its forms, because the server knows neither the window nor whether this browser folded the list: `ServedListRow` beside the open list, and rules in
`globals.css` that show one of them until `useShellLayout()` has measured. A new frame of this kind needs both (`ServedList.test.tsx` names those that have it). Seen.

## The side panel

### SidePanel and ChatSidePanel

`apps/web/features/chat/components/side-panel/SidePanel.tsx`, `ChatSidePanel.tsx`

One panel at the right with tabs: files, research, a side chat, a council, an agent, and the browser in AGI Desktop. A new feature that needs room beside the chat adds a kind of tab in
`side-panel-store.ts` and a case in `ChatSidePanel`, never a second panel ([decision](../../decisions/2026-12-27-frame-of-the-chat.md)). It can be dragged, shown in full view, or cover the chat on
a phone as a dialog. Which tabs are open is remembered for each chat until the page is loaded again; the width and the order of the overview are kept in the browser. Seen.

### PanelRow, PanelHeading, PanelToolbar and PanelSearch

`apps/web/features/chat/components/side-panel/PanelRow.tsx`, `PanelSearch.tsx`

The lines, headings, second row and search field inside the panel. `PanelToolbar` is drawn only by a tab that has something to put in it. Seen.

### SidePanelStart

`apps/web/features/chat/components/side-panel/SidePanelStart.tsx`

What an empty panel and a new tab show: a search field, the places that can be opened with their shortcuts, and the newest files. Seen.

### OverviewButton, OverviewColumn and OverviewSection

`apps/web/features/chat/components/side-panel/Overview.tsx`, `work-session/OverviewSection.tsx`

What a chat made, read and is connected to, as a column beside the chat or as a card under its button when the chat would get narrower than 640. A section folds to one short answer at its right
and can be moved. A section with nothing to show is not there. Seen.

### SideChat

`apps/web/features/chat/components/side-panel/SideChat.tsx`

A second conversation beside the open one, kept as a chat of its own. It cannot start before the first message of the main chat and says so. Seen for that state.

## Answers

These draw what a model sends. Except where noted, they were read and not seen at work, because no model answers in the example.

### ChatMessageList and MessageBubble

`apps/web/features/chat/components/messages/ChatMessageList.tsx`, `MessageBubble.tsx`

The conversation and one message of it. Your message is a grey bubble at the right; an answer is plain text at the left with its steps above it and its buttons below (copy, rate, read aloud,
again, more). Long conversations draw only what is near the window, and the printed page draws everything. The buttons under the last answer are always there; under earlier
messages they show on hover, on focus and always on touch. Seen for stored
messages.

### AgentActivityTimeline

`packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx`

What the assistant did before it answered, as one line that opens to its steps. While it works, a light runs over the words and a counter appears after a while. A failure is red and says the reason.
**Not:** `ToolTimeline` or `ToolCallCard`: `MessageBubble` takes them for a turn whose record holds no such
activity.

### ThinkingBlock

`apps/web/features/chat/components/ThinkingBlock.tsx`

"Thought for 12 seconds", which opens to the text of the thinking. It closes by itself when the answer starts, unless you opened it. A screen reader reads the words of the line, and whether it is open or
closed (`aria-expanded`).

### MarkdownContent and StreamingMarkdownContent

`packages/ui/unified-chat/src/components/markdown/MarkdownContent.tsx`, `StreamingMarkdownContent.tsx`

Every text a model wrote, anywhere in the product: headings, lists, tables, code, formulas, diagrams, sources, forms. What it may contain is limited by a list (`markdownSanitizeSchema.ts`). The streaming one is
for text that still arrives. **Not:** your own `ReactMarkdown`, and no raw HTML.

### CodeBlock

`packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx`

Code with its language, copy, download, edit beside the chat, and a large view. It scrolls sideways and can be reached with Tab. **States:** copied, copy failed with a sentence. A `mermaid` block becomes
`MermaidDiagram`. The component of the same name in `packages/ui/ui/src/directory/SkillFileViewer.tsx` shows a file of a skill.

### MarkdownTable

`packages/ui/unified-chat/src/components/markdown/MarkdownTable.tsx`

A table that keeps words whole and scrolls inside itself; copy, CSV and a large view on hover, always on touch. A person cannot sort it. Seen for a stored answer.

### MermaidDiagram

`packages/ui/unified-chat/src/components/markdown/MermaidDiagram.tsx`

A diagram from text, in the colours of the theme. **States:** waiting, drawing, failed (it says so and shows the source). Copy the source, show it, open it large.

### CitationChip and SourceFaviconStack

`packages/ui/unified-chat/src/components/markdown/CitationChip.tsx`, `SourceFaviconStack.tsx`

A source inside a sentence, with the site's sign and short name, "+2" for more. The sign comes from our own server (`siteFaviconSrc`), so nobody else learns what was read. Hover or focus shows title, site, date and a piece of the text; with one source a press opens it. `SourceFaviconStack` is a row of at
most four site signs beside a search step. It is decoration, hidden from a screen reader; the words of the step give the number.

### ArtifactCard and InlineArtifactCards

`apps/web/features/chat/components/artifacts/ArtifactCard.tsx`, `InlineArtifactCards.tsx`

A file an answer made: icon, name and one line about its kind, in a box with 12 px corners and one hairline like any other card. The whole row opens it in the side panel; download stands at its end. Several files share one frame. **Not:** `GeneratedFileCard` of the shared chat, which also shows whether a file is still being made; the web uses it only inside a file's
preview.

### VariantPager

`apps/web/features/chat/components/messages/VariantPager.tsx`

"2/3" between the answers a question has, or the versions of your message. The new place is spoken. **Not:** `BranchNavigator`, which moves between whole conversations.

### FollowUpSuggestions

`apps/web/features/chat/components/FollowUpSuggestions.tsx`

Up to three next questions under the last answer; a press puts one into the box. They step back while you type and can be hidden.

## Pages and cards

### PageFrame, PageHeader, PageTitle and PaneTitle

`packages/ui/ui/src/primitives/PageFrame.tsx`, `apps/web/shared/components/PaneTitle.tsx`

One width, one top space, one title for every main page: `PageFrame` around it, `PageHeader` with a title, one sentence and the actions at the right. `PageTitle` where the header is
built by hand, `PaneTitle` (24 px) for a pane of settings. `PAGE_BACK_CLASS` puts a way back above the title without moving it. `signed-in-look.test.ts` lists the pages that must use them. Seen.

### Card

`packages/ui/ui/src/primitives/Card.tsx`

A plain box with a hairline, 12 px corners and parts for title, text and actions. For a thing among equals. Many areas draw their own box instead, often with 16 px corners. **Not:** the site's `Box`.

### SettingsPreferenceRow

`apps/web/features/settings/components/SettingsPreferenceRow.tsx`

One setting: its name, one line of explanation, and the control at the right. The name comes from `SETTINGS_ROWS` (`features/settings/lib/settings-rows.ts`) through `settingsRowName`, or through
`SettingName` where the page around it is marked as English; the search of the window reads the same list, and a test fails for a name that is not in it (Read). On a phone the control goes under the words, except a switch, which stays beside them. Rows stand in `SETTINGS_ROWS_CLASS`, divided by
hairlines. Seen.

### DirectoryPanel, DirectoryGrid and DirectoryCard

`packages/ui/ui/src/directory`

The store of connectors, skills and plugins: search, sources, filters, cards, and a page for each entry with what it may do and who made it. The web gives it data through a `DirectoryAdapter`
(`apps/web/features/directory`). Whatever can be installed belongs here.

## Marks

### AgiMark

`packages/ui/ui/src/AgiMark.tsx`

Our symbol. `spinning` lets a light run along its ribbon; with reduced motion the whole mark fades slowly instead (Read). Hidden from a screen reader unless it gets an `ariaLabel`. Seen.

### ProviderMark, CompanyMark, ConnectorLogo and AppMark

`packages/ui/ui/src/ProviderMark.tsx`, `apps/web/features/site/components/CompanyMark.tsx`, `packages/ui/ui/src/settings-modal/ConnectorLogo.tsx`,
`apps/web/features/site/components/AppMark.tsx`

Logos of others. `ProviderMark` (a model maker, in the app) takes the ink of the words and draws nothing for a maker it does not know. `CompanyMark` (the same on the site) has the
maker's colour, and a first letter when there is no official mark. `ConnectorLogo` (a connected app) and `AppMark` (the same on the site) have the app's colour. `ConnectorLogo` draws only marks of the repository and shows the first letters
of an app it does not know. The name always stands
beside a logo; none is ever drawn by hand or loaded from another company (`pnpm check:connector-logos`).
**Not:** `apps/web/features/auth/ProviderMark.tsx`, the three sign-in buttons only.

## Parts of the public site

### SitePage

`apps/web/features/site/components/SitePage.tsx`

The frame of a public page: squared paper, header, `main`, the contact section, the company's name, footer, and the change from one page to the next. `minimal` for a short bar, `contact={false}` where the page already is
a way to write to us. Used by about seventy files. Seen. **Not:** `EntryPage`, a single card on squared paper for pairing, refusals and one-sentence pages; `AuthShell`, for
sign-in; nor `Trouble`, for an error, which brings no menu.

### SiteHeader, SiteNav, SiteMenu and SiteFooter

`apps/web/features/site/components/`

The floating bar, its panels, the menu of a narrow window and the footer. Their links are in
`apps/web/features/marketing/components/system/nav.ts`: `NAV_GROUPS` for the bar and the menu, `FOOTER_COLUMNS` for the footer. A new page that people should
find is added to both. One panel serves
every group and slides. Escape closes it and returns to its word. For a signed-in person "Open chat" stands at the place of "Sign in". Seen.

### SiteFind

`apps/web/features/site/components/SiteFind.tsx`

The search of the site, Ctrl or Cmd with K. It finds pages, and the last line sends what you typed to a chat. The list of pages is loaded when it opens; if that fails, it says so. Seen.

### Box

`apps/web/features/site/components/Box.tsx`

One thing the product has: a real piece of the interface that fades out, then its name with a full stop and one softer sentence. With an address the whole box is the link and its name carries the ring. `whole` shows the
piece to its end. The piece is hidden from a screen reader, so the words must say everything. Boxes of a group have different widths. Seen.

### Window and the product previews

`apps/web/features/site/components/Window.tsx`, `apps/web/features/marketing/components/app-preview/`

A drawn product window, built from HTML with example words and no real data, shown whole. `shared` lets one window of a page turn into the next page's. Kinds: `window`, `phone`, `panel`. In a narrow space it is laid out again
as on a phone. Never crop it, tilt it or make it a thumbnail. Seen.

### Fold

`apps/web/features/site/components/Fold.tsx`

A question and its answer. A native `details`, so it opens without a script and the browser's search finds the text inside. Seen on the start page.

### CopyLine

`apps/web/features/site/components/CopyLine.tsx`

A command; the whole line is the button. **States:** Copy, Copied (spoken), or the words that it did not work. Used on the pages of the CLI, the keys and the API.

### ContactBand, GreatName, Squares, Slate and ServiceNote

`apps/web/features/site/components/`

Small parts `SitePage` or a page puts in place. `ContactBand` is the last word of a page, on black, except where the page is itself a way to write to us (`contact={false}`) and on one-purpose pages. `GreatName` is the company's name at full width. `Squares` is the paper whose squares light up under a mouse. `Slate` is the line under a
window that says what it shows. `ServiceNote` says, from the catalog, that something is not served today, and shows nothing when it is.

### ThemeSwitch

`apps/web/features/site/components/ThemeSwitch.tsx`

Light or dark on the site, one press. It starts from the system's choice. In the app the choice is in Settings, Appearance. **Not:** `ThemeToggle` in `packages/ui/ui`, which no page of the web uses.

### CookieConsent

`apps/web/shared/components/CookieConsent.tsx`

The notice about cookies, on every page until it is answered: Necessary only, Allow analytics, or a window with details. At the foot of a public page, under the first row in the app, never in AGI Desktop. It is a `region`, so it does not take the
focus. While it is open the page keeps room for it. Seen.

## Parts that exist and are not used by the web

`Pagination`, `Separator`, `ResizeHandle`, `ThemeToggle`, `PromptDialog` and `SkeletonListItem` in `packages/ui/ui` have no use in `apps/web`. Some serve the older desktop app. The generated list marks
[components that no other file imports](../../generated/web-frontend/components.md#components-that-no-other-file-imports). Look there before
you take one as an example.

## Adding or changing a component

1. Look for it here, then in the generated list, then with `git grep "<Name"`. Most new needs are a variant of something above.
2. A part with no data goes to `packages/ui/ui`, a part of an answer to `packages/ui/unified-chat`, a part of one area into that feature. `pnpm check:boundaries` refuses an import past a package's entry point.
3. It needs the states a person can meet: hover, focus, disabled, busy, empty, failed. Test them beside the component, since a live look shows only what the account's data
   produces.
4. Words go through `useUiTranslation` in the packages and `useTranslation` in the app, the name for a screen reader included.
5. Run `pnpm generate:web-frontend-docs`, and change the entry here when the purpose or behaviour changed.

## Related documents

- [design-system.md](design-system.md): tokens, sizes, and what checks the look.
- [`ui-colour-and-interaction.md`](../../standards/ui-colour-and-interaction.md): which primitive is required where.
- [`docs/product/experience-contract.md`](../../product/experience-contract.md), section 4: which app gets its parts from where.
- [`docs/qa/`](../../qa/README.md): the same controls as steps to try.
