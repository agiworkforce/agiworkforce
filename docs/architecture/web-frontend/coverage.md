# Coverage of the web frontend documents

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

What the documents in this folder cover, how that was counted, what nobody could verify, where documents disagree, and which
faults of the product are still open. It answers the brief of 2026-12-26: document the redesigned website frontend and change
none of it. It is a report of one day. The files it counts stay current by the rules in [README.md](README.md); a defect that
somebody takes up gets its row in `audit/registers/known-flaws.md` and leaves this page.

No file under `apps/`, `packages/`, `services/` or `crates/` was changed to write these documents. The faults they found were repaired afterwards, and the pages say what the repaired code does.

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

"Seen" counts a page that somebody looked at in a build of 2026-12-27, for most pages the one before the repairs. What a repair changed was looked at again in later builds; where that did not show it, the page file says Read
([README.md](README.md#how-a-statement-is-known)).

Beside the pages, 215 addresses of the public sitemap were opened at two widths, and the redirects of `next.config.ts` were asked for one
by one. The addresses under `/api` are not part of this set.

## 4. Components documented

| What                                                          | Count                           |
| ------------------------------------------------------------- | ------------------------------- |
| Exported components listed with props, users, pages and parts | 1527                            |
| Of these with a sentence of purpose from the code             | 424                             |
| Of these named in a hand-written page                         | 427                             |
| Of these with one or the other                                | 704                             |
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

- **Purpose of most components.** 823 of 1527 exported components have neither a comment nor a mention in a page. The place to add it is the comment above the component,
  so that every list gets it.
- **States of parts.** `components.md` describes states for the parts to reuse. For the others the generated lists give props only.
- **How answers are drawn.** `docs/architecture/render-layer.md` is a draft from August 2026 that was built only in part. No page describes today's renderers in depth;
  `pages-chat.md` says what a person can do with each block.
- **Pages no menu names.** `/tasks`, `/models`, `/models/compare`, `/developers` and `/chat/finance` work and have no entry. No document says whether this is intended.
- **Languages.** English and Spanish can be chosen. There is no list of the texts that stay English, and there are many (the first fault below).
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
| Comments in `foundation.css`, `globals.css`, `web-chat-store.ts`, `WebChatPage.tsx`                                               | They describe a blue main button, a mint "terminal" look, a store and list entries that are gone                                                                                                                                                                                    |
| `scripts/.web-ui-invariants-baseline.json`, and the code                                                                          | The list allows 878 old cases, 70 are left, so the rest would let mistakes return                                                                                                                                                                                                   |
| `docs/compliance/accessibility.md`                                                                                                | Many of its line numbers have moved; the standard asks for symbols                                                                                                                                                                                                                  |
| `knowledge-base/data/corrections.json`, and the page it corrects                                                                  | `pnpm test:knowledge-base` fails in 6 of 12 tests: the stored correction for `F006-05` (sizes of the mobile input) no longer finds its lines. Neither file was touched here, and no workflow runs that test                                                                         |
| Names on the site                                                                                                                 | Trust center, Trust centre, Trust posture; Data processing agreement and addendum; MCP server directory on the page and MCP connector directory in the help article `mcp-connections.md`; Model licences and licenses                                                               |

## 8. Coverage report

| Part of the brief              | Where                                                               | State                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| A Overview                     | [overview.md](overview.md)                                          | Complete                                                                                                                          |
| B Pages and routes             | [routes.md](../../generated/web-frontend/routes.md) and three lists | Complete for all 230 pages                                                                                                        |
| C Information architecture     | [information-architecture.md](information-architecture.md)          | Complete; the views of roles and plans are Read                                                                                   |
| D Design system as implemented | [design-system.md](design-system.md), `tokens.md`, `icons.md`       | Complete                                                                                                                          |
| E Component catalogue          | [components.md](components.md), generated lists                     | Partial: every component has props, users, pages and parts; purpose is written for 703 of 1526, states for the 83 entries by hand |
| F Page specifications          | Twelve `pages-*.md`                                                 | Complete; states that need a model, a payment or a sign-in are Read                                                               |
| G Interactions                 | The same files                                                      | Complete, with the same limit                                                                                                     |
| H Responsive and accessibility | [responsive-and-accessibility.md](responsive-and-accessibility.md)  | Complete for Chromium                                                                                                             |
| I Implementation               | [implementation.md](implementation.md)                              | Complete                                                                                                                          |
| J Quality                      | [quality.md](quality.md)                                            | Complete                                                                                                                          |

Each number and the command that gives it, from the root of the repository:

| Number                                                        | Command                                                                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 230 pages                                                     | `find apps/web/app -name page.tsx \| wc -l`                                                                                                            |
| 230 notes, 124 icons, components by list, nothing out of date | `pnpm check:web-frontend-docs`                                                                                                                         |
| Seen, Read and redirects by area                              | `grep -c '"known": "Seen"' docs/architecture/web-frontend/routes/*.json`, and the same for `"Read"` and `redirectsTo`                                  |
| 1527 components, 424 with a sentence                          | The table at the top of [components.md](../../generated/web-frontend/components.md)                                                                    |
| 427 named in a page                                           | `grep -c '^Described in' docs/generated/web-frontend/components-*.md`                                                                                  |
| 83 entries by hand                                            | `grep -c '^### ' docs/architecture/web-frontend/components.md`                                                                                         |
| 21 and 15 documents                                           | `ls docs/architecture/web-frontend/*.md \| wc -l`, `ls docs/generated/web-frontend/*.md \| wc -l`                                                      |
| No product file changed                                       | `git status --short apps packages services crates` before the commit prints nothing; `git show --stat` of the commit that added this folder names none |

The set was checked by two readers who had not written it, one against the code (about 430 statements) and one in the running app (about 300). They found 63
wrong statements and 16 gaps. One finding did not hold and three held in part; everything else is corrected.

## Faults that are still open

The review of 2026-12-27 found 34 faults in the product. 31 of them were repaired on the same day in a change of its own and left this page, and one was repaired in part. What is
open has a row in `audit/registers/known-flaws.md`, which owns its cause and its plan. How each is known: **Read**. The page files name smaller limits of single pages under "Known limits".

1. **Much of the signed-in app is English when Spanish is chosen** (`WEB-SETTINGS-ENGLISH-TEXT-LANG-01`): the sentences, buttons and choices inside Settings, the help texts and errors of the task form, the notices of the
   message box and the descriptions of models. The rows of the plus menu are English too (`ComposerPlusMenu.tsx`), and so are most names of the buttons in and under an answer for a screen reader. The names of the settings, the command menu
   and the labels of the message box and of the task form follow the language.
2. **The card for a stock asks another company for a logo** (`WEB-STOCK-CARD-LOGO-THIRD-PARTY-01`), so that company learns the address of the person. The card is off unless the stock service is configured.
3. **`/security` names a reason that no longer holds** (`LEGAL-SECURITY-PAGE-CONNECTOR-ICONS-01`): the icons of connectors come from our own address now. The words wait for the next dated version of the page.
4. **Tokens and components that nothing uses** (`WEB-UNUSED-TOKENS-AND-COMPONENTS-01`): the lists at the end of [tokens.md](../../generated/web-frontend/tokens.md) and in
   [components.md](../../generated/web-frontend/components.md#components-that-no-other-file-imports).
5. **`CloudCodePage`, `WebChatPage`, `ChatComposerNew` and `useChatStream` each hold thousands of lines** (`WEB-FOUR-LARGE-FILES-01`).
6. **The search of Settings names settings this account does not have** (`WEB-SETTINGS-SEARCH-CONDITIONAL-ROWS-01`), and then opens the page at its top.
7. **The box "Offline" lies over the first message on a phone** and stands in the middle of the window on a wide one (`WEB-OFFLINE-BOX-COVERS-MESSAGE-01`).
8. **The line that a file could not be saved pushes the file down** (`WEB-ARTIFACT-SAVE-LINE-MOVES-CODE-01`).
9. **Signed-in pages load the typeface of the public site and do not use it** (`WEB-APP-LOADS-SITE-FONT-01`).

Numbers 6 to 9 were found while the repairs were checked in a build of their own, and are Seen.
