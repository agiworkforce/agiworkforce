# Web application: implementation

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

How a screen of the web application gets its data, keeps its state, talks to the server, shows an answer
as it arrives, fails, is translated and is switched on or off, and how to add a page without breaking any
of it. It is for an engineer who is about to change something.

It covers the browser half. The server half has its own owners: a chat turn and its event stream in
[`chat-turn-pipeline.md`](../chat-turn-pipeline.md), who a request acts for in
[`auth-and-authorization.md`](../auth-and-authorization.md), every cache in
[`cache-rules.md`](../cache-rules.md), plans in [`billing-and-pricing.md`](../billing-and-pricing.md). The
parts of the application and its folders are in [`overview.md`](overview.md).

Read from the code on 2026-12-27, unless a sentence says **Seen** (looked at in the running application).
No model answered in the example application, so nothing about a live answer is Seen here.

## State: what is kept where

Ask first who owns a value. The answer decides where it lives.

| The value                                         | Lives in                                            | Examples                                                    |
| ------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------- |
| Belongs to the account and must follow the person | The server. The browser holds a copy and asks again | Chats, projects, plan, memory, most settings                |
| Says where the person is                          | The address                                         | The open chat, a filter of Library, the open settings entry |
| Belongs to this browser                           | A store kept in `localStorage`                      | List folded or not, its width, the last model, side panel   |
| Belongs to this moment                            | A store in memory, or `useState`                    | What is streaming, which menu is open                       |
| Belongs to the computer                           | AGI Desktop, through `window.agiHost`               | Local folders, window size                                  |

### The stores

They are Zustand stores. `apps/web/shared/stores` holds those that more than one feature reads.

| Store                         | File                                                               | Owns                                                                                                                             | Kept in the browser as                                                                     |
| ----------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `useBillingStore`             | `apps/web/shared/stores/web-auth-store.ts`                         | The answer of `/api/me`: person, plan, switches, what the plan allows, features a workspace turned off, a refusal of the account | Not kept                                                                                   |
| `useAuthStore`                | `apps/web/shared/stores/authentication-store.ts`                   | The signed-in session as the pages see it, logging out, and clearing everything that belonged to an account                      | Not kept                                                                                   |
| `useChatStore`                | `apps/web/shared/stores/web-chat-store.ts`                         | Chats, messages, versions, what is loading or streaming in each chat, the switches of the message box                            | `agiworkforce-web-chat`: the model, what a chat may reach, sends that wait. Never messages |
| `useModelStore`               | `apps/web/shared/stores/model-store.ts`                            | The models on offer and the chosen one                                                                                           | `agi-model-store`                                                                          |
| `useThinkingStore`            | `apps/web/shared/stores/thinking-store.ts`                         | Thinking and effort, for everything and for one chat                                                                             | `agi-thinking-store`                                                                       |
| `useSettingsStore`            | `apps/web/shared/stores/web-settings-store.ts`                     | Text size, motion, font, keys, hidden and pinned rows of the list, how Enter works                                               | `agiworkforce-web-settings`                                                                |
| `useUIStore`                  | `apps/web/shared/stores/layout-store.ts`                           | Whether the list is folded and how wide it is                                                                                    | `agi-ui-store`                                                                             |
| `useSidePanelStore`           | `apps/web/features/chat/components/side-panel/side-panel-store.ts` | The tabs of the side panel for each chat, its width, the order of the Overview                                                   | `agi-side-panel`                                                                           |
| `useUnreadConversationsStore` | `apps/web/shared/stores/unread-conversations-store.ts`             | Chats marked as unread. The server has no column for it, so another browser does not know                                        | `agi.sidebar.unreadConversationIds`                                                        |

A feature keeps its own stores in its `stores` folder: files of a chat, research, council, voice, style, projects,
published sites, permissions of tools.

`@agiworkforce/unified-chat` exports a chat store of its own for the other surfaces. The web uses
`useChatStore`; the two have different shapes and are not to be merged.

### Settings that follow the person

`apps/web/features/settings/components/CloudSettingsSync.tsx` keeps `useSettingsStore`, the theme and the
language in step with `/api/settings/preferences`. A change is shown at once, saved after a short pause,
and taken back with a message if the server refuses it. Each key, each hidden row and each shortcut is saved
on its own, so that two browsers do not undo each other. What stays in one browser: the order of the
sections of the list, pinned rows, whether More is open, and the width of the list
(`AppearanceSettings` in `apps/web/features/settings/lib/appearance-namespace.ts` is the list of what
travels).

### When the account or the workspace changes

One browser can hold two accounts after each other, and one person several workspaces. Nothing of the first may
appear in the second.

- **Log out, or another account signs in:** `authentication-store.ts` resets every store in
  `USER_SCOPED_STORE_MODULES`, removes every key that belongs to us (`APP_STORAGE_KEY_PATTERNS`) and
  empties the query cache. Work that was not sent when a session ended by itself is kept for the same
  person for some days (`apps/web/shared/stores/kept-unsent-work.ts`).
- **Another workspace:** `finalizeWorkspaceSwitch` in
  `apps/web/features/workspaces/lib/workspace-cache-scope.ts` cancels what is under way, clears the
  stores and the cache of the old workspace and loads the page again. The person stays on the page, except on one that shows a single thing of the old
  workspace, which leads to its list (`workspaceSwitchDestination`).
- **A late answer** for the old account is dropped. `createRequestAuthority` in
  `apps/web/lib/identity/request-authority.ts` binds a request to the session it began under; the query
  client does the same for changes.

`pnpm check:workspace-cache-scope` fails for a store or a storage key that is not in this list. A new
store therefore has to be added there.

## Reading and changing data

There are three ways in use. Choose the one the neighbours use.

| Way                                    | Used for                                                                                           | What it gives                                                                                                   |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| TanStack Query                         | Settings, workspaces, the workspace console, the support desk and the quality console of our staff | A shared cache with one policy, repeated reads, messages for failures. `apps/web/shared/stores/query-client.ts` |
| A store with its own hook              | Chats and messages (`useConversations`), projects, agents, connectors, usage                       | Lists that change many times a second while an answer runs, optimistic changes, paging                          |
| `fetch` in a component or a small hook | A page with one list, such as invoices                                                             | Nothing for free: the page must handle waiting, empty and failed itself                                         |

For the first way, the defaults are deliberate and written beside the code: a read is fresh for a few
minutes and is not repeated when the window gets the focus; a failed read is tried again unless the server
answered with a 4xx status; **a change is never sent twice by itself**; without a connection a read with
nothing cached fails at once, so that a page does not show "empty" for "unknown". Keys used in more than
one place are in `queryKeys`.

A list of a workspace, a team or a policy is not guessed in the browser. `pnpm check:client-inference`
fails code that works out again what the server decided.

## Talking to the server

### Who is asking

A request from the web app proves itself in one of two ways:

- **The session cookie**, sent by the browser on requests to our own address. Used for `/api/me` and many
  smaller requests.
- **A session token** as `Authorization: Bearer`, asked for from the sign-in service just before the call
  (`getAuthToken`). Used for chat, conversations, preferences and other work that must belong to one
  session. `RequestAuthority.fetch` adds it, accepts only addresses under `/api/` on our own origin, and
  stops when the session changes.

The page never knows the workspace by itself. The server reads the chosen workspace, and a request that
must not act in the wrong one names it in a header (`MANAGED_CLOUD_ORGANIZATION_HEADER`).

### Headers

| Header                                      | Sent                                        | Why                                                                                                                                        | Added by                                                             |
| ------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `x-csrf-token`                              | With every change                           | Another site cannot act with the person's cookie. The token comes from `/api/csrf`, is bound to the session and is asked for once and kept | `addCsrfHeaders` in `apps/web/lib/client/csrf.ts`                    |
| `x-request-id`                              | With every change                           | Names one request in our logs and in a report from a person                                                                                | the same function                                                    |
| `x-agi-client-version`, `x-agi-api-version` | With every change                           | Tells the server which build and which contract the page was made for, so that it can refuse one that is too old                           | the same function                                                    |
| `X-AGI-Surface`                             | With a chat turn, and with its continuation | `web`, or `desktop` in the desktop window. It decides which tools are offered                                                              | `readChatHostContext` in `apps/web/lib/device-steps/host-headers.ts` |
| `Idempotency-Key`                           | With a chat turn and other paid work        | The same turn sent twice is charged and answered once                                                                                      | `createManagedChatIdempotencyKey`                                    |
| `x-agi-client-capabilities`                 | Where the answer depends on it              | Says what this page can draw                                                                                                               | The caller                                                           |

Take the names from `@agiworkforce/cloud-contracts`. `pnpm check:client-sdk-usage` fails a client that
writes them by hand.

### The shape of a request and an answer

`packages/contracts/cloud-contracts` holds the paths, the schemas and the limits of the answers that a client reads. A
hook parses the answer with the schema and works with the parsed value, so that a wrong answer fails at the edge
and not as a blank on the screen. The list of all addresses, with who may
call them, is `docs/standards/http-api-surface.md`.

A failure has one shape, `{ "error": { "code", "message", ... } }`, made in
`apps/web/lib/error-handler.ts`. The codes are in `packages/contracts/types/src/errors.ts`, and
`error-taxonomy.ts` beside it says for each code what kind of failure it is and whether trying again can help. The
browser reads the message with `apiErrorMessage` and the code with `apiErrorCode`
(`apps/web/shared/utils/api-error.ts`).

## Showing an answer as it arrives

[`chat-turn-pipeline.md`](../chat-turn-pipeline.md), "Stream protocol", owns what is sent. This is what
the page does with it. `useChatStream` in `apps/web/lib/hooks/useChatStream.ts` is the only reader for a
signed-in chat; the chat for visitors has a small one
(`apps/web/features/chat/guest/guest-chat-stream.ts`).

```mermaid
sequenceDiagram
  participant Person as Message box
  participant Hook as useChatStream
  participant Store as useChatStore
  participant API as /api/llm/v1/chat/completions
  Person->>Hook: send the words, files and choices
  Hook->>Store: add the question and an empty answer
  Hook->>API: POST with token, headers and history
  API-->>Hook: headers, then events
  loop until [DONE]
    Hook->>Hook: collect text for one frame
    Hook->>Store: append text, steps, sources, files
    Store-->>Person: the transcript draws again
  end
  Hook->>Store: finish, with a model, a reason and the cost note
```

1. **One runtime for the whole area.** `ChatStreamRuntimeProvider` in the layout of `/chat` holds the hook, so
   an answer goes on while the person reads Library or another chat. Leaving `/chat` for Code removes that
   layout and closes the request, and the server takes a closed reader like Stop
   (`request.signal.aborted` in `stream-transform.ts`): a plain answer is stored as far as it came, while a
   task with a run goes on. Read, not tried.
2. **Sending.** The question appears at once with an id made in the browser, and the server stores it under
   that id. One send at a time for each chat.
3. **Reading.** Frames are read with `readServerSentEvents` from `@agiworkforce/client-runtime`.
   `pnpm check:sse-readers` fails any other way.
4. **Drawing.** Text is collected and written to the store at most once for each frame of the screen
   (`createFrameCoalescedAppender` in `apps/web/lib/client/frame-coalesced-appender.ts`), so a fast model
   does not make the page slow.
5. **Steps, sources, files and questions** come as events beside the text and become part of the message
   (`MessageMetadata`), which is also what is stored and read back later.
6. **A lost connection.** The page asks for the rest of a stored answer a few times
   (`turnResumeEndpoint`), and follows a task that still runs by its journal. If that fails it says so and
   keeps the text. A person who opens the chat again while the turn runs joins it (`reattachRunningTurn`).
7. **Stop** ends the reading and tells the server. What was shown stays.

**What draws the answer.** `apps/web/features/chat/components/messages/ChatMessageList.tsx` draws only the
messages near the screen and hands each one to `MessageBubble`. The words go through
`MarkdownContent` of `@agiworkforce/unified-chat`, which also draws tables, formulas, code, diagrams and the special
blocks that a model writes as a fence with a name (`isRichBlockLanguage`).
[`render-layer.md`](../render-layer.md) is a draft from August 2026 for a stricter design with typed
parts and a register of renderers. That design is **Partially implemented**: editing a block and its
actions exist, the register does not. Do not take it as a description of the code.

**Files and small apps** made in a chat run on another origin inside a frame
(`configureArtifactSandboxOrigin`), never in the page. [`trust-boundaries.md`](../trust-boundaries.md) owns
the rule.

## Boundaries

| Rule                                                                                          | Held by                                                               |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| An app never imports another app. A package never imports an app                              | `pnpm check:boundaries`                                               |
| A package is imported through an entry point its manifest exports, never by a path inside it  | `pnpm check:boundaries`                                               |
| The sign-in, storage and database vendors are reached only through the package that owns them | `pnpm check:boundaries`, with its two allow lists in `scripts/config` |
| Product code lives under `apps/web/features`                                                  | `pnpm check:structure-conventions`                                    |
| `@agiworkforce/unified-chat` assumes no route, plan or account of one app                     | Review, and `AGENTS.md` section 5                                     |
| The browser bundle holds no secret                                                            | `pnpm check:client-bundle-secrets`, `import 'server-only'`            |
| A page sends nothing of a local model or an own key to our cloud without being asked          | `pnpm check:trust-boundaries`                                         |

There is no guard for imports between two features. Many exist, because the chat shows parts of almost
every feature. Prefer the `index.ts` of a feature where it has one, and move what a third feature needs to
`apps/web/shared`.

`pnpm check:boundaries` and `pnpm check:structure-conventions` passed when this page was written.

## Waiting, empty, failed

**Every screen that reads data owes three answers:** it is working, there is nothing here, it failed and here is
what to do. `pnpm check:route-states` counts the ones that lack an answer; the count may only fall.

| Moment                         | What shows                                                                                                                                                                                                                       | Where                                                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| A page is on its way           | `loading.tsx` of the nearest folder. In chat and Code the list stands still and only the page waits                                                                                                                              | `apps/web/app/chat/loading.tsx`, `apps/web/app/code/loading.tsx`, `RouteLoading`                                   |
| A list is on its way           | Grey bars in the shape of the rows, never a sentence that says it is empty                                                                                                                                                       | The component                                                                                                      |
| A part of the page loads late  | The part's own place waits; if its code does not arrive, only that place offers to try again                                                                                                                                     | `onDemand` in `apps/web/shared/components/OnDemand.tsx`. Use it in place of `next/dynamic` for a window or a panel |
| A read or a change failed      | A sentence in the place, or a short message at the top. Never the text of an exception                                                                                                                                           | `toUserMessage`; `pnpm check:raw-error-to-user`                                                                    |
| A turn failed                  | One red line in the place of the answer with the reason and Retry. A notice above the message box with Retry when there is no answer row to carry it; a card when a limit was reached ([states of a chat](pages-chat.md#states)) | `apps/web/features/chat/lib/turn-error-notice.ts`                                                                  |
| The transcript cannot be drawn | The column of the chat says so; the list and the header stay                                                                                                                                                                     | `ChatConversationBoundary` in `WebChatPage.tsx`                                                                    |
| A page cannot be drawn         | `error.tsx` of the nearest folder: a title, a sentence, Try again, a way home and a reference. Where the screen names support itself, the sentence that does so is left out (`suggestsSupport`)                                  | `apps/web/app/error.tsx`; its texts come from `getFriendlyError`                                                   |
| The root layout failed         | A page with its own styles, because ours did not load                                                                                                                                                                            | `apps/web/app/global-error.tsx`                                                                                    |
| The site was updated meanwhile | The button says Reload page and not Try again                                                                                                                                                                                    | `useRecoveryAction` in `apps/web/shared/hooks/use-recovery-action.ts`                                              |
| No connection                  | A box "Offline"; what is cached stays readable                                                                                                                                                                                   | `apps/web/shared/components/OfflineIndicator.tsx`                                                                  |
| The account is refused         | One screen in place of the product                                                                                                                                                                                               | `apps/web/features/auth/AccountStandingGate.tsx`                                                                   |

A step that cannot be undone asks first, through `useConfirmAction` of `@agiworkforce/ui`, and names what is lost.

## Translations

Texts are in `packages/ui/i18n/locales/<language>/<area>.json`. A component of the app asks with
`useTranslation`, a component of a shared package with `useUiTranslation` and the English text beside the
key, so that it also works where a key is missing.

- **Offered today:** the languages in `SELECTABLE_LANGUAGE_CODES`
  (`packages/ui/i18n/src/languages.ts`). A language is offered only when its texts are complete and
  read by a person. The other folders hold texts that no person can choose yet.
- **Where it happens:** in the browser. The server sends English, and the chosen language takes over right after
  the page is ready (`apps/web/app/i18n/index.ts`). A page in another language can show English for a moment.
- **The hook:** `useTranslation` of `@agiworkforce/ui/i18n`, or `useUiTranslation` in a shared package, and never the one of `react-i18next`. It draws the words of the server while React takes the page
  over; another word in that moment makes React throw the page away and build it again (`ServedWords.test.tsx`). Seen in Spanish.
- **What is not translated:** almost all of the public site, the sentences, buttons and choices inside Settings, the rows of the plus menu, most names of the buttons
  in and under an answer, and many windows of the app write English directly (`WEB-SETTINGS-ENGLISH-TEXT-LANG-01`). The command menu, the names of the settings and the labels of the message box and of the task
  form are translated. An area that is English on purpose for now is marked with `ENGLISH_ONLY`
  (`apps/web/shared/lib/english-only.ts`), so that a screen reader reads it as English.
- **Right to left:** the direction of the page follows the language. Use logical classes such as `ms-2` and
  `ps-3`, not left and right.

`pnpm check:i18n-parity` fails when a language misses a key that English has.

## Switches

Four different questions, four different owners. A switch never answers for a plan.

| Question                              | Owner                                                                                                                                                                             | How the browser learns it                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Has this change been handed out yet?  | Rollout flags, `apps/web/lib/feature-flags`. Described in [`overview.md`](../overview.md), "Rollout Feature Flags"                                                                | `feature_flags` in the answer of `/api/me`, or a page that asks on the server                                         |
| Is it switched off for everybody now? | Kill switches, `apps/web/lib/feature-flags/kill-switches.ts`                                                                                                                      | The same answer, or a refusal from the API                                                                            |
| Is it released at all?                | Constants in the contracts: `connectorsReleased`, `SURFACE_STATUS` in `apps/web/lib/surface-status.ts`, the feature register `packages/contracts/types/src/feature-registry.json` | Built into the page. A change needs a deployment                                                                      |
| Does the workspace allow it?          | The workspace policy                                                                                                                                                              | `useDisabledWorkspaceFeatures` in `apps/web/shared/hooks/use-workspace-policy.ts`, asked again while the page is used |

A few names in the environment change a build: `NEXT_PUBLIC_COMPOSER_EDITOR`,
`NEXT_PUBLIC_MESSAGE_VARIANTS`, `NEXT_PUBLIC_FREE_LANE_UI`, `NEXT_PUBLIC_SUPPORT_WIDGET_ENABLED`,
`NEXT_PUBLIC_CHECKOUT_ENABLED`. Everything that begins with `NEXT_PUBLIC_` can be read by anybody in the
browser. They are declared in `apps/web/.env.example`.

## What a plan allows

The server decides; the page shows. `/api/me` returns the plan and a document that says for each
capability whether it is allowed and, if not, why.

- `useCapability` and `useCapabilityDecision` from `@agiworkforce/unified-chat/capabilities` read it. The
  reason decides the words: a plan that is too small gets a way to the plans, a workspace that forbids it does not.
- `isBillingPolicyReady` says whether the plan is known. **Until then nothing is called Free**, because a person who
  pays would see an offer to buy what they have.
- `useModelPlanAdmission` in `apps/web/features/chat/lib/use-model-plan-admission.ts` locks models, for the
  message box and the command menu alike.
- `openUpgrade` in `apps/web/shared/lib/app-commands.ts` opens the window with the plans, or the page with
  the prices where no window is mounted.
- Compare plans with the helpers of `packages/contracts/types/src/billing-catalog.ts`, never by name.
  `pnpm check:plan-tier-predicates` holds it.

The API refuses a call the plan does not cover, whatever the page showed. A page that forgets a lock is a
bad page, not a hole.

## Adding a page

### A page of the signed-in app

1. **Folder.** Put `page.tsx` under `apps/web/app/chat/<name>`. It then gets the checks and the runtime of
   the chat layout. A new folder at the top needs its own layout with the checks, in the order that
   `apps/web/app/code/layout.tsx` shows, and its address in `PRODUCT_ROUTE_PREFIXES`
   (`packages/contracts/types/src/product-routes.ts`). Without that the proxy lets a visitor through and
   AGI Desktop opens the page in a browser.
2. **The page file.** Metadata with `appPageMetadata` or a plain title, `robots: { index: false }`, then
   `WebAppShell` around one component of a feature. No data access in the file. A page that can answer "not found" calls `notFound()` in `generateMetadata` too, or the tab
   shows the wrong title.
3. **The content.** `PageFrame` and `PageHeader` from `@agiworkforce/ui` give the width, the space above and
   the title. Take the parts from [`components.md`](components.md), the look from
   `docs/standards/ui-colour-and-interaction.md`.
4. **Waiting and failing.** The folder above already has a `loading.tsx`; add one if yours looks different.
   Give every read its three answers.
5. **The way in.** Add a row to `APP_NAV_DESTINATIONS` in
   `apps/web/shared/components/layout/app-nav-items.ts`, or a link from the page it belongs to. A page nobody
   links to is a page nobody finds. If a workspace may switch it off, name the `feature`.
6. **The one list of addresses.** `STATIC_SEGMENTS_BESIDE_PARAMS` and `DYNAMIC_PAGE_ROUTES` in
   `apps/web/shared/components/layout/analytics-route.ts` say which address is a page and which part of it is an id.
   The list at the left, a change of workspace and the window tabs of AGI Desktop all ask `canonicalRoutePath` there, so a page that is missing under `/chat` is
   taken for a chat. A page that shows one thing of a workspace, such as one project, also gets a line in `LIST_OF_WORKSPACE_ITEM`
   (`apps/web/features/workspaces/lib/workspace-cache-scope.ts`): a change of workspace leads from it to its list, and leaves the person on every other page.

### A public page

1. `apps/web/app/<name>/page.tsx` as a server component inside `SitePage`, with `buildMetadata` from
   `apps/web/lib/seo/metadata.ts` for the title, the description and the shared picture.
2. A row in `PUBLIC_PAGES` (`apps/web/lib/seo/public-pages.ts`). The sitemap, the site search and
   `/llms.txt` read it.
3. A link: `NAV_GROUPS`, `FOOTER_COLUMNS`, or a page that belongs to the same subject.
4. The look and the words follow `docs/standards/public-site-design.md` and `docs/standards/product-copy.md`.
   Every claim about the product must be true in the code.
5. If the address replaces another one, a row in `redirects()` in `apps/web/next.config.ts`.

### For both

- A note in `docs/architecture/web-frontend/routes/`, then `pnpm generate:web-frontend-docs`.
- Test steps in `docs/qa/` (`pnpm check:qa-coverage`).
- Run the tests that read the structure: `product-routes-cover-the-app.test.ts`,
  `route-loading-boundaries.test.ts`, `protected-layouts-session-expired.test.ts` and
  `adult-eligibility-page-gates.test.ts` in `apps/web/__tests__`, `indexed-routes-have-titles.test.ts` in
  `apps/web/app/__tests__` (every page is named, also when it is not found), and `shell-destinations.test.ts` in
  `apps/web/shared/components/layout/__tests__`.

## Known limits

- **No guard holds the borders between features.**
- **An answer that is dropped in the middle can end cut off** (`WEB-STREAM-RESUME-WAIT-WINDOW-01`), and in a
  browser a chat that was left while it works is not followed until it is opened again
  (`WEB-PLAIN-BROWSER-RUN-NOT-FOLLOWED-01`). Both are in `audit/registers/known-flaws.md`.
- **The comment at the top of `apps/web/shared/stores/web-chat-store.ts` names a store that is gone**
  (`shared/stores/chat-store.ts`).

## Related documents

- [`quality.md`](quality.md): which tests and checks exist and what they prove.
- `docs/standards/naming-conventions.md`: names of files, components and stores.
- `docs/architecture/desktop.md`: the window around the app.
- `docs/architecture/derived-state.md`: stored values that are computed from others.
