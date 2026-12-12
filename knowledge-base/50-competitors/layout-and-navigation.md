---
id: "COMP-layout-and-navigation"
type: "competitor-trace"
title: "Layout and navigation"
gemini_evidence_checked: "2026-12-07"
basis: "official competitor pages (Claude and ChatGPT saved 2026-11-22, Gemini and the added capabilities read 2026-12-07); AGI status from code inspection, re-traced 2026-12-12 where all three leaders have the capability"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Layout and navigation: competitors to requirements

Capabilities in this topic that Claude, ChatGPT or Gemini offer and the first catalogue of 2026-11-24 did not list. Added by the three-leader study of 2026-12-07.

**How the products divide this topic.** This topic did not exist in the first catalogue. Every capability here is study-added: competitor evidence only, with no AGI requirement or implementation trace yet.

Each capability below is traced: competitor evidence from Claude, ChatGPT and Gemini, AGI requirement, current implementation, gap, acceptance criteria, verification. Claude and ChatGPT behaviour comes from the pages saved 2026-11-22; Gemini behaviour, and every capability marked as added by the study, from official pages read on 2026-12-07. A capability that all three leaders have and AGI lacks or has only in part is marked **All three leaders have this: build now** (see [build-now.md](build-now.md)).

| ID | Capability | Claude | ChatGPT | Gemini | AGI today | Verified | Priority |
|---|---|---|---|---|---|---|---|
| [CAP-layout-and-navigation-01](#cap-layout-and-navigation-01) | Collapsible sidebar with chat history | yes | yes | yes | built | not traced |  |
| [CAP-layout-and-navigation-02](#cap-layout-and-navigation-02) | New chat control | yes | unknown | unknown | unknown | not traced |  |
| [CAP-layout-and-navigation-03](#cap-layout-and-navigation-03) | Pin or star chats and projects in the sidebar | partly | unknown | yes | unknown | not traced |  |
| [CAP-layout-and-navigation-04](#cap-layout-and-navigation-04) | Search overlay over chats, projects and files | yes | yes | partly | unknown | not traced |  |
| [CAP-layout-and-navigation-05](#cap-layout-and-navigation-05) | Command palette actions | yes | unknown | unknown | unknown | not traced |  |
| [CAP-layout-and-navigation-06](#cap-layout-and-navigation-06) | Keyboard shortcut list in the product | yes | unknown | partly | unknown | not traced |  |
| [CAP-layout-and-navigation-07](#cap-layout-and-navigation-07) | Shortcut to show or hide the sidebar | yes | unknown | unknown | unknown | not traced |  |
| [CAP-layout-and-navigation-08](#cap-layout-and-navigation-08) | Chats and background tasks in one list | yes | unknown | partly | unknown | not traced |  |
| [CAP-layout-and-navigation-09](#cap-layout-and-navigation-09) | Side-by-side canvas or artifact panel | yes | unknown | yes | unknown | not traced |  |
| [CAP-layout-and-navigation-10](#cap-layout-and-navigation-10) | Pop-out or dock the assistant panel | unknown | unknown | yes | unknown | not traced |  |
| [CAP-layout-and-navigation-11](#cap-layout-and-navigation-11) | Home or empty state with prompt suggestions | unknown | unknown | unknown | unknown | not traced |  |
| [CAP-layout-and-navigation-12](#cap-layout-and-navigation-12) | Header controls (model picker, share, more menu) | unknown | unknown | partly | unknown | not traced |  |
| [CAP-layout-and-navigation-13](#cap-layout-and-navigation-13) | Branch off a side conversation | yes | unknown | unknown | unknown | not traced |  |

## CAP-layout-and-navigation-01 Collapsible sidebar with chat history

A left panel lists recent chats and other destinations and can be opened or closed.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai web: yes**
  - [https://support.claude.com/en/articles/8887527-customizing-your-appearance-settings](https://support.claude.com/en/articles/8887527-customizing-your-appearance-settings) (checked 2026-12-07): The sidebar cannot be turned off but a button at its top left opens and closes it; recents, starred projects and a Scheduled item sit in it. Plans: all (not tier-limited on the page).
- **chatgpt.com web and apps: yes**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): The sidebar holds Search, Projects and Library (or Space depending on account); on mobile it may need the Home tab first. Plans: not tier-limited on the page.
- **gemini.google.com web and mobile: yes**
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): A side panel shows pinned and recent chats and opens from the Menu icon at the top when hidden. Plans: Google Account.

**AGI status as of 2026-12-12: built.** Basis: re-traced against main on 2026-12-12.

Entry point: Sidebar toggle in the web app shell header; Cmd/Ctrl+B; mobile drawer Size of the work: small.

- web: built: WebAppShell persistent collapsible sidebar (sidebarCollapsed in UI store), icon rail on tablet portrait, modal drawer on compact, Cmd/Ctrl+B toggle, sessions and projects listed with actions
- mobile: built: drawer (DrawerContent) with pinned and recent conversations and projects
- desktop: shows hosted web app
- cli: not applicable (terminal; sessions resumable by command)
- chrome: partly built: side panel keeps chat state and history share; no collapsible sidebar list found
- vscode: built: sidebar webview with recent chats in the empty state plus native History view

- Code (re-traced 2026-12-12): `apps/web/shared/components/layout/WebAppShell.tsx:159`; `apps/web/shared/components/layout/WebAppShell.tsx:452`; `apps/web/shared/components/layout/WebAppShell.tsx:649`; `apps/web/shared/components/layout/sidebar-session-rows.ts`; `apps/mobile/src/features/drawer/components/DrawerContent.tsx:489`; `apps/extension-vscode/src/features/sidebar-webview/webviewContent.ts:2183`

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-02 New chat control

A button or shortcut that starts a fresh conversation.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude desktop app (Code tab): yes**
  - [https://code.claude.com/docs/en/desktop](https://code.claude.com/docs/en/desktop) (checked 2026-12-07): In the desktop app's Code tab, + New in the sidebar or Cmd/Ctrl+N starts a new session; the claude.ai chat button itself is not described on a page read today. Plans: paid for Code.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): The sidebar page explicitly does not describe the New chat control. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): The recent-chats page does not describe a New chat button. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-03 Pin or star chats and projects in the sidebar

The user keeps chosen items at the top of the sidebar.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: partly**
  - [https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects](https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects) (checked 2026-12-07): Starring a project pins it to the left side panel; pinning individual chats was not described in the pages read. Plans: projects need a paid or free account per page.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): The sidebar page lists no pinning. Plans: n/a.
- **gemini.google.com and mobile: yes**
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): Hover a chat under Recent, More, Pin; pinned chats rise to the top of Recent; rename and delete are in the same menu. Plans: Google Account; work or school accounts cannot delete chats.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-04 Search overlay over chats, projects and files

A search surface, opened by a shortcut, finds your own chats, projects and files with filters.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude desktop app: yes**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): Cmd/Ctrl+K opens a command palette from which a chat, project, task or session can be archived or deleted (reported from the release notes; the claude.ai web chat search is not described). Plans: desktop app.
- **chatgpt.com web: yes**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): Search opens from the sidebar or Ctrl/Cmd+K, covers chats (incl. archived), projects, images, documents and connected Drive files, with All, Chats, Images, Documents and Projects filters; it does not search the web or locked chats. Plans: not tier-limited on the page.
- **gemini.google.com: partly**
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): A Search entry in the side panel takes a text query and Enter; no keyboard-opened overlay or filter set is described. Plans: Google Account.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-05 Command palette actions

A palette runs app commands (archive, delete, switch) rather than only searching content.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude desktop app: yes**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): The command palette (Cmd/Ctrl+K) can archive or delete the current chat, project, task or coding session. Plans: desktop app.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): Ctrl/Cmd+K opens search of content; no command actions are described. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): No command palette appears in the side-panel help. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-06 Keyboard shortcut list in the product

The product shows or documents a list of its keyboard shortcuts and lets users change them.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude desktop app: yes**
  - [https://code.claude.com/docs/en/desktop](https://code.claude.com/docs/en/desktop) (checked 2026-12-07): Cmd/Ctrl+/ opens a Keyboard shortcuts settings page where shortcuts can be changed or turned off (documented for the Code tab). Plans: desktop app.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): Only Ctrl/Cmd+K is documented on the official page read; other shortcuts appear only in community posts. Plans: n/a.
- **Gemini desktop app and Gemini in Chrome: partly**
  - [https://gemini.google/desktop/](https://gemini.google/desktop/) (checked 2026-12-07): Desktop shortcuts (Alt+Space, Option+Space) are documented and customizable in settings; the web chat has no shortcut list on any page read. Plans: Google Account.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-07 Shortcut to show or hide the sidebar

A key combination toggles the sidebar.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude desktop app: yes**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): Cmd/Ctrl+B shows and hides the sidebar (reported from release notes). Plans: desktop app.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No sidebar shortcut on the official page read. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): No sidebar shortcut on the help page read. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-08 Chats and background tasks in one list

Longer-running task runs appear in the same recents list as chats.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai and Cowork: yes**
  - [https://support.claude.com/en/articles/16761823-claude-cowork-and-chat-are-one-claude](https://support.claude.com/en/articles/16761823-claude-cowork-and-chat-are-one-claude) (checked 2026-12-07): Chats and longer Cowork tasks share one Recents list. Plans: not stated in the snippet read.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): Search lists chats, projects, images and documents; tasks are not named. Plans: n/a.
- **Gemini app: partly**
  - [https://gemini.google/release-notes/](https://gemini.google/release-notes/) (checked 2026-12-07): Tasks run in the background and send results as notifications (2026-11-17), with a separate Find and manage your tasks help page; whether they share the chat list was not confirmed. Plans: free for many users (2026-11-17).

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-09 Side-by-side canvas or artifact panel

Generated documents or apps open in a panel beside the chat with edit and share.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai artifacts: yes**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): Release notes of 2026-11-24 let artifacts be installed as Mac or Windows desktop apps (beta), so artifacts are a current feature; the side panel layout itself was not described on a page read. Plans: not stated.
- **chatgpt.com canvas: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No canvas page was read today. Plans: n/a.
- **gemini.google.com Canvas: yes**
  - [https://support.google.com/gemini/answer/16047321](https://support.google.com/gemini/answer/16047321) (checked 2026-12-07): Canvas opens a panel with preview, Code view, console, Select and ask edits, share and export. Plans: not stated on the page.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-10 Pop-out or dock the assistant panel

The assistant window can be detached or docked beside the page being worked on.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): No pop-out or dock control appears in the 20 latest entries. Plans: n/a.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): Not described. Plans: n/a.
- **Gemini in Chrome: yes**
  - [https://support.google.com/gemini/answer/16283624](https://support.google.com/gemini/answer/16283624) (checked 2026-12-07): The Gemini in Chrome chat can be popped out or docked, models switched and recent chats found; shortcut Alt+G on Windows or Ctrl+G on Mac opens it per Chrome help. Plans: no plan stated; select regions.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-11 Home or empty state with prompt suggestions

The new-chat screen shows a greeting, suggestions or shortcuts to starting points.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): No official page read today describes the home or empty state. Plans: n/a.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No official page read today describes the home or empty state. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://gemini.google/release-notes/](https://gemini.google/release-notes/) (checked 2026-12-07): Release notes mention Daily Brief and a Customize menu for skills and connected apps (2026-05-19, 2026-10-13) but no description of the empty state. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-12 Header controls (model picker, share, more menu)

Controls along the top of a chat for model choice, sharing and options.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): Not described on a page read today. Plans: n/a.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): Not described on a page read today. Plans: n/a.
- **Gemini in Chrome: partly**
  - [https://support.google.com/gemini/answer/16283624](https://support.google.com/gemini/answer/16283624) (checked 2026-12-07): The Chrome panel lets users switch models and find recent chats; the web app header is not described. Plans: no plan stated.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-layout-and-navigation-13 Branch off a side conversation

A side chat opens from the current conversation without disturbing it.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude desktop app: yes**
  - [https://code.claude.com/docs/en/desktop](https://code.claude.com/docs/en/desktop) (checked 2026-12-07): Cmd/Ctrl+; opens a side chat to branch off a conversation (documented for the desktop app). Plans: desktop app.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): Not described. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): Not described. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## Unresolved product choices

Decisions this topic needs from the owner. Nothing here has been decided.

- none listed

## Could not establish

- nothing listed
