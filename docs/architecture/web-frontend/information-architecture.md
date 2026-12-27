# Web application: information architecture

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

The whole navigation as it is built: every menu, what leads where, how a person gets from the landing page
to a first answer and from any place back, what changes with a role, a plan or a setting, and which old
addresses still work.

This page owns the order and the connections. It does not own the list of pages with their purpose
([`docs/generated/web-frontend/routes.md`](../../generated/web-frontend/routes.md)), what stands on a page
([`pages-public.md`](pages-public.md), [`pages-chat.md`](pages-chat.md),
[`pages-account.md`](pages-account.md)), or how each control is tested step by step
(`docs/qa/chat/sidebar-and-shell.md`, `docs/qa/public/header-footer-and-consent.md`).

How a statement is known: **Seen** (looked at in the running application on 2026-12-27, signed in as an
example person on Premium, at 1440 and 390 wide), **Read** (from the code only), **Unverified** (neither).

## The map

```mermaid
flowchart LR
  subgraph out["Signed out"]
    landing["Landing page /"]
    site["Public pages: header, footer, site search"]
    guest["Chat for visitors /chat, when switched on"]
    login["Sign in or sign up"]
  end
  subgraph in["Signed in"]
    home["Home: chat, with the list at the left"]
    code["Code"]
    pages["Pages of the list: Scheduled, Projects, Library, and More"]
    settings["Settings, a window over the page"]
    workspace["Workspace console"]
    staff["Staff console"]
  end
  landing --> site
  landing --> login
  site --> login
  site --> guest
  guest --> login
  login --> home
  home <--> code
  home <--> pages
  home --> settings
  code --> settings
  settings --> workspace
  pages --> staff
```

Three rules explain most of it:

1. **The address decides the area, and the session decides the meaning.** `/` is the landing page for a
   visitor and the chat for a signed-in person, at the same address.
2. **The list is the map of the signed-in app.** It stands on every page a person works on. Only the two
   consoles and a few single-purpose pages have no list, and they start with a way back.
3. **Settings is a window, not a place.** It opens over the page a person is on and closes onto it.

## The public site

The owner of every label and address in this section is
`apps/web/features/marketing/components/system/nav.ts` (`NAV_GROUPS`, `FOOTER_COLUMNS`, `FOOTER_LEGAL`).
The frame is `apps/web/features/site/components/SitePage.tsx`. Seen.

### Header

From left to right: the company mark (to `/`), three menus, Pricing, then Search, the light and dark
switch, Contact sales, Sign in, and the main button **Try chat**. A person who is signed in sees **Open chat** in
place of Sign in and Try chat.

| Menu      | Entries                                                                                                                                                                                                                                                                                                               |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Products  | AGI Chat `/web`, AGI CLI `/cli`, AGI Code for VS Code `/vscode-extension`, AGI Extension `/chrome-extension`, AGI Desktop `/desktop`, AGI Mobile `/mobile`, Features `/features`, AGI Code `/agi-code`, AI models `/ai-models`, Downloads `/download`                                                                 |
| Solutions | Teams `/teams`, Enterprise `/enterprise`, Bring your own key `/byok`, Local models `/local`, Compare AI apps `/compare`, and at the foot All use cases `/use-cases`                                                                                                                                                   |
| Resources | Documentation `/docs`, Help center `/help`, API `/api-docs`, Integrations `/integrations`, MCP directory `/connectors/mcp-directory`, API cost calculator `/ai-models/cost-calculator`, Blog `/blog`, Release notes `/release-notes`, About `/about`, Trust center `/trust`, Security `/security`, Contact `/contact` |

One panel serves the three menus. It opens under the pointer or on a press, closes shortly after the
pointer leaves, on Escape (the focus goes back to its button), on scrolling and when the focus moves away.
The menu that holds the open page is marked, by its longest matching address (`currentNavGroup`).

**On a phone** the header keeps the mark, Search, the theme switch, Try chat and **Menu**. Menu opens a sheet from the right with the same three groups as large names that unfold in place, then Pricing and Contact
sales, and at the foot Try chat, Sign in and the light and dark switch, which has no other place on a window under 360 px (`apps/web/features/site/components/SiteMenu.tsx`).

A few pages carry a short header without menus, such as pages at the end of a step (`Header` with
`minimal`, used by `apps/web/features/site/entry/EntryPage.tsx`). Read.

### Search on the site

The Search button or Command K (Control K) opens one box for the whole public site
(`apps/web/features/site/components/SiteFind.tsx`). It finds pages by name, address and summary, from the
list that also feeds the sitemap (`PUBLIC_PAGES` in `apps/web/lib/seo/public-pages.ts`). As
soon as something is typed, the last row is **Ask in chat**, which sends the words to
`/chat?starterPrompt=...`. On the documentation pages the same button
and keys open the documentation's own search instead (`answerPageSearch`).

### Footer

Above the footer stands a contact band, except on pages that are themselves a way to get in touch. The
footer has five columns, then one line of legal links.

| Column    | Links                                                                                                                                        |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Product   | Features, Pricing, Compare AI apps, Teams, Enterprise, Use cases, Integrations                                                               |
| Apps      | Web, CLI, VS Code, Chrome, Desktop, Mobile, Download                                                                                         |
| Models    | AI models, API cost calculator, Bring your own key, Local models, Providers, AGI Code                                                        |
| Resources | Docs, Help, FAQ, Blog, Skills, Release notes, Status                                                                                         |
| Company   | About, Press, Partners, Careers, Support, Contact                                                                                            |
| Legal     | Privacy choices, Legal, Privacy, Terms, Acceptable use, Cookies, a Cookie preferences button, Security, Trust centre, Accessibility, Sitemap |

`/sitemap-page` lists the fixed public pages, comparisons, use cases and blog posts, so most pages that no menu names can be found
there. Help articles, documentation pages and releases are only in their own lists and in `/sitemap.xml`
([pages-public-reading.md](pages-public-reading.md)).

## From the landing page to a first answer

1. **Landing page** `/`. The first screen has two buttons: Try it free and See plans. Try it free and the
   header's Try chat lead to `/login?redirectTo=%2F`. Seen.
2. **Sign in or sign up.** One screen, `apps/web/app/login/AuthEntryScreen.tsx`, serves `/login` and `/signup`. The place a
   person wanted travels along in `redirectTo` (`AuthRouteContext` in `apps/web/features/auth/authRoutes.ts`).
   Only addresses of our own site are followed (`postAuthDestination`). Read.
3. **Finish** `/login/complete` or `/signup/complete`. Here the account is checked, in this order: may it be used, is the
   email confirmed, is the person 18 or over, are the terms accepted
   ([pages-account.md](pages-account.md#after-the-credentials)). Read.
4. **Welcome** `/welcome`, once, for a new account that asked for nothing but the chat
   (`newAccountDestination`). Two steps: the name and the work, then a first question to choose. It ends at
   `/chat?starterPrompt=...`, or at `/chat` when skipped. Page seen; the hand-over read.
5. **The start page of the chat** `/chat`. The question is already in the message box if one was chosen on
   the way. Seen with `?starterPrompt=`.
6. **The first answer.** The first message gives the chat its own address, `/chat/<id>`, and a row at the
   top of Recents. How the answer arrives is in [`implementation.md`](implementation.md). Unverified here:
   no model answers in the example application.

**The short way.** When the chat for visitors is switched on, somebody without a session gets a small chat
at `/chat` with Log in and Sign up in reach (`apps/web/features/chat/guest/GuestChat.tsx`). The switch is a rollout
flag read by `isGuestChatAvailable`. When it is off, `/chat` leads to `/login`. Whether it is on in
production: Unverified, the flag store of the live site answers it.

**Coming back.** A person whose session ended lands on `/session-expired` with the wanted address, not on a
bare sign-in page (`apps/web/lib/server/session-expired.ts`). Read.

## The frame of the signed-in app

### The first row

It is 44 pixels high and never moves (D-2026-12-27-01). At the left end of the list: the button that
folds the list, the word **AGI** (a new chat), and at the right end the switch **Home** and **Code**. It
continues over the page with the page's own header: on a chat the title with its menu, Share, Overview and
the button of the side panel. Measured at the same place on Home, Library and Code. Seen.

### The list

`packages/ui/ui/src/sidebar/Sidebar.tsx`. From top to bottom, Seen unless it says otherwise:

| Part          | What it holds                                                                                                                                                                                                                                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two actions   | New chat, Search. Their keys show when the pointer or the focus is on the row                                                                                                                                                                                                                                                                                                   |
| Destinations  | Scheduled `/chat/schedules`, Projects `/chat/projects`, Library `/chat/library`                                                                                                                                                                                                                                                                                                 |
| More          | A page of More that is open stands as a row of its own above More while the person is on it. More unfolds in place: Sites `/chat/sites`, Health `/chat/health` (only where it is offered), Study `/chat/study`, Live artifacts `/chat/live-artifacts`, Agents `/chat/agents`, Admin `/admin/directory-sync` (workspace admins), Archived with its count (only if there are any) |
| Agents pinned | A person's own assistant and recent agents, as rows under the destinations (`agentNavPins`). None in the example. Read                                                                                                                                                                                                                                                          |
| Pinned        | Pinned projects, then pinned chats. Not shown while empty                                                                                                                                                                                                                                                                                                                       |
| Projects      | Each project unfolds to its chats. The first few show, then Show more. The heading has New project                                                                                                                                                                                                                                                                              |
| Recents       | The newest chats that are in no project, then **View all**, which opens `/chat/chats`. A chat that is open, running or waiting stays listed however old it is                                                                                                                                                                                                                   |
| Update row    | Only in AGI Desktop, when an update is ready. Read                                                                                                                                                                                                                                                                                                                              |
| Foot          | The person and their plan (the account menu); a ring that shows how much of the plan is used and opens Settings, Usage. On Free there is no ring but an Upgrade button (Read)                                                                                                                                                                                                   |

Destinations are defined once, in `APP_NAV_DESTINATIONS` in
`apps/web/shared/components/layout/app-nav-items.ts`. The command menu and the settings switch that hides
rows read the same list. Every row that leads to a page is a link (`RowLink`), so it can be opened in a new tab
like a chat. Read.

What a person can change: pin a row of More to the main list, hide a destination (Settings, General),
drag Pinned, Projects and Recents into another order or move a heading with Alt and an arrow key, show
all chats in one list instead of by project, fold a section, and drag the edge of the list between 208 and
400 pixels (272 at first, `packages/ui/ui/src/sidebar/width.ts`). The order, the pins and the width stay
in this browser. The hidden rows follow the account.

A chat row says one thing at its end: that it needs the person, that it runs, or that it failed. An unread chat
is bold. Its menu holds Share, Rename, Pin, Mark as unread, Move to project, Archive and Delete. The menu
of a project holds Share project, Rename project, Project settings, Project home, Pin project and Delete
project. Rename project and Project settings open one window over the page the person is on, the same on every page
(`useProjectSettingsWindow`). Seen; the rules of each are in [`pages-chat.md`](pages-chat.md).

**Folded.** Nothing of the list stays but its button and New chat (D-2026-12-27-02). A dot on the button
says that a chat waits. Command B (Control B) folds and unfolds, also while the caret is in the message
box (`firesInEditable` in `shortcutRegistry.ts`). Seen.

**Narrow windows.** From 900 pixels the list stands beside the page. Below that, and on a phone turned on
its side, the button opens it as a sheet over the page, 280 wide
(`resolveShellLayout` in `apps/web/shared/components/layout/app-shell-layout.ts`). It closes after a choice.

### Home and Code

The switch in the first row leads to `/chat` and `/code`. Each half keeps the first row, the width and the
folding of the list, so nothing jumps. Code has a list of its own (`apps/web/features/code/components/CodeRail.tsx`):

| Part         | What it holds                                                                                                                                                                                                                                         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two actions  | New chat (a new Code chat), Search                                                                                                                                                                                                                    |
| Destinations | Scheduled `/chat/schedules` and Artifacts `/chat/library?surface=artifact`. Both leave Code and show the list of Home                                                                                                                                 |
| More         | Plugins (the settings window), Your computer `/code/computer`, Use the terminal `/cli`, Open in the editor extension `/vscode-extension`, Work with local code `/download`, Edit sidebar (which rows stand directly in the list and which under More) |
| Cloud        | The Code chats, with a filter and a sort menu                                                                                                                                                                                                         |
| Foot         | The same person, menu and ring as on Home                                                                                                                                                                                                             |

Seen in a browser. In AGI Desktop, `/code` can be the separate AGI Code program with its own list; see
[`agi-code.md`](../agi-code.md).

## The account menu

At the foot of the list, on Home and on Code. One component decides its content:
`apps/web/shared/components/layout/AccountMenuItems.tsx`. The entries and their second levels were seen;
Upgrade, Log out and the change of a workspace were not used.

| Entry           | Leads to                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The email       | Not a link                                                                                                                                                                                        |
| Notifications   | A small list over the row. An entry opens what it names. A dot on the person's initial says that something is new                                                                                 |
| Workspace       | A second level: Personal and each workspace of the person, and Manage workspaces (Settings, Workspace). Switching reloads the app (Read)                                                          |
| Settings        | The settings window, General                                                                                                                                                                      |
| Usage           | The settings window, Usage                                                                                                                                                                        |
| Get help        | A second level: Get help (the support messenger, or `/help` where it is switched off), Email support, Send feedback, Keyboard shortcuts                                                           |
| Upgrade         | A window with the plans. Hidden when nothing is left to buy (`hasSelfServeUpgradePath`). For a plan that an organization, an app store or we look after it opens Settings, Billing instead (Read) |
| Get AGI Desktop | Only once AGI Desktop is released, and never inside it. Not shown today (Read)                                                                                                                    |
| Learn more      | How we use your data `/data-use`, Privacy & your data rights `/privacy/requests`, Terms & policies `/legal`, each in a new tab                                                                    |
| Log out         | Logs out. If work would be lost, it asks first and names it                                                                                                                                       |

## Settings

A window over the open page: a list of entries with a search field at the left, the chosen entry at the
right. On a phone it fills the screen. The entries are `WEB_SETTINGS_RAIL_GROUPS` in
`apps/web/features/settings/components/web-settings-navigation.ts`. Seen.

| Group                 | Entry           | Holds                                                    |
| --------------------- | --------------- | -------------------------------------------------------- |
| Account and billing   | Account         | Account, Security                                        |
|                       | Billing         | Billing, Referrals                                       |
|                       | Usage           | Usage                                                    |
| Settings              | General         | General, Appearance, Keyboard                            |
|                       | Personalization | Personalization, Memory                                  |
|                       | Capabilities    | Capabilities, Voice                                      |
|                       | Notifications   | Notifications                                            |
|                       | Privacy         | Privacy, Safety                                          |
|                       | Wellbeing       | Time and focus, Reflect                                  |
| Workspace and add-ons | Workspace       | Members and workspaces. Its address is `team`            |
|                       | Plugins         | Connectors, skills and plugins in one list with a filter |
|                       | Slack app       | The assistant in Slack                                   |
| Foot                  | Help            | Help                                                     |

The names of the groups are read to a screen reader and not printed. In AGI Desktop they are printed, and
a group **Desktop app** stands before the last one: General, Computer use, Browser, Developer, Storage
(`HOSTED_SETTINGS_NAV_GROUPS`, Read).

Four places have an address and no entry: archived chats, recently deleted chats and shared links are
reached from Privacy; `/settings/ads` from the menu of a sponsored card.

**Addresses.** `/settings/<name>` opens the chat with the window on it and becomes `/chat#settings/<name>`.
A folded section keeps its name: `/settings/security` opens Account at Security, `/settings/keyboard`
opens General at Keyboard, `/settings/memory` opens Personalization, and `/skills`, `/connectors`, `/apps`
and their `/settings/` forms open Plugins on their kind. A desktop section asked for in a browser opens
General. An unknown name is "not found". The rules are `resolveWebSettingsSection` and
`webSettingsPaneFor` in `apps/web/features/settings/lib/web-settings-sections.ts`; the part after `#` is
`apps/web/features/directory/routing.ts`.

## The header of a chat and the side panel

Every panel beside the chat is a tab of one side panel with one button, always the last in the header
(D-2026-12-27-03). Its first page offers a search over the files of the chat, Files, Side chat and
Research reports, and lists the files made. Further tabs are a single file, a council, the agent of the chat, and in AGI
Desktop a browser (`SidePanelTab` in `apps/web/features/chat/components/side-panel/side-panel-store.ts`).
**Overview**, beside it, lists what the chat made, read and is connected to. Each chat remembers its own
tabs. The behaviour is in [`pages-chat.md`](pages-chat.md).

Seen: the button, the first page, Overview's button.

## Search and the command menu

There are two boxes in the signed-in app, and they answer different needs.

|              | Search                                                                                                      | Command menu                                                                                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Opens with   | The Search row, or Shift Command F (Shift Control F)                                                        | Command K (Control K). No button shows it; Keyboard shortcuts lists it                                                                                              |
| Finds        | Chats, messages, code, artifacts, projects, schedules, with a row of kinds and more filters behind a button | The five newest chats, every page of the list, Code, Tasks, Settings, Billing, plans, the model, the theme, and from two letters also the content that Search finds |
| Result opens | The chat at the message, with the words marked                                                              | The page or the action                                                                                                                                              |
| File         | `apps/web/features/chat/components/dialogs/GlobalSearchDialog.tsx`                                          | `apps/web/shared/components/CommandPalette/CommandPalette.tsx`                                                                                                      |

Seen. The words of the command menu follow the chosen language, and beside "Switch AI Model" it shows the
name of the model in use (Seen). The other keys are listed in the app under Get help, Keyboard shortcuts, from
`packages/ui/unified-chat/src/lib/shortcutRegistry.ts`. In the message box, `/` opens commands of the
chat such as new, rename, archive, pin, share, model and status
(`apps/web/features/chat/lib/chat-slash-commands.ts`).

## Ways in from outside

### Addresses that open something inside a page

| Address                                                                                          | Does                                                                                                                                                                         | Known |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `/chat?starterPrompt=<text>`                                                                     | Puts the text into the message box, then leaves the address. Used by site search, Welcome and examples                                                                       | Seen  |
| `/chat?projectId=<id>`                                                                           | The next chat belongs to that project                                                                                                                                        | Read  |
| `/chat?search=true`                                                                              | Opens Search                                                                                                                                                                 | Seen  |
| `/chat?settings=<name>`, `/chat#settings/<name>`                                                 | Opens the settings window                                                                                                                                                    | Seen  |
| `/chat/<id>?share=true`                                                                          | Opens the share window of that chat                                                                                                                                          | Seen  |
| `/chat/<id>?highlightMessage=<id>&highlightQuery=<words>`                                        | Scrolls to a message and marks the words. This is what a search result opens                                                                                                 | Read  |
| `/chat/projects?new=1`                                                                           | Projects with its window for a new one                                                                                                                                       | Seen  |
| `/chat/projects/<id>?share=1`                                                                    | Opens the sharing of that project                                                                                                                                            | Read  |
| `/chat/library?surface=artifact`, `/chat/library?tab=images`                                     | Library on one kind                                                                                                                                                          | Seen  |
| `/tasks?run=<id>`                                                                                | One task                                                                                                                                                                     | Read  |
| `/open/<kind>/<id>`                                                                              | Links in emails and notifications. Finds the thing and goes there, or says that it is gone. Kinds: `PRODUCT_LINK_TARGETS` in `packages/contracts/types/src/product-links.ts` | Read  |
| `/share/<token>`, `/share/schedules/<token>`, `/shared-artifact/<token>`, `/code/shared/<token>` | Something another person shared. `/chat/from-share/<token>` continues a shared chat as one's own                                                                             | Read  |
| `/invite`, `/r/<code>`                                                                           | An invitation to a workspace; a referral                                                                                                                                     | Read  |

An address that opens a window removes its parameter once it did so, so that going back does not open it again.
`/chat/projects?new=1` keeps it while the window is open and drops it when the window closes.

### Addresses that move

Redirects are in `redirects()` in `apps/web/next.config.ts`. Every row was asked for on the running
application and answered as written. **Permanent** means the browser may remember it.

| Old address                                                                                       | Goes to                                                       | Permanent |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------- |
| `/cowork`                                                                                         | `/agi-work`                                                   | Yes       |
| `/chats`, `/chat-multi`                                                                           | `/chat`                                                       | No        |
| `/projects`, `/projects/<id>`, `/library`, `/schedules`, `/sites`, `/sites/<token>`, `/customize` | The same under `/chat`                                        | No        |
| `/terms-of-service`, `/privacy-policy`, `/cookie-policy`, `/aup`, `/acceptable-use-policy`        | The legal page                                                | Yes       |
| `/register`, `/sign-up`                                                                           | `/signup`                                                     | Yes       |
| `/sign-in`, `/auth/login`, `/forgot-password`                                                     | `/login`                                                      | Yes       |
| `/downloads`, `/documentation`, `/api-reference`                                                  | `/download`, `/docs`, `/api-docs`                             | Yes       |
| `/marketplace`                                                                                    | `/apps`                                                       | Yes       |
| `/features/ai-skills`, `/ai-skills`                                                               | `/skills`                                                     | Yes       |
| `/features/plugins`                                                                               | `/plugins`                                                    | Yes       |
| `/resources`, `/changelog`, `/solutions`, `/business`, `/community`                               | `/help`, `/release-notes`, `/use-cases`, `/teams`, `/contact` | Yes       |
| `/use-cases/consulting-businesses`, `/use-cases/it-service-providers`                             | `/use-cases/consulting`, `/use-cases/it-providers`            | Yes       |
| `/user`, `/settings/skills`, `/connectors/new`                                                    | `/settings`, `/skills`, `/connectors`                         | No        |
| Everything on `chat.agiworkforce.com`                                                             | The same path on the main address (Read)                      | Yes       |

Some pages only forward: `/chat/artifacts` and `/chat/images` to a filter of Library, `/chat/code` to
`/code`, `/chat/customize` to settings, `/billing` to Settings, Billing, `/operator` to `/admin`. Seen,
except `/operator`.

### Addresses that depend on the session

| Address                                                | Signed out                                     | Signed in                              |
| ------------------------------------------------------ | ---------------------------------------------- | -------------------------------------- |
| `/`                                                    | The landing page                               | The chat                               |
| `/agi-work`, `/agi-code`                               | The product page                               | The chat, Code                         |
| `/skills`, `/connectors`, `/apps`                      | A public explanation                           | The settings window on that kind       |
| `/login`, `/signup`                                    | The forms                                      | On to the wanted page, or the chat     |
| `/pricing` and the rest of the site                    | The page                                       | The page, with Open chat in the header |
| `/chat`                                                | The chat for visitors, or sign-in              | The chat                               |
| The other product addresses (`PRODUCT_ROUTE_PREFIXES`) | Sign-in, with the address kept in `redirectTo` | The page                               |

From a region where we do not offer the service, every address but a short list shows `/region-unavailable`
(`decideRegionAccess` in `apps/web/lib/region-access.ts`). Read.

## What changes with the person

| Who or what                             | Difference in the navigation                                                                                                                                                                                   | Known                 |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Free                                    | Upgrade beside the name, no usage ring. It opens the window with the plans on every page. Models and features the plan does not hold show a lock that opens the plans                                          | Read                  |
| Premium and above                       | The ring. Upgrade stays in the account menu while a higher plan can be bought                                                                                                                                  | Seen for Premium      |
| Member of a workspace                   | The workspace in the account menu, and its name on the start page                                                                                                                                              | Read                  |
| Owner or admin of a workspace           | **Admin** under More; **Workspace administration** in Settings, Workspace, which opens `/workspace`. Whoever holds a permission of the console gets the second as well                                         | Read                  |
| A workspace that switched a feature off | Scheduled or Code disappear from the list and the command menu (`disabledFeatures`)                                                                                                                            | Read                  |
| Health offered to this account          | Health under More. The page can be opened by its address either way                                                                                                                                            | Read                  |
| Our staff                               | `/admin` for a platform administrator, only `/admin/staff/<role>` for a member of staff. No menu names it. An owner or admin of a workspace who opens `/admin` is sent to `/`; everybody else gets "not found" | Seen for the operator |
| An account under review or refused      | One screen in place of the whole product. Settings and billing still open, with only its own data, deletion and subscription (`AccountStandingGate`, `openAccountPages`)                                       | Read                  |

What a person sees is an offer. The server checks again on every request.

## The two consoles

**Workspace console** `/workspace`, for the people who run a workspace. It has a menu of its own at the left, a
fold-out line on a phone, and only the pages the person may use (`consolePagesFor`): Overview; Members, Roles, Identity;
Policy, Models, Connectors, Code, MCP servers, Plugins, Sharing; Audit, Data, Usage, Billing
(`WORKSPACE_CONSOLE_SECTIONS`). In a personal account it says that no workspace is selected (Seen); the
menu itself is Read.

**Staff console** `/admin`, `docs/runbooks/admin-surfaces.md`. One page of it, `/admin/directory-sync`, is
for the admins of a customer's workspace, and it is where the Admin row leads.

Both start with one row, **Chat**, that leads back.

## AGI Desktop and the phone app

AGI Desktop shows the same pages, with these differences (Read, `apps/web/features/desktop-host`): back
and forward stand in the first row in place of the name; the chats the window has opened can be shown as
tabs; the menu bar gives the same commands (`APP_COMMANDS` in `apps/web/shared/lib/app-commands.ts`); Command N is a new chat, and in Code a new Code chat; the desktop
group in settings; public pages, sign-in and links to other sites open in the person's own browser.

The phone app opens help and legal pages and two settings pages (`/settings/account`,
`/settings/security`) with `?from=mobile`. They come without header, menus and any way to a price or a
purchase (`EmbeddedPageProvider`). Read.

## From any place back

| Where a person is                                             | The way back                                                                              |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Any page with the list                                        | The list itself: a chat, New chat, or the word AGI                                        |
| Code                                                          | Home in the first row                                                                     |
| An agent being edited, a site, a security scan, Your computer | A link above the title to the page it came from (`PAGE_BACK_CLASS`)                       |
| Settings                                                      | Close or Escape, onto the page beneath. Unsaved changes ask first                         |
| The workspace console and the staff console                   | Chat in the first row                                                                     |
| `/upgrade`                                                    | Back, to the chat                                                                         |
| Quick ask                                                     | Open full chat, once there is a chat                                                      |
| A public page, signed in                                      | Open chat in the header, or the mark                                                      |
| An address that does not exist                                | On the site, a page with search and links. A chat that is gone: a message, and a new chat |
| A page that failed                                            | Try again, and a way home                                                                 |

## Pages that no menu names

They work and can be found only by a link from another page or by their address. Read by searching the code for links to them.

| Page                         | The links that exist                                                                          |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| `/tasks`                     | The command menu, running tasks on the start page, Settings, Notifications, and notifications |
| `/developers`                | The public API page `/api-docs`                                                               |
| `/models`, `/models/compare` | The developer console; one links to the other                                                 |
| `/chat/finance`              | A message after a bank was connected                                                          |
| `/quick-ask`                 | The small window of AGI Desktop (`apps/desktop/electron/quickAsk.ts`)                         |
| `/chat/health`               | None while it is not offered                                                                  |

On `/tasks`, `/models`, `/developers`, `/chat/finance` and `/chat/chats` no row of the list is marked as the
current one. Seen.

## Known limits

- **One page has two spellings.** The header says Trust center, the footer Trust centre. Seen.

## When you change it

Change the owner and the rest follows: `nav.ts` for the site, `APP_NAV_DESTINATIONS` for the list,
`WEB_SETTINGS_RAIL_GROUPS` for settings, `AccountMenuItems` for the account menu, `redirects()` for an old
address. A page that moves keeps its old address as a redirect.
`apps/web/shared/components/layout/__tests__/shell-destinations.test.ts` fails when a menu leads to a page
that is not there. `apps/web/features/marketing/components/system/nav.test.ts` fails when the site links a page that is not in
`PUBLIC_PAGES`, repeats one, or claims a release that is not made.
Update the test steps in `docs/qa/` and this page in the same change.

## Related documents

- `docs/decisions/2026-12-27-frame-of-the-chat.md`: why the first row, the folded list and the side panel
  are as they are.
- `docs/product/requirements.md`, section 6: what every surface must offer.
- [`auth-and-authorization.md`](../auth-and-authorization.md): who a request acts for.
- `knowledge-base/50-competitors/layout-and-navigation.md`: how other products arrange theirs.
