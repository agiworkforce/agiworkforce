<!-- GENERATED FILE, do not edit.
     Source: apps/web/app, apps/web/proxy.ts and docs/architecture/web-frontend/routes
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Chat pages

One entry for each page. The list of all pages, how the sign-in answer is found and what the words mean are in [routes.md](routes.md). The words of an entry come from `docs/architecture/web-frontend/routes/chat.json`, the rest from the code.

<a id="page-chat"></a>

### `/chat` New chat (start page)

The page after sign-in: a person writes the first message of a chat here and finds unfinished work again. A visitor without an account gets the guest chat at the same address while it is switched on.

- **A person can:**
  - Write and send the first message
  - Add files, a skill, a style, Deep Research, Council, an image or a video from the plus menu
  - Choose the model, the effort and how AGI asks before it acts
  - Put the new chat into a project
  - Make the chat a temporary one
  - Dictate or start voice mode
  - Open unfinished work, or a starter in a new account
  - Open the side panel
- **Needs:** An account with current terms and a confirmed adult age, its plan and usage, its model choice and its chat list. The guest chat needs the feature switch guest.chat and a rate limit store.
- **On a narrow window:** The list opens as a drawer below 900 px. Below 768 px the message box stands at the bottom edge under the greeting and the permission word becomes a shield icon.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** the name of the product
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebChatRoot`](../../../apps/web/features/chat/components/WebChatRoot.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/NewChatDeepLink.test.tsx`; in a browser, signed out, by CI `auth-flow-states.spec.ts`, `public-account-pages.spec.ts`; in a browser, started by hand `agi-agents-journey.spec.ts`, `artifact-card-panel.spec.ts`, `authenticated-flows.spec.ts`, `background-task-continuation.spec.ts`, `chat-attachment-refusal-and-image-edit.spec.ts` and 56 more
- **Page file:** [`apps/web/app/chat/page.tsx`](../../../apps/web/app/chat/page.tsx)
- **Known:** Seen

<a id="page-chat-sessionId"></a>

### `/chat/[sessionId]` A chat

One conversation: its questions and answers, the message box below them and the side panel beside them.

- **A person can:**
  - Read, copy, rate, retry, edit, branch and delete messages
  - Send the next message or stop the running answer
  - Answer a question AGI waits on
  - Rename, pin, move, share, export, print, archive or delete the chat from its title
  - Open the overview, files, a side chat, research or a council beside the chat
- **Needs:** A signed-in account that may read this conversation. A model answer needs a provider, usage left in the plan and a connection.
- **On a narrow window:** The list becomes a drawer below 900 px, the overview becomes a card where the chat would keep less than 640 px, and the side panel covers the chat where both do not fit.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** built for each address by `generateMetadata` in `app/chat/[sessionId]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebChatRoot`](../../../apps/web/features/chat/components/WebChatRoot.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, started by hand `nav-verification.spec.ts`, `qa-05-responsive.spec.ts`
- **Page file:** [`apps/web/app/chat/[sessionId]/page.tsx`](../../../apps/web/app/chat/[sessionId]/page.tsx)
- **Known:** Seen

<a id="page-chat-agents"></a>

### `/chat/agents` Agents

The agents a person built, imported or was given, each with its own instructions, tools and memory.

- **A person can:**
  - Open an agent's chat
  - Import an agent
  - Create an agent
- **Needs:** A signed-in account. The list is empty until an agent exists.
- **On a narrow window:** The content keeps one centred column of at most 1024 px, with 16 px at the sides on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Agents"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`AgentsPage`](../../../apps/web/features/agents/components/AgentsPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `signed-out-entry-pages.spec.ts`; in a browser, started by hand `agents-pages.spec.ts`, `agi-agents-journey.spec.ts`, `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/chat/agents/page.tsx`](../../../apps/web/app/chat/agents/page.tsx)
- **Known:** Seen

<a id="page-chat-agents-id"></a>

### `/chat/agents/[id]` Open an agent

Opens the person's chat with this agent, creates it on the first visit and then replaces itself with that chat, so Back does not return here.

- **A person can:**
  - Try again when the agent did not open
  - Go back to Agents
- **Needs:** An agent the account may use.
- **On a narrow window:** Only a short wait or a message is shown, in one column at every width.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Agent"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`AgentThreadOpener`](../../../apps/web/features/agents/components/AgentThreadOpener.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `agents-pages.spec.ts`
- **Page file:** [`apps/web/app/chat/agents/[id]/page.tsx`](../../../apps/web/app/chat/agents/[id]/page.tsx)
- **Known:** Read

<a id="page-chat-agents-id-edit"></a>

### `/chat/agents/[id]/edit` Agent settings

Changes an existing agent with the same form that creates one.

- **A person can:**
  - Change identity, instructions, model, tools and files
  - Save the agent
  - Go back to Agents
- **Needs:** An agent the account may edit.
- **On a narrow window:** The form keeps one column; the page title moves under the back link on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Agent settings"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`AgentEditorPage`](../../../apps/web/features/agents/components/AgentEditorPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `signed-out-entry-pages.spec.ts`
- **Page file:** [`apps/web/app/chat/agents/[id]/edit/page.tsx`](../../../apps/web/app/chat/agents/[id]/edit/page.tsx)
- **Known:** Read

<a id="page-chat-agents-new"></a>

### `/chat/agents/new` New agent

A form that describes a new agent: name, icon, instructions, output examples, conversation starters, model, tools and knowledge.

- **A person can:**
  - Fill in the form
  - Create the agent
  - Go back to Agents
- **Needs:** A signed-in account. The model list comes from the model catalog and the plan.
- **On a narrow window:** The form keeps one column; on a phone the page title stands under the back link and the create button.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "New agent"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`AgentEditorPage`](../../../apps/web/features/agents/components/AgentEditorPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `agents-pages.spec.ts`, `phone-layout-rules.spec.ts`, `qa-settings-agent-ux.spec.ts`
- **Page file:** [`apps/web/app/chat/agents/new/page.tsx`](../../../apps/web/app/chat/agents/new/page.tsx)
- **Known:** Seen

<a id="page-chat-artifacts"></a>

### `/chat/artifacts` Redirect

Old address of the artifact page. Artifacts are a filter of the Library, and saved links still work.

- **Sends the visitor to:** /chat/library?surface=artifact
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Rendered:** On the server
- **Page file:** [`apps/web/app/chat/artifacts/page.tsx`](../../../apps/web/app/chat/artifacts/page.tsx)

<a id="page-chat-chats"></a>

### `/chat/chats` Chats and tasks

The whole history of the account on one page, because the list at the left shows only the newest chats.

- **A person can:**
  - Search by title
  - Filter by all, chats or tasks
  - Select several and move, archive or delete them
  - Load more
  - Start a new chat
- **Needs:** A signed-in account with at least one chat, otherwise the page says so and offers a new chat.
- **On a narrow window:** One list at every width, in a centred column of at most 1024 px, with 16 px at the sides on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Chats and tasks"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`ChatsAndTasksList`](../../../apps/web/features/chat/components/ChatsAndTasksList.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `chats-and-tasks-page.spec.ts`, `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/chat/chats/page.tsx`](../../../apps/web/app/chat/chats/page.tsx)
- **Known:** Seen

<a id="page-chat-code"></a>

### `/chat/code` Redirect

Old address of the Code surface, kept so that saved links work. The redirect is permanent.

- **Sends the visitor to:** /code
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Rendered:** On the server
- **Page file:** [`apps/web/app/chat/code/page.tsx`](../../../apps/web/app/chat/code/page.tsx)

<a id="page-chat-computer-agentId"></a>

### `/chat/computer/[agentId]` Agent computer

Shows the cloud computer of one agent at full width, so a person can watch it or take it over.

- **A person can:**
  - Watch the computer
  - Take over and return control
  - Go back to agents
- **Needs:** An agent that has a cloud computer, and the service that runs these computers.
- **On a narrow window:** One column; the screen keeps its proportions and scales with the width.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Computer"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`AgentComputerPage`](../../../apps/web/features/agent-computer/components/AgentComputerPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `signed-out-entry-pages.spec.ts`
- **Page file:** [`apps/web/app/chat/computer/[agentId]/page.tsx`](../../../apps/web/app/chat/computer/[agentId]/page.tsx)
- **Known:** Read

<a id="page-chat-customize"></a>

### `/chat/customize` Redirect

Old address of the customize page. Its parts are sections of Settings, which open over the chat.

- **Sends the visitor to:** /settings/skills, /settings/connectors or /settings/plugins by the section in the address, otherwise /settings/general
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Rendered:** On the server
- **Page file:** [`apps/web/app/chat/customize/page.tsx`](../../../apps/web/app/chat/customize/page.tsx)

<a id="page-chat-finance"></a>

### `/chat/finance` Finances

A read-only view of balances, spending and transactions of connected bank accounts.

- **A person can:**
  - Choose the period
  - Connect or reconnect a bank account
- **Needs:** Bank connections that the operator of the deployment has set up. Without them the page says that setup is needed and shows nothing else.
- **On a narrow window:** The parts stand in one column with 16 px at each side on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Finances"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx` > `app/chat/finance/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`FinanceDashboard`](../../../apps/web/features/finance/components/FinanceDashboard.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `signed-in-page-routes.spec.ts`
- **Page file:** [`apps/web/app/chat/finance/page.tsx`](../../../apps/web/app/chat/finance/page.tsx)
- **Known:** Seen

<a id="page-chat-from-share-token"></a>

### `/chat/from-share/[token]` Continue a shared chat

Copies the messages of a shared chat into a new chat of the person who opened the link, after they agreed.

- **A person can:**
  - Continue in a new chat
  - Cancel
  - Try again after a failure
- **Needs:** A signed-in account and a share link that still works.
- **On a narrow window:** One centered column at every width.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Continue a shared chat"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`ContinueSharedSession`](../../../apps/web/app/chat/from-share/[token]/ContinueSharedSession.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/fork-from-share.test.tsx`; in a browser, signed out, by CI `signed-out-entry-pages.spec.ts`
- **Page file:** [`apps/web/app/chat/from-share/[token]/page.tsx`](../../../apps/web/app/chat/from-share/[token]/page.tsx)
- **Known:** Read

<a id="page-chat-health"></a>

### `/chat/health` Health

The way into a separate space for health questions that stays out of the other chats.

- **A person can:**
  - Open the health space where it is available
- **Needs:** The health space must be configured, the person must be in a region where it is offered and use a personal account. Otherwise the page gives the reason.
- **On a narrow window:** One column with 16 px at each side on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Health"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx` > `app/chat/health/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`HealthSpaceLanding`](../../../apps/web/features/health/components/HealthSpaceLanding.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `phone-layout-rules.spec.ts`, `signed-in-page-routes.spec.ts`
- **Page file:** [`apps/web/app/chat/health/page.tsx`](../../../apps/web/app/chat/health/page.tsx)
- **Known:** Seen

<a id="page-chat-images"></a>

### `/chat/images` Redirect

Old address of the picture page. Pictures are a tab of the Library, and new pictures are made in a chat.

- **Sends the visitor to:** /chat/library?tab=images
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Rendered:** On the server
- **Page file:** [`apps/web/app/chat/images/page.tsx`](../../../apps/web/app/chat/images/page.tsx)

<a id="page-chat-library"></a>

### `/chat/library` Library

Every file, picture and artifact of the account, uploaded or made by AGI, with the projects as folders.

- **A person can:**
  - Search by name
  - Filter by kind and by origin
  - Sort, and switch between grid and list
  - Upload a file or create a project
  - Open, download, share, remix, add to a chat or a project, delete or restore a file
- **Needs:** A signed-in account and file storage. Sharing and uploading depend on the plan and on the storage that is left.
- **On a narrow window:** The grid has four columns on a wide window and two on a phone; there sorting and deleted files are icons.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Library"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx` > `app/chat/library/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`LibraryView`](../../../apps/web/features/library/components/LibraryView.tsx)
- **Rendered:** In the browser
- **Tests:** in a browser, started by hand `authenticated-flows.spec.ts`, `menus-above-product-notices.spec.ts`, `nav-verification.spec.ts`, `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts` and 7 more
- **Page file:** [`apps/web/app/chat/library/page.tsx`](../../../apps/web/app/chat/library/page.tsx)
- **Known:** Seen

<a id="page-chat-live-artifacts"></a>

### `/chat/live-artifacts` Live artifacts

Artifacts that read connected apps and refresh with their data.

- **A person can:**
  - Open a live artifact
  - Choose whether it refreshes when opened
  - Stop live updates
  - Start a new one in a chat
- **Needs:** A signed-in account. An artifact becomes live only when the person let it read a connected app.
- **On a narrow window:** Three columns on a wide window, one on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Live artifacts"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`LiveArtifactsView`](../../../apps/web/app/chat/live-artifacts/LiveArtifactsView.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/LiveArtifactsView.test.tsx`; in a browser, started by hand `live-artifacts-page.spec.ts`, `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/chat/live-artifacts/page.tsx`](../../../apps/web/app/chat/live-artifacts/page.tsx)
- **Known:** Seen

<a id="page-chat-projects"></a>

### `/chat/projects` Projects

All projects of the account, each a folder of chats, files and instructions.

- **A person can:**
  - Search and sort
  - Create a project
  - Open, star or archive one
  - Open its settings or share it
- **Needs:** A signed-in account. How many projects it may have depends on the plan.
- **On a narrow window:** Two columns of cards on a wide window, one on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Projects"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx` > `app/chat/projects/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`PageFrame`](../../../packages/ui/ui/src/primitives/PageFrame.tsx), [`PageHeader`](../../../packages/ui/ui/src/primitives/PageFrame.tsx), [`Button`](../../../packages/ui/ui/src/primitives/Button.tsx), [`DropdownMenu`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx), [`DropdownMenuTrigger`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx), [`DropdownMenuContent`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx), [`DropdownMenuItem`](../../../packages/ui/ui/src/primitives/DropdownMenu.tsx), [`ProjectGallery`](../../../packages/ui/unified-chat/src/components/ProjectGallery.tsx), [`Spinner`](../../../packages/ui/ui/src/primitives/Spinner.tsx), [`CreateProjectDialog`](../../../apps/web/features/chat/components/dialogs/CreateProjectDialog.tsx), [`ProjectSettingsDialog`](../../../apps/web/features/projects/components/ProjectSettingsDialog.tsx) and 1 more
- **Rendered:** In the browser
- **Tests:** beside the page `page.test.tsx`; in a browser, started by hand `authenticated-flows.spec.ts`, `command-palette-global-shortcut.spec.ts`, `menus-above-product-notices.spec.ts`, `nav-verification.spec.ts`, `phone-layout-rules.spec.ts` and 10 more
- **Page file:** [`apps/web/app/chat/projects/page.tsx`](../../../apps/web/app/chat/projects/page.tsx)
- **Known:** Seen

<a id="page-chat-projects-id"></a>

### `/chat/projects/[id]` A project

One project: a message box that starts a chat inside it, and its chats, artifacts, tasks, sources and schedules as tabs.

- **A person can:**
  - Start a chat in the project
  - Open one of its chats, artifacts, tasks, sources or schedules
  - Add sources and instructions
  - Pin, share or change the project
- **Needs:** A project the account owns or was given. What a member may change depends on the role in the project.
- **On a narrow window:** The message box and the tabs take the whole width with 16 px at each side on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Projects"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx` > `app/chat/projects/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`PageTitle`](../../../apps/web/shared/components/PaneTitle.tsx), [`Button`](../../../packages/ui/ui/src/primitives/Button.tsx), [`ProjectHeader`](../../../packages/ui/unified-chat/src/components/ProjectHeader.tsx), [`ChatComposerNew`](../../../apps/web/features/chat/components/Composer/ChatComposerNew.tsx), [`ProjectArtifactsPanel`](../../../apps/web/features/projects/components/ProjectArtifactsPanel.tsx), [`ProjectWorkPanel`](../../../apps/web/features/projects/components/ProjectWorkPanel.tsx), [`ProjectStudio`](../../../apps/web/features/projects/components/ProjectStudio.tsx), [`ProjectNotes`](../../../apps/web/features/projects/components/ProjectNotes.tsx), [`SourcesPanel`](../../../apps/web/features/projects/components/SourcesPanel.tsx), [`SchedulesEntitlementLoading`](../../../apps/web/features/schedules/components/SchedulesPageWithProjects.tsx), [`SchedulesPage`](../../../apps/web/features/schedules/components/SchedulesPage.tsx) and 2 more
- **Rendered:** In the browser
- **Tests:** beside the page `page.notes-draft.test.tsx`, `page.org-shared.test.tsx`, `page.test.tsx`; in a browser, signed out, by CI `public-auth-clean.spec.ts`; in a browser, started by hand `project-source-dialogs.spec.ts`
- **Page file:** [`apps/web/app/chat/projects/[id]/page.tsx`](../../../apps/web/app/chat/projects/[id]/page.tsx)
- **Known:** Seen

<a id="page-chat-schedules"></a>

### `/chat/schedules` Scheduled

Tasks that run in the cloud once at a chosen time or again and again.

- **A person can:**
  - Create a task
  - Start from an example
  - Change, pause, run or delete a task
- **Needs:** A signed-in account whose workspace has not switched schedules off. How many tasks may run depends on the plan.
- **On a narrow window:** The list and the examples stand in one column on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Scheduled"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`SchedulesPageWithProjects`](../../../apps/web/features/schedules/components/SchedulesPageWithProjects.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, started by hand `menus-above-product-notices.spec.ts`, `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`, `qa-12-loading-states.spec.ts` and 4 more
- **Page file:** [`apps/web/app/chat/schedules/page.tsx`](../../../apps/web/app/chat/schedules/page.tsx)
- **Known:** Seen

<a id="page-chat-sites"></a>

### `/chat/sites` Sites

The apps a person published from an artifact, with their links.

- **A person can:**
  - Open a site's page
  - Search and sort
  - Refresh the list
  - Start a chat that builds one
- **Needs:** A signed-in account. The list is empty until something was published.
- **On a narrow window:** Three columns of cards on a wide window, one on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Sites"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx` > `app/chat/sites/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`SitesPage`](../../../apps/web/features/sites/components/SitesPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `nav-verification.spec.ts`, `phone-layout-rules.spec.ts`, `sites.spec.ts`
- **Page file:** [`apps/web/app/chat/sites/page.tsx`](../../../apps/web/app/chat/sites/page.tsx)
- **Known:** Seen

<a id="page-chat-sites-token"></a>

### `/chat/sites/[token]` A published site

One published app: its picture and link, a settings tab for its name and audience, and a data tab.

- **A person can:**
  - Visit the site
  - Edit it in its chat
  - Copy the link
  - Rename it or change who can open it
  - Unpublish it
  - Go back to Sites
- **Needs:** A site this account published. Another person's site or a withdrawn one shows that it is not available.
- **On a narrow window:** The picture stands beside the name from 640 px and above it on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Sites"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx` > `app/chat/sites/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`SiteDetail`](../../../apps/web/features/sites/components/SiteDetail.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `sites.spec.ts`
- **Page file:** [`apps/web/app/chat/sites/[token]/page.tsx`](../../../apps/web/app/chat/sites/[token]/page.tsx)
- **Known:** Read

<a id="page-chat-study"></a>

### `/chat/study` Study

Starts a chat that teaches a subject step by step, and lists the earlier study sessions.

- **A person can:**
  - Name the subject and choose how to work on it
  - Say how much is known already
  - Use a project as course material
  - Start, continue or delete a session
- **Needs:** A signed-in account and a model that can answer.
- **On a narrow window:** One column form with 16 px at each side on a phone.
- **Sign-in:** Yes: the proxy and `app/chat/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Study"
- **Layouts:** `app/layout.tsx` > `app/chat/layout.tsx`
- **Boundaries:** loading `app/chat/loading.tsx`; error `app/chat/error.tsx`; not found `app/chat/not-found.tsx`
- **Built from:** [`WebAppShell`](../../../apps/web/shared/components/layout/WebAppShell.tsx), [`StudyPage`](../../../apps/web/features/study/components/StudyPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `nav-verification.spec.ts`, `phone-layout-rules.spec.ts`, `study-and-invoices.spec.ts`
- **Page file:** [`apps/web/app/chat/study/page.tsx`](../../../apps/web/app/chat/study/page.tsx)
- **Known:** Seen

<a id="page-quick-ask"></a>

### `/quick-ask` Quick ask

The start page without list, greeting and header, made for the small window that AGI Desktop opens with a keyboard shortcut.

- **A person can:**
  - Write and send a message
  - Use the same menus as in the full chat
- **Needs:** The same account checks as the chat. The window itself belongs to the desktop app; in a browser the page fills the tab.
- **On a narrow window:** The message box stands in the middle of the window at every width.
- **Sign-in:** Yes: the proxy and `app/quick-ask/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** the name of the product
- **Layouts:** `app/layout.tsx` > `app/quick-ask/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`WebChatRoot`](../../../apps/web/features/chat/components/WebChatRoot.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `QuickAskRoute.test.tsx`; in a browser, signed out, by CI `quick-ask-entry.spec.ts`
- **Page file:** [`apps/web/app/quick-ask/page.tsx`](../../../apps/web/app/quick-ask/page.tsx)
- **Known:** Seen

<a id="page-quick-ask-sessionId"></a>

### `/quick-ask/[sessionId]` Quick ask, a chat

One conversation in the small window, with a way into the full chat.

- **A person can:**
  - Read and answer as in the full chat
  - Open the full chat
  - Start a new quick chat
- **Needs:** A signed-in account that may read this conversation.
- **On a narrow window:** One column; there is no list, title menu, overview or side panel at any width.
- **Sign-in:** Yes: the proxy and `app/quick-ask/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** built for each address by `generateMetadata` in `app/quick-ask/[sessionId]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/quick-ask/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`WebChatRoot`](../../../apps/web/features/chat/components/WebChatRoot.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `quick-ask-entry.spec.ts`
- **Page file:** [`apps/web/app/quick-ask/[sessionId]/page.tsx`](../../../apps/web/app/quick-ask/[sessionId]/page.tsx)
- **Known:** Seen

<a id="page-quick-ask-write"></a>

### `/quick-ask/write` Quick Write panel

The small window AGI Desktop on a Mac shows over another app while a person holds a key to dictate there, or asks for text to be written or changed.

- **A person can:**
  - See what is heard and how to finish
  - Type a request
  - Insert, copy or discard a longer text
  - Try again after a failure
- **Needs:** AGI Desktop on a Mac with Quick Write turned on, and a signed-in account. In a browser the page only says that it belongs to Desktop.
- **On a narrow window:** The desktop app gives the window one of three sizes: a line, a line with a field, or a card.
- **Sign-in:** Yes: the proxy and `app/quick-ask/layout.tsx` check it.
- **Also checked:** the account is not refused; the current terms are accepted; the person is confirmed as an adult.
- **Title:** "Quick Write"
- **Layouts:** `app/layout.tsx` > `app/quick-ask/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`QuickWritePanel`](../../../apps/web/features/desktop-host/components/QuickWritePanel.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `signed-out-entry-pages.spec.ts`
- **Page file:** [`apps/web/app/quick-ask/write/page.tsx`](../../../apps/web/app/quick-ask/write/page.tsx)
- **Known:** Read

<a id="page-share-token"></a>

### `/share/[token]` Shared chat

A read-only copy of a chat as it was when its owner shared it.

- **A person can:**
  - Read the messages
  - Open it in AGI and continue in an own chat
  - Report the content
- **Needs:** A share link that has not expired or been withdrawn. A link for one workspace needs an account in that workspace.
- **On a narrow window:** One centered column; the button Open in AGI stays beside the title and the title takes two lines.
- **Sign-in:** No: the page reads the session when there is one and answers accordingly.
- **Title:** built for each address by `generateMetadata` in `app/share/[token]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/share/[token]/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/share/[token]/not-found.tsx`
- **Built from:** [`SharedSessionViewer`](../../../apps/web/features/chat/components/share/SharedSessionViewer.tsx), [`ReportContentLink`](../../../apps/web/app/copyright/report/ReportContentLink.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `public-route-inventory.spec.ts`; in a browser, started by hand `matrix/public-runtime-proof.spec.ts`
- **Page file:** [`apps/web/app/share/[token]/page.tsx`](../../../apps/web/app/share/[token]/page.tsx)
- **Known:** Read

<a id="page-share-schedules-token"></a>

### `/share/schedules/[token]` Shared schedule

Shows a scheduled task somebody shared: its name, when it runs and its instructions.

- **A person can:**
  - Read the task
  - Add it to the own tasks as a copy
- **Needs:** A share link that has not been withdrawn. Adding the task needs an account.
- **On a narrow window:** One centered column of at most 768 px.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/share/schedules/[token]/page.tsx`
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/share/schedules/[token]/not-found.tsx`
- **Built from:** [`SharedSchedulePreview`](../../../apps/web/features/schedules/components/SharedSchedulePreview.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `public-route-inventory.spec.ts`, `shared-link-pages.spec.ts`
- **Page file:** [`apps/web/app/share/schedules/[token]/page.tsx`](../../../apps/web/app/share/schedules/[token]/page.tsx)
- **Known:** Read

<a id="page-shared-artifact-token"></a>

### `/shared-artifact/[token]` Published artifact

A page, document or app somebody published from a chat, for anyone with the link, for a workspace or for invited people.

- **A person can:**
  - Use or read the artifact
  - Save a copy to the own chats
  - Connect apps and refresh their data where the artifact reads them
  - Report the content
- **Needs:** A link that still works. An invited or workspace-only artifact needs the right account. The artifact's own AI and saved data need sign-in.
- **On a narrow window:** The artifact fills the width under a header row that wraps.
- **Sign-in:** To finish: anyone can open it; the page asks for sign-in where it needs one.
- **Title:** built for each address by `generateMetadata` in `app/shared-artifact/[token]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/shared-artifact/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`UnavailableArtifact`](../../../apps/web/app/shared-artifact/[token]/UnavailableArtifact.tsx), [`InviteOnlyArtifact`](../../../apps/web/app/shared-artifact/[token]/InviteOnlyArtifact.tsx), [`PublishedArtifactView`](../../../apps/web/app/shared-artifact/[token]/PublishedArtifactView.tsx), [`ReportContentLink`](../../../apps/web/app/copyright/report/ReportContentLink.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `public-route-inventory.spec.ts`; in a browser, started by hand `e10-release.spec.ts`
- **Page file:** [`apps/web/app/shared-artifact/[token]/page.tsx`](../../../apps/web/app/shared-artifact/[token]/page.tsx)
- **Known:** Read
