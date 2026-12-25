---
id: "PLAN-desktop-005"
type: "test-plan"
title: "Desktop · 5. Application shell and navigation components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "5"
---
# Desktop · 5. Application shell and navigation components

33 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S5.01 Application header.

- **Expected:** A persistent top header shows where the user is (brand/conversation title) and the primary actions for the current view.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:7279; apps/web/features/chat/pages/WebChatPage.tsx:7313
- **Where to find it:** Open any chat that has messages, then look at the top bar (Share button and chevron menu at the top right) (labels found in the code)
- **Needs:** a chat that already has messages

## S5.02 Product or mode switcher.

- **Expected:** A control lets the user switch between product areas or modes (chat, projects, code, work, etc.) from the shell.
- **Code:** done. Evidence present: apps/web/shared/components/layout/app-nav-items.ts:106; apps/web/shared/components/layout/WebAppShell.tsx:470
- **Where to find it:** Sidebar > Chat, Projects, Library, Sites, Health, Study (nav rows); and the Home | Code switch above the chat list (labels found in the code)
- **Needs:** none (Health appears only when a health space is available; Home | Code only when Code is enabled)

## S5.04 Workspace switcher.

- **Expected:** From the shell, the user can see the active workspace and switch between personal and team workspaces.
- **Code:** done. Evidence moved: apps/web/shared/components/layout/AccountMenuItems.tsx:82; apps/web/features/workspaces/components/WorkspaceMenuItems.tsx:85 (quoted code not found in the file now)
- **Where to find it:** Sidebar bottom > account button (Account menu for your name) > Workspace > Personal / Enterprise (labels found in the code)
- **Needs:** a second workspace (a team/enterprise membership) for switching; a Free account shows only Personal

## S5.05 Sidebar expand/collapse control.

- **Expected:** A control collapses the navigation sidebar to a rail (or hides it) and expands it again.
- **Code:** done. Evidence moved: packages/ui/ui/src/sidebar/Sidebar.tsx:578; packages/ui/ui/src/sidebar/Sidebar.tsx:465 (quoted code not found in the file now); apps/web/shared/components/layout/WebAppShell.tsx:632
- **Where to find it:** Sidebar header > Toggle sidebar button (keyboard: Cmd+B on Mac, Ctrl+B on Windows) (labels found in the code)
- **Needs:** a wide window (desktop width); on a phone the sidebar is a drawer instead

## S5.07 Sidebar search input.

- **Expected:** The navigation sidebar has a search entry that filters or searches conversations.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/Sidebar.tsx:518; apps/web/shared/components/layout/WebAppShell.tsx:618
- **Where to find it:** Sidebar > Search (row with a Search icon, shortcut shown as Cmd+Shift+F, or Ctrl+Shift+F on Windows) (labels found in the code)
- **Needs:** at least one saved chat with a known title

## S5.08 New-chat action.

- **Expected:** A persistent New chat action starts a fresh conversation from anywhere in the shell.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/Sidebar.tsx:601; apps/web/features/chat/pages/WebChatPage.tsx:7155
- **Where to find it:** Sidebar > New Chat button at the top of the sidebar (shortcut Shift+Cmd+O, or Shift+Ctrl+O on Windows) (path not confirmed in the code; trust the screen)

## S5.09 Pinned-item section.

- **Expected:** Pinned items appear in their own section at the top of navigation.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/Sidebar.tsx:770; packages/ui/ui/src/sidebar/Sidebar.tsx:263
- **Where to find it:** Sidebar > Pinned (section at the top of the chat list) (labels found in the code)
- **Needs:** at least one saved chat

## S5.10 Recent-item section.

- **Expected:** Navigation shows a list of recent conversations that open on selection.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/Sidebar.tsx:941; apps/web/shared/components/layout/WebAppShell.tsx:328
- **Where to find it:** Sidebar > Recents (heading above the chat list) (labels found in the code)
- **Needs:** at least two saved chats

## S5.11 Project-grouped recents.

- **Expected:** Recent conversations can be shown grouped under their projects in navigation.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/Sidebar.tsx:906; packages/ui/ui/src/sidebar/Sidebar.tsx:257
- **Where to find it:** Sidebar > Recents heading > Organize chats (sliders icon) > By project or In one list (labels found in the code)
- **Needs:** a project with at least one chat moved into it

## S5.12 Date-grouped recents.

- **Expected:** Recent conversations are grouped by date buckets (Today, Yesterday, This week, Older).
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/Sidebar.tsx:270; packages/ui/ui/src/sidebar/Sidebar.tsx:958
- **Where to find it:** Sidebar > Recents > date group headings (labels found in the code)
- **Needs:** chats from several different dates

## S5.13 Conversation row.

- **Expected:** Each conversation row shows its title, indicates the active one, and opens the conversation.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/SessionItem.tsx:253; packages/ui/ui/src/sidebar/SessionItem.tsx:139
- **Where to find it:** Sidebar > Recents > a chat row (click the title) (labels found in the code)
- **Needs:** at least two saved chats

## S5.14 Project row.

- **Expected:** Navigation shows project rows that open the project (and expose its actions).
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/Sidebar.tsx:1354; packages/ui/ui/src/sidebar/Sidebar.tsx:1463; apps/web/shared/components/layout/WebAppShell.tsx:384
- **Where to find it:** Sidebar > Projects > a project name (labels found in the code)
- **Needs:** a project (create one first)

## S5.15 Task row.

- **Expected:** Background work/tasks appear as rows marked as tasks (distinct from chats) with their state, and open on selection.
- **Code:** done. Evidence moved: packages/ui/ui/src/sidebar/SessionItem.tsx:170 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:6971
- **Where to find it:** Sidebar > Recents > a row marked Work (a small dot with the word Work for screen readers) (labels found in the code)
- **Needs:** a Work task that already exists (how to start one was not confirmed in the code I read)

## S5.16 Resource-type icon.

- **Expected:** Rows in mixed lists carry an icon (or equivalent marker) that tells the resource type apart (chat, project, task, file) visually and for assistive tech.
- **Code:** done. Evidence present: apps/web/shared/components/CommandPalette/CommandPalette.tsx:85; apps/web/shared/components/CommandPalette/CommandPalette.tsx:393; apps/web/shared/components/CommandPalette/CommandPalette.tsx:600
- **Where to find it:** Press Cmd+K > type a word > results show an icon and a type label for each row (labels found in the code)
- **Needs:** a chat and a project whose names match a word you type

## S5.17 Running-task indicator.

- **Expected:** Navigation marks items whose task or response is still running, visually and for screen readers.
- **Code:** done. Evidence present: apps/web/shared/components/layout/WebAppShell.tsx:265; apps/web/shared/components/layout/WebAppShell.tsx:280
- **Where to find it:** Sidebar > Recents > the chat row whose reply is still running (labels found in the code)
- **Needs:** an account that can send a message and get a reply

## S5.18 Needs-input indicator.

- **Expected:** Navigation marks items that are blocked waiting for the user (approval or input).
- **Code:** done. Evidence present: apps/web/lib/server/neon-chat.ts:69; apps/web/shared/components/layout/WebAppShell.tsx:281; apps/web/features/chat/pages/WebChatPage.tsx:6972; packages/ui/ui/src/sidebar/SessionItem.tsx:157; packages/ui/ui/src/sidebar/SessionItem.tsx:192
- **Where to find it:** Sidebar > Recents > a chat row with an amber dot (labels found in the code)
- **Needs:** a run that is waiting for your approval or input

## S5.19 Unread-result indicator.

- **Expected:** Items with new results the user has not seen are marked unread (visually and for assistive tech) and clear when opened.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/SessionItem.tsx:194; packages/ui/ui/src/sidebar/SessionItem.tsx:254
- **Where to find it:** Sidebar > Recents > chat row with a blue dot and bold title (set Mark as unread from More options) (labels found in the code)
- **Needs:** at least one saved chat

## S5.20 Item overflow menu.

- **Expected:** Each row has an overflow (⋯) menu with its actions (share, rename, pin, archive, move, delete).
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/SessionItem.tsx:308; packages/ui/ui/src/sidebar/SessionItem.tsx:353
- **Where to find it:** Sidebar > hover a chat row > More options (three dots) (labels found in the code)
- **Needs:** at least one saved chat; a project for Move to project

## S5.21 Inline rename field.

- **Expected:** A row can be renamed in place (inline field, Enter to save, Escape to cancel) and the new title persists.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/SessionItem.tsx:218; apps/web/shared/components/layout/WebAppShell.tsx:345
- **Where to find it:** Sidebar > chat row > More options > Rename (labels found in the code)
- **Needs:** at least one saved chat

## S5.25 Back and forward navigation.

- **Expected:** Back and forward navigation move through the user's in-app history.
- **Code:** done. Evidence present: apps/desktop/electron/appMenu.ts:421; apps/desktop/electron/main.ts:2378
- **Where to find it:** Menu bar > History > Back and Forward (desktop app only; in the browser use the browser's back and forward buttons) (labels found in the code)
- **Needs:** the Electron desktop app for the menu; a browser for the browser's own back button

## S5.26 Global command palette.

- **Expected:** A global command palette (keyboard-invoked) searches and runs app commands and destinations.
- **Code:** done. Evidence present: apps/web/shared/components/CommandPalette/CommandPaletteProvider.tsx:16; apps/web/shared/components/CommandPalette/CommandPalette.tsx:234
- **Where to find it:** Press Cmd+K anywhere (Ctrl+K on Windows) > command palette (labels found in the code)

## S5.27 Keyboard-shortcut help.

- **Expected:** A keyboard-shortcut help view lists the available shortcuts and is reachable from the app.
- **Code:** done. Evidence present: apps/web/shared/components/layout/AccountMenuItems.tsx:111; apps/web/shared/components/layout/WebAppShell.tsx:623
- **Where to find it:** Account menu (bottom of sidebar) > Get help > Keyboard shortcuts (or press Cmd+/) (labels found in the code)

## S5.28 Notification center.

- **Expected:** A notification center lists account notifications, shows an unread count, and lets the user open and mark them read.
- **Code:** done. Evidence moved: apps/web/shared/components/layout/SidebarBrandRow.tsx:10; apps/web/features/notifications/components/NotificationBell.tsx:85 (quoted code not found in the file now)
- **Where to find it:** Sidebar top, next to the AGI wordmark > bell button (Notifications) (labels found in the code)
- **Needs:** a notification (for example a finished run); an empty account shows the empty message

## S5.29 User/profile menu.

- **Expected:** A user/profile menu shows who is signed in and offers account actions (settings, plan, sign out).
- **Code:** done. Evidence present: apps/web/shared/components/layout/WebAppShell.tsx:531; apps/web/shared/components/layout/AccountMenuItems.tsx:82; apps/web/shared/components/layout/AccountMenuItems.tsx:159
- **Where to find it:** Sidebar bottom > account button (Account menu for your name) (labels found in the code)

## S5.30 Help menu.

- **Expected:** A help menu gathers help centre, support contact, feedback and shortcuts in one place.
- **Code:** done. Evidence present: apps/web/shared/components/layout/AccountMenuItems.tsx:95; apps/web/shared/components/layout/WebAppShell.tsx:514
- **Where to find it:** Account menu (bottom of sidebar) > Get help (labels found in the code)

## S5.31 Upgrade entry.

- **Expected:** A visible Upgrade entry in the shell takes an eligible user into the plan upgrade flow.
- **Code:** partial. Evidence moved: apps/web/lib/server/billing-waitlist-access.ts:22 (quoted code not found in the file now)
- **Known to be unfinished:** owner-held (lead ruling 2026-09-28): the billing waitlist stays on by owner decision; paid checkout, portal and store purchases need a redeemed access code. aaae88832e added AGI_BILLING_WAITLIST_OPEN, which stays unset at deploy until the owner opens paid upgrades
- **Where to find it:** Sidebar account footer > "Free plan" row > Upgrade button; or the account menu ("Account menu for ..." in the sidebar) > Upgrade (labels found in the code)
- **Needs:** a Free account

## S5.32 Connection-status indicator.

- **Expected:** A status indicator shows whether the app is connected to its backend/runtime and offers reconnect when not.
- **Code:** done. Evidence moved: apps/web/app/AppRuntimeMounts.tsx:22 (quoted code not found in the file now); apps/web/shared/components/OfflineIndicator.tsx:42
- **Where to find it:** Any screen > the status strip that drops in below the header (labelled "Network status indicator"); it appears on connection loss or a sync error, with no menu (labels found in the code)
- **Needs:** a Mac with Wi-Fi that can be switched off, and a signed-in account

## S5.33 Offline indicator.

- **Expected:** When the device loses network, a visible offline indicator appears and clears when back online.
- **Code:** done. Evidence moved: apps/web/app/AppRuntimeMounts.tsx:22 (quoted code not found in the file now); apps/web/shared/components/OfflineIndicator.tsx:13
- **Where to find it:** Any screen > turn off Wi-Fi; the status strip under the header appears; turn Wi-Fi back on (labels found in the code)
- **Needs:** a Mac with Wi-Fi that can be switched off, and a signed-in account; queued items show "pending" only if some work is waiting

## S5.34 Release/update indicator.

- **Expected:** The app tells the user when a new release is available (or just installed) and how to get it.
- **Code:** done. Evidence moved: apps/desktop/electron/appMenu.ts:241 (quoted code not found in the file now); apps/desktop/electron/main.ts:621; apps/desktop/electron/preload.ts:171
- **Where to find it:** Menu bar > the app's own menu (the menu named after the app, far left, next to the Apple menu) > Check for Updates… (labels found in the code)
- **Needs:** a Mac desktop build; to see the update-available or update-ready dialog a newer published version must exist (otherwise only the up-to-date dialog appears)

## S5.35 Mobile navigation drawer.

- **Expected:** On narrow screens navigation lives in a slide-in drawer opened from a header button, with focus management and dismissal.
- **Code:** done. Evidence present: apps/web/shared/components/layout/WebAppShell.tsx:692; apps/web/shared/components/layout/WebAppShell.tsx:653
- **Where to find it:** Resize the app window narrower than 768 px > header button at top-left labelled "Open navigation" > navigation drawer slides in from the left (labels found in the code)
- **Needs:** a window narrower than 768 px

## S5.37 Tablet split-navigation layout.

- **Expected:** On tablet widths navigation and content sit side by side (persistent or rail sidebar) instead of a phone drawer.
- **Code:** done. Evidence present: apps/web/shared/components/layout/app-shell-layout.ts:38; apps/web/shared/components/layout/WebAppShell.tsx:631
- **Where to find it:** no screen of its own. Code (app-shell-layout.ts) keeps the sidebar persistent in landscape but uses a rail that expands over the content in portrait, which is not the side-by-side layout Expected describes.
- **Needs:** a window that can be resized to tablet widths

## S5.38 Resource deep links.

- **Expected:** Each resource (conversation, project, task) has a stable link that opens it directly in the app.
- **Code:** done. Evidence present: apps/desktop/electron/main.ts:2585; apps/desktop/electron/main.ts:2574
- **Where to find it:** Sidebar > the bell icon next to the wordmark (notifications) > click a notification about a chat, project or task (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in account with a notification that links to a chat or task

## S5.39 Route-level loading and unavailable-resource screens.

- **Expected:** Routes show a loading state while resolving and a clear not-found/unavailable screen for missing or forbidden resources.
- **Code:** done. Evidence present: apps/web/app/chat/loading.tsx:4; apps/web/features/notifications/components/ProductLinkUnavailable.tsx:18
- **Where to find it:** Open a chat link whose chat was deleted (for example from a notification about it): the screen shows "Conversation not found"; the "Loading chat" screen appears while the chat resolves (some labels not found in the code; trust the screen)
- **Needs:** a Free or paid account and a chat you can delete
