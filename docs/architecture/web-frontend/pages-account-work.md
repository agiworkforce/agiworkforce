# Account pages: projects, scheduled tasks, agents and other places to work

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This page describes the signed-in destinations that are neither a chat nor a setting: projects, scheduled
tasks, agents, tasks, the list of plugins, the models pages, the developer console, and the page that sends work to a
person's own computer.

It does not own the frame around them, the list at the left and the message box ([pages-chat.md](pages-chat.md),
[pages-chat-message-box.md](pages-chat-message-box.md)), how scheduled work runs
([background-work-and-events.md](../background-work-and-events.md)), or how a connector, skill or plugin is built
([extensions.md](../extensions.md)). Test steps are in [docs/qa/projects](../../qa/projects/projects-list-and-create.md),
[schedules](../../qa/schedules/schedules-list-and-form.md), [agents](../../qa/agents/agents.md) and
[plugins](../../qa/plugins/connectors.md). How each statement is known is explained in
[pages-account.md](pages-account.md#how-to-read-it).

## What the pages share

All of them stand in `WebAppShell`: the list at the left (272 px, a drawer behind a button in the first row below 900 px), the content at the right. A page that is a list uses `PageFrame` from `packages/ui/ui`:

- one centred column, at most 64rem (1024 px), 16 px from the edge on a phone and 24 px from 640 px;
- a title of 28 px at weight 500, one sentence under it, and the main button at the right of the title;
- the way back, where there is one, as a link above the title;
- loading as a grey outline of the page or a ring with a name for screen readers; empty as a sentence with one button; failed as a
  sentence with "Try again". An empty list and a failed one never look alike.

Seen at 1440, 1024, 768 and 390: none of these pages scrolls sideways, and each has one `h1` once it has loaded.

## Projects

### The list

`/chat/projects`, Seen. "Keep related chats, files and instructions together." A sort menu that starts with "Starred first" (Read) and offers updated, created and name, then "New project" and a
search field. Below, cards in two columns from 768 px and in one below that: icon in the project's colour, name,
description, number of chats, last change, a star and three dots with "Share", "Edit details", "Archive" and "Delete". Deleting asks
first. "Archived" with a number appears at the top once there is one, and shows those instead. Every order and the archive are the same list with the same columns and the same
search (`ProjectGallery` in `packages/ui/unified-chat`, Read). "Updated (newest)" goes by the date alone. A project shared by someone else shows it and has fewer actions.

**A new project** is made in one window of 416 px: name, description, and "Start from" with five starters (blank, research, writing, engineering, meeting notes) that fill
in instructions (`CreateProjectDialog`, Seen). The button of the page, the plus beside "Projects" in the list, `?new=1` and "New project" in the message box all open it. From the list and from the
message box it opens over the page the person is on, and closing it leaves them there. Seen.

### A project

`/chat/projects/[id]`, Seen. One column of 720 px. From the top: back and three dots, the icon in a square of 56 px, the name, the
description, a message box that starts a new chat in the project, then five tabs.

| Tab       | Holds                                                                                                                                                                                                                                                                                                                        |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chats     | The person's own chats in the project                                                                                                                                                                                                                                                                                        |
| Artifacts | Documents and pages those chats made                                                                                                                                                                                                                                                                                         |
| Tasks     | Multi-step work of those chats. A plan without them says so, with "Upgrade"                                                                                                                                                                                                                                                  |
| Sources   | "Create from your sources": ready products, such as a briefing, a quiz or a slide deck, each of which opens a chat with its prompt; **Notes** that count as one source; and the files, with a filter, sorting and search once there are some. Each file shows whether it can be searched, and a failed one can be read again |
| Scheduled | The page of scheduled tasks, limited to this project                                                                                                                                                                                                                                                                         |

- The icon opens a small window with six colours, an own colour, and the icons. An own colour is moved to the nearest of the six,
  because every colour has to work in both themes (`nearestProjectAccentId`).
- **Add sources**: drop files, choose files, paste text. Google Drive is listed and marked "Coming soon". Seen.
- **Project settings** (Seen): name, description, instructions with a counter, the model and tools a new chat starts with, whether the
  account's own instructions, style and memory apply, memories that belong to this project only, files, "Duplicate", "Export" and "Delete
  project". Leaving with unsaved words asks first.
- **Share** (Read) needs a team workspace: choose who can open it, then "Can view" or "Can edit" for each person. Instructions and files are
  shared; each person's chats stay private, and the page says so to both sides. "Copy link" gives a link that opens only for people with
  access.
- A project that was deleted or belongs to someone else says so and leads back to the list. Seen.
- With very many chats a notice suggests archiving older ones (`MAX_CONVERSATIONS_WARN`). Read.

**Irreversible:** deleting a project deletes its files and memories for good and moves its chats out of it. The question says both. Removing a
file and deleting a project memory ask too. Archiving can be taken back and does not ask.

The Health space is a project with its own rules (no sharing, models that do not train). What is different is on
[pages-chat-other-views.md](pages-chat-other-views.md#the-health-space).

## Scheduled tasks

`/chat/schedules`, called **Scheduled** in the list. Seen without a task; cards, history and triggers are Read.

- **Empty**, the page offers "New task" and six ready ones with their time. Choosing one opens the form filled in; nothing is saved before the
  person agrees.
- **With tasks**, each is a card: name, when it runs in words, next run in the task's own time zone, state, "Run now", and three dots with edit,
  share, notifications and delete. Filters for state and project and a sort order stand above.
- A **plan without scheduled tasks** sees the page, a sentence that names the plan that has them, and "Upgrade plan" in place of "New task"
  (`getPlanMaxScheduledTasks`).
- In AGI Desktop a part "On this computer" stands first, for tasks that run in a folder while the app is open (`LocalRoutinesSection`). In a
  browser it is not there.

**The form** (Seen, 672 px wide, nearly the height of the window) starts with a sentence that an unattended run can fail or be skipped. In order:
name, description, instructions; model and frequency; time and time zone, with a search by city; retries and what happens to a missed run; a page
whose change is the condition; notifications; what each run may use (memories, the web, recent chats); limits; and "Active after save". Checks
stand next to their field. Closing with changes asks first.

**After a run** the card shows the last result and a history that loads page by page. A run that needs a permission waits, the card says so, and
the same approval card as in the chat answers it there. A task that reached its credit limit is paused and says how to go on.

**Triggers** start a task when something happens in GitHub, Slack, Gmail, Google Calendar or any service that can call an address. For the last
kind the page gives an address and a signing secret, shown once, with an example request. A new secret stops the old one at once; the question
says so.

**Sharing a task** makes a link that shows name, instructions and time and lets others add a copy. Runs and results stay private. Its public page
is `/share/schedules/[token]`.

**Irreversible:** deleting a task deletes its history and triggers; deleting a trigger deletes its address and secret. Both ask first.

## Agents

`/chat/agents`, Seen without an agent of the account's own.

- **Your assistant**: one assistant for daily work, made with one press.
- **Start from a template**: six cards in two columns, for as long as the person has fewer than `TEMPLATES_SHOWN_BELOW` agents of their own. A press makes the agent at once and opens its chat; there is no form in
  between, and a second press opens the same one (Read).
- "Import" takes an agent file, "New agent" opens the form. Afterwards the page also lists "Your agents" and "Shared with you" (Read).

**The form** `/chat/agents/new` (Seen) and the first tab of `/chat/agents/[id]/edit` (Read) are one component, `AgentConfigForm`: name,
description, icon and colour; instructions, examples, starters; preferred model and effort; web search with allowed and blocked sites, code
execution, image generation; a limit of messages for each person and of credits a month; how it asks before it acts; connectors; and either each
person's own skills or a fixed choice. The state of saving stands under the title and again at the foot, with the same button.

The edit page has three tabs (Read). **Agent** holds the form and, below it, four panels: knowledge, publishing with sharing, versions, and management. **Sessions** shows
how much everybody used it as numbers only, the person's own chats with it, and the routines it runs. **Deployments** lists the scheduled tasks that run it.

| Part        | What it does                                                                                                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Knowledge   | Files the agent reads in every chat                                                                                                                       |
| Publish     | People who share the agent use the published version, not the draft. Publish with a note, or restore an older version (the draft is replaced, asks first) |
| Sharing     | Only you, specific people, or everyone in the workspace. A personal agent cannot be shared, and the page says why                                         |
| Manage      | Pause; retire (can be brought back); export as a file; hand it to another person (the present owner loses control, asks first); delete                    |
| Deployments | Each task with its next and last run, "Run now" and a switch, and "New deployment"                                                                        |

A person who is not the owner sees the same form without fields to change, and "built this agent. Only its owner can change it."
`/chat/agents/[id]` opens the agent's chat ([other views](pages-chat-other-views.md#other-pages-in-the-same-frame)). An agent that no longer exists says so with a way back
(Seen).

**`/chat/computer/[agentId]`** shows the cloud computer of an agent, for an agent that has one. A person can watch, "Take over" and "Return
control"; a line above the picture always says who holds it (`AgentComputerView`). Read; the page for an agent that does not exist is Seen.

## Tasks

`/tasks`, Seen without a task. The multi-step work of all chats in one place, for a person who looks for a result and not for a conversation.
Filters "Active", "Needs you", "All" and "Archived", and two layouts, list and board. A task opens a panel with its steps; a running one can be
paused, stopped, or given a new direction; a waiting one shows its approval; a finished one can be done again in a new chat or saved as a
scheduled task. While a person watches, the panel reads the server again every few seconds (`TASK_JOURNAL_POLL_INTERVAL_MS`). The page is shared
with the other apps (`packages/ui/unified-chat`). No entry of the list at the left leads here; notifications, the start page and the command menu
do.

## Plugins, connectors and skills

One list in Settings, reached as **Plugins** in the window or at `/settings/connections`, `/skills`, `/connectors` and `/apps`. `/chat/customize`
is an old address that opens Settings; with `?section=skills`, `connectors` or `plugins` it opens the right kind. Seen.

- **The list** shows what the account has, in the groups "Needs attention", "Active" and "Not active", with a filter for all, connectors or
  skills, and a search field. A row has the name, the kind and its maker, one state or a switch, and three dots.
- **States of a row**: a switch when it is on or off; "Connect"; "Needs setup" when this deployment has not configured it; "Coming soon"; "Not in
  your plan"; "Required" when a workspace decided it. Seen: connectors are not released in the example, so every one shows "Needs setup" or "Coming
  soon".
- **Add** offers what this deployment allows: upload or create a plugin or a skill, create one with AGI in a chat, add a marketplace, and a custom
  connector once connectors are released.
- **Browse plugins** opens the directory in the same place, with a way back: kinds, search, sort and filter. An entry opens a page with its tools,
  its maker, the address, what AGI does before a call, and the state of the last calls. Seen.
- **Logos** come from the repository or from our own server, so no other company learns that somebody opened the list. An app without a mark of its own shows its first
  letters (`ConnectorLogo`; `pnpm check:connector-logos` refuses an address of another company). Read.

What a person must read before connecting stands on that page and not behind a link: unknown tools ask first, a "Deny" is absolute, what a
connector returns stays in the chat, and disconnecting deletes the saved permissions.

A plan without connectors sees them locked with "Upgrade"; connections made earlier stay listed so that they can be removed
(`useConnectorsSettingsAdapter`). Read. Disconnecting, removing a plugin and deleting a skill ask first; a switch does not. A plugin that a
workspace requires has no switch.

**Skill editor** and **skill recorder**: a form for a skill's name, instructions and files, and a recorder that turns shown steps into a skill
(`SkillEditorDialog`, `SkillRecorder`). Sharing a skill with a workspace asks first, because copies cannot be taken back. Read.

The public pages about plugins and connectors are in [pages-public-product.md](pages-public-product.md#connected-apps-plugins-and-skills).

## Models

- **`/models`** lists every model the plan can reach, with "Auto" first. Filters for maker, abilities, favourites and access; each card names
  context, output and abilities, and has "Try model" or "Upgrade to use". Two or three can be marked and compared in a table. Seen with one model,
  so most of it is Read.
- **`/models/compare`** sends one prompt to two or three models and shows the answers side by side, as many at once as the plan allows. Nothing is
  saved. It says beforehand that each answer counts. With fewer than two usable models it says so and links the plans (Seen).

## Developer console

`/developers`, Seen. One page with its parts under each other: API keys (the same as in Settings), projects that group keys and limit their
spending, a form that sends one real request, prompts with versions and test cases, a log of requests without their text, webhooks with test event
and resend, and the rate limits as the server reports them. The last part links the documentation. A key needs a plan with the public API.

**Irreversible:** archiving a project revokes its keys; deleting a prompt deletes its tests and results; removing an endpoint deletes its secret
and log. Each question names it.

## Your computer

`/code/computer` sends a task to AGI Desktop on the person's own machine. Remote control is not released, so the page says "Coming soon" and
nothing else (Seen). The released page (Read, `RemoteComputerPage`) lists the computers of the account, takes a pairing link, shows whether the
computer is online, sends a task by text or voice, and follows it. Disconnecting asks first, because the link stops working.

## Narrow windows

- The list at the left becomes a drawer, and its button and "New chat" stand in the first row (Seen from 768 px down).
- Cards of projects become one column below 768 px, templates of agents below 640 px; the tab line of a project scrolls sideways inside itself.
- Windows such as "New task" and "Project settings" take nearly the height of the screen and scroll inside.
- Buttons of 36 px grow to 44 px for a finger (`pointer-coarse`).

## Known limits

- **A project is starred in one place and pinned in the other.** The cards say "Star project" and "Starred first", the project's own menu says
  "Pin project", and the list at the left has a group "Pinned". It is one value (`starred`). Seen.
- **Title case remains in the task form and its history**: "When It May Run, And What Happens If It Fails", "Retries After A Failed Run", "What Each
  Run Can Use", "Load More Runs". [product-copy.md](../../standards/product-copy.md) asks for sentence case. Seen and Read.
- **The task form is translated in part.** Its labels and choices follow the chosen language; its help texts, checks and errors are English
  (`WEB-SETTINGS-ENGLISH-TEXT-LANG-01`). Read.
- **A connector's maker reads as the service itself**: "Connector by Gmail", and "First-party" in the directory for services of other companies.
  Seen.
- **A template makes an agent without a question.** It can be deleted again, but a person who only wanted to look has one. Read.
- **The page for a task that ended calls the place "Schedules"** (`ProductLinkUnavailable`), while the list says "Scheduled". Read.

## Related documents

- [background-work-and-events.md](../background-work-and-events.md): how scheduled work and triggers run.
- [extensions.md](../extensions.md): plugins, skills, connectors and their permissions.
- [remote-control.md](../remote-control.md): your computer and the phone.
- `knowledge-base/20-features/`: what each of these features must do.
