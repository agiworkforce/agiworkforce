# Web application: overview

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

What the web application is made of, how its parts fit together, what runs on the server and what runs in
the browser, and where each technical choice lives. It is the first page to read before you change a
screen.

This page does not list the pages: that is [`docs/generated/web-frontend/routes.md`](../../generated/web-frontend/routes.md).
How a person moves between them is in [`information-architecture.md`](information-architecture.md), how
state, data and streaming work in [`implementation.md`](implementation.md), and how it looks in
[`design-system.md`](design-system.md). The server behind it is described in the other pages of
[`docs/architecture/`](../README.md).

Each part says how it is known. **Seen**: looked at in the running application on 2026-12-27.
**Read**: from the code only. **Unverified**: neither.

## What it is

`apps/web` is one Next.js application, built once and served from one address. It holds four things that
other products often split:

| Part              | What a person meets                                                                      | Where it starts                                                       |
| ----------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| The public site   | Landing page, features, prices, documentation, help, legal pages                         | `apps/web/app/page.tsx` and one folder for each page                  |
| Sign-in           | Log in, sign up, confirm age and terms, recover an account, connect a device             | `apps/web/app/login`, `apps/web/app/signup`, `apps/web/app/auth`      |
| The signed-in app | Chat, projects, library, schedules, agents, Code, settings, the workspace and staff area | `apps/web/app/chat`, `apps/web/app/code`, and the folders beside them |
| The server        | Every address under `/api`, scheduled jobs, webhooks                                     | `apps/web/app/api`, `apps/web/lib`                                    |

On 2026-12-27 the folder `apps/web/app` held 230 pages, 55 layouts and 715 route handlers. Count them with
`find apps/web/app -name page.tsx | wc -l`, and the same for `layout.tsx` and `route.ts*`.

Three other surfaces lean on it:

- **AGI Desktop** has no screens of its own for chat. Its window loads the hosted signed-in app. See
  "How the public site, the app and AGI Desktop share it" below.
- **AGI Mobile** opens a few public and account pages in its in-app browser, marked with `?from=mobile`
  (`EMBEDDED_PAGE_PARAM` in `packages/contracts/types/src/product-routes.ts`).
- **AGI Extension**, **AGI Code for VS Code** and **AGI CLI** have their own screens and call the same `/api`.

## How the parts fit

```mermaid
flowchart TB
  person["Person in a browser"]
  desktop["AGI Desktop window"]
  proxy["proxy.ts: region, sign-in check, content policy, address rewrites"]

  subgraph web["apps/web"]
    public["Public pages: app/* and features/site"]
    auth["Sign-in pages: app/login, app/signup, features/auth"]
    product["Signed-in app: app/chat, app/code and others, features/*"]
    shared["Shared inside the app: shared/ and lib/"]
    api["Route handlers: app/api and lib/server"]
  end

  subgraph packages["Workspace packages"]
    uikit["@agiworkforce/ui, unified-chat, design-tokens, icons, i18n"]
    contracts["@agiworkforce/types, cloud-contracts, local-runtime-contract"]
    platform["identity, data-layer, routing, provider-runtime and others"]
  end

  person --> proxy
  desktop --> proxy
  proxy --> public
  proxy --> auth
  proxy --> product
  proxy --> api
  public --> shared
  product --> shared
  product -- "fetch and event streams" --> api
  public --> uikit
  product --> uikit
  product --> contracts
  api --> contracts
  api --> platform
```

Read it from the top: every request for a page or an API passes `apps/web/proxy.ts`, except built files, images and a few addresses
that other services call (`config.matcher` in that file). A page is a thin file under `app/` that
checks who is asking and hands over to a feature. A feature draws with the shared packages and talks to
the server only through `/api`. No page and no component reads the database from the browser.

## The folders

| Folder              | Holds                                                                                                                | Rule                                                                                                                                                                       |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/app`      | Pages, layouts, loading and error screens, route handlers                                                            | A `page.tsx` stays short: metadata, a server check, one feature component. Some public pages still hold their whole content here, such as `apps/web/app/agi-code/page.tsx` |
| `apps/web/features` | One folder for each area of the product, with its components, hooks, stores and services                             | The canonical root of product code. `pnpm check:structure-conventions` holds the name                                                                                      |
| `apps/web/shared`   | What several features use: the application shell, stores, hooks, theme, command menu, notices                        | Nothing here may belong to one feature only                                                                                                                                |
| `apps/web/lib`      | Code for the server (`apps/web/lib/server`, `apps/web/lib/services`) and code for both sides, such as safe redirects | A file for the server alone carries `import 'server-only'`, so a browser bundle that pulls it in fails to build                                                            |
| `apps/web/content`  | Articles as Markdown: help, documentation, archived legal texts                                                      | Text, not code. Its rules are in `docs/standards/documentation.md`                                                                                                         |
| `apps/web/public`   | Files served as they are                                                                                             | The proxy does not run for images in it                                                                                                                                    |
| `apps/web/proxy.ts` | The routing middleware                                                                                               | There is no `middleware.ts`, and none may come back                                                                                                                        |
| `apps/web/e2e`      | Browser tests                                                                                                        | See [`quality.md`](quality.md)                                                                                                                                             |

Three import aliases are in `apps/web/tsconfig.json`: `@/` is the application root, `@features/` and
`@shared/` are the two folders of that name.

### The features by area

| Area                 | Folders under `apps/web/features`                                                                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat                 | `chat` (by far the largest), `council`, `memory`, `media`, `notebook`, `study`                                                                 |
| Work beside a chat   | `projects`, `library`, `sites`, `schedules`, `tasks`, `agents`, `agent-computer`                                                               |
| Code                 | `code`, `security-scan`, `remote-dispatch`                                                                                                     |
| Things a person adds | `directory`, `connectors`, `skills`, `plugins`, `skill-recorder`, `slack`                                                                      |
| Account              | `auth`, `onboarding`, `account-security`, `settings`, `billing`, `workspaces`, `notifications`, `time-focus`, `teams`                          |
| Administration       | `workspace-console` (a customer's own workspace); `admin`, `support-desk` and `improvement` (our staff)                                        |
| Models and the API   | `models`, `developers`                                                                                                                         |
| Special subjects     | `health`, `finance`, `ads`                                                                                                                     |
| The public site      | `site` (what is drawn), `marketing` (its data, such as the menus in `apps/web/features/marketing/components/system/nav.ts`), `docs`, `support` |
| The desktop window   | `desktop-host`                                                                                                                                 |

## Layouts: from the root to a page

There are no route groups. A folder name in brackets, `(name)`, does not occur under `apps/web/app`; the
nesting of the addresses is the nesting of the layouts. Two or three layouts stand around a page.

**The root layout**, `apps/web/app/layout.tsx`, is on every page, public or signed in. In this order it:

1. loads the fonts and the four style files of the public site beside `apps/web/app/globals.css`;
2. sets the theme with a small script before the first paint (`THEME_INIT_SCRIPT`), so a dark page never
   flashes white, and shows a line to a browser that is too old or has no JavaScript;
3. writes the structured data for search engines (`pageGraph` in `apps/web/lib/seo/structured-data.ts`);
4. mounts the sign-in provider, but only where an address needs it (`routeNeedsBrowserIdentity` in
   `apps/web/lib/identity/browser-provider-routes.ts`), so the landing page does not load it;
5. adds the skip link, the theme, the translations and the place for short messages
   (`apps/web/app/Providers.tsx`);
6. adds the cookie notice, the support button on help pages and, after consent, the statistics.

**The layout of an area** decides who may come in and adds what the area needs. For the signed-in areas
the checks run on the server in this order: is there a session, may this account be used
(`refusedAccountScreen`), are the current terms accepted (`requireCurrentTermsAcceptance`), is the person
18 or over (`requireAdultEligibility`). Settings and billing use `openAccountPages` instead, so that an
account that is refused can still export or delete its data.

| Area                                                                                                                     | Layout                              | Adds                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat and everything under it                                                                                             | `apps/web/app/chat/layout.tsx`      | All four checks, or the chat for visitors when it is switched on; the product runtime; `ChatStreamRuntimeProvider`                                                                                                                                            |
| Quick ask                                                                                                                | `apps/web/app/quick-ask/layout.tsx` | The same, for a small window                                                                                                                                                                                                                                  |
| Code                                                                                                                     | `apps/web/app/code/layout.tsx`      | All four checks; the product runtime; the drafts of the Code message box                                                                                                                                                                                      |
| Settings                                                                                                                 | `apps/web/app/settings/layout.tsx`  | `openAccountPages`; the product runtime, or a smaller one for a page opened by the phone app                                                                                                                                                                  |
| Billing                                                                                                                  | `apps/web/app/billing/layout.tsx`   | `openAccountPages`; the product runtime                                                                                                                                                                                                                       |
| Workspace console                                                                                                        | `apps/web/app/workspace/layout.tsx` | All checks, the role of the person, and the console's own menu                                                                                                                                                                                                |
| Staff console                                                                                                            | `apps/web/app/admin/layout.tsx`     | All checks, then one of three groups: a platform administrator, a member of staff with a role, or an owner or admin of a customer's workspace. Anybody else gets "not found". Each page below checks again, because the layout cannot see which page it wraps |
| Tasks                                                                                                                    | `apps/web/app/tasks/layout.tsx`     | Session, account and age. It does not ask for the current terms, see "Known limits"                                                                                                                                                                           |
| Models, Developer console, Upgrade, Welcome, Open, Operator                                                              | One file each                       | The product runtime. The session is checked by `proxy.ts` (only that a cookie is there), by some pages, and by every API                                                                                                                                      |
| `/skills`, `/connectors`, `/apps`                                                                                        | One file each                       | The product runtime, because a signed-in person gets the settings window at these addresses                                                                                                                                                                   |
| Pages outside the app that read the account, such as Pricing, Gallery, a shared chat, an invitation or a device approval | One file each, or the page itself   | `apps/web/app/AccountPageProviders.tsx`: the query cache and the inactivity limit, nothing else                                                                                                                                                               |
| Most public folders                                                                                                      | Where they exist, metadata only     | Nothing                                                                                                                                                                                                                                                       |

**The product runtime** is `apps/web/app/ProductRuntimeProviders.tsx`. It wraps every signed-in area with
the same things: what the plan allows (`CapabilityProvider`), the query cache, the screen for a refused
account, the settings window, the question before a log-out that would lose work, and the parts that work in the
background (`apps/web/app/AppRuntimeMounts.tsx`: appearance, settings sync, command menu, inactivity
limit, offline notice, desktop bridge, product notices).

## Frames: what stands around the content

A page picks one frame. A new page never builds its own.

| Frame                 | File                                                                 | Used by                                                                                             | Known                       |
| --------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------- |
| Public page           | `apps/web/features/site/components/SitePage.tsx`                     | The pages of the site: header, content, contact band, large name, footer                            | Seen                        |
| Sign-in page          | `apps/web/features/auth/AuthLayout.tsx`                              | Log in, sign up, recovery, appeal, the hand-over to AGI Desktop                                     | Seen on recovery and appeal |
| One-purpose page      | `apps/web/features/site/entry/EntryPage.tsx`                         | Approving an app, pairing, invitations, GitHub and Slack links, session expired, no access, offline | Seen                        |
| Chat                  | `apps/web/features/chat/pages/WebChatPage.tsx`                       | `/chat`, `/chat/<id>`, `/quick-ask`                                                                 | Seen                        |
| App with the list     | `apps/web/shared/components/layout/WebAppShell.tsx`                  | Every other signed-in page with the chat list at the left                                           | Seen                        |
| Code                  | `CodePageFrame` in `apps/web/features/code/components/CodePanes.tsx` | `/code`. It is `WebAppShell` with `rail={false}` and a list of its own                              | Seen                        |
| Page without the list | `apps/web/shared/components/BackToChatRow.tsx`                       | Workspace console and staff console: one row with the way back to chat                              | Seen                        |
| Settings window       | `apps/web/features/settings/components/SettingsModalProvider.tsx`    | A window over the page that is open, not a page                                                     | Seen                        |

The chat page and `WebAppShell` are two frames around one list. Both mount the same `Sidebar` from
`@agiworkforce/ui`, take their rows from `buildAppNavItems`, and pass the same actions; the test
`apps/web/shared/components/layout/__tests__/one-app-shell.test.ts` fails when one of them passes an
action that the other does not.

## What runs on the server and what in the browser

| Part            | Server                                                                              | Browser                                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `proxy.ts`      | All of it                                                                           | None                                                                                                                                        |
| Public pages    | The text and structure of the page, its metadata and its data                       | Small parts that move or answer: menus, search, the example windows, calculators                                                            |
| Sign-in pages   | Which ways of signing in are offered, the redirect target, the checks after sign-in | The forms                                                                                                                                   |
| Signed-in pages | The checks of the layout, the title, a valid conversation id                        | The screen itself. `WebChatRoot` loads the chat page with `ssr: false`, so its server HTML is the frame with the list and a sign of waiting |
| Route handlers  | All of it                                                                           | None                                                                                                                                        |

Two consequences:

- **Every page is made for each request.** The root layout reads the script nonce from the request
  headers, so no page is stored as a finished file. The response says `Cache-Control: private, no-cache,
no-store` (Seen, for `/about`). Shared data behind public pages is kept for a short time by
  `apps/web/lib/server/render-cache.ts`.
- **The server writes English.** Translation starts in the browser. See "Translations" in
  [`implementation.md`](implementation.md).

## The packages it uses

`apps/web/package.json` lists every workspace package. Most serve the route handlers. These are the ones a person
who works on screens meets:

| Package                                | Gives the frontend                                                                                                                | Source                               |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `@agiworkforce/ui`                     | Buttons, dialogs, menus, fields, the list (`Sidebar`), the settings window frame, the directory. No data and no account rules     | `packages/ui/ui`                     |
| `@agiworkforce/unified-chat`           | How an answer is drawn, the timeline of steps, cards, the shortcut registry. Shared by all apps, so it knows no plan and no route | `packages/ui/unified-chat`           |
| `@agiworkforce/design-tokens`          | Colours, type, spacing, corners, shadows as CSS variables                                                                         | `packages/ui/design-tokens`          |
| `@agiworkforce/icons`                  | The icon set                                                                                                                      | `packages/ui/icons`                  |
| `@agiworkforce/i18n`                   | The languages and their texts                                                                                                     | `packages/ui/i18n`                   |
| `@agiworkforce/types`                  | Product names, plans, models, permissions, error codes, the route lists                                                           | `packages/contracts/types`           |
| `@agiworkforce/cloud-contracts`        | The shape of every request and answer between a client and our server                                                             | `packages/contracts/cloud-contracts` |
| `@agiworkforce/local-runtime-contract` | The bridge between a page and AGI Desktop                                                                                         | `packages/contracts/local-runtime`   |
| `@agiworkforce/client-runtime`         | Reading event streams, workspace policy, activity of the browser tab                                                              | `packages/client/client-runtime`     |
| `@agiworkforce/artifacts`              | Files and small apps made in a chat                                                                                               | `packages/platform/artifacts`        |

A package never imports the application, and the application imports a package only through the entry
points its manifest exports. [`implementation.md`](implementation.md), "Boundaries", says how that is held.

## How the public site, the app and AGI Desktop share it

**One address, two meanings.** `/`, `/agi-work` and `/agi-code` are public pages. When the browser holds a
session cookie, `proxy.ts` answers the same address with the product: the chat for the first two, Code for
the third. The address bar keeps what was typed (`buildProductRewriteResponse`). A person who is signed in
therefore never sees the landing page. Seen.

**Two looks, one set of parts.** The public site has its own tokens, frame and motion under
`apps/web/features/site/styles`, and its standard is `docs/standards/public-site-design.md`. The signed-in
app follows `docs/standards/ui-colour-and-interaction.md` and the tokens of `packages/ui/design-tokens`.
Both are in one build and both read product names from
`packages/contracts/types/src/product-names.ts`.

**AGI Desktop is the hosted app in a window.** A change to a page of the signed-in app reaches AGI Desktop
with the next deployment of the website, without a release of the desktop program; a change under
`apps/desktop/src` never reaches it. The desktop program puts an object, `window.agiHost`, into the page
before it loads. `useDesktopHost` in `apps/web/features/desktop-host/lib/host.ts` returns it, and `null`
in a browser. Everything that only makes sense on a computer asks this hook: window tabs, back and
forward in the first row, local folders, the desktop group of settings. The server never knows about it,
so no desktop control is in the server HTML. Which addresses stay inside the window and which open in the
person's browser is decided from the same lists that `proxy.ts` reads
(`packages/contracts/types/src/product-routes.ts`, used by `apps/desktop/electron/windowPolicy.ts`).
The desktop program itself is described in [`desktop.md`](../desktop.md). Read; the desktop window was
not opened for this page.

**Code has two forms.** In a browser, `/code` is the web page of `apps/web/features/code`. In AGI Desktop,
once a person turned it on, the same address shows the separate AGI Code program instead
(`apps/web/features/code/CodeTab.tsx`, `useAgiCodePresence`). [`agi-code.md`](../agi-code.md) owns that.

## The stack

Versions are in `apps/web/package.json` and nowhere else.

| Concern               | Choice                                                           | Where it is set                                                                                                                    |
| --------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Framework             | Next.js with the App Router, React                               | `apps/web/next.config.ts`. This version differs from older ones: read `apps/web/AGENTS.md` first                                   |
| Language              | TypeScript, strict                                               | `apps/web/tsconfig.json`, `tsconfig.base.json`                                                                                     |
| Styles, signed-in app | Tailwind CSS on the design tokens                                | `apps/web/app/globals.css`, `apps/web/postcss.config.mjs`                                                                          |
| Styles, public site   | CSS modules on the site's own tokens                             | `apps/web/features/site/styles`                                                                                                    |
| Accessible parts      | Radix primitives inside our own components                       | `packages/ui/ui/src/primitives`. Pages use `@agiworkforce/ui`, not Radix                                                           |
| State in the browser  | Zustand stores                                                   | `apps/web/shared/stores`, `apps/web/features/*/stores`                                                                             |
| Server data           | TanStack Query for part of it, own hooks for chat and the rest   | `apps/web/shared/stores/query-client.ts`                                                                                           |
| Validation            | Zod schemas in the contract packages                             | `packages/contracts/cloud-contracts`                                                                                               |
| Translation           | i18next                                                          | `apps/web/app/i18n/index.ts`                                                                                                       |
| Sign-in               | One provider behind the identity port                            | `packages/platform/identity`, `apps/web/lib/identity`, [`auth-and-authorization.md`](../auth-and-authorization.md)                 |
| Payments              | Stripe                                                           | `apps/web/features/billing`, [`billing-and-pricing.md`](../billing-and-pricing.md)                                                 |
| Errors and statistics | Sentry, PostHog and GA4, each behind the person's privacy choice | `apps/web/lib/sentry-shared.ts`, `apps/web/shared/lib/posthog-analytics.ts`, `apps/web/shared/components/AnalyticsConsentGate.tsx` |
| Tests                 | Vitest, Testing Library, Playwright                              | `apps/web/vitest.config.ts`, `apps/web/playwright.config.ts`                                                                       |
| Hosting               | Vercel today; a container for our own machine is prepared        | `vercel.json`, `apps/web/Dockerfile`, [`infrastructure.md`](../infrastructure.md)                                                  |

## Known limits

- **Four files are very large.** `apps/web/features/chat/pages/WebChatPage.tsx`,
  `apps/web/features/chat/components/Composer/ChatComposerNew.tsx` and
  `apps/web/lib/hooks/useChatStream.ts` carry most of the chat, and `apps/web/features/code/CloudCodePage.tsx` most of Code. Each holds
  thousands of lines (`WEB-FOUR-LARGE-FILES-01`). Search
  for the symbol instead of reading them from the top. (`wc -l` gives the current size.)
- **The checks before an area opens are not the same everywhere.** `apps/web/app/tasks/layout.tsx` does not ask
  for the current terms. The layouts of `/models`, `/developers` and `/upgrade` do not read the session,
  and the pages of the first two do not either, so they rely on the cookie check of `proxy.ts`. Their data still
  comes from APIs that check the caller. Whether the difference is intended is not recorded. Read.
- **Sign-in was not seen.** The example application used for this page replaces the sign-in service, and
  signs every visitor in. The sign-in pages and the chat for visitors are described from the code.

## How this page is kept true

The page list and its facts are generated and checked (`pnpm check:web-frontend-docs`). This page is
hand-written: read it again when a folder under `apps/web/features` appears or goes, when a frame changes,
or when a layout gets another check.

## Related documents

- [`README.md`](README.md): the index of this folder.
- `ARCHITECTURE.md`: the whole repository and its other apps.
- [`services-and-dependencies.md`](../services-and-dependencies.md): what runs beside the web application.
- `docs/product/suite.md`: what each app is for.
- `knowledge-base/30-surfaces/web.md`: what the web app does today, feature by feature.
