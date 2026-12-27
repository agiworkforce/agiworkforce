# Coverage of the web frontend documents

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

What the documents in this folder cover, how that was counted, what nobody could verify, where documents disagree, and which
faults were found in the product on the way. It answers the brief of 2026-12-26: document the redesigned website frontend and change
none of it. It is a report of one day. The files it counts stay current by the rules in [README.md](README.md); a defect that
somebody takes up gets its row in `audit/registers/known-flaws.md` and leaves this page.

No file under `apps/`, `packages/`, `services/` or `crates/` was changed for these documents.

## 1. Documents created

| Where                                    | Files                                                                                                                                                                                                                                                          | Count |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `docs/architecture/web-frontend/`        | `README.md`, `overview.md`, `information-architecture.md`, `implementation.md`, `design-system.md`, `components.md`, `responsive-and-accessibility.md`, `quality.md`, `coverage.md`, three `pages-public*.md`, four `pages-chat*.md`, five `pages-account*.md` | 21    |
| `docs/architecture/web-frontend/routes/` | `public.json`, `chat.json`, `account.json`: one note for each page                                                                                                                                                                                             | 3     |
| `docs/generated/web-frontend/`           | `routes.md` and three lists of entries, `tokens.md`, `tokens-code.md`, `icons.md`, `components.md` and seven lists by package                                                                                                                                  | 15    |
| `scripts/`                               | `generate-web-frontend-docs.mjs`, its test, and six parts in `scripts/lib/web-frontend-docs/`                                                                                                                                                                  | 8     |

## 2. Existing documents updated

| Document                                                                                                                                                               | Change                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/README.md`, `docs/architecture/README.md`, `docs/company/documentation-map.md`, `docs/generated/README.md`                                                       | Rows for this set; the counts of the map                                                                                                                                                                          |
| `docs/standards/documentation.md`, `package.json`, and in `docs/agent-context/` `commands.json`, `doc-status.json` and `non-md-artifact-status.json`                   | The generator and its check, which is part of `pnpm check:llm-operability`; six pages of this set registered as sources of truth; the page notes registered as data, also in `scripts/check-non-md-artifacts.mjs` |
| `docs/standards/public-site-design.md`, `docs/standards/ui-colour-and-interaction.md`                                                                                  | A link to what is drawn today. No rule was changed                                                                                                                                                                |
| `docs/product/experience-contract.md`                                                                                                                                  | Section 4.4 and the screen inventory, which date from 2026-12-05, point here and to the generated page list                                                                                                       |
| `docs/compliance/accessibility.md`                                                                                                                                     | The three gaps of the public statement do have rows in the register                                                                                                                                               |
| `docs/qa/chat/tools-approvals-and-tasks.md`, `transcript-and-message-actions.md`, `voice-mode.md`, `composer-new-chat.md`, `docs/qa/code/web-code-home-and-session.md` | Steps that named controls or sentences the app does not have                                                                                                                                                      |
| `knowledge-base/30-surfaces/web.md` and the index                                                                                                                      | A link here                                                                                                                                                                                                       |

## 3. Routes and pages documented

All 230 pages have a note and a generated entry, and every one belongs to one page file.

| Area                                      | Pages   | Seen    | Read   | Only redirect |
| ----------------------------------------- | ------- | ------- | ------ | ------------- |
| Public                                    | 106     | 100     | 6      | 0             |
| Chat                                      | 29      | 17      | 8      | 4             |
| Account, settings, workspace, staff, Code | 95      | 57      | 33     | 5             |
| **All**                                   | **230** | **174** | **47** | **9**         |

Beside the pages, 215 addresses of the public sitemap were opened at two widths, and the redirects of `next.config.ts` were asked for one
by one. The addresses under `/api` are not part of this set.

## 4. Components documented

| What                                                          | Count                           |
| ------------------------------------------------------------- | ------------------------------- |
| Exported components listed with props, users, pages and parts | 1522                            |
| Of these with a sentence of purpose from the code             | 418                             |
| Of these named in a hand-written page                         | 423                             |
| Of these with one or the other                                | 699                             |
| Entries in the hand-written catalogue, for the parts to reuse | 83, naming about 130 components |
| Icons of our own set                                          | 124                             |

The remaining components have their props, users and pages, and no words about their purpose (see 6).

## 5. Areas that could not be verified

| Area                                                                                                                                  | Why                                                            | What would settle it                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Everything while a model answers: streaming, steps, Stop, waiting messages, suggestions, a Deep Research run, a Council, a voice call | No model answered in the example                               | A run against a working model, or the browser tests of `apps/web/e2e` with a seeded account |
| A permission question and a failed answer                                                                                             | Seen only with a made-up reply                                 | The same run                                                                                |
| Sign-in, sign-up, codes, passkeys, the chat for visitors, `/skills`, `/connectors` and `/apps` for a visitor                          | The example answers "signed in" to every visitor               | A build with the real identity provider's test instance and no session                      |
| Buying, changing and ending a plan; invoices; the welcome after a purchase                                                            | No payments                                                    | The test mode of the payment provider (`docs/qa/billing/`)                                  |
| Free, Max, Ultra, a member and an admin of a workspace, the staff roles                                                               | One account, Premium, platform administrator                   | Seeded accounts of `docs/development/local-test-accounts.md`                                |
| A coding chat in the cloud, its changes, files, terminal and the security scan                                                        | No sandbox and no GitHub app                                   | A run with both                                                                             |
| A published Mac installer or CLI release, the filled MCP directory, the filled `/legal/open-source` page                              | No release channel, empty index, notices left out of the build | A build with them                                                                           |
| AGI Desktop: window tabs, back and forward, its settings group, the browser tab, Quick ask as a window                                | Needs a Mac or Windows                                         | A look at the packaged app                                                                  |
| Safari, Firefox, a real phone or tablet, a screen reader, Windows contrast themes, a whole journey with the keyboard                  | Chromium on Linux only                                         | A manual pass (row W23 in `docs/product/experience-contract.md`)                            |
| Whether `guest.chat` and other switches are on in production                                                                          | The live site was not opened                                   | Its flag store                                                                              |
| Whether an unused token or component may be deleted                                                                                   | The search reads names as they are written                     | A look at each before removing it                                                           |

## 6. Missing or incomplete documentation

- **Purpose of most components.** 823 of 1522 exported components have neither a comment nor a mention in a page. The place to add it is the comment above the component,
  so that every list gets it.
- **States of parts.** `components.md` describes states for the parts to reuse. For the others the generated lists give props only.
- **How answers are drawn.** `docs/architecture/render-layer.md` is a draft from August 2026 that was built only in part. No page describes today's renderers in depth;
  `pages-chat.md` says what a person can do with each block.
- **Pages no menu names.** `/tasks`, `/models`, `/models/compare`, `/developers` and `/chat/finance` work and have no entry. No document says whether this is intended.
- **Sections under `/chat`** are listed by hand in four files that disagree. An owner is missing ([implementation.md](implementation.md#known-limits)).
- **Languages.** English and Spanish can be chosen. There is no list of the texts that stay English, and there are many.
- **Rules nobody wrote down**: imports between two folders of `apps/web/features`; breakpoints of the public site; when an icon comes from our set and when from Lucide.
- **Pictures.** The set has diagrams and no screenshots, because a picture goes stale without a check. `apps/web/e2e/visual/` can take them.

## 7. Contradictions and documentation issues

Corrected here: the ones in the second table above. Still open, each needs somebody to say which side is right:

| Between                                                                                                                           | What                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/standards/ui-colour-and-interaction.md` with the decision of 2026-12-26, and `foundation.css` with `theme-contrast.test.ts` | The words say that the app has the website's greys. The site's have a trace of blue, the app's have none, and the test requires that                                                                                                                                                |
| The same standard, and the components                                                                                             | Corners "are 6 or 8 on a control and 12 on a box". Windows have 24, Settings 16, one menu 16, and `rounded-xl` (16) is used about 300 times                                                                                                                                         |
| `docs/standards/public-site-design.md`, and the site                                                                              | The `[data-design='agi']` styles "serve no public page": the Enterprise dialog on four pages uses them. "Nothing fades or slides in": the projects page does. "Geist appears only inside product windows": the large windows now use Mona Sans, and Geist is left in small drawings |
| `docs/standards/public-site-design.md`, and `/accessibility` with the audit tool                                                  | WCAG 2.2 AA against 2.1 AA                                                                                                                                                                                                                                                          |
| Header of `foundation.css`, and `docs.css`                                                                                        | Components never read a raw step: the print rules of the documentation read `--n-0` and three more                                                                                                                                                                                  |
| Comments in `foundation.css`, `globals.css`, `surfaces.css`, `web-chat-store.ts`, `WebChatPage.tsx`                               | They describe a blue main button, a mint "terminal" look, slowed spinners, an arrow in a box, a store and list entries that are gone                                                                                                                                                |
| `scripts/.web-ui-invariants-baseline.json`, and the code                                                                          | The list allows 878 old cases, 71 are left, so the rest would let mistakes return                                                                                                                                                                                                   |
| `audit/registers/known-flaws.md`, `WEB-SIDEBAR-SHORTCUT-RAIL-MODE-01`                                                             | It describes a list mode that D-2026-12-27-02 removed. To be checked at a narrow width before the row goes                                                                                                                                                                          |
| `docs/qa/chat/sidebar-and-shell.md`, CHAT-SHELL-01, and the app                                                                   | Step 6 expects Command B to fold the list right after New chat. It does not while the caret is in the message box. The steps are right and the product is not (fault 3 below)                                                                                                       |
| `docs/compliance/accessibility.md`                                                                                                | Many of its line numbers have moved; the standard asks for symbols                                                                                                                                                                                                                  |
| `knowledge-base/data/corrections.json`, and the page it corrects                                                                  | `pnpm test:knowledge-base` fails in 6 of 12 tests: the stored correction for `F006-05` (sizes of the mobile input) no longer finds its lines. Neither file was touched here, and no workflow runs that test                                                                         |
| Names on the site                                                                                                                 | Trust center, Trust centre, Trust posture; Data processing agreement and addendum; MCP connector directory and MCP server directory; Model licences and licenses                                                                                                                    |

## 8. Coverage report

| Part of the brief              | Where                                                               | State                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| A Overview                     | [overview.md](overview.md)                                          | Complete                                                                                                                          |
| B Pages and routes             | [routes.md](../../generated/web-frontend/routes.md) and three lists | Complete for all 230 pages                                                                                                        |
| C Information architecture     | [information-architecture.md](information-architecture.md)          | Complete; the views of roles and plans are Read                                                                                   |
| D Design system as implemented | [design-system.md](design-system.md), `tokens.md`, `icons.md`       | Complete                                                                                                                          |
| E Component catalogue          | [components.md](components.md), generated lists                     | Partial: every component has props, users, pages and parts; purpose is written for 699 of 1522, states for the 83 entries by hand |
| F Page specifications          | Twelve `pages-*.md`                                                 | Complete; states that need a model, a payment or a sign-in are Read                                                               |
| G Interactions                 | The same files                                                      | Complete, with the same limit                                                                                                     |
| H Responsive and accessibility | [responsive-and-accessibility.md](responsive-and-accessibility.md)  | Complete for Chromium                                                                                                             |
| I Implementation               | [implementation.md](implementation.md)                              | Complete                                                                                                                          |
| J Quality                      | [quality.md](quality.md)                                            | Complete                                                                                                                          |

Each number and the command that gives it, from the root of the repository:

| Number                                                        | Command                                                                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 230 pages                                                     | `find apps/web/app -name page.tsx \| wc -l`                                                                                     |
| 230 notes, 124 icons, components by list, nothing out of date | `pnpm check:web-frontend-docs`                                                                                                  |
| Seen, Read and redirects by area                              | `grep -c '"known": "Seen"' docs/architecture/web-frontend/routes/*.json`, and the same for `"Read"` and `redirectsTo`           |
| 1522 components, 418 with a sentence                          | The table at the top of [components.md](../../generated/web-frontend/components.md)                                             |
| 423 named in a page                                           | `grep -c '^Described in' docs/generated/web-frontend/components-*.md`                                                           |
| 83 entries by hand                                            | `grep -c '^### ' docs/architecture/web-frontend/components.md`                                                                  |
| 21 and 15 documents                                           | `ls docs/architecture/web-frontend/*.md \| wc -l`, `ls docs/generated/web-frontend/*.md \| wc -l`                               |
| No product file changed                                       | `git status --short apps packages services crates` before the commit prints nothing; `git show --stat` of the commit names none |

The set was checked by two readers who had not written it, one against the code (about 430 statements) and one in the running app (about 300). They found 63
wrong statements and 16 gaps. One finding did not hold and three held in part; everything else is corrected.

## Faults found in the product

For the coordinator, by weight. None was repaired. **Seen** means tried in the running app, **Read** from the code. The page files say more under "Known limits".

### To decide or repair first

1. **A required check is red.** `pnpm check:web-ui-invariants` refuses `duration-150` in `apps/web/shared/components/RouteLoading.tsx`, and the job `repo-guards` runs it. Seen.
2. **Opening the list of connectors tells other companies about the person.** The browser asks `www.google.com`, Slack and Wikimedia for logos (`CONNECTOR_LOGO_URLS` in
   `packages/ui/ui/src/settings-modal/ConnectorLogo.tsx`). Seen.
3. **Command B does nothing on the start page**, because the caret is in the message box (`toggle-sidebar` in `shortcutRegistry.ts` has no `firesInEditable`). The button shows these keys. Seen.
4. **"Skip to main content" leads nowhere** on the workspace console and five pages of the staff console: their `main` has no `id`. Seen on two, Read for the rest.
5. **At exactly 900 px the list of Code is hidden and its button too** (`max-width: 900px` in `CloudCodePage.module.css`, `width >= 900` in the shell). Seen.
6. **Renaming by a double press fails on every chat but the open one**: the first press opens the chat, the caret moves, the field is gone. Seen.
7. **A continued answer in AGI Desktop is sent as "web"** (`continueGeneration` in `apps/web/lib/hooks/useChatStream.ts`), so the rest of it has no tools of the computer. Read.
8. **Search in Settings answers "No matches."** for lockdown, delete account, export, passkey, shared links, display language and more that stand on its own pages. Seen.

### People will notice

9. An error page of the site says "If this keeps happening, contact support." twice (`apps/web/app/error.tsx`). Seen.
10. A linked box of the site ends in an empty white disc (`.s-box-go`), on the start page and four more. Seen.
11. "AGI Mobile is coming soon. Coming soon." on `/mobile`. Seen.
12. The pricing table promises bold answers that are bold only while a column has the pointer or the focus. On a touch tablet never. Seen.
13. `/upgrade/<plan>` shows an order to a person whose plan somebody else pays for. Seen; the server's answer is Unverified.
14. With reduced motion a spinner stands still, although the comment in `globals.css` says it is only slowed. Seen.
15. The empty workspace console and the invitation page say "Team settings"; the entry is called Workspace. Seen.
16. The command menu shows the internal id of the model and is in English only; so are the names for screen readers and many words of the message box, Settings and the task form. Seen and Read.
17. "New project" is a form in the page in one place and a window with other starters in another. Seen.
18. Changing the workspace on Agents, Sites, Live artifacts, Health, Finances or the list of all chats leads to a new chat, on the other pages one stays (`STABLE_CHAT_ROUTES`). Read.
19. In AGI Desktop `/chat/chats` counts as a chat named "chats" (`chatIdFromPath`), so a window tab without a name can appear. The function was run, the tab not seen.
20. Upgrade, Rename project and Project settings do different things on a chat and on other pages (`WebChatPage`, `WebAppShell`). Read.
21. A temporary chat is called "Temporary chat" in the first row and "incognito" in the plus menu. Seen.
22. "Edit this code beside the chat" saves a file to the account at the first press, before anything was edited. Seen.
23. The starter "Create image" is offered where no picture model exists. Seen, simulated.
24. Sign-up and Settings have two password rules (`settings-validation.ts`). Read.
25. Command Shift O on Code opens a new chat on Home, while "New chat" in the list of Code shows these keys and starts a Code chat. Seen.
26. The site asks for a Discord name on `/beta` and says on `/contact` that there is no Discord. Seen.

### Look, code and order

27. Rows of the list that lead to a page (Scheduled, Projects, Library, More) are buttons, so they cannot be opened in a new tab. Seen.
28. The touch area of a switch is 40 px high, 44 was meant, and about sixty controls of Settings are under 44 on a phone. Seen.
29. Fields of the site show a second, grey edge of the app inside their own. Seen.
30. Four signed-in pages have a title of another size, artifact cards other corners than file cards, one chat error a blue button, the effort slider a second blue. Seen and Read.
31. The thinking line is named "Expand reasoning" while it shows a time, so voice control cannot name it. Read.
32. The start page of the site loads fonts it does not draw. Seen.
33. Six pages under `/auth`, the not-found page and some old `layout.tsx` files have no title or a wrong one. Seen.
34. Tokens and components that nothing uses: the lists at the end of [tokens.md](../../generated/web-frontend/tokens.md) and in [components.md](../../generated/web-frontend/components.md#components-that-no-other-file-imports).
35. `CloudCodePage`, `WebChatPage`, `ChatComposerNew` and `useChatStream` each hold thousands of lines.
