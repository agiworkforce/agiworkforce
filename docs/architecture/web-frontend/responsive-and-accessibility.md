# Responsive layouts and accessibility of the web frontend

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page says how the screens of `apps/web` change with the size of the window and the kind of pointer, and how they work
with the keyboard, a screen reader, more contrast and less motion. It records what is there, with the limits that were found.
The target (WCAG 2.1 AA), the gates and what nobody has tested are owned by
[`docs/compliance/accessibility.md`](../../compliance/accessibility.md). Colours and sizes are in
[design-system.md](design-system.md), the behaviour of each component in [components.md](components.md), and the steps to
try a screen by hand in [`docs/qa/`](../../qa/README.md).

**Seen** means: measured or tried in the running app on 2026-12-27, in Chromium, signed in as the example account, or signed
out on public pages. **Read** means: from the code only. **Unverified**: neither.

## How the layout decides

Four things decide, and they are independent of each other.

| What                   | Read by                                                                                                          | Decides                                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| The size of the window | `resolveShellLayout` in `apps/web/shared/components/layout/app-shell-layout.ts`                                  | Whether the list stands beside the page or opens over it                                                      |
| The room in the row    | `useRowRoom` in `side-panel/side-panel-place.ts`, container queries                                              | Whether the side panel and the overview stand beside the chat, and how many words the row under the box shows |
| The pointer            | `pointer: coarse`, `hover: none`                                                                                 | Taller rows, larger fields, buttons that are visible without a hover                                          |
| The person's settings  | `prefers-reduced-motion`, `prefers-contrast`, `forced-colors`, and the attributes `AppearancePreferences` writes | Motion, contrast, text size, typeface                                                                         |

So a small window on a laptop keeps the compact 32 px rows, and a large tablet gets 44 px rows with the list open.

### The breakpoints of the app

| Name in the code            | Condition                                                                              | Effect                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `SHELL_LIST_MIN_WIDTH`      | 900 wide                                                                               | From here the list stands beside the page. Below it is a sheet                |
| `SHELL_TABLET_MIN_WIDTH`    | 768 wide                                                                               | Below: the phone layout (`compact`)                                           |
| `SHELL_REGULAR_MIN_WIDTH`   | 1024 wide                                                                              | From here the list stays when the side panel opens                            |
| `SHELL_SHORT_MAX_HEIGHT`    | 500 high                                                                               | Under 1024 wide and this low, the phone layout: a phone on its side           |
| `short`, `cramped`, `roomy` | the same numbers as Tailwind variants, in `packages/ui/design-tokens/src/tailwind.css` | Settings fill the window in `cramped`, stand in it in `roomy`                 |
| `sm`, `md`, `lg`, `xl`      | 640, 768, 1024, 1280 (Tailwind's own)                                                  | Details inside pages. `max-md` is the most used for phones                    |
| `useShortViewport`          | 700 high or less                                                                       | Projects in the list start folded, so that chats stay in reach                |
| `MIN_SHARED_ROW`            | 680 for chat and panel, counting the width of an open list as free                     | Below: the side panel covers the chat                                         |
| `useOverlayLayout`          | 639 wide or less, or a phone on its side                                               | The model menu is a sheet from below instead of a box beside its word         |
| `MIN_CHAT_BESIDE_OVERVIEW`  | 640 left for the chat                                                                  | Below: the overview is a card under its button, not a column                  |
| Container queries           | `@container/composer`, `@max-[32.5rem]` (520) and others                               | The row under the message box drops words and keeps icons; answer cards stack |

### The breakpoints of the public site

The site has no shared scale. Each page's CSS module sets the width at which its own composition breaks; the most common are
700, 900 and 1000 px. What is shared:

| Condition                     | Effect                                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| from 900 wide                 | The header shows its groups, Contact sales and Sign in. Below, a Menu button opens the sheet `SiteMenu`    |
| under 1100 wide               | The search button is only its icon                                                                         |
| under 360 wide                | The switch for light and dark leaves the header and stays in the menu                                      |
| under 700 wide                | Boxes have less padding                                                                                    |
| the width of a product window | `window.css` lays the drawn interface out again: 544 px or less as on a phone, up to 832 px as on a tablet |

Type and spacing grow with the window through `clamp()`, so between two breakpoints nothing jumps.

## The big layouts at five widths

Measured at 1440 by 900, 1024 by 768, 820 by 1180, 390 by 844 and 320 by 640. Widths under 800 were opened as a touch phone. No
page listed here scrolls sideways at any of them. Seen, unless a row says otherwise.

### The chat (`/chat`, `/chat/[sessionId]`)

| Width | The list                            | The chat                                                                                                                           | Side panel                                    | Overview                           |
| ----- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------- |
| 1440  | Stands, 272                         | 1168 wide, message box 768                                                                                                         | Beside the chat, half of the free width (584) | A column of 320, the box stays 768 |
| 1024  | Stands, 272                         | 752 wide, box 736                                                                                                                  | Beside the chat (376), the box shrinks to 360 | A card of 320 under its button     |
| 820   | Folded; opens as a sheet of 280     | Full width, box 768                                                                                                                | Beside the chat, half (410)                   | A card                             |
| 390   | Folded; a sheet of 280              | Full width, box 374; the start rows stand above the box; the approval word becomes an icon; Share moves into the menu of the title | Covers the whole window, as a dialog          | A card                             |
| 320   | Folded; a sheet, at most 85 percent | Box 304, the greeting takes two lines                                                                                              | Covers the window                             | A card                             |

- With the panel open between 768 and 1023, the list turns into a sheet even where it would fit alone
  (`resolveChatSidebarMode`).
- If the list, the chat and the panel do not fit beside each other, the panel folds the list while it is open and gives it back
  when it closes. The person's own choice is not overwritten (`usePanelSidebarLatch`). Read.
- On a phone the message box sticks to the lower edge and keeps clear of the home bar with `env(safe-area-inset-bottom)`. When the
  keyboard of the phone covers the page, the notices and the box move up together (`useSoftKeyboardInset`, `BoxColumn`). Unverified
  on a real phone.
- At 844 by 390, a phone on its side, the list is a sheet and the box is on the screen without scrolling.

### Other signed-in screens

| Screen                                  | 1440                                           | 1024              | 820             | 390 and 320                                                                                                                 |
| --------------------------------------- | ---------------------------------------------- | ----------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Projects and other pages in `PageFrame` | Column of 1024, two cards in a row             | 752, two cards    | 820, two cards  | Full width with 16 px at the sides, one card in a row                                                                       |
| Settings                                | A window of 1024 by 800, its list 220 wide     | 983 by 691        | 787 by 800      | Fills the screen; the sections become one line that scrolls sideways under the search field, with Help on a line of its own |
| Code (`/code`)                          | Start page equal to the chat's, list beside it | the same, box 736 | List as a sheet | Box 374 and 304                                                                                                             |
| Founder console (`/admin`)              | Column of 1104, no list                        | full width        | full width      | full width; its tabs wrap                                                                                                   |

A main page with the list folded keeps its first 44 px free for the fold button, so its title stands 44 px lower than on a wide
window.

### Public pages

| Width | Header                                                 | First heading of `/` | Page column | Product window                  |
| ----- | ------------------------------------------------------ | -------------------- | ----------- | ------------------------------- |
| 1440  | Groups, search field, Contact sales, Sign in, Try chat | 100 px               | 1184        | 1052 wide on its sheet of paper |
| 1024  | The same, the search only as an icon                   | 82 px                | 938         | 844                             |
| 820   | Mark, search, theme, Try chat, Menu                    | 70 px                | 748         | 673                             |
| 390   | The same                                               | 45 px                | 347         | 333, drawn as the phone layout  |
| 320   | Without the theme switch                               | 44 px                | 280         | 271                             |

What each public page does with its sections is in `pages-public.md`.

### Zoom

Zoom at 200 and 400 percent gives a page of 720 by 450 and 360 by 225 CSS px on a 1440 by 900 screen. In both the chat, `/` and
`/pricing` have no sideways scrolling, and every part of the start page can be reached by scrolling. In the chat the 225 px are
tight: the box and its row take more than half. Seen with windows of that size, not with a browser's own zoom.

## Keyboard

### The order of the Tab key

**In the chat.** The page puts the caret into the message box. From there: plus, voice input, voice mode (Send once there is
text), the project, the model, the approval mode, and then the page begins again at the top. From the top: the skip link, the
fold button, the name, Home, Code, New chat, Search, the places, the sections of the list, the account, then the header, the
answers and the box. The side panel comes after the box. Seen.

A list of chats is one stop, not fifty: Tab reaches the open chat and its menu button, and the arrow keys move through the rest
(`Sidebar`, a roving `tabindex`). Projects are the exception. Each project has three stops: its name, New chat and More.

**On a public page.** Skip link, mark, the groups of the menu, Pricing, search, theme, Contact sales, Sign in, Try chat, then the
page. Enter opens a group; the links of the opened panel follow after the last word of the bar, so from Products it takes four
presses to reach the first one. Seen.

### What the keys do

| Where                                                | Keys                                                                                                                                                                                                             | Seen or Read                |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Any page with the list                               | Ctrl or Cmd with K opens the command palette, with Shift and F the search, with Shift and O a new chat, with B folds the list, with / shows all shortcuts. On the two consoles, which have no list, only K works | Seen for K, B, F and /      |
| A chat page                                          | Escape puts the caret into the message box when nothing is open. On Code and on other pages it does not                                                                                                          | Seen                        |
| The list                                             | Up and Down move through chats, also from the page itself; Home, End; Enter opens; Escape leaves                                                                                                                 | Seen                        |
| The name of a section in the list or in the overview | Enter folds it; Alt with Up or Down moves the whole section, and the new place is spoken ("Recents, section 2 of 3")                                                                                             | Seen in the list            |
| An edge that can be dragged                          | It is a `separator`. Left and Right change the width (16 px in the list, 2 percent for the panel), Home and End go to the limits, Enter gives the panel its first width                                          | Seen for the list           |
| A menu                                               | Up, Down, Home, End; a number picks the line that shows it; Escape closes and returns to the button                                                                                                              | Seen for the approval menu  |
| A window                                             | Tab stays inside; Escape closes; the focus returns to what opened it, also when that was a line of a menu that is gone (`useFocusReturn`)                                                                        | Seen                        |
| The tabs of the side panel                           | Left, Right, Home, End change the tab; Delete closes it                                                                                                                                                          | Seen for Delete             |
| The model menu                                       | Arrow keys between the lines, Escape back to the word under the box                                                                                                                                              | Seen for opening and Escape |
| A permission question                                | Two buttons in the order Deny, Allow. A press in the first 400 ms answers nothing (`APPROVAL_SETTLE_MS`), so a key already on its way cannot agree to anything; Up, Down, Page keys and Space scroll the content | Read                        |
| The search of the public site                        | Ctrl or Cmd with K; Up and Down; Enter follows the line; Escape returns                                                                                                                                          | Seen                        |

The registry of the chat's shortcuts is `CHAT_SHORTCUTS` in `packages/ui/unified-chat/src/lib/shortcutRegistry.ts`; the window
"Keyboard shortcuts" and the settings page list it, and most can be changed there.

Escape is one key with several jobs. The order is: the open menu or window closes first, then full view of the side panel ends, then
a running answer stops, then the caret goes to the box. Beside the chat, Escape does not close the side panel; over the chat, on a
phone, it does. Seen for the panel.

### Focus

- The ring is 2 px in `--focus-ring` in the app and `--s-mark` on the site, always visible on the keyboard and hidden for the
  pointer. A field shows a stronger edge in grey and no ring. The message box gets a ring in the ink, only when Tab reached it.
- Two places draw no ring on purpose: `main` after the skip link, and a window that got the focus from the page.
- After a press that removes its own button (a closed tab, the closed panel), the focus goes to the nearest thing that is left
  (`panel-press.ts`, `useRememberMenuButton`). Seen: closing the last tab puts it on "Open side panel".
- A sheet over the page makes the rest `inert`, and closing it returns to the fold button. Seen.

## Screen readers

**Landmarks.** One `main` on every page that was opened. In the app also a `navigation` named "Chat history", the side panel as
`complementary` ("Side panel") or, over the chat, as a modal `dialog`, and the overview as an `aside`. On the site the header, a
`navigation` named "Primary", `main` and the footer.

**Headings.** The start page and every main page have one `h1`. A conversation has it too, hidden from view, with the title of the
chat. In the list, sections are `h2` and projects `h3`. In Settings the name of each pane is an `h2`; the page behind the window keeps
its `h1`. Seen.

**Names.** A control drawn only as an icon has an `aria-label`. The accessibility tree of the browser held no button, link or
field without a name on `/chat`, `/chat/agents`, `/chat/library`, `/settings`, `/admin`, `/developers`, `/`, `/pricing` and `/download`
at 390 wide. Seen. Names carry state in words where the eye sees a mark: "Fix the discount, Needs
you", "Open list, 2 chats need you", "Overview. New file".

**What is spoken without being asked** (live regions):

| What                                                                   | Where                                                                                             | How                        |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------- |
| The answer, in pieces of about two seconds, whole words only           | `useStreamAnnouncement` in `packages/ui/unified-chat/src/components/markdown/StreamAnnouncer.tsx` | polite                     |
| How a turn ended: complete, stopped, failed, waiting for your approval | `buildStreamAnnouncement`, one hidden line in `ChatMessageList`                                   | polite                     |
| The step the assistant works on                                        | `AgentActivityTimeline`                                                                           | polite                     |
| Which of several answers is shown                                      | `VariantPager`                                                                                    | polite                     |
| A notice; a failure or a warning                                       | `NoticeCard`, `ProductNoticeCard`                                                                 | `status`; `alert`          |
| A page that loads, a spinner                                           | `RouteLoading`, `Spinner`                                                                         | `status`                   |
| The new place of a moved section                                       | `ListSection`, `OverviewSections`                                                                 | polite                     |
| A passing message                                                      | `SonnerToaster`                                                                                   | by the library             |
| An error in a field of the site                                        | `ContactField`                                                                                    | `alert`, tied to the field |

The transcript itself is a `log` with `aria-live="off"`: the two first rows speak for it, so that an answer is not read twice.
Read. No part of this was heard with a real screen reader.

**Language.** `<html lang>` and `dir` follow the chosen language (`applyDocumentLanguage` in `apps/web/app/i18n/index.ts`). Your own
message and names in the list have `dir="auto"`, so each stands in its own direction.

## Contrast

Two measurements exist, and one was made for this page.

- `theme-contrast.test.ts` computes the ratio of token pairs from the style sheets: every word role on every surface it can stand
  on at 4.5, the ring and the edges of controls at 3, words on fills, the six colours of code, the five accents on their fill, the
  tokens of the sign-in form and the leftover `--agi-*` set, in light and dark. It reads `--chat-*`, `--surface-*` and `--text-*`; it does
  **not** read the site's `--s-*` tokens, and it leaves one pair out on purpose: a link on a chosen row.
- `qa-14-public-route-contrast.spec.ts` measures the words as drawn on a list of public pages. See [quality.md](quality.md).
- For this page every visible word on ten signed-in screens and nine public pages was compared with the ground behind it, in light
  and dark at 1440 wide. None was under 4.5 (3 for large text). A planted grey word was found, so the measurement works. Words over a
  picture were left out: thirteen on `/`, one each on `/pricing` and `/contact-sales`. Seen.

Hover, disabled and error states were not part of that measurement. The switch "High contrast" and the system setting strengthen lines
and quiet words in the app and do nothing on the site, which has no rule for either. Windows' own contrast themes (`forced-colors`) get
a frame round every control and a thick ring. Read.

## Touch

With a coarse pointer `globals.css` gives every `button` at least 40 px of height, and the newer parts of the app ask for 44: rows of
the list and the panel, tabs, the row under the box, menus of a chat. Small buttons keep their size and get a larger area to press
through a pseudo element (`PHONE_TOUCH_HIT_AREA_CLASS`, `SendButton`, `Switch`). On a screen that cannot hover, buttons that appear
on hover are always there. Every field is 16 px, so that Safari does not zoom in.

Measured at 390 wide, controls under 44 px high (larger press areas counted):

| Screen                             | Under 44                                                                                    | Under 24                                                                            |
| ---------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| The start page of the chat         | none but the field itself                                                                   | none                                                                                |
| Library, Chats and tasks           | the search field, New, Sort, Recently deleted, Filter (36 or 40)                            | none                                                                                |
| Settings                           | about sixty: section buttons, switches and buttons at 40, the switches of the sidebar at 34 | none                                                                                |
| Founder console, developer console | tabs and buttons at 36 to 40                                                                | none                                                                                |
| Public pages                       | one to six for each page                                                                    | the two consent boxes of the contact field, 18 by 18, inside labels that are larger |

So the app keeps the 24 px of WCAG 2.2 AA everywhere that was measured, and the 44 px of the
[public site standard](../../standards/public-site-design.md#checks) on the site's own controls, but not in Settings. Seen.

## Motion

The system setting and the switch in Settings both end every animation and transition at once
([design-system.md](design-system.md#motion)). On the site scroll scenes are built inside `@supports` and
`prefers-reduced-motion: no-preference`, so without them a page is a plain sequence (`home-story.module.css`). A product window that
would play one action when it comes into view shows its end at once (`useSeen`). With reduced motion the start page still had three
running animations, against 47 without. Which three was not looked up. Seen.

## Right to left

Languages with `rtl: true` exist in `packages/ui/i18n/src/languages.ts` (Arabic), but only English and Spanish can be chosen
(`SELECTABLE_LANGUAGE_CODES`), so nobody can reach a mirrored layout today. The app is written for it: almost all spacing uses the
start and end classes. With `dir="rtl"` set by hand the list, header, message box and side panel mirror correctly at 1440. Two things
do not: the list as a sheet still slides in from the left while its button stands at the right, and the close button of `Sheet` stays at
the right. Seen.

## Known limits

Found on 2026-12-27. None of them was changed.

1. **The skip link leads nowhere on some screens.** `SkipLinks` points to `#main-content`. The workspace console (`WorkspaceConsoleShell`) and five
   operator pages (`/admin`, and under it `plugins`, `refunds`, `releases` and `workspace-deletion`) have a `main` without that id. After pressing the link the focus is still on it. Seen on `/workspace` and `/admin`.
2. **Settings on a phone is dense.** About sixty controls are 34 to 40 px high.
3. **The switch misses its own aim by 4 px.** Its press area is meant to be 44 and measures 40, because the inset starts inside the
   border (`Switch`, and the same class in `SettingsModal`). Seen.
4. **Names in English in every language.** "Message input", "Skip to main content", "Back to chat", "Previous response", "Follow-up
   suggestions" and others are written in the component and not in the catalogue. A Spanish screen reader reads them in English. Read.
5. **The reasoning line hides its words from voice control.** `ThinkingBlock` shows "Thought for 12 seconds" and is named "Expand
   reasoning". While it runs, the visible line sits in a live region and changes every second. Read; whether it is spoken was not
   heard.
6. **Two shortcuts are in no list.** Ctrl or Cmd with `;` (side chat) and with Shift and B (browser, only in AGI Desktop) live in
   `side-panel-shortcuts.ts` and not in the registry, so the shortcuts window does not name them and they cannot be changed. Read.
7. **Fields of the site show two edges with the caret**: the site's own and a grey line inside it that is meant for the app. Seen on
   `/contact-sales`.
8. **High contrast does not reach the public site.** Read.
9. **A turning ring stands still with reduced motion.** The comment in `globals.css` says that a spinner is slowed and not stopped,
   because a still one looks like a hung screen. The blanket rule above it is `!important`, so `animate-spin` runs once for no time
   at all. `RunningRing` and a few buttons use it; the words beside them still say what happens. Seen.
10. **The chat at 400 percent zoom** leaves little room above the box.
11. **Two patterns for one kind of menu.** The menus behind plus and the model word are `dialog`s with buttons and arrow keys
    (`AnchoredComposerMenu`), the others are `menu`s. They behave alike and are announced differently. Seen.

What was not tried: a real screen reader, a real phone or tablet, Safari and Firefox, Windows contrast themes, a full journey from
sign-in to a sent message with the keyboard alone, and any state that needs a model to answer.

## Related documents

- [`docs/compliance/accessibility.md`](../../compliance/accessibility.md): target, gates, evidence.
- [quality.md](quality.md): the tests that run in a browser and at which widths.
- [`docs/qa/chat/sidebar-and-shell.md`](../../qa/chat/sidebar-and-shell.md) and
  [`docs/qa/settings/general-appearance-keyboard.md`](../../qa/settings/general-appearance-keyboard.md): the same behaviour as steps.
- The help article `keyboard-shortcuts.md` in `apps/web/content/support/`, and the public page `/accessibility`: what people are told.
